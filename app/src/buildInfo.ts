/** Build-Metadaten für Testprotokolle (PROTOTYPE-RESULTS.md: Build-Commit je Test). */
export const buildInfo = {
  version: __APP_VERSION__,
  commit: __BUILD_COMMIT__,
  builtAt: __BUILD_TIME__,
  basePath: import.meta.env.BASE_URL,
} as const;
