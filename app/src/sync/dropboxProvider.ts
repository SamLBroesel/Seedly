import { DropboxAuthError } from '../dropbox/auth';
import {
  correctOffsetOf,
  DropboxError,
  type DropboxClient,
  type DropboxMetadata,
} from '../dropbox/api';
import { ProviderError, UploadOffsetError, type StoredFile, type SyncProvider } from './provider';

/** Wurzel des Produkts im Dropbox-App-Ordner, getrennt vom Prototyp (`/Seedly`, D3). */
export const dropboxRoot = '/Seedly-App';

/**
 * SyncProvider über Dropbox (App-Ordner-Zugriff, aus Phase 0). Unveränderliche Pakete mit Modus
 * `add` (409 = existiert bereits), Snapshot mit `update` + Revision (409 = veraltet).
 */
export class DropboxProvider implements SyncProvider {
  private readonly client: DropboxClient;
  private readonly root: string;

  constructor(client: DropboxClient, root = dropboxRoot) {
    this.client = client;
    this.root = root.replace(/\/+$/, '');
  }

  async createIfAbsent(path: string, content: string): Promise<'created' | 'exists'> {
    try {
      await this.client.upload(this.full(path), content, { '.tag': 'add' });
      return 'created';
    } catch (error) {
      if (error instanceof DropboxError && error.kind === 'conflict') return 'exists';
      throw toProviderError(error);
    }
  }

  async read(path: string): Promise<StoredFile | null> {
    try {
      const { content, metadata } = await this.client.download(this.full(path));
      const rev = metadata?.rev ?? (await this.client.getMetadata(this.full(path))).rev;
      if (!rev) throw new ProviderError('other', `Keine Revision für ${path}`);
      return { content, rev };
    } catch (error) {
      if (error instanceof DropboxError && error.kind === 'not-found') return null;
      throw toProviderError(error);
    }
  }

  async list(prefix: string): Promise<string[]> {
    const entries = await this.listEntries(prefix, true);
    return entries
      .filter((entry) => entry['.tag'] === 'file' && entry.path_display)
      .map((entry) => this.relative(entry.path_display ?? ''))
      .sort();
  }

  async listChildren(prefix: string): Promise<string[]> {
    const entries = await this.listEntries(prefix, false);
    return entries
      .filter((entry) => entry['.tag'] !== 'deleted')
      .map((entry) => entry.name)
      .sort();
  }

  async write(path: string, content: string, expectedRev: string | null): Promise<{ rev: string }> {
    try {
      const metadata = await this.client.upload(
        this.full(path),
        content,
        expectedRev === null ? { '.tag': 'add' } : { '.tag': 'update', update: expectedRev },
      );
      if (!metadata.rev) throw new ProviderError('other', `Keine Revision für ${path}`);
      return { rev: metadata.rev };
    } catch (error) {
      throw toProviderError(error);
    }
  }

  async startUpload(): Promise<string> {
    try {
      return (await this.client.uploadSessionStart()).session_id;
    } catch (error) {
      throw toProviderError(error);
    }
  }

  async appendUpload(sessionId: string, offset: number, chunk: ArrayBuffer): Promise<void> {
    try {
      await this.client.uploadSessionAppend(sessionId, offset, chunk);
    } catch (error) {
      throw toUploadError(error);
    }
  }

  async finishUpload(
    sessionId: string,
    offset: number,
    path: string,
  ): Promise<'created' | 'exists'> {
    try {
      await this.client.uploadSessionFinish(sessionId, offset, this.full(path));
      return 'created';
    } catch (error) {
      // Inhaltsadressiert: vorhandene Datei unter demselben Hash ist derselbe Inhalt.
      if (error instanceof DropboxError && error.kind === 'conflict') return 'exists';
      throw toUploadError(error);
    }
  }

  async readBinary(path: string): Promise<ArrayBuffer | null> {
    try {
      return await this.client.downloadBinary(this.full(path));
    } catch (error) {
      if (error instanceof DropboxError && error.kind === 'not-found') return null;
      throw toProviderError(error);
    }
  }

  private async listEntries(prefix: string, recursive: boolean): Promise<DropboxMetadata[]> {
    try {
      return (await this.client.listFolder(this.full(prefix), recursive)).entries;
    } catch (error) {
      if (error instanceof DropboxError && error.kind === 'not-found') return [];
      throw toProviderError(error);
    }
  }

  private full(path: string): string {
    const clean = path.replace(/^\/+|\/+$/g, '');
    return clean ? `${this.root}/${clean}` : this.root;
  }

  /** Dropbox vergleicht Pfade ohne Groß-/Kleinschreibung; der Präfix wird daher so entfernt. */
  private relative(pathDisplay: string): string {
    const prefix = `${this.root}/`;
    return pathDisplay.toLowerCase().startsWith(prefix.toLowerCase())
      ? pathDisplay.slice(prefix.length)
      : pathDisplay;
  }
}

/** Upload-Sitzungen: abweichender Versatz → Wiederaufnahme an der bestätigten Stelle. */
function toUploadError(error: unknown): ProviderError {
  if (error instanceof DropboxError) {
    const correct = correctOffsetOf(error.details);
    if (correct !== null) return new UploadOffsetError(correct);
  }
  return toProviderError(error);
}

/** Übersetzt Dropbox-Fehler in die provider-neutralen Fehlerarten. */
export function toProviderError(error: unknown): ProviderError {
  if (error instanceof ProviderError) return error;
  if (error instanceof DropboxAuthError) {
    return new ProviderError(error.code === 'network' ? 'network' : 'auth', error.message);
  }
  if (error instanceof DropboxError) {
    if (/insufficient_space/.test(error.summary) || error.status === 507) {
      return new ProviderError('quota', 'Dropbox-Speicher voll');
    }
    if (error.status === 403) return new ProviderError('auth', error.summary);
    switch (error.kind) {
      case 'auth':
        return new ProviderError('auth', error.summary);
      case 'conflict':
        return new ProviderError('conflict', error.summary);
      case 'not-found':
        return new ProviderError('not-found', error.summary);
      case 'rate-limit':
        return new ProviderError('rate-limit', error.summary, error.retryAfterSeconds);
      case 'server':
        return new ProviderError('server', error.summary);
      case 'network':
        return new ProviderError('network', error.summary);
      default:
        return new ProviderError('other', `${error.status} ${error.summary}`);
    }
  }
  return new ProviderError('other', error instanceof Error ? error.message : String(error));
}
