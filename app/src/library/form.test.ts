import { describe, expect, it } from 'vitest';
import { fromDraft, ownChanges, toDraft } from './form';
import { emptyPlantFields, type PlantFieldValues } from './model';

const carrot: PlantFieldValues = {
  ...emptyPlantFields(),
  name: 'Möhre',
  synonyms: ['Karotte', 'Mohrrübe'],
  sowOutdoors: [3, 4, 5],
  germinationTempC: { min: 8, max: 20 },
  sowingDepthCm: 1,
  spacingCm: { row: 25, plant: 3 },
  light: ['sun'],
};

describe('Formular', () => {
  it('Rundlauf Werte → Eingaben → Werte', () => {
    const { values, errors } = fromDraft(toDraft(carrot));
    expect(errors).toEqual({});
    expect(values).toEqual(carrot);
  });

  it('Kommazahlen, Listen, leere Felder', () => {
    const draft = toDraft(emptyPlantFields());
    draft.sowingDepthCm = '0,5';
    draft.synonyms = 'Rübe;  Wurzel ,';
    draft.spacingCm = { row: '', plant: '10' };
    const { values, errors } = fromDraft(draft);
    expect(errors).toEqual({});
    expect(values).toMatchObject({
      sowingDepthCm: 0.5,
      synonyms: ['Rübe', 'Wurzel'],
      spacingCm: { row: null, plant: 10 },
      name: null,
    });
  });

  it('Fehler je Feld: halber Bereich, ungültige Zahl, min > max', () => {
    const draft = toDraft(emptyPlantFields());
    draft.germinationTempC = { min: '8', max: '' };
    draft.sowingDepthCm = 'tief';
    draft.germinationDays = { min: '20', max: '10' };
    draft.seedViabilityYears = '2.5';
    expect(fromDraft(draft).errors).toEqual({
      germinationTempC: 'incomplete',
      sowingDepthCm: 'invalid',
      germinationDays: 'invalid',
      seedViabilityYears: 'invalid',
    });
  });

  it('eigene Angaben: gleich dem Bibliothekswert = keine Überschreibung', () => {
    const edited = { ...carrot, sowingDepthCm: 2, light: ['sun' as const] };
    // Bisher war sowingDepthCm überschrieben (3), light überschrieben (partial).
    const changes = ownChanges(edited, carrot, { sowingDepthCm: 3, light: ['partial'] });
    expect(changes).toEqual({ sowingDepthCm: 2, light: null });
  });

  it('eigene Art ohne Basis: alle geänderten Felder; Sorte behält ihren Namen', () => {
    expect(ownChanges({ ...carrot, note: 'neu' }, null, carrot)).toEqual({ note: 'neu' });
    const variety = { ...carrot, name: 'Möhre' };
    expect(ownChanges(variety, carrot, { name: 'Möhre' }, ['name'])).toEqual({});
  });
});
