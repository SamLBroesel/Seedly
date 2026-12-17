import { useId, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { useCultivation } from '../cultivation/useCultivation';
import { eventIcons } from '../cultivation/model';
import { getRepository } from '../data/instance';
import { useRepositoryQuery } from '../data/useRepositoryQuery';
import { fill } from '../i18n';
import { gardenDate } from '../inventory/actions';
import { formatGardenDate } from '../inventory/format';
import { createJournalEntry, deleteJournalEntry, updateJournalEntry } from '../journal/actions';
import {
  maxJournalText,
  parseSubjectKey,
  subjectKey,
  type JournalEntry,
  type JournalSubject,
} from '../journal/model';
import { buildTimeline, type TimelineItem } from '../journal/timeline';
import { addPhoto } from '../photos/actions';
import type { Attachment } from '../photos/model';
import { jpegName, resizePhoto, type ResizedPhoto } from '../photos/resize';
import {
  hashParams,
  hrefFor,
  hrefForGroup,
  hrefForIndividual,
  hrefForJournalEntry,
  hrefForLot,
} from '../router';
import { useDeviceSettings } from '../settings';
import { Heading, useT, type Translate } from '../ui';
import { GardenTabs } from './GardenTabs';
import { eventDetails } from './GroupPage';
import { plantLabel } from './IndividualPlants';
import { PhotoPreview, PhotoSection } from './PhotoSection';
import {
  MeasurementFields,
  MeasurementHistory,
  MeasurementList,
  emptyDraft,
  fromDrafts,
  toDrafts,
  type MeasurementDraft,
} from './Measurements';
import { useAction } from './useAction';

// Tagebuch (0.5 Schritt 1, E1): eigene Einträge mit Text und Fotos und die Ereignisse des Anbaus
// als eine Zeitleiste, filterbar nach Bezug und Zeitraum. Ein Eintrag hat eine eigene Seite zum
// Bearbeiten, für weitere Fotos und zum Löschen.

type Ready = Extract<ReturnType<typeof useCultivation>, { status: 'ready' }>;

/** Zeitleiste abschnittsweise (R5): so viele auf einmal, dann „Weitere anzeigen“. */
export const journalPageSize = 50;

export interface JournalData {
  entries: JournalEntry[];
  /** Fotos je Eintrag (ohne gelöschte), nach Aufnahme. */
  photosOf: ReadonlyMap<string, Attachment[]>;
}

/** Einträge und ihre Fotos des Arbeitsbereichs, live (auch aus dem Abgleich). */
export function useJournal(workspaceId: string | null) {
  return useRepositoryQuery(
    async (repository): Promise<JournalData | null> => {
      if (!workspaceId) return null;
      const db = repository.db;
      const [entries, photos] = await Promise.all([
        db.journalEntries.where('workspaceId').equals(workspaceId).toArray(),
        db.attachments
          .where('workspaceId')
          .equals(workspaceId)
          .filter((photo) => !!photo.entryId && photo.deletedAt === null)
          .toArray(),
      ]);
      const photosOf = new Map<string, Attachment[]>();
      for (const photo of photos.sort((a, b) => a.createdAt - b.createdAt)) {
        const id = photo.entryId as string;
        photosOf.set(id, [...(photosOf.get(id) ?? []), photo]);
      }
      return { entries, photosOf };
    },
    `journal:${workspaceId ?? 'none'}`,
  );
}

export interface SubjectInfo {
  label: string;
  href: string | null;
  deleted: boolean;
}

/** Anzeige eines Bezugs; gelöschte Bezüge bleiben sichtbar (Eintrag bleibt, Bezug entfällt). */
export function describeSubject(state: Ready, subject: JournalSubject, t: Translate): SubjectInfo {
  switch (subject.kind) {
    case 'area': {
      const area = state.areas.get(subject.id);
      if (!area) break;
      const node = state.tree.byId.get(subject.id);
      return {
        label: node ? node.path.join(' / ') : area.name,
        href: null,
        deleted: area.deletedAt !== null,
      };
    }
    case 'group': {
      const group = state.groupById.get(subject.id);
      if (!group) break;
      return {
        label: group.name,
        href: hrefForGroup(subject.id),
        deleted: group.group.deletedAt !== null,
      };
    }
    case 'plant': {
      const plant = state.plantById.get(subject.id);
      if (!plant) break;
      const group = state.groupById.get(plant.plant.groupId);
      return {
        label: `${group?.name ?? '?'} · ${plantLabel(t, plant.plant)}`,
        href: hrefForIndividual(subject.id),
        deleted: plant.plant.deletedAt !== null,
      };
    }
    case 'lot': {
      const lot = state.inventory.lotById.get(subject.id);
      if (!lot) break;
      return { label: lot.name, href: hrefForLot(subject.id), deleted: lot.lot.deletedAt !== null };
    }
  }
  return { label: t('journal.subject.unknown'), href: null, deleted: true };
}

function SubjectLink({ state, subject }: { state: Ready; subject: JournalSubject | null }) {
  const t = useT();
  if (!subject) return <span className="muted">{t('journal.subject.none')}</span>;
  const info = describeSubject(state, subject, t);
  if (info.deleted) {
    return (
      <span className="muted" data-testid="journal-subject">
        {fill(t('journal.subject.deleted'), { name: info.label })}
      </span>
    );
  }
  return info.href ? (
    <a href={info.href} data-testid="journal-subject">
      {info.label}
    </a>
  ) : (
    <span data-testid="journal-subject">{info.label}</span>
  );
}

/** Auswahl des Bezugs: Flächen, Gruppen, Einzelpflanzen, Chargen (nur nicht gelöschte). */
function SubjectSelect(props: {
  state: Ready;
  value: string;
  onChange: (value: string) => void;
  label: string;
  emptyLabel: string;
  /** Bisheriger Bezug, auch wenn er inzwischen gelöscht ist. */
  keep?: JournalSubject | null;
  testId: string;
}) {
  const t = useT();
  const id = useId();
  const { state } = props;
  const plants = state.groups.flatMap((group) =>
    group.plants.map((plant) => ({
      id: plant.plant.id,
      label: `${group.name} · ${plantLabel(t, plant.plant)}`,
    })),
  );
  const kept = props.keep ? describeSubject(state, props.keep, t) : null;
  return (
    <div className="form-field">
      <label htmlFor={id}>{props.label}</label>
      <select
        id={id}
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
        data-testid={props.testId}
      >
        <option value="">{props.emptyLabel}</option>
        {props.keep && kept?.deleted && (
          <option value={subjectKey(props.keep)}>
            {fill(t('journal.subject.deleted'), { name: kept.label })}
          </option>
        )}
        {state.tree.flat.length > 0 && (
          <optgroup label={t('journal.subject.areas')}>
            {state.tree.flat.map((node) => (
              <option key={node.item.id} value={`area:${node.item.id}`}>
                {node.path.join(' / ')}
              </option>
            ))}
          </optgroup>
        )}
        {state.groups.length > 0 && (
          <optgroup label={t('journal.subject.groups')}>
            {state.groups.map((group) => (
              <option key={group.group.id} value={`group:${group.group.id}`}>
                {group.name}
              </option>
            ))}
          </optgroup>
        )}
        {plants.length > 0 && (
          <optgroup label={t('journal.subject.plants')}>
            {plants.map((plant) => (
              <option key={plant.id} value={`plant:${plant.id}`}>
                {plant.label}
              </option>
            ))}
          </optgroup>
        )}
        {state.inventory.lots.length > 0 && (
          <optgroup label={t('journal.subject.lots')}>
            {state.inventory.lots.map((lot) => (
              <option key={lot.lot.id} value={`lot:${lot.lot.id}`}>
                {lot.name}
              </option>
            ))}
          </optgroup>
        )}
      </select>
    </div>
  );
}

function StateMessages({ status }: { status: 'loading' | 'error' }) {
  const t = useT();
  return (
    <section className="card">
      {status === 'loading' ? (
        <p role="status">{t('garden.loading')}</p>
      ) : (
        <p role="alert">{t('garden.loadFailed')}</p>
      )}
    </section>
  );
}

export function JournalPage() {
  const t = useT();
  const state = useCultivation();
  const journal = useJournal(state.status === 'ready' ? state.workspaceId : null);
  const [params] = useState(() => hashParams());
  const preset = parseSubjectKey(params.get('bezug'));
  return (
    <>
      <GardenTabs current="journal" />
      <section className="card">
        <Heading>{t('journal.heading')}</Heading>
        <p className="muted">{t('journal.intro')}</p>
      </section>
      {(state.status === 'loading' || journal.status === 'loading') &&
        state.status !== 'error' &&
        journal.status !== 'error' && <StateMessages status="loading" />}
      {(state.status === 'error' || journal.status === 'error') && <StateMessages status="error" />}
      {state.status === 'ready' && journal.status === 'ready' && journal.value && (
        <>
          <NewEntry
            state={state}
            preset={preset}
            open={params.get('neu') === '1'}
            measure={params.get('messwert') === '1'}
          />
          <Timeline state={state} journal={journal.value} preset={preset} />
        </>
      )}
    </>
  );
}

function NewEntry(props: {
  state: Ready;
  preset: JournalSubject | null;
  open: boolean;
  /** Schnellaktion „Messwert“: gleich mit einer Zeile für einen Messwert. */
  measure: boolean;
}) {
  const t = useT();
  const { state } = props;
  const ids = { date: useId(), text: useId(), camera: useId(), file: useId() };
  const [open, setOpen] = useState(props.open);
  const [date, setDate] = useState(gardenDate());
  const [subject, setSubject] = useState(props.preset ? subjectKey(props.preset) : '');
  const [text, setText] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [drafts, setDrafts] = useState<MeasurementDraft[]>(() =>
    props.measure ? [emptyDraft()] : [],
  );
  const { busy, run, view, fail } = useAction();

  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const picked = [...(input.files ?? [])];
    setFiles((current) => [...current, ...picked]);
    input.value = '';
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!date) return fail('journal.error.date');
    const checked = fromDrafts(drafts);
    if (!checked.ok) return fail(`measure.error.${checked.error}`);
    const { measurements } = checked;
    if (!text.trim() && files.length === 0 && measurements.length === 0) {
      return fail('journal.error.empty');
    }
    const ok = await run(async () => {
      // Erst alle Fotos verkleinern: Kann der Browser eines nicht lesen, entsteht kein Eintrag.
      const photos: { name: string; photo: ResizedPhoto }[] = [];
      for (const file of files) {
        photos.push({ name: jpegName(file.name), photo: await resizePhoto(file) });
      }
      const repository = getRepository();
      const entry = await createJournalEntry(
        repository,
        state.workspaceId,
        { occurredOn: date, text, subject: parseSubjectKey(subject), measurements },
        { withPhotos: photos.length > 0 },
      );
      for (const { name, photo } of photos) {
        await addPhoto(
          repository,
          state.workspaceId,
          { kind: 'entry', id: entry.id },
          {
            name,
            mimeType: photo.mimeType,
            data: photo.data,
          },
        );
      }
      return photos.length > 0
        ? fill(t('journal.createdPhotos'), { count: photos.length })
        : t('journal.created');
    });
    if (ok) {
      setText('');
      setFiles([]);
      setDrafts([]);
    }
  };

  return (
    <section className="card" aria-labelledby="journal-new">
      <h2 id="journal-new">{t('journal.form.heading')}</h2>
      {!open ? (
        <button
          type="button"
          className="primary"
          onClick={() => setOpen(true)}
          data-testid="journal-write"
        >
          {t('journal.write')}
        </button>
      ) : (
        <form className="stack" onSubmit={(event) => void save(event)} data-testid="journal-form">
          <div className="inline-form">
            <div className="form-field">
              <label htmlFor={ids.date}>{t('journal.field.date')}</label>
              <input
                id={ids.date}
                type="date"
                value={date}
                onChange={(event) => setDate(event.target.value)}
                required
              />
            </div>
            <SubjectSelect
              state={state}
              value={subject}
              onChange={setSubject}
              label={t('journal.field.subject')}
              emptyLabel={t('journal.subject.none')}
              testId="journal-subject-select"
            />
          </div>
          <div className="form-field">
            <label htmlFor={ids.text}>{t('journal.field.text')}</label>
            <textarea
              id={ids.text}
              value={text}
              onChange={(event) => setText(event.target.value)}
              maxLength={maxJournalText}
              rows={4}
              data-testid="journal-text"
            />
          </div>
          <MeasurementFields drafts={drafts} onChange={setDrafts} />
          <div className="actions">
            <label className="file-button" htmlFor={ids.camera}>
              {t('photos.take')}
            </label>
            <input
              id={ids.camera}
              className="visually-hidden"
              type="file"
              accept="image/*"
              capture="environment"
              disabled={busy}
              onChange={pick}
            />
            <label className="file-button" htmlFor={ids.file}>
              {t('journal.photos.choose')}
            </label>
            <input
              id={ids.file}
              className="visually-hidden"
              type="file"
              accept="image/*"
              multiple
              disabled={busy}
              onChange={pick}
              data-testid="journal-photo-file"
            />
          </div>
          {files.length > 0 && (
            <ul className="plain-list" data-testid="journal-picked">
              {files.map((file, index) => (
                <li key={`${file.name}-${index}`} className="row">
                  <span>{file.name}</span>
                  <button
                    type="button"
                    aria-label={fill(t('journal.photos.removeNamed'), { name: file.name })}
                    onClick={() => setFiles((current) => current.filter((_, i) => i !== index))}
                  >
                    {t('journal.photos.remove')}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {busy && files.length > 0 && <p role="status">{t('photos.processing')}</p>}
          <div className="actions">
            <button type="submit" className="primary" disabled={busy}>
              {t('journal.save')}
            </button>
          </div>
        </form>
      )}
      {view('journal-new')}
    </section>
  );
}

function Timeline(props: { state: Ready; journal: JournalData; preset: JournalSubject | null }) {
  const t = useT();
  const { state, journal } = props;
  const [{ locale }] = useDeviceSettings();
  const ids = { from: useId(), to: useId() };
  const [filter, setFilter] = useState({
    subject: props.preset ? subjectKey(props.preset) : '',
    from: '',
    to: '',
  });
  const { subject, from, to } = filter;
  const [shown, setShown] = useState(journalPageSize);
  // Neuer Filter: wieder mit dem ersten Abschnitt beginnen.
  const change = (changes: Partial<typeof filter>) => {
    setFilter((current) => ({ ...current, ...changes }));
    setShown(journalPageSize);
  };

  const items = useMemo(() => {
    const groups = [...state.groupById.values()];
    return buildTimeline(
      {
        entries: journal.entries,
        events: groups.flatMap((group) => group.events),
        groups: groups.map((group) => group.group),
        plants: [...state.plantById.values()].map((plant) => plant.plant),
        areaWithChildren: (id) => state.tree.subtree(id),
      },
      { subject: parseSubjectKey(subject), from: from || null, to: to || null },
    );
  }, [state, journal, subject, from, to]);
  // Messwerte im Verlauf: Einträge mit genau dem gewählten Bezug (ohne Zeitraum).
  const measured = useMemo(() => {
    const chosen = parseSubjectKey(subject);
    return chosen
      ? journal.entries.filter(
          (entry) => entry.subject?.kind === chosen.kind && entry.subject.id === chosen.id,
        )
      : [];
  }, [journal, subject]);
  const visible = items.slice(0, shown);
  const rest = Math.min(journalPageSize, items.length - shown);
  const filtered = subject !== '' || from !== '' || to !== '';

  return (
    <>
      <section className="card" aria-labelledby="journal-filter">
        <h2 id="journal-filter">{t('journal.filter.heading')}</h2>
        <div className="inline-form">
          <SubjectSelect
            state={state}
            value={subject}
            onChange={(value) => change({ subject: value })}
            label={t('journal.filter.subject')}
            emptyLabel={t('journal.filter.all')}
            keep={props.preset}
            testId="journal-filter-subject"
          />
          <div className="form-field">
            <label htmlFor={ids.from}>{t('journal.filter.from')}</label>
            <input
              id={ids.from}
              type="date"
              value={from}
              onChange={(event) => change({ from: event.target.value })}
              data-testid="journal-filter-from"
            />
          </div>
          <div className="form-field">
            <label htmlFor={ids.to}>{t('journal.filter.to')}</label>
            <input
              id={ids.to}
              type="date"
              value={to}
              onChange={(event) => change({ to: event.target.value })}
              data-testid="journal-filter-to"
            />
          </div>
        </div>
        {filtered && (
          <button type="button" onClick={() => change({ subject: '', from: '', to: '' })}>
            {t('journal.filter.reset')}
          </button>
        )}
        <MeasurementHistory entries={measured} />
      </section>
      <section className="card" aria-labelledby="journal-timeline">
        <h2 id="journal-timeline">{t('journal.timeline.heading')}</h2>
        <p className="muted" role="status" data-testid="journal-count">
          {fill(t('journal.timeline.count'), { count: items.length })}
        </p>
        {items.length === 0 ? (
          <p>{t('journal.timeline.empty')}</p>
        ) : (
          <ol className="plain-list" data-testid="journal-items">
            {visible.map((item) => (
              <TimelineRow
                key={item.type === 'entry' ? item.entry.id : item.event.id}
                item={item}
                state={state}
                photos={item.type === 'entry' ? (journal.photosOf.get(item.entry.id) ?? []) : []}
                locale={locale}
              />
            ))}
          </ol>
        )}
        {rest > 0 && (
          <button
            type="button"
            onClick={() => setShown((current) => current + journalPageSize)}
            data-testid="journal-more"
          >
            {fill(t('journal.timeline.more'), { count: rest })}
          </button>
        )}
      </section>
    </>
  );
}

function TimelineRow(props: {
  item: TimelineItem;
  state: Ready;
  photos: Attachment[];
  locale: 'de' | 'en';
}) {
  const t = useT();
  const { item, state, locale } = props;
  const date = formatGardenDate(item.date, locale);
  if (item.type === 'entry') {
    const { entry } = item;
    return (
      <li className="journal-item" data-testid="journal-entry">
        <span className="row">
          <span>
            <span className="muted">{date}</span> <strong>{t('journal.entry.badge')}</strong>
            {' · '}
            <SubjectLink state={state} subject={entry.subject} />
          </span>
          <a
            href={hrefForJournalEntry(entry.id)}
            aria-label={fill(t('journal.entry.openNamed'), { date })}
          >
            {t('journal.entry.open')}
          </a>
        </span>
        {entry.text && <p className="journal-text">{entry.text}</p>}
        <MeasurementList measurements={entry.measurements ?? []} />
        {props.photos.length > 0 && (
          <ul className="photo-strip" aria-label={t('photos.heading')}>
            {props.photos.map((photo) => (
              <li key={photo.id}>
                <PhotoPreview attachment={photo} />
              </li>
            ))}
          </ul>
        )}
      </li>
    );
  }
  const { event } = item;
  const icon = eventIcons[event.kind];
  const group = state.groupById.get(event.groupId);
  const details = eventDetails(event, state, t, locale);
  return (
    <li className="journal-item" data-testid="journal-event">
      <span>
        {icon && (
          <img
            className="event-icon"
            src={`branding/icons/${icon}.svg`}
            alt=""
            width="24"
            height="24"
          />
        )}
        <span className="muted">{date}</span> <strong>{t(`event.${event.kind}`)}</strong>
        {group && (
          <>
            {' · '}
            <a href={hrefForGroup(group.group.id)}>{group.name}</a>
          </>
        )}
        {details.map((detail) => (
          <span key={detail}> · {detail}</span>
        ))}
        {event.note && <span className="muted"> – {event.note}</span>}
      </span>
    </li>
  );
}

// ---------- Einzelner Eintrag ----------

export function JournalEntryPage({ entryId }: { entryId: string }) {
  const t = useT();
  const state = useCultivation();
  const journal = useJournal(state.status === 'ready' ? state.workspaceId : null);
  const entry =
    journal.status === 'ready' ? journal.value?.entries.find((row) => row.id === entryId) : null;
  return (
    <>
      <GardenTabs current="journal" />
      <p>
        <a href={hrefFor('journal')}>{t('journal.back')}</a>
      </p>
      {(state.status === 'error' || journal.status === 'error') && <StateMessages status="error" />}
      {state.status === 'ready' && journal.status === 'ready' && !entry && (
        <section className="card">
          <Heading>{t('journal.entry.notFound')}</Heading>
        </section>
      )}
      {(state.status === 'loading' || journal.status === 'loading') &&
        state.status !== 'error' &&
        journal.status !== 'error' && <StateMessages status="loading" />}
      {state.status === 'ready' && entry && <EntryDetail state={state} entry={entry} />}
    </>
  );
}

function EntryDetail({ state, entry }: { state: Ready; entry: JournalEntry }) {
  const t = useT();
  const [{ locale }] = useDeviceSettings();
  const deleted = entry.deletedAt !== null;
  const date = formatGardenDate(entry.occurredOn, locale);
  return (
    <>
      <section className="card">
        <Heading>{fill(t('journal.entry.heading'), { date })}</Heading>
        {deleted && <p className="badge badge--warning">{t('journal.entry.deleted')}</p>}
        <p>
          {t('journal.field.subject')}: <SubjectLink state={state} subject={entry.subject} />
        </p>
        {entry.text && (
          <p className="journal-text" data-testid="journal-entry-text">
            {entry.text}
          </p>
        )}
        <MeasurementList measurements={entry.measurements ?? []} />
      </section>
      <PhotoSection
        workspaceId={state.workspaceId}
        owner={{ kind: 'entry', id: entry.id }}
        readOnly={deleted}
      />
      {!deleted && <EditEntry state={state} entry={entry} date={date} />}
    </>
  );
}

function EditEntry({ state, entry, date }: { state: Ready; entry: JournalEntry; date: string }) {
  const t = useT();
  const ids = { date: useId(), text: useId() };
  const [mode, setMode] = useState<'view' | 'edit' | 'delete'>('view');
  const [occurredOn, setOccurredOn] = useState(entry.occurredOn);
  const [subject, setSubject] = useState(entry.subject ? subjectKey(entry.subject) : '');
  const [text, setText] = useState(entry.text ?? '');
  const [drafts, setDrafts] = useState<MeasurementDraft[]>(() => toDrafts(entry.measurements));
  const { busy, run, view, fail } = useAction();
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!occurredOn) return fail('journal.error.date');
    const checked = fromDrafts(drafts);
    if (!checked.ok) return fail(`measure.error.${checked.error}`);
    const ok = await run(async () => {
      await updateJournalEntry(getRepository(), state.workspaceId, entry.id, {
        occurredOn,
        text,
        subject: parseSubjectKey(subject),
        measurements: checked.measurements,
      });
      return t('journal.saved');
    });
    if (ok) setMode('view');
  };
  return (
    <section className="card" aria-labelledby="journal-edit">
      <h2 id="journal-edit">{t('journal.edit.heading')}</h2>
      {mode === 'view' && (
        <div className="actions">
          <button
            type="button"
            onClick={() => {
              // Mit dem aktuellen Stand beginnen (auch nach Änderungen aus dem Abgleich).
              setOccurredOn(entry.occurredOn);
              setSubject(entry.subject ? subjectKey(entry.subject) : '');
              setText(entry.text ?? '');
              setDrafts(toDrafts(entry.measurements));
              setMode('edit');
            }}
          >
            {t('journal.edit')}
          </button>
          <button type="button" onClick={() => setMode('delete')}>
            {t('journal.delete')}
          </button>
        </div>
      )}
      {mode === 'edit' && (
        <form className="stack" onSubmit={(event) => void save(event)} data-testid="journal-edit">
          <div className="inline-form">
            <div className="form-field">
              <label htmlFor={ids.date}>{t('journal.field.date')}</label>
              <input
                id={ids.date}
                type="date"
                value={occurredOn}
                onChange={(event) => setOccurredOn(event.target.value)}
                required
              />
            </div>
            <SubjectSelect
              state={state}
              value={subject}
              onChange={setSubject}
              label={t('journal.field.subject')}
              emptyLabel={t('journal.subject.none')}
              keep={entry.subject}
              testId="journal-edit-subject"
            />
          </div>
          <div className="form-field">
            <label htmlFor={ids.text}>{t('journal.field.text')}</label>
            <textarea
              id={ids.text}
              value={text}
              onChange={(event) => setText(event.target.value)}
              maxLength={maxJournalText}
              rows={6}
            />
          </div>
          <MeasurementFields drafts={drafts} onChange={setDrafts} />
          <div className="actions">
            <button type="submit" className="primary" disabled={busy}>
              {t('journal.save')}
            </button>
            <button type="button" onClick={() => setMode('view')}>
              {t('plant.cancel')}
            </button>
          </div>
        </form>
      )}
      {mode === 'delete' && (
        <div className="confirm" role="group" aria-label={t('journal.delete')}>
          <p>{fill(t('journal.deleteConfirm'), { date })}</p>
          <div className="actions">
            <button
              type="button"
              className="danger"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await deleteJournalEntry(getRepository(), state.workspaceId, entry.id);
                  return t('journal.deletedMessage');
                }).then((ok) => {
                  if (ok) window.location.hash = hrefFor('journal');
                })
              }
            >
              {t('journal.deleteYes')}
            </button>
            <button type="button" onClick={() => setMode('view')}>
              {t('plant.cancel')}
            </button>
          </div>
        </div>
      )}
      {view('journal-edit')}
    </section>
  );
}
