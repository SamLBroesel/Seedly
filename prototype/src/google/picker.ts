import { folderMimeType } from './driveApi';
import { loadScript } from './loadScript';

const gapiScriptUrl = 'https://apis.google.com/js/api.js';

export type PickerMode = 'folder' | 'files';

export interface PickerResult {
  action: 'picked' | 'cancel';
  documents: { id: string; name: string; mimeType: string }[];
}

async function loadPicker(): Promise<void> {
  await loadScript(gapiScriptUrl);
  if (window.google?.picker) return;
  await new Promise<void>((resolve, reject) => {
    gapi.load('picker', {
      callback: resolve,
      onerror: () => reject(new Error('Google Picker konnte nicht geladen werden')),
      timeout: 15000,
      ontimeout: () => reject(new Error('Zeitüberschreitung beim Laden des Google Pickers')),
    });
  });
}

/**
 * Öffnet den Google Picker. Mit drive.file gewährt die Auswahl der App Zugriff auf die gewählten Elemente.
 * "folder": genau einen Ordner wählen. "files": Dateien (Mehrfachauswahl) in Ordnern wählen.
 */
export async function openPicker(params: {
  mode: PickerMode;
  accessToken: string;
  apiKey: string;
  appId: string;
  locale: string;
  title: string;
}): Promise<PickerResult> {
  await loadPicker();
  return new Promise<PickerResult>((resolve) => {
    const view =
      params.mode === 'folder'
        ? new google.picker.DocsView(google.picker.ViewId.FOLDERS)
            .setIncludeFolders(true)
            .setSelectFolderEnabled(true)
            .setMimeTypes(folderMimeType)
        : new google.picker.DocsView(google.picker.ViewId.DOCS).setIncludeFolders(true);

    let builder = new google.picker.PickerBuilder()
      .addView(view)
      .setOAuthToken(params.accessToken)
      .setDeveloperKey(params.apiKey)
      .setAppId(params.appId)
      .setLocale(params.locale)
      .setTitle(params.title)
      .setCallback((data) => {
        if (data.action === google.picker.Action.PICKED) {
          picker.dispose();
          resolve({
            action: 'picked',
            documents: (data.docs ?? []).map(({ id, name, mimeType }) => ({ id, name, mimeType })),
          });
        } else if (data.action === google.picker.Action.CANCEL) {
          picker.dispose();
          resolve({ action: 'cancel', documents: [] });
        }
      });
    if (params.mode === 'files') {
      builder = builder.enableFeature(google.picker.Feature.MULTISELECT_ENABLED);
    }
    const picker = builder.build();
    picker.setVisible(true);
  });
}
