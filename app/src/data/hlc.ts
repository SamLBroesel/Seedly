// Hybrid Logical Clock (A5): bleibt monoton, auch wenn die Geräteuhr zurückspringt.
// Ordnung nur als Hilfsmittel; Konflikte werden nicht allein nach Uhrzeit entschieden (SEEDLY-SYNC).
export interface HlcState {
  wallMs: number;
  counter: number;
}

/** Nächster lokaler Zeitstempel. */
export function nextHlc(previous: HlcState | null, nowMs: number): HlcState {
  if (!previous || nowMs > previous.wallMs) return { wallMs: nowMs, counter: 0 };
  return { wallMs: previous.wallMs, counter: previous.counter + 1 };
}

/** Übernahme eines entfernten Zeitstempels beim Empfang (für Schritt 5). */
export function receiveHlc(local: HlcState | null, remote: HlcState, nowMs: number): HlcState {
  const localWall = local?.wallMs ?? 0;
  const wallMs = Math.max(localWall, remote.wallMs, nowMs);
  if (wallMs === localWall && wallMs === remote.wallMs) {
    return { wallMs, counter: Math.max(local?.counter ?? 0, remote.counter) + 1 };
  }
  if (wallMs === localWall) return { wallMs, counter: (local?.counter ?? 0) + 1 };
  if (wallMs === remote.wallMs) return { wallMs, counter: remote.counter + 1 };
  return { wallMs, counter: 0 };
}

/** Lexikographisch sortierbare Textform; deviceId bricht Gleichstände deterministisch. */
export function formatHlc(state: HlcState, deviceId: string): string {
  return `${state.wallMs.toString().padStart(15, '0')}-${state.counter.toString().padStart(6, '0')}-${deviceId}`;
}

export function parseHlc(value: string): HlcState & { deviceId: string } {
  const match = /^(\d{15})-(\d{6})-(.+)$/.exec(value);
  if (!match?.[1] || !match[2] || !match[3]) throw new Error(`Ungültiger HLC-Wert: ${value}`);
  return { wallMs: Number(match[1]), counter: Number(match[2]), deviceId: match[3] };
}
