import { describe, expect, it } from 'vitest';
import { DriveError } from '../google/driveApi';
import { describeError, formatLog, maskEmail, redactSecrets } from './log';

describe('maskEmail', () => {
  it('kürzt den lokalen Teil', () => {
    expect(maskEmail('testkonto@gmail.com')).toBe('te***@gmail.com');
    expect(maskEmail('kein-at')).toBe('***');
  });
});

describe('redactSecrets', () => {
  it('entfernt Access-Tokens und Bearer-Header', () => {
    expect(redactSecrets('x ya29.a0AfB_byC-123 y')).toBe('x [token entfernt] y');
    expect(redactSecrets('Authorization: Bearer abc.def')).toBe('Authorization: Bearer [entfernt]');
  });
});

describe('describeError', () => {
  it('beschreibt Drive-Fehler mit Status, Art und Grund', () => {
    const error = new DriveError('not-found', 404, 'notFound', 'File not found: abc');
    expect(describeError(error)).toBe('HTTP 404 (not-found, notFound): File not found: abc');
  });
});

describe('formatLog', () => {
  it('erzeugt kopierbaren Text ohne Tokens', () => {
    const text = formatLog(
      [['Build', 'abc1234']],
      [{ time: '10:00:00', step: 'Anmeldung', outcome: 'ok', detail: 'ya29.geheim' }],
    );
    expect(text).toContain('Build: abc1234');
    expect(text).toContain('OK     Anmeldung – [token entfernt]');
    expect(text).not.toContain('geheim');
  });
});
