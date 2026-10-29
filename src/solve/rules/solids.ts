import { incrementalSolidGeometry } from './incrementalSolids';
/**
 * Native solids, a checked selected-body partition or a certified selected prism or pyramid authorize each
 * complete volume formula. A selected prism is the hull of a convex base and its translate along a normal;
 * a selected pyramid is the hull of a convex base and an apex above its plane.
 */
import { radDiv, radFromInt, radMul, radSign } from '../../math/rad';
import { factKey } from '../claim/identity';
import type { Claim, RuleRegistry, RuleView } from '../claim/types';
import { validateFigureSource } from './figureSources';
import { findClaim, line, makeRule, result, sameLine } from './pilotIncidence';

import {
  cycleKey,
  nativeVertices,
  sameVertices,
  topOf,
  selectedShape,
  nativeShape,
  type SolidBinding,
  type SolidId,
} from './solidObligations';
export { solidVolumeObligations } from './solidObligations';

function* bindings(kind: SolidId, view: RuleView): Iterable<SolidBinding> {
  for (const binding of view.requestedBindings ?? []) {
    if (!view.spend()) return;
    if (binding.kind === kind) yield binding as SolidBinding;
  }
  const figure = view.snapshot.figure;
  if (!figure) return;
  const areas: Extract<Claim, { kind: 'polygon-area-sq' }>[] = [];
  const normals: Extract<Claim, { kind: 'line-perp-plane' }>[] = [];
  for (const { claim } of view.facts) {
    if (!view.spend()) return;
    if (claim.kind === 'polygon-area-sq' && radSign(claim.value) > 0) areas.push(claim);
    if (claim.kind === 'line-perp-plane') normals.push(claim);
  }
  const vertices = nativeVertices(figure);
  for (const area of areas)
    for (const normal of normals)
      for (const foot of normal.line) {
        if (!view.spend()) return;
        const apex = normal.line[0] === foot ? normal.line[1] : normal.line[0];
        const binding: SolidBinding = { kind, vertices, base: area.cycle, basePlane: normal.plane, apex, foot };
        if (nativeShape(figure, binding)) yield binding;
      }
}
function hypotheses(snapshot: RuleView['snapshot'], binding: SolidBinding, facts: readonly Claim[]): readonly Claim[] | null {
  const figure = validateFigureSource(snapshot);
  const partition =
    binding.kind === 'solid.pyramid-volume' &&
    findClaim(
      facts,
      'bipyramid-partition',
      (c) =>
        cycleKey(c.equator) === cycleKey(binding.base) &&
        c.poles.includes(binding.apex) &&
        c.centre === binding.foot &&
        c.plane === binding.basePlane &&
        sameVertices(binding.vertices, [binding.apex, ...binding.base]),
    );
  const selected = figure && !partition && !nativeShape(figure, binding) ? selectedShape(binding) : null;
  if (!figure || (!nativeShape(figure, binding) && !partition && !selected) || binding.apex === binding.foot) return null;
  const area = findClaim(facts, 'polygon-area-sq', (claim) => cycleKey(claim.cycle) === cycleKey(binding.base) && radSign(claim.value) > 0);
  const height = findClaim(
    facts,
    'length-sq',
    (claim) => sameLine(claim.segment, [binding.apex, binding.foot]) && radSign(claim.value) > 0,
  );
  if (!area || !height) return null;
  const expected: Claim | null =
    selected === 'prism'
      ? { kind: 'prism-body', base: binding.base, top: topOf(binding)! }
      : selected === 'pyramid'
        ? { kind: 'pyramid-body', base: binding.base, apex: binding.apex }
        : null;
  const body = expected ? facts.find((fact) => factKey(fact) === factKey(expected)) : undefined;
  if (selected && !body) return null;
  return [
    area,
    ...(partition ? [partition] : []),
    ...(body ? [body] : []),
    ...[...new Set([...binding.base, binding.foot])].map((point): Claim => ({ kind: 'in-plane', point, plane: binding.basePlane })),
    { kind: 'line-perp-plane', line: line(binding.apex, binding.foot), plane: binding.basePlane },
    height,
  ];
}
function formula(kind: SolidId) {
  return makeRule({
    id: kind,
    theorem: {
      inverse: incrementalSolidGeometry,
      outputs: (binding) => [{ kind: 'solid-volume-sq', vertices: binding.vertices }],
      dependencies: (binding) => ({
        points: [
          ...binding.vertices,
          ...binding.base,
          ...(binding.kind === 'solid.prism-volume' ? (binding.top ?? []) : []),
          binding.apex,
          binding.foot,
        ],
        planes: [binding.basePlane],
      }),
    },
    family: 'formula',
    chapter: 'volumes',
    cost: 3,
    print: 'step',
    bindings: (view) => bindings(kind, view),
    hypotheses,
    conclude(snapshot, binding, premises) {
      const figure = validateFigureSource(snapshot);
      const area = premises[0],
        height = premises.at(-1)!;
      if (area.kind !== 'polygon-area-sq' || height.kind !== 'length-sq') return null;
      const product = radMul(area.value, height.value);
      const value = kind === 'solid.prism-volume' ? product : radDiv(product, radFromInt(9))!;
      return result({
        kind:
          premises.some((c) => c.kind === 'bipyramid-partition') || !figure || !nativeShape(figure, binding)
            ? 'polyhedron-volume-sq'
            : 'solid-volume-sq',
        vertices: binding.vertices,
        value,
      });
    },
  });
}
export const solidPrismVolume = formula('solid.prism-volume');
export const solidPyramidVolume = formula('solid.pyramid-volume');
export const SOLID_RULES: RuleRegistry = Object.freeze([solidPrismVolume, solidPyramidVolume]);
