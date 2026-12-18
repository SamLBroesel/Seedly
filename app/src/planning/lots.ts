import { sowingGermination, type GroupSummary } from '../cultivation/lifecycle';
import type { CultivationGroup } from '../cultivation/model';
import type { LotView } from '../inventory/useInventory';
import { germinationRate } from '../inventory/stock';
import type { LotInfo } from './need';

/** Chargen für die Bedarfsrechnung: Bestand, Keimtest und tatsächliche Keimquote aus Aussaaten. */
export function lotInfosOf(
  lots: Iterable<LotView>,
  groups: readonly CultivationGroup[],
  summaries: ReadonlyMap<string, GroupSummary>,
): LotInfo[] {
  const result: LotInfo[] = [];
  for (const view of lots) {
    result.push({
      id: view.lot.id,
      plantRef: view.lot.plantRef,
      unit: view.lot.unit,
      quantity: view.stock.quantity,
      approximate: view.stock.approximate,
      testPercent: view.germination ? germinationRate(view.germination) : null,
      sowingPercent: sowingGermination(view.lot.id, groups, summaries)?.rate ?? null,
      manufacturerPercent: view.lot.manufacturerGermination ?? null,
      deleted: view.lot.deletedAt !== null,
    });
  }
  return result;
}
