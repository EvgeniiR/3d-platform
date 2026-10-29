import type { ReactNode } from 'react';
import type { ExplorationSnapshot } from '../../app/explorationService';
import { plural } from '../../i18n/plural';
import { tr, trPattern } from '../../i18n/messages';
import { SCHOOL_PROOF_EXPLORATION_PROFILE } from '../../solve/exploration/schoolProofLanguage';
import type { ExplorationLanguage, ExplorationNextChoice, ExplorationView } from '../../solve/exploration/types';
import { Button, Callout } from '../atoms';
import { outlineNode, outlineParent, outlinePath } from './outline';
import {
  explorationEyebrow,
  explorationOperation,
  explorationPerformLabel,
  explorationQuestion,
  explorationRequirementLine,
  explorationRequirements,
  explorationReplacementGoal,
  explorationTitle,
  explorationWayLabel,
} from './presentation';

/** The press that decides: choosing a way, optionally writing its step down in the same press. */
export type ExplorationChoose = (choice: string, options?: { readonly through?: 'perform' }) => void;

export interface ExplorationMoveProps<L extends ExplorationLanguage = ExplorationLanguage> {
  snapshot: ExplorationSnapshot<L>;
  view: ExplorationView<L>;
  /** Whether the controls may act: nothing is being checked and the provider's descriptions are readable. */
  actionable: boolean;
  /** The way that is open on its tile, by its stable id, and the scene previews its requirements. */
  selectedWay: string | null;
  onSelectWay: (way: string | null) => void;
  onChoose: ExplorationChoose;
  onFocus: (goal: string) => void;
  onStopSearch?: () => void;
  onResumeSearch?: () => void;
  /** Opens the map on a goal of the path to the current one. */
  onShowInMap?: (goal: string) => void;
}

/** The search for further ways, said in words at the list of ways: running with a count, stopped, or ended. */
function SearchStatus<L extends ExplorationLanguage>({
  snapshot,
  onStop,
  onResume,
  replacement = false,
  offered,
}: {
  replacement?: boolean;
  offered?: number;
  snapshot: ExplorationSnapshot<L>;
  onStop?: () => void;
  onResume?: () => void;
}): ReactNode {
  const found = offered ?? snapshot.searchFound;
  return (
    <div className="exploration__search">
      {snapshot.search === 'idle' ? (
        <span>{tr('Готовим способы решения… Для сложных задач — до 15 секунд')}</span>
      ) : snapshot.search === 'running' ? (
        <>
          <span>{tr('Длительный поиск способов… найдено {{0}}', [found])}</span>
          <Button onClick={onStop}>{tr('Остановить')}</Button>
        </>
      ) : snapshot.search === 'stopped' ? (
        <>
          <span>
            {snapshot.searchStop === 'not-started'
              ? tr('«Искать дальше» включает длительный поиск способов. Его можно остановить и продолжить.')
              : snapshot.searchStop === 'ceiling'
                ? tr('Поиск остановлен: достигнут предел ресурсов. Продолжить этот поиск нельзя; найденные способы сохранены.')
                : snapshot.searchStop === 'generator-limit'
                  ? tr('Поиск остановлен на границе доступного перебора. Продолжить этот поиск нельзя; найденные способы сохранены.')
                  : snapshot.searchStop === 'error'
                    ? tr('Поиск прерван. Найденные способы сохранены.')
                    : tr('Поиск остановлен')}
          </span>
          {(!snapshot.searchStop || snapshot.searchStop === 'not-started') && <Button onClick={onResume}>{tr('Искать дальше')}</Button>}
        </>
      ) : found > 0 ? (
        <span>
          {plural(
            found,
            trPattern('Поиск закончен: найден ещё {{0}} способ'),
            trPattern('Поиск закончен: найдено ещё {{0}} способа'),
            trPattern('Поиск закончен: найдено ещё {{0}} способов'),
          ).replace('{{0}}', String(found))}
        </span>
      ) : (
        <span>
          {replacement
            ? tr('Другое доказательство пока не найдено.')
            : tr('Поиск закончен: новых способов нет. Это не значит, что их нет.')}
        </span>
      )}
    </div>
  );
}

function Way<L extends ExplorationLanguage>({
  choice,
  open,
  isNew,
  note,
  disabled,
  onToggle,
  onChoose,
}: {
  choice: ExplorationNextChoice<L>;
  open: boolean;
  isNew: boolean;
  note: boolean;
  disabled: boolean;
  onToggle: () => void;
  onChoose: ExplorationChoose;
}): ReactNode {
  const requirements = explorationRequirements(choice);
  return (
    <li className={`exploration__way${open ? ' is-selected' : ''}`}>
      <button type="button" className="exploration__way-head" aria-expanded={open} disabled={disabled} onClick={onToggle}>
        <span className="exploration__way-title">
          {explorationTitle(choice.presentation)}
          {isNew ? <span className="exploration__new">{tr('новый')}</span> : null}
        </span>
        {requirements.length && !open ? (
          <span className="exploration__way-needs">{tr('Нужно: {{0}}', [explorationRequirementLine(requirements)])}</span>
        ) : null}
      </button>
      {open ? (
        <div className="exploration__way-body">
          {requirements.length ? (
            <>
              <p>{tr('Нужно:')}</p>
              <ul className="exploration__needs">
                {requirements.map((entry, index) => (
                  <li key={index} className={entry.known ? 'is-known' : undefined}>
                    <span aria-hidden="true">{entry.known ? '✓' : '○'}</span> {entry.title}{' '}
                    {entry.known || entry.verb ? (
                      <span className="exploration__need-state">{entry.known ? tr('известно') : entry.verb}</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          {note ? <p>{tr('Поиск ещё идёт — могут появиться другие способы')}</p> : null}
          <Button
            variant="primary"
            disabled={disabled}
            onClick={() =>
              onChoose(
                choice.ref.id,
                choice.kind !== 'replace-method' && choice.requiresKnown.every(Boolean) ? { through: 'perform' } : undefined,
              )
            }
          >
            {explorationWayLabel(choice)}
          </Button>
        </div>
      ) : null}
    </li>
  );
}

/**
 * The one question on screen: what is asked now and why, then either the ways to choose between or the single press that
 * moves on. Nothing here depends on the title of a choice, only on what the view says each one does.
 */
export function ExplorationMove<L extends ExplorationLanguage = ExplorationLanguage>({
  snapshot,
  view,
  actionable,
  selectedWay,
  onSelectWay,
  onChoose,
  onFocus,
  onStopSearch,
  onResumeSearch,
  onShowInMap,
}: ExplorationMoveProps<L>): ReactNode {
  const proved = explorationReplacementGoal(view);
  const replacing = Boolean(proved);
  const goal =
    view.openGoals.find((candidate) => candidate.ref.id === view.activeGoal?.id) ??
    (proved
      ? {
          ref: proved.goal,
          presentation: proved.presentation,
          status: 'choose-method' as const,
          committed: undefined,
          committedPresentation: undefined,
        }
      : undefined);
  if (!goal) return null;
  const perform = view.choices.find((choice) => choice.kind === 'perform');
  const operation = explorationOperation(perform?.presentation ?? goal.presentation);
  const ways = view.choices.filter((choice) => choice.kind === 'choose-method' || choice.kind === 'replace-method');
  const parent = outlineParent(view, goal.ref);
  const path = outlinePath(view, goal.ref).slice(0, -1);
  const searched =
    view.binding.profile === SCHOOL_PROOF_EXPLORATION_PROFILE &&
    (replacing || (view.status === 'ready' && snapshot.search !== 'idle' && !snapshot.completion));
  const fresh = ways.filter((choice) => snapshot.searchNew.includes(choice.way));
  const single = ways.length === 1 ? ways[0] : undefined;
  const construction = !replacing && operation === 'construct' && single && single.requiresKnown.every(Boolean) ? single : undefined;
  const open = selectedWay ?? (single && !construction ? single.way : null);
  const waiting =
    goal.committed && !perform
      ? (outlineNode(view, goal.ref)?.children ?? []).flatMap((child) => {
          const node = outlineNode(view, child);
          return node && node.status !== 'proved' && node.status !== 'given' ? [node] : [];
        })
      : [];
  return (
    <section className="exploration__move" aria-label={tr('Сейчас')} aria-busy={snapshot.busy}>
      {path.length > 1 && onShowInMap ? (
        <nav aria-label={tr('Путь к цели')}>
          <ol className="exploration__crumbs">
            {path.map((node) => (
              <li key={node.goal.id}>
                <Button variant="ghost" onClick={() => onShowInMap(node.goal.id)}>
                  {explorationTitle(node.presentation)}
                </Button>
              </li>
            ))}
          </ol>
        </nav>
      ) : null}
      <p className="exploration__eyebrow">{replacing ? tr('Заменить доказательство') : explorationEyebrow(operation, Boolean(perform))}</p>
      <h3>{explorationTitle(goal.presentation)}</h3>
      {replacing ? (
        <p>{tr('Остальные выполненные шаги будут проверены заново и сохранены, если они совместимы с новым доказательством.')}</p>
      ) : null}
      {parent ? <p>{tr('Нужно для: {{0}}', [explorationTitle(parent.presentation)])}</p> : null}
      {fresh.length ? (
        <span className="sr-only" role="status" aria-live="polite">
          {tr('Найден ещё способ: {{0}}', [fresh.map((choice) => explorationTitle(choice.presentation)).join('; ')])}
        </span>
      ) : null}
      {replacing ? (
        <Button variant="ghost" disabled={!actionable} onClick={() => onFocus('')}>
          {tr('Продолжить без замены')}
        </Button>
      ) : null}
      {perform ? (
        <>
          {goal.committedPresentation ? <p>{explorationTitle(goal.committedPresentation)}</p> : null}
          {explorationRequirements(perform).length ? (
            <p>
              {tr('Известно: {{0}}', [
                explorationRequirements(perform)
                  .map((entry) => entry.title)
                  .join('; '),
              ])}
            </p>
          ) : null}
          <Button variant="primary" disabled={!actionable} onClick={() => onChoose(perform.ref.id)}>
            {explorationPerformLabel(operation)}
          </Button>
        </>
      ) : construction ? (
        <Button variant="primary" disabled={!actionable} onClick={() => onChoose(construction.ref.id, { through: 'perform' })}>
          {explorationPerformLabel('construct')}
        </Button>
      ) : ways.length ? (
        <>
          <div className="exploration__ways-head">
            <p>{ways.length > 1 ? explorationQuestion(operation) : null}</p>
            {searched ? (
              <SearchStatus
                snapshot={snapshot}
                onStop={onStopSearch}
                onResume={onResumeSearch}
                replacement={replacing}
                offered={replacing ? ways.length : undefined}
              />
            ) : null}
          </div>
          <ul className="exploration__ways">
            {ways.map((choice) => (
              <Way
                key={choice.way}
                choice={choice}
                open={open === choice.way}
                isNew={snapshot.searchNew.includes(choice.way)}
                note={snapshot.search === 'running' && ways.length === 1 && view.history.length === 0}
                disabled={!actionable}
                onToggle={() => onSelectWay(open === choice.way ? null : choice.way)}
                onChoose={onChoose}
              />
            ))}
          </ul>
        </>
      ) : goal.status === 'choose-method' ? (
        <>
          {searched ? (
            <SearchStatus
              snapshot={snapshot}
              onStop={onStopSearch}
              onResume={onResumeSearch}
              replacement={replacing}
              offered={replacing ? ways.length : undefined}
            />
          ) : null}
          {searched && !replacing ? (
            <Callout kind="info">
              <p>
                {snapshot.search === 'running'
                  ? tr('Для этой цели пока нет готового способа. Поиск ещё идёт.')
                  : snapshot.search === 'stopped'
                    ? tr('Для этой цели способ пока не найден. Поиск остановлен.')
                    : tr('Для этой цели поиск не нашёл способа. Это не означает, что его нет.')}
              </p>
            </Callout>
          ) : null}
        </>
      ) : waiting.length ? (
        <>
          {goal.committedPresentation ? <p>{explorationTitle(goal.committedPresentation)}</p> : null}
          <p>{tr('Ждёт: {{0}}', [waiting.map((node) => explorationTitle(node.presentation)).join('; ')])}</p>
          <div className="exploration__goal-list">
            {waiting.map((node) => (
              <Button key={node.goal.id} disabled={!actionable} onClick={() => onFocus(node.goal.id)}>
                {explorationTitle(node.presentation)}
              </Button>
            ))}
          </div>
        </>
      ) : null}
    </section>
  );
}
