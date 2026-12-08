// Alle localStorage-Schlüssel des Produkts an einer Stelle (D3: Präfix `seedly.app.`).
// Der Prototyp lief auf demselben Origin mit `seedly.*`; getrennte Namen verhindern, dass
// Prototyp-Reste das Produkt beeinflussen.
export const storageKeyPrefix = 'seedly.app.';

export const storageKeys = {
  locale: `${storageKeyPrefix}locale`,
  theme: `${storageKeyPrefix}theme`,
  deviceLog: `${storageKeyPrefix}devicelog`,
  activeWorkspace: `${storageKeyPrefix}workspace.active`,
} as const;
