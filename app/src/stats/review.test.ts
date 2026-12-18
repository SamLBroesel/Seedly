import { describe, expect, it } from 'vitest';
import type { HarvestTotals } from '../cultivation/harvest';
import type { JournalEntry } from '../journal/model';
import type { Attachment } from '../photos/model';
import { highlights, reviewNotes, reviewPhotos, shorten, spreadByMonth } from './review';
import type { PlanRow, SeasonStats } from './season';

// 0.5 Schritt 4: Auswahl für den Saisonrückblick (Bestes/Schwächstes, Fotos, Notizen).

const none: HarvestTotals = {
  weight: null,
  piece: null,
  portion: null,
  unmeasured: 0,
  harvests: 0,
};
const weight = (value: number): HarvestTotals => ({
  ...none,
  weight: { value, approximate: false },
  harvests: 1,
});

function statsOf(fields: Partial<SeasonStats>): SeasonStats {
  return {
    season: 2026,
    empty: false,
    groups: 0,
    harvest: none,
    yieldByPlant: [],
    yieldByArea: [],
    germinationByPlant: [],
    germinationByLot: [],
    losses: [],
    lostTotal: 0,
    plan: { rows: [], target: 0, achieved: 0, approximate: false, started: 0, discarded: 0 },
    tasks: { total: 0, done: 0, onTime: 0, skipped: 0, open: 0, overdue: 0 },
    ...fields,
  };
}

const germ = (name: string, sown: number, germinated: number) => ({
  key: name,
  name,
  sown,
  germinated,
  rate: Math.round((germinated / sown) * 100),
  groups: 1,
});

const plan = (
  name: string,
  status: PlanRow['status'],
  target: number,
  achieved: number | null,
) => ({
  entryId: name,
  name,
  status,
  target,
  achieved,
  approximate: false,
});

describe('Bestes und Schwächstes', () => {
  it('ohne Daten: nichts ausgewählt', () => {
    expect(highlights(statsOf({}))).toEqual({
      topYield: [],
      bestGermination: null,
      weakGermination: null,
      mostLosses: null,
      targetsReached: [],
      targetsMissed: [],
      notStarted: [],
    });
  });

  it('größte Erträge nur mit Gewicht, höchstens drei; Keimquoten erst ab 5 gesäten Samen', () => {
    const picks = highlights(
      statsOf({
        yieldByPlant: [
          { key: 'a', name: 'Kürbis', totals: weight(9000) },
          { key: 'b', name: 'Tomate', totals: weight(4000) },
          { key: 'c', name: 'Bohne', totals: weight(800) },
          { key: 'd', name: 'Zucchini', totals: weight(500) },
          {
            key: 'e',
            name: 'Salat',
            totals: { ...none, piece: { value: 12, approximate: false } },
          },
        ],
        germinationByPlant: [germ('Basilikum', 4, 4), germ('Möhre', 50, 20), germ('Tomate', 10, 9)],
      }),
    );
    expect(picks.topYield.map((row) => row.name)).toEqual(['Kürbis', 'Tomate', 'Bohne']);
    expect(picks.bestGermination).toEqual({ name: 'Tomate', rate: 90, sown: 10 });
    expect(picks.weakGermination).toEqual({ name: 'Möhre', rate: 40, sown: 50 });
  });

  it('nur eine vergleichbare Pflanze oder gleiche Quoten: keine „schwächste“', () => {
    expect(
      highlights(statsOf({ germinationByPlant: [germ('Tomate', 10, 9)] })).weakGermination,
    ).toBeNull();
    const same = highlights(
      statsOf({ germinationByPlant: [germ('Tomate', 10, 8), germ('Paprika', 20, 16)] }),
    );
    expect(same.bestGermination?.name).toBe('Paprika');
    expect(same.weakGermination).toBeNull();
  });

  it('Verluste und Planziele: erreicht, verfehlt, nicht begonnen; verworfen zählt nicht', () => {
    const picks = highlights(
      statsOf({
        losses: [
          { key: 'a', name: 'Gurke', lost: 6, events: 2 },
          { key: 'b', name: 'Tomate', lost: 1, events: 1 },
        ],
        plan: {
          rows: [
            plan('Bohne', 'started', 10, 12),
            plan('Gurke', 'started', 6, 2),
            plan('Kohl', 'started', 4, null),
            plan('Salat', 'planned', 20, null),
            plan('Mais', 'discarded', 8, null),
          ],
          target: 0,
          achieved: 0,
          approximate: false,
          started: 3,
          discarded: 1,
        },
      }),
    );
    expect(picks.mostLosses).toEqual({ name: 'Gurke', lost: 6 });
    expect(picks.targetsReached.map((row) => row.name)).toEqual(['Bohne']);
    expect(picks.targetsMissed.map((row) => row.name)).toEqual(['Gurke']);
    expect(picks.notStarted.map((row) => row.name)).toEqual(['Salat']);
  });
});

let counter = 0;
const id = () => `00000000-0000-4000-8000-${String(++counter).padStart(12, '0')}`;

function entry(occurredOn: string, fields: Partial<JournalEntry> = {}): JournalEntry {
  return {
    id: id(),
    workspaceId: 'ws',
    occurredOn,
    text: `Notiz ${occurredOn}`,
    subject: null,
    createdAt: 1,
    updatedAt: 1,
    deletedAt: null,
    ...fields,
  } as JournalEntry;
}

function photo(entryId: string, fields: Partial<Attachment> = {}): Attachment {
  return {
    id: id(),
    workspaceId: 'ws',
    lotId: null,
    entryId,
    name: 'foto.jpg',
    mimeType: 'image/jpeg',
    size: 10,
    sha256: '0'.repeat(64),
    caption: null,
    createdAt: 1,
    updatedAt: 1,
    deletedAt: null,
    ...fields,
  };
}

describe('Fotos und Notizen der Saison', () => {
  it('verteilt reihum über die Monate und sortiert nach Datum', () => {
    const dates = [
      '2026-05-01',
      '2026-05-02',
      '2026-05-03',
      '2026-05-04',
      '2026-07-01',
      '2026-09-09',
    ];
    expect(spreadByMonth(dates, (date) => date, 4)).toEqual([
      '2026-05-01',
      '2026-05-02',
      '2026-07-01',
      '2026-09-09',
    ]);
    expect(spreadByMonth(dates, (date) => date, 10)).toEqual(dates);
    expect(spreadByMonth([], (date: string) => date, 3)).toEqual([]);
  });

  it('Fotos: je Eintrag das erste nicht gelöschte, nur Einträge der Saison, höchstens sechs', () => {
    const entries = [
      entry('2025-08-01'),
      entry('2026-04-01'),
      entry('2026-04-15', { deletedAt: 5 }),
      entry('2026-06-01'),
      entry('2026-06-02'),
      ...Array.from({ length: 8 }, (_, index) =>
        entry(`2026-08-${String(index + 1).padStart(2, '0')}`),
      ),
    ];
    const photosOf = new Map<string, Attachment[]>();
    for (const item of entries) photosOf.set(item.id, [photo(item.id)]);
    const first = entries[3] as JournalEntry;
    const gone = photo(first.id, { deletedAt: 5 });
    const kept = photo(first.id);
    photosOf.set(first.id, [gone, kept]);
    const picked = reviewPhotos(entries, photosOf, 2026);
    expect(picked).toHaveLength(6);
    expect(picked.map((item) => item.entry.occurredOn)).toEqual([
      '2026-04-01',
      '2026-06-01',
      '2026-06-02',
      '2026-08-01',
      '2026-08-02',
      '2026-08-03',
    ]);
    expect(picked[1]?.photo.id).toBe(kept.id);
  });

  it('Notizen: nur mit Text; lange Texte an einer Wortgrenze gekürzt', () => {
    const entries = [entry('2026-03-01'), entry('2026-03-02', { text: null }), entry('2027-01-01')];
    expect(reviewNotes(entries, 2026).map((item) => item.occurredOn)).toEqual(['2026-03-01']);
    const long = `${'Wort '.repeat(80)}Ende`;
    const short = shorten(long);
    expect(short.length).toBeLessThanOrEqual(282);
    expect(short.endsWith('Wort …')).toBe(true);
    expect(shorten('kurz')).toBe('kurz');
  });
});
