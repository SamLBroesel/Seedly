import { describe, expect, it } from 'vitest';
import { readGoogleConfig } from './config';

describe('readGoogleConfig', () => {
  it('meldet fehlende und leere Variablen', () => {
    const result = readGoogleConfig({ VITE_GOOGLE_CLIENT_ID: 'id', VITE_GOOGLE_APP_ID: '  ' });
    expect(result.config).toBeNull();
    expect(result.missing).toEqual(['VITE_GOOGLE_PICKER_API_KEY', 'VITE_GOOGLE_APP_ID']);
  });

  it('liefert getrimmte Werte, wenn alles gesetzt ist', () => {
    const result = readGoogleConfig({
      VITE_GOOGLE_CLIENT_ID: ' id.apps.googleusercontent.com ',
      VITE_GOOGLE_PICKER_API_KEY: 'AIzaTest',
      VITE_GOOGLE_APP_ID: '123',
    });
    expect(result.config).toEqual({
      clientId: 'id.apps.googleusercontent.com',
      pickerApiKey: 'AIzaTest',
      appId: '123',
    });
  });
});
