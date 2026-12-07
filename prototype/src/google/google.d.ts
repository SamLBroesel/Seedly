// Minimale Typen für Google Identity Services, gapi und Google Picker (nur die genutzten Teile).
// Die Skripte werden zur Laufzeit von Google geladen; daher keine npm-Abhängigkeit.

declare namespace google.accounts.oauth2 {
  interface TokenResponse {
    access_token: string;
    expires_in: number | string;
    scope: string;
    error?: string;
    error_description?: string;
  }
  interface ClientConfigError {
    type: string;
    message?: string;
  }
  interface TokenClientConfig {
    client_id: string;
    scope: string;
    callback: (response: TokenResponse) => void;
    error_callback?: (error: ClientConfigError) => void;
  }
  interface TokenClient {
    requestAccessToken(overrideConfig?: { prompt?: string }): void;
  }
  function initTokenClient(config: TokenClientConfig): TokenClient;
  function hasGrantedAllScopes(response: TokenResponse, ...scopes: string[]): boolean;
  function revoke(accessToken: string, done?: () => void): void;
}

declare namespace gapi {
  function load(
    library: string,
    options: {
      callback: () => void;
      onerror: () => void;
      timeout?: number;
      ontimeout?: () => void;
    },
  ): void;
}

declare namespace google.picker {
  const ViewId: { DOCS: string; FOLDERS: string };
  const Feature: { MULTISELECT_ENABLED: string; SUPPORT_DRIVES: string; NAV_HIDDEN: string };
  const Action: { PICKED: string; CANCEL: string };
  interface PickedDocument {
    id: string;
    name: string;
    mimeType: string;
  }
  interface ResponseObject {
    action: string;
    docs?: PickedDocument[];
  }
  class DocsView {
    constructor(viewId?: string);
    setIncludeFolders(include: boolean): DocsView;
    setSelectFolderEnabled(enabled: boolean): DocsView;
    setMimeTypes(mimeTypes: string): DocsView;
  }
  interface Picker {
    setVisible(visible: boolean): void;
    dispose(): void;
  }
  class PickerBuilder {
    addView(view: DocsView): PickerBuilder;
    enableFeature(feature: string): PickerBuilder;
    setOAuthToken(token: string): PickerBuilder;
    setDeveloperKey(key: string): PickerBuilder;
    setAppId(appId: string): PickerBuilder;
    setLocale(locale: string): PickerBuilder;
    setTitle(title: string): PickerBuilder;
    setCallback(callback: (data: ResponseObject) => void): PickerBuilder;
    build(): Picker;
  }
}
