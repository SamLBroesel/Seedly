import type { MessageKey } from '../i18n';
import { hrefFor, type PageName } from '../router';
import { useT } from '../ui';

// Bereich „Garten“ (0.3): Anbau, Tagebuch (0.5), Planung (0.4), Statistik (0.5), Flächen und
// Etiketten als Reiter (wie „Bestand“, C1).
const tabs: { target: PageName; label: MessageKey }[] = [
  { target: 'garden', label: 'gardenTabs.cultivation' },
  { target: 'journal', label: 'gardenTabs.journal' },
  { target: 'planning', label: 'gardenTabs.planning' },
  { target: 'statistics', label: 'gardenTabs.statistics' },
  { target: 'areas', label: 'gardenTabs.areas' },
  { target: 'labels', label: 'gardenTabs.labels' },
];

export function GardenTabs({ current }: { current: PageName }) {
  const t = useT();
  return (
    <nav className="tabs" aria-label={t('gardenTabs.label')}>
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
