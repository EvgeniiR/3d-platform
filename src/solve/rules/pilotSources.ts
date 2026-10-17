/** Compatibility views share the canonical figure admission and immutable source authority. */
import type { PlaneRecord, PointRecord, ProofSnapshot, PyramidSource } from '../claim/types';
import type { Scene } from '../../model/types';
import { makeRule, result } from './pilotIncidence';
import { checkedFigureSource, checkedSourceFact, createFigureSnapshot, FIGURE_AUTHORITY } from './figureSources';
export { authoredDivision, selectedDefinitionClosure } from './figureSources';

export function checkedPilotTemplate(scene: Scene) {
  const figure = checkedFigureSource(scene);
  return figure?.kind === 'regular-pyramid' && figure.base.length === 4
    ? { cycle: figure.base as PyramidSource['base'], apex: figure.apex, side: figure.side, height: figure.height }
    : null;
}
export const PILOT_AUTHORITY = FIGURE_AUTHORITY;
export function createPilotSnapshot(
  scene: Scene,
  selected: readonly string[],
  planes: Readonly<Record<string, PlaneRecord>>,
  auxiliaries: Readonly<Record<string, PointRecord>>,
): ProofSnapshot | null {
  return checkedPilotTemplate(scene) ? createFigureSnapshot(scene, selected, planes, auxiliaries) : null;
}
export const sourceAdmit = makeRule({
  id: 'source.admit',
  family: 'definition',
  chapter: 'foundations',
  cost: 0,
  *bindings(view) {
    for (const source of Object.keys(view.snapshot.sources).sort()) yield { kind: 'source.admit', source };
  },
  bound: {
    domain: (view, binding) => Object.hasOwn(view.snapshot.sources, binding.source),
    *select() {
      yield [];
    },
  },
  hypotheses: () => [],
  conclude(snapshot, binding) {
    const source = checkedSourceFact(snapshot, binding.source);
    return source ? result(source.claim) : null;
  },
});
