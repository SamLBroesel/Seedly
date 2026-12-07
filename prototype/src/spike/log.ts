import { DriveError } from '../google/driveApi';

export type LogOutcome = 'ok' | 'error' | 'info';

export interface LogEntry {
  time: string;
  step: string;
  outcome: LogOutcome;
  detail: string;
}

/** Testprotokolle enthalten keine vollständigen E-Mail-Adressen. */
export function maskEmail(email: string): string {
  const [local = '', domain] = email.split('@');
  if (!domain) return '***';
  return `${local.slice(0, 2)}***@${domain}`;
}

/** Entfernt alles, was wie ein Google-Token aussieht – Schutz gegen versehentliches Protokollieren. */
export function redactSecrets(text: string): string {
  return text
    .replace(/ya29\.[0-9A-Za-z_.-]+/g, '[token entfernt]')
    .replace(/Bearer\s+[0-9A-Za-z_.-]+/gi, 'Bearer [entfernt]');
}

export function describeError(error: unknown): string {
  if (error instanceof DriveError) {
    const reason = error.reason ? `, ${error.reason}` : '';
    return redactSecrets(`HTTP ${error.status} (${error.kind}${reason}): ${error.message}`);
  }
  return redactSecrets(error instanceof Error ? error.message : String(error));
}

export function formatLog(header: [string, string][], entries: LogEntry[]): string {
  const lines = [
    ...header.map(([key, value]) => `${key}: ${value}`),
    '',
    ...entries.map(
      (entry) =>
        `${entry.time}  ${entry.outcome.toUpperCase().padEnd(5)}  ${entry.step} – ${entry.detail}`,
    ),
  ];
  return redactSecrets(lines.join('\n'));
}
