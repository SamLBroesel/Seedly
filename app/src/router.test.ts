import { describe, expect, it } from 'vitest';
import {
  hrefFor,
  hrefForIndividual,
  hrefForInventoryAt,
  hrefForJournal,
  hrefForJournalEntry,
  hrefForLabels,
  hrefForLot,
  hrefForPlant,
  parseHash,
} from './router';

describe('parseHash', () => {
  it('leerer Hash ist die Startseite', () => {
    expect(parseHash('')).toEqual({ name: 'home' });
    expect(parseHash('#')).toEqual({ name: 'home' });
    expect(parseHash('#/')).toEqual({ name: 'home' });
  });

  it('erkennt Diagnose auch mit Schrägstrich am Ende und Query', () => {
    expect(parseHash('#/diagnose')).toEqual({ name: 'diagnostics' });
    expect(parseHash('#/diagnose/')).toEqual({ name: 'diagnostics' });
    expect(parseHash('#/diagnose?x=1')).toEqual({ name: 'diagnostics' });
  });

  it('unbekannte Pfade ergeben not-found (z. B. alte Prototyp-Adressen)', () => {
    expect(parseHash('#/vorrat')).toEqual({ name: 'not-found', path: '/vorrat' });
  });
});

describe('hrefFor', () => {
  it('erzeugt Hash-Links, die parseHash zurückübersetzt', () => {
    expect(parseHash(hrefFor('diagnostics'))).toEqual({ name: 'diagnostics' });
    expect(parseHash(hrefFor('home'))).toEqual({ name: 'home' });
    expect(parseHash(hrefFor('settings'))).toEqual({ name: 'settings' });
    expect(parseHash(hrefFor('workspaces'))).toEqual({ name: 'workspaces' });
  });
});

describe('Pflanzen', () => {
  it('Liste und Detail mit System- und eigenem Verweis', () => {
    expect(parseHash('#/pflanzen')).toEqual({ name: 'plants' });
    expect(parseHash(hrefForPlant('system:sweet-pepper'))).toEqual({
      name: 'plant',
      ref: 'system:sweet-pepper',
    });
    const id = '019b0000-0000-7000-8000-000000000001';
    expect(parseHash(hrefForPlant(id))).toEqual({ name: 'plant', ref: id });
  });

  it('ungültige Verweise ergeben not-found', () => {
    expect(parseHash('#/pflanzen/<script>').name).toBe('not-found');
    expect(parseHash('#/pflanzen/%E0%A4%A').name).toBe('not-found');
  });
});

describe('Bestand', () => {
  it('Liste, Lagerorte und Charge', () => {
    expect(parseHash(hrefFor('inventory'))).toEqual({ name: 'inventory' });
    expect(parseHash('#/bestand/lagerorte/')).toEqual({ name: 'locations' });
    const id = '019b0000-0000-7000-8000-000000000001';
    expect(parseHash(hrefForLot(id))).toEqual({ name: 'lot', id });
    expect(parseHash('#/bestand/charge/abc').name).toBe('not-found');
    expect(parseHash(hrefForIndividual(id))).toEqual({ name: 'individual', id });
    expect(parseHash('#/garten/pflanze/abc').name).toBe('not-found');
    expect(parseHash(`#/q/${id}`)).toEqual({ name: 'qr', id });
    expect(parseHash(`#/q/${id.toUpperCase()}`)).toEqual({ name: 'qr', id });
    expect(parseHash('#/q/abc').name).toBe('not-found');
    expect(parseHash(hrefForLabels([id, id]))).toEqual({ name: 'labels' });
    expect(hrefForLabels([id])).toBe(`#/etiketten?ids=${id}`);
    expect(hrefForInventoryAt(id)).toBe(`#/bestand?ort=${id}`);
  });

  it('Tagebuch und Eintrag (0.5)', () => {
    const id = '019b0000-0000-7000-8000-000000000001';
    expect(parseHash(hrefFor('journal'))).toEqual({ name: 'journal' });
    expect(hrefForJournal(`group:${id}`, { write: true })).toBe(
      `#/garten/tagebuch?bezug=group%3A${id}&neu=1`,
    );
    expect(parseHash(hrefForJournal(`group:${id}`))).toEqual({ name: 'journal' });
    expect(parseHash(hrefForJournalEntry(id))).toEqual({ name: 'journalEntry', id });
    expect(parseHash('#/garten/tagebuch/abc').name).toBe('not-found');
  });
});
