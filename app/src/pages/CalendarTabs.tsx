import type { MessageKey } from '../i18n';
import { hrefFor, type PageName } from '../router';
import { useT } from '../ui';

// Bereich „Kalender“ (0.4): Kalender und Regeln als Reiter (wie Garten und Bestand).
const tabs: { target: PageName; label: MessageKey }[] = [
  { target: 'calendar', label: 'calendarTabs.calendar' },
  { target: 'rules', label: 'calendarTabs.rules' },
];

export function CalendarTabs({ current }: { current: PageName }) {
  const t = useT();
  return (
    <nav className="tabs" aria-label={t('calendarTabs.label')}>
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
