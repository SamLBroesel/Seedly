import { ZodError } from 'zod';
import { DomainError } from './data/repository';
import type { MessageKey } from './i18n';
import type { Translate } from './ui';

const domainMessages: Record<DomainError['code'], MessageKey> = {
  'not-found': 'error.not-found',
  deleted: 'error.not-found',
  immutable: 'error.unexpected',
  invalid: 'error.invalid',
  'workspace-linked': 'error.workspace-linked',
  'last-workspace': 'error.last-workspace',
  'attachment-size': 'error.attachment-size',
  'attachment-format': 'error.attachment-format',
};

/** Verständliche Meldung; technische Angabe nur bei unerwarteten Fehlern. */
export function describeError(error: unknown, t: Translate): string {
  if (error instanceof DomainError) return t(domainMessages[error.code]);
  if (error instanceof ZodError) return t('error.name');
  const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  return `${t('error.unexpected')} (${detail})`;
}
