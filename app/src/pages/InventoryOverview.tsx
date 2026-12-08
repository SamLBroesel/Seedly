import { fill } from '../i18n';
import { formatAmount, formatGardenDate, formatMovementAmount } from '../inventory/format';
import { sortMovements } from '../inventory/stock';
import { useInventory } from '../inventory/useInventory';
import { hrefFor, hrefForLot } from '../router';
import { useDeviceSettings } from '../settings';
import { useT } from '../ui';
import { shortageHref, shortageName } from './ShoppingPage';

const limit = 5;

/** Übersicht: Nachkaufen, bald ablaufend, zuletzt gebucht (0.2 Schritt 3). */
export function InventoryOverview() {
  const t = useT();
  const [{ locale }] = useDeviceSettings();
  const state = useInventory();
  if (state.status !== 'ready') return null;
  if (state.lots.length === 0 && state.shopping.length === 0) {
    return (
      <section className="card" aria-labelledby="overview-inventory">
        <h2 id="overview-inventory">{t('overview.heading')}</h2>
        <p>
          {t('overview.empty')} <a href={hrefFor('inventory')}>{t('overview.toInventory')}</a>
        </p>
      </section>
    );
  }
  const openItems = state.shopping.filter((item) => item.doneAt === null).length;
  const expiring = state.lots
    .filter((entry) => entry.shelf && entry.shelf.status !== 'ok')
    .sort((a, b) => (a.shelf?.year ?? 0) - (b.shelf?.year ?? 0));
  const recent = sortMovements(
    state.movements.filter((movement) => state.lotById.get(movement.lotId)?.lot.deletedAt === null),
  ).slice(0, limit);

  return (
    <section className="card" aria-labelledby="overview-inventory" data-testid="overview">
      <h2 id="overview-inventory">{t('overview.heading')}</h2>

      <h3>{t('overview.restock')}</h3>
      {state.shortages.length === 0 ? (
        <p>{t('overview.restock.none')}</p>
      ) : (
        <ul className="plain-list" data-testid="overview-restock">
          {state.shortages.slice(0, limit).map((shortage) => (
            <li key={shortage.rule.id} className="row">
              <a href={shortageHref(shortage)}>{shortageName(shortage, state)}</a>
              <span className="muted">
                {fill(t('shopping.below'), {
                  current: formatAmount(shortage.current, shortage.rule.unit, locale),
                  minimum: formatAmount(shortage.rule.minimum ?? 0, shortage.rule.unit, locale),
                })}
              </span>
            </li>
          ))}
        </ul>
      )}
      <p>
        <a href={hrefFor('shopping')}>{fill(t('overview.shoppingLink'), { count: openItems })}</a>
      </p>

      <h3>{t('overview.expiring')}</h3>
      {expiring.length === 0 ? (
        <p>{t('overview.expiring.none')}</p>
      ) : (
        <ul className="plain-list" data-testid="overview-expiring">
          {expiring.slice(0, limit).map((entry) => (
            <li key={entry.lot.id} className="row">
              <a href={hrefForLot(entry.lot.id)}>{entry.name}</a>
              <span className="muted">
                {t(entry.shelf?.status === 'expired' ? 'shelf.expired' : 'shelf.soon')} (
                {entry.shelf?.year})
              </span>
            </li>
          ))}
        </ul>
      )}

      <h3>{t('overview.recent')}</h3>
      {recent.length === 0 ? (
        <p>{t('stock.history.empty')}</p>
      ) : (
        <ul className="plain-list" data-testid="overview-recent">
          {recent.map((movement) => (
            <li key={movement.id} className="row">
              <span>
                <span className="muted">{formatGardenDate(movement.occurredOn, locale)}</span>{' '}
                <a href={hrefForLot(movement.lotId)}>
                  {state.lotById.get(movement.lotId)?.name ?? '?'}
                </a>{' '}
                {t(movement.correctsId ? 'movement.reversal' : `movement.${movement.kind}`)}
              </span>
              <strong>{formatMovementAmount(movement, locale)}</strong>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
