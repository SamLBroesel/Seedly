import { sowingGermination, summarizeGroups, type GroupSummary } from '../cultivation/lifecycle';
import { useRepositoryQuery } from '../data/useRepositoryQuery';
import { fill } from '../i18n';
import { hrefForGroup, hrefForLabels, hrefForSowing } from '../router';
import { useT } from '../ui';

/**
 * Anbau aus einer Charge (0.3 Schritt 2): „Aussäen“, Gruppen aus dieser Charge und die
 * tatsächliche Keimquote aus Aussaaten (F02), getrennt von Keimtests und Herstellerangaben.
 */
export function LotCultivation(props: {
  lotId: string;
  readOnly: boolean;
  /** Name der Gruppe (Pflanzenname kommt aus der Charge). */
  name: string;
}) {
  const t = useT();
  const data = useRepositoryQuery(async (repository) => {
    const groups = await repository.db.cultivationGroups
      .where('originLotId')
      .equals(props.lotId)
      .toArray();
    const events = (
      await Promise.all(
        groups.map((group) =>
          repository.db.cultivationEvents.where('groupId').equals(group.id).toArray(),
        ),
      )
    ).flat();
    return { groups, events };
  }, `lot-cultivation:${props.lotId}`);
  const value = data.status === 'ready' ? data.value : null;
  const summaries: ReadonlyMap<string, GroupSummary> = value
    ? summarizeGroups(value.groups, value.events)
    : new Map();
  const groups = value ? value.groups.filter((group) => group.deletedAt === null) : [];
  const rate = value ? sowingGermination(props.lotId, value.groups, summaries) : null;
  return (
    <section className="card" aria-labelledby="lot-cultivation">
      <h2 id="lot-cultivation">{t('lotCultivation.heading')}</h2>
      {!props.readOnly && (
        <p>
          <a href={hrefForSowing({ lotId: props.lotId })}>{t('lotCultivation.sow')}</a>
          {' · '}
          <a href={hrefForLabels([props.lotId])}>{t('labels.action')}</a>
        </p>
      )}
      {rate && (
        <p data-testid="lot-sowing-germination">
          {fill(t('lotCultivation.germination'), {
            germinated: rate.germinated,
            sown: rate.sown,
            rate: rate.rate,
            groups: rate.groups,
          })}
        </p>
      )}
      {groups.length === 0 ? (
        <p className="muted">{t('lotCultivation.none')}</p>
      ) : (
        <ul className="plain-list" data-testid="lot-groups">
          {groups.map((group) => (
            <li key={group.id}>
              <a href={hrefForGroup(group.id)}>{group.label ?? props.name}</a>{' '}
              <span className="muted">
                {t(`cultivation.status.${summaries.get(group.id)?.status ?? 'planned'}`)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
