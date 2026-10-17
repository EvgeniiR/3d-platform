/** Two school stages for the retained Thales, square-direction and strict-exclusion chain. */
import { tr } from '../../i18n/messages';
import type { Application, ReplayedProof } from '../claim/types';

export function divisionParallelProof(proof: ReplayedProof): boolean {
  const root = proof.applications.find((app) => app.id === proof.root.app);
  if (root?.rule !== 'position.parallel-lines') return false;
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const parents = (app: Application) => app.premises.map((ref) => archive.get(ref.app)!);
  const direction = parents(root).find((app) => app.rule === 'parallel.transitive'),
    exclusion = parents(root).find((app) => app.rule === 'position.division-outside');
  if (!direction || !exclusion) return false;
  const chords = parents(direction).find((app) => app.rule === 'regular.parallel-chords');
  return (
    chords?.binding.kind === 'regular.parallel-chords' &&
    chords.binding.cycle.length === 4 &&
    parents(direction).some((app) => app.rule === 'section.thales-converse') &&
    parents(exclusion).some((app) => app.rule === 'position.native-outside')
  );
}

type DivisionParallelStage = 'directions' | 'separation';
export const divisionParallelStage = (app: Application): DivisionParallelStage =>
  app.rule.startsWith('position.') ? 'separation' : 'directions';

/** Exact paired-locale maxima; all substituted labels and ratios occur in formula rows. */
export const divisionParallelNoteBound = (stage: DivisionParallelStage): number => (stage === 'directions' ? 211 : 309);

export function divisionParallelNote(stage: DivisionParallelStage): string {
  return stage === 'directions'
    ? tr(
        'Равные направленные доли на сторонах треугольника задают параллельный отрезок. Противоположные стороны квадрата параллельны. Поэтому направление отрезка параллельно направлению противоположной стороны основания.',
      )
    : tr(
        'Вершина не принадлежит грани выпуклого многогранника и лежит вне её плоскости. Прямая через неё и точку основания пересекает эту плоскость только в данной точке. Ненулевая доля исключает эту точку. Поэтому точка первой прямой не лежит на второй; направления параллельны, значит, прямые различны и параллельны.',
      );
}
