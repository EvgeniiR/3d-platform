/** Native source declarations and a closed three-square diagonal lemma (D-091). */
import { radFromRat } from '../../math/rad';
import { factKey, stableKey } from '../claim/identity';
import type { Claim, Cycle, RuleBinding, RuleSpec, RuleView, Square } from '../claim/types';
import { validateFigureSource } from './figureSources';
import { direction, makeRule, planeNormal, result } from './pilotIncidence';
import { sectionNativeFaces } from './sectionIncidence';

type NativeBinding = Extract<RuleBinding, { kind: 'definition.native-rectangle' | 'octahedron.central-axes' }>;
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

export const octahedronCentralAxes = makeRule({
  id: 'octahedron.central-axes',
  family: 'stereometry',
  chapter: 'perpendicularity',
  cost: 2,
  *bindings(view) {
    yield* demanded(view, 'octahedron.central-axes');
  },
  hypotheses(snapshot, { equator, poles, centre, plane }) {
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
    const selected = [[equator[0], equator[2]], [equator[1], equator[3]], poles].map((pair) => stableKey([...pair].sort()));
    if (
      !selected.every((pair) => antipodes.includes(pair)) ||
      !direction(snapshot, [poles[0], centre]) ||
      !direction(snapshot, [poles[1], centre])
    )
      return null;
    return [
      square(equator),
      square([poles[0], equator[0], poles[1], equator[2]]),
      square([poles[0], equator[1], poles[1], equator[3]]),
      { kind: 'division', point: centre, a: equator[0], b: equator[2], t: half },
      ...equator.map((point): Claim => ({ kind: 'in-plane', point, plane })),
    ];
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
