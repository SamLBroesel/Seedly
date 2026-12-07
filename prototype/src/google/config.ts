export const driveFileScope = 'https://www.googleapis.com/auth/drive.file';

export interface GoogleConfig {
  clientId: string;
  pickerApiKey: string;
  appId: string;
}

/** Liest die öffentlichen Google-Werte aus dem Build. Gibt fehlende Variablennamen zurück. */
export function readGoogleConfig(
  env: Record<string, string | undefined>,
): { config: GoogleConfig; missing: [] } | { config: null; missing: string[] } {
  const values = {
    VITE_GOOGLE_CLIENT_ID: env.VITE_GOOGLE_CLIENT_ID?.trim() ?? '',
    VITE_GOOGLE_PICKER_API_KEY: env.VITE_GOOGLE_PICKER_API_KEY?.trim() ?? '',
    VITE_GOOGLE_APP_ID: env.VITE_GOOGLE_APP_ID?.trim() ?? '',
  };
  const missing = Object.entries(values)
    .filter(([, value]) => value === '')
    .map(([name]) => name);
  if (missing.length > 0) return { config: null, missing };
  return {
    config: {
      clientId: values.VITE_GOOGLE_CLIENT_ID,
      pickerApiKey: values.VITE_GOOGLE_PICKER_API_KEY,
      appId: values.VITE_GOOGLE_APP_ID,
    },
    missing: [],
  };
}
