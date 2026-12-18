import { describe, expect, it } from 'vitest';
import { firstOfGroups } from './ShowAll';

describe('gekürzte Listen (E9)', () => {
  it('nimmt die ersten Einträge über Gruppen hinweg und lässt leere Reste weg', () => {
    const days = new Map([
      ['01', [1, 2]],
      ['02', [3, 4, 5]],
      ['03', [6]],
    ]);
    expect(firstOfGroups(days, 4)).toEqual([
      ['01', [1, 2]],
      ['02', [3, 4]],
    ]);
    expect(firstOfGroups(days, 6)).toEqual([...days]);
    expect(firstOfGroups(days, 0)).toEqual([]);
  });
});
