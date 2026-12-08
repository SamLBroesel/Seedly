import { useId, useMemo, useState } from 'react';
import { fill } from '../i18n';
import { formatStock } from '../inventory/format';
import { globalSearch } from '../inventory/search';
import { useInventory } from '../inventory/useInventory';
import { hrefFor, hrefForLot, hrefForPlant } from '../router';
import { useDeviceSettings } from '../settings';
import { Heading, useT } from '../ui';

const limit = 20;

/** Globale Suche (B7): Pflanzen, Chargen, Lagerorte – offline, ohne Server. */
export function SearchPage() {
  const t = useT();
  const [{ locale }] = useDeviceSettings();
  const state = useInventory();
  const [query, setQuery] = useState('');
  const inputId = useId();
  const results = useMemo(
    () => (state.status === 'ready' ? globalSearch(state, query) : null),
    [state, query],
  );
  const total = results
    ? results.plants.length + results.lots.length + results.locations.length
    : 0;

  return (
    <>
      <section className="card">
        <Heading>{t('search.heading')}</Heading>
        <div className="form-field" role="search">
          <label htmlFor={inputId}>{t('search.label')}</label>
          <input
            id={inputId}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            autoComplete="off"
            data-testid="global-search"
          />
        </div>
        <p className="muted">{t('search.hint')}</p>
      </section>
      {state.status === 'loading' && (
        <section className="card">
          <p role="status">{t('inventory.loading')}</p>
        </section>
      )}
      {state.status === 'error' && (
        <section className="card">
          <p role="alert">{t('inventory.loadFailed')}</p>
        </section>
      )}
      {results && query.trim() !== '' && (
        <>
          <p role="status" className="visually-hidden">
            {fill(t('search.count'), { count: total })}
          </p>
          {total === 0 && (
            <section className="card">
              <p>{t('search.none')}</p>
            </section>
          )}
          {results.lots.length > 0 && (
            <section className="card" aria-labelledby="search-lots">
              <h2 id="search-lots">{fill(t('search.lots'), { count: results.lots.length })}</h2>
              <ul className="plain-list" data-testid="search-lots">
                {results.lots.slice(0, limit).map((entry) => (
                  <li key={entry.lot.id} className="row">
                    <span>
                      <a href={hrefForLot(entry.lot.id)}>{entry.name}</a>
                      {entry.location && (
                        <span className="muted"> {entry.location.path.join(' / ')}</span>
                      )}
                    </span>
                    <span>{formatStock(entry.stock, locale)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {results.plants.length > 0 && (
            <section className="card" aria-labelledby="search-plants">
              <h2 id="search-plants">
                {fill(t('search.plants'), { count: results.plants.length })}
              </h2>
              <ul className="plain-list" data-testid="search-plants">
                {results.plants.slice(0, limit).map((plant) => (
                  <li key={plant.ref} className="row">
                    <a href={hrefForPlant(plant.ref)}>{plant.values.name}</a>
                    {plant.values.botanicalName && (
                      <span className="muted plant-botanical">{plant.values.botanicalName}</span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {results.locations.length > 0 && (
            <section className="card" aria-labelledby="search-locations">
              <h2 id="search-locations">
                {fill(t('search.locations'), { count: results.locations.length })}
              </h2>
              <ul className="plain-list" data-testid="search-locations">
                {results.locations.slice(0, limit).map((node) => (
                  <li key={node.location.id} className="row">
                    <a href={hrefFor('locations')}>{node.path.join(' / ')}</a>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {[results.lots, results.plants, results.locations].some(
            (list) => list.length > limit,
          ) && (
            <section className="card">
              <p className="muted">{fill(t('search.limited'), { limit })}</p>
            </section>
          )}
        </>
      )}
    </>
  );
}
