import type { MessageKey } from '../i18n';
import { hrefFor, type PageName } from '../router';
import { useT } from '../ui';

// Bereich „Bestand“ (0.3, Entscheidung C1): Pflanzen und Bestand zusammen, Reiter oben.
const tabs: { target: PageName; label: MessageKey }[] = [
  { target: 'plants', label: 'tabs.plants' },
  { target: 'inventory', label: 'tabs.lots' },
  { target: 'locations', label: 'tabs.locations' },
  { target: 'shopping', label: 'tabs.shopping' },
];

export function InventoryTabs({ current }: { current: PageName }) {
  const t = useT();
  return (
    <nav className="tabs" aria-label={t('tabs.label')}>
      <ul>
        {tabs.map((tab) => (
          <li key={tab.target}>
            <a
              href={hrefFor(tab.target)}
              aria-current={tab.target === current ? 'page' : undefined}
            >
              {t(tab.label)}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
