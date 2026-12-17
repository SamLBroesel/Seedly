import { useId } from 'react';
import { useRepositoryQuery } from '../data/useRepositoryQuery';
import { fill } from '../i18n';
import { formatGardenDate } from '../inventory/format';
import { subjectKey, type JournalSubject } from '../journal/model';
import { hrefForJournal, hrefForJournalEntry } from '../router';
import { useDeviceSettings } from '../settings';
import { useT } from '../ui';
import { MeasurementHistory, MeasurementList } from './Measurements';

/** So viele Einträge zeigt der Abschnitt; der Rest steht im Tagebuch. */
export const journalSectionLimit = 3;
const excerptLength = 160;

/**
 * Abschnitt „Tagebuch“ an Gruppe, Einzelpflanze und Charge (0.5 Schritt 1): die neuesten
 * Einträge mit genau diesem Bezug, „Eintrag schreiben“ mit vorbelegtem Bezug und der Weg ins
 * gefilterte Tagebuch (dort auch die Ereignisse).
 */
export function JournalSection(props: { subject: JournalSubject; readOnly: boolean }) {
  const t = useT();
  const [{ locale }] = useDeviceSettings();
  const headingId = useId();
  const { subject } = props;
  const entries = useRepositoryQuery(
    async (repository) => {
      const rows = await repository.db.journalEntries
        .where('subject.id')
        .equals(subject.id)
        .toArray();
      const own = rows
        .filter((entry) => entry.deletedAt === null && entry.subject?.kind === subject.kind)
        .sort(
          (a, b) =>
            b.occurredOn.localeCompare(a.occurredOn) ||
            b.createdAt - a.createdAt ||
            b.id.localeCompare(a.id),
        );
      const latest = own.slice(0, journalSectionLimit);
      const photos = await Promise.all(
        latest.map((entry) =>
          repository.db.attachments
            .where('entryId')
            .equals(entry.id)
            .filter((photo) => photo.deletedAt === null)
            .count(),
        ),
      );
      return {
        own,
        total: own.length,
        latest: latest.map((entry, i) => ({ entry, photos: photos[i] })),
      };
    },
    `journal-section:${subjectKey(subject)}`,
  );
  const key = subjectKey(subject);
  return (
    <section className="card" aria-labelledby={headingId} data-testid="journal-section">
      <h2 id={headingId}>{t('journal.section.heading')}</h2>
      {entries.status === 'ready' &&
        (entries.value.total === 0 ? (
          <p>{t('journal.section.none')}</p>
        ) : (
          <ul className="plain-list">
            {entries.value.latest.map(({ entry, photos }) => {
              const date = formatGardenDate(entry.occurredOn, locale);
              const text = entry.text ?? '';
              return (
                <li key={entry.id} className="journal-item" data-testid="journal-section-entry">
                  <a
                    href={hrefForJournalEntry(entry.id)}
                    aria-label={fill(t('journal.entry.openNamed'), { date })}
                  >
                    {date}
                  </a>
                  {text && (
                    <span>
                      {' '}
                      {text.length > excerptLength ? `${text.slice(0, excerptLength)} …` : text}
                    </span>
                  )}
                  {(photos ?? 0) > 0 && (
                    <span className="muted">
                      {' · '}
                      {fill(t('journal.entry.photos'), { count: photos ?? 0 })}
                    </span>
                  )}
                  <MeasurementList measurements={entry.measurements ?? []} />
                </li>
              );
            })}
          </ul>
        ))}
      {entries.status === 'ready' && <MeasurementHistory entries={entries.value.own} />}
      <div className="actions">
        {!props.readOnly && <a href={hrefForJournal(key, { write: true })}>{t('journal.write')}</a>}
        <a href={hrefForJournal(key)}>
          {entries.status === 'ready' && entries.value.total > journalSectionLimit
            ? fill(t('journal.section.allCount'), { count: entries.value.total })
            : t('journal.section.all')}
        </a>
      </div>
    </section>
  );
}
