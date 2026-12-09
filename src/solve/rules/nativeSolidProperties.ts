/** Native source declarations and a closed three-square diagonal lemma (D-091). */
import { radEq, radFromRat } from '../../math/rad';
import { factKey, stableKey } from '../claim/identity';
import { figureVertices } from '../claim/sectionTruth';
import { holds } from '../claim/truth';
import type { Claim, Cycle, LineRef, RuleBinding, RuleSpec, RuleView, Square } from '../claim/types';
import { definitionWitnesses } from '../definitions/declarations';
import { figureStructure } from '../planning/structure/figureStructure';
import { validateFigureSource } from './figureSources';
import type { IncrementalGeometryCursor, IncrementalGeometryView } from './incrementalGeometry';
import { direction, makeRule, planeNormal, result, sameLine } from './pilotIncidence';
import { sectionNativeFaces } from './sectionIncidence';

type NativeBinding = Extract<RuleBinding, { kind: 'definition.native-rectangle' | 'octahedron.central-axes' }>;
type AxesBinding = Extract<NativeBinding, { kind: 'octahedron.central-axes' }>;
type Division = Extract<Claim, { kind: 'division' }>;
const half = radFromRat({ n: 1n, d: 2n });
const cycleKey = (cycle: Cycle) => factKey({ kind: 'convex-polygon', cycle });
const square = (cycle: Square): Claim => ({ kind: 'square', cycle });

/** Requested-only fallback: reserve finite hypothesis work without a shared proposer opt-in. */
function* demanded<K extends NativeBinding['kind']>(view: RuleView, kind: K): Iterable<Extract<NativeBinding, { kind: K }>> {
  const seen = new Set<string>();
  for (const binding of view.requestedBindings ?? []) {
    if (!view.spend()) return;
    if (binding.kind !== kind) continue;
    const key = stableKey(binding);
    if (seen.has(key)) continue;
    seen.add(key);
    // Eight typed obligations in the composite lemma; the definition has no hypotheses.
    for (let slot = 0; slot < (kind === 'octahedron.central-axes' ? 8 : 0); slot++) {
      if (!view.spend()) return;
      for (const _fact of view.facts) if (!view.spend()) return;
    }
    yield binding as Extract<NativeBinding, { kind: K }>;
  }
}

export const definitionNativeRectangle = makeRule({
  id: 'definition.native-rectangle',
  family: 'definition',
  chapter: 'polyhedra',
  cost: 0,
  *bindings(view) {
    yield* demanded(view, 'definition.native-rectangle');
  },
  hypotheses(snapshot, { cycle }) {
    const figure = validateFigureSource(snapshot);
    if (cycle.length !== 4 || new Set(cycle).size !== 4 || !figure || (figure.kind !== 'box' && figure.kind !== 'regular-prism'))
      return null;
    const faces = sectionNativeFaces(figure),
      eligible = figure.kind === 'box' ? faces : faces.slice(2);
    return eligible.some((face) => cycleKey(face) === cycleKey(cycle)) ? [] : null;
  },
  conclude: (_snapshot, { cycle }) => result({ kind: 'shape', cycle, property: 'rectangle' }),
});

const axes = ({ equator: [a, b, c, d], poles }: AxesBinding): readonly LineRef[] => [[a, c], [b, d], poles];

function axisMidpoint(binding: AxesBinding, claim: Claim): claim is Division {
  return (
    claim.kind === 'division' &&
    claim.point === binding.centre &&
    radEq(claim.t, half) &&
    axes(binding).some((axis) => sameLine(axis, [claim.a, claim.b]))
  );
}

export function octahedronAxesPremises({ equator, poles, plane }: AxesBinding, midpoint: Division): readonly Claim[] {
  return [
    square(equator),
    square([poles[0], equator[0], poles[1], equator[2]]),
    square([poles[0], equator[1], poles[1], equator[3]]),
    midpoint,
    ...equator.map((point): Claim => ({ kind: 'in-plane', point, plane })),
  ];
}

/** A tetrahedron can use the normal of any central square that contains its base. */
function* tetrahedronAxisNormal(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  if (goal.kind !== 'line-perp-plane' || !view.requestedGoals?.().some(({ kind }) => kind === 'tetra-volume-sq')) return;
  const snapshot = view.snapshot(),
    figure = snapshot.figure;
  if (figure?.kind !== 'regular-octahedron') return;
  const vertices = figureVertices(figure),
    apex = goal.line.find((point) => vertices.includes(point)),
    centre = goal.line.find((point) => !vertices.includes(point));
  if (!apex || !centre || !snapshot.points[centre]) return;
  const witnesses = definitionWitnesses(centre, snapshot.points[centre].definition);
  for (const { cycle } of figureStructure(figure).rings) {
    if (!view.spend()) return;
    if (cycle.includes(apex) || !cycle.every((point) => holds(snapshot, { kind: 'in-plane', point, plane: goal.plane }))) continue;
    const equator = cycle as Square;
    const opposite = vertices.find((point) => point !== apex && !equator.includes(point));
    if (!opposite) continue;
    const binding = { kind: 'octahedron.central-axes', equator, poles: [apex, opposite], centre, plane: goal.plane } as const;
    const midpoint = witnesses.find((witness): witness is Division => axisMidpoint(binding, witness));
    if (midpoint) yield { kind: 'row', obligation: { binding, premises: octahedronAxesPremises(binding, midpoint), conditions: [] } };
  }
}

export const octahedronCentralAxes = makeRule({
  id: 'octahedron.central-axes',
  theorem: {
    inverse: tetrahedronAxisNormal,
    backwardEarly: true,
    outputKinds: ['polygon-centre', 'on-line', 'in-plane', 'line-perp-plane'],
    reads: ['square', 'division', 'in-plane'],
  },
  family: 'stereometry',
  chapter: 'perpendicularity',
  cost: 2,
  *bindings(view) {
    yield* demanded(view, 'octahedron.central-axes');
  },
  hypotheses(snapshot, binding, facts) {
    const { equator, poles, centre, plane } = binding;
    const figure = validateFigureSource(snapshot);
    if (
      figure?.kind !== 'regular-octahedron' ||
      equator.length !== 4 ||
      poles.length !== 2 ||
      new Set([...equator, ...poles]).size !== 6 ||
      [...equator, ...poles].includes(centre) ||
      !planeNormal(snapshot, plane)
    )
      return null;
    const [a, b, c, d] = figure.equator,
      [s, t] = figure.poles;
    const antipodes = [
      [a, c],
      [b, d],
      [s, t],
    ].map((pair) => stableKey([...pair].sort()));
    const selected = axes(binding).map((pair) => stableKey([...pair].sort()));
    if (
      !selected.every((pair) => antipodes.includes(pair)) ||
      !direction(snapshot, [poles[0], centre]) ||
      !direction(snapshot, [poles[1], centre])
    )
      return null;
    // Any of the three shared diagonals locates the same centre of the three squares.
    const midpoint = facts.find((claim): claim is Division => axisMidpoint(binding, claim));
    return midpoint ? octahedronAxesPremises(binding, midpoint) : null;
  },
  conclude: (_snapshot, { equator, poles, centre, plane }) =>
    result(
      { kind: 'polygon-centre', point: centre, cycle: equator },
      { kind: 'polygon-centre', point: centre, cycle: [poles[0], equator[0], poles[1], equator[2]] },
      { kind: 'polygon-centre', point: centre, cycle: [poles[0], equator[1], poles[1], equator[3]] },
      { kind: 'on-line', point: centre, line: poles },
      { kind: 'in-plane', point: centre, plane },
      { kind: 'line-perp-plane', line: [poles[0], centre], plane },
      { kind: 'line-perp-plane', line: [poles[1], centre], plane },
    ),
});

export const NATIVE_SOLID_PROPERTY_RULES: readonly RuleSpec[] = [definitionNativeRectangle, octahedronCentralAxes];
