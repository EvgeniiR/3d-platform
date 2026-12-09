/** Native general definitions retain their semantic source and ordered evidence. */
import { parseExact } from '../../math/parse';
import { radSign, radSquare } from '../../math/rad';
import { factKey } from '../claim/identity';
import type { Claim, GeneralFigureSource, ProofSnapshot, RuleBinding, RuleRegistry, RuleSpec, RuleView } from '../claim/types';
import { validateFigureSource } from './figureSources';
import { hasGeneralBase } from './figureCapabilities';
import { boundPremises, line, makeRule, result } from './pilotIncidence';

type HeightBinding = Extract<RuleBinding, { kind: 'definition.general-height' }>;
const HALF = parseExact('1/2');
function source(snapshot: ProofSnapshot): GeneralFigureSource | null {
  const figure = validateFigureSource(snapshot);
  return figure?.kind === 'general-prism' || figure?.kind === 'general-pyramid' ? figure : null;
}
function heightSource(snapshot: ProofSnapshot, binding: HeightBinding): GeneralFigureSource | null {
  const figure = source(snapshot);
  if (
    !figure ||
    figure.vertical.mode !== 'height' ||
    radSign(figure.vertical.value) <= 0 ||
    binding.apex !== (figure.kind === 'general-prism' ? figure.top[0] : figure.apex) ||
    binding.base !== figure.basePlane ||
    binding.apex === binding.foot ||
    !snapshot.points[binding.foot]
  )
    return null;
  if (figure.vertical.foot.kind === 'base-vertex') return binding.foot === figure.vertical.foot.point ? figure : null;
  return figure.base.kind === 'parallelogram' && !figure.base.cycle.includes(binding.foot) ? figure : null;
}
function heightPremises(snapshot: ProofSnapshot, binding: HeightBinding): readonly Claim[] | null {
  const figure = heightSource(snapshot, binding);
  if (!figure) return null;
  const incidence: Claim = { kind: 'in-plane', point: binding.foot, plane: binding.base };
  if (figure.vertical.foot.kind === 'base-vertex') return [incidence];
  const [a, b, c, d] = figure.vertical.foot.cycle;
  return [
    { kind: 'shape', cycle: figure.vertical.foot.cycle, property: 'parallelogram' },
    { kind: 'division', point: binding.foot, a, b: c, t: HALF },
    { kind: 'division', point: binding.foot, a: b, b: d, t: HALF },
    incidence,
  ];
}
function* heightBindings(view: RuleView): Iterable<HeightBinding> {
  if (!view.spend()) return;
  const figure = source(view.snapshot);
  if (!figure) return;
  const apex = figure.kind === 'general-prism' ? figure.top[0] : figure.apex;
  if (figure.vertical.foot.kind === 'base-vertex') {
    yield { kind: 'definition.general-height', apex, foot: figure.vertical.foot.point, base: figure.basePlane };
    return;
  }
  const [a, , c] = figure.vertical.foot.cycle;
  for (const { claim } of view.facts) {
    if (!view.spend()) return;
    if (claim.kind !== 'division' || factKey(claim) !== factKey({ kind: 'division', point: claim.point, a, b: c, t: HALF })) continue;
    yield { kind: 'definition.general-height', apex, foot: claim.point, base: figure.basePlane };
  }
}
/** Ordinary discovery uses the same paid selector as finite demand discovery. */
function paidRule(schema: RuleSpec, bindings: (view: RuleView) => Iterable<RuleBinding>): RuleSpec {
  return Object.freeze({
    ...schema,
    *propose(view: RuleView) {
      for (const binding of bindings(view)) {
        if (!view.spend()) return;
        yield* schema.boundDiscovery!.propose(view, binding);
      }
    },
  });
}
function* baseBindings(view: RuleView): Iterable<RuleBinding> {
  if (!view.spend()) return;
  yield { kind: 'definition.general-base', source: 'figure' };
}
function* extrusionBindings(view: RuleView): Iterable<RuleBinding> {
  if (!view.spend()) return;
  yield { kind: 'definition.general-extrusion', source: 'figure' };
}
const baseSchema = makeRule({
  id: 'definition.general-base',
  family: 'definition',
  chapter: 'polyhedra',
  cost: 0,
  *bindings() {},
  bound: {
    domain: (view, binding) => {
      const figure = validateFigureSource(view.snapshot);
      return binding.source === 'figure' && hasGeneralBase(figure) && figure.base.kind === 'parallelogram';
    },
    *select() {
      yield [];
    },
  },
  hypotheses: () => [],
  conclude(snapshot, binding) {
    const figure = validateFigureSource(snapshot);
    if (binding.source !== 'figure' || !hasGeneralBase(figure) || figure.base.kind !== 'parallelogram') return null;
    const [a, b, c, d] = figure.base.cycle;
    return result(
      { kind: 'shape', cycle: figure.base.cycle, property: 'parallelogram' },
      { kind: 'equal-directed-segments', first: [a, b], second: [d, c] },
      { kind: 'parallel-directions', first: [a, b], second: [d, c] },
      { kind: 'equal-directed-segments', first: [a, d], second: [b, c] },
      { kind: 'parallel-directions', first: [a, d], second: [b, c] },
    );
  },
});
export const definitionGeneralBase = paidRule(baseSchema, baseBindings);
const extrusionSchema = makeRule({
  id: 'definition.general-extrusion',
  family: 'definition',
  chapter: 'polyhedra',
  cost: 0,
  *bindings() {},
  bound: {
    domain: (view, binding) => binding.source === 'figure' && source(view.snapshot)?.kind === 'general-prism',
    *select() {
      yield [];
    },
  },
  hypotheses: () => [],
  conclude(snapshot, binding) {
    const figure = source(snapshot);
    if (binding.source !== 'figure' || figure?.kind !== 'general-prism') return null;
    const b = figure.base.cycle,
      t = figure.top;
    const claims: Claim[] = [];
    const pair = (first: readonly [string, string], second: readonly [string, string]) =>
      claims.push({ kind: 'equal-directed-segments', first, second }, { kind: 'parallel-directions', first, second });
    for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) pair([b[i], t[i]], [b[j], t[j]]);
    for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) pair([b[i], b[j]], [t[i], t[j]]);
    return result(...claims);
  },
});
export const definitionGeneralExtrusion = paidRule(extrusionSchema, extrusionBindings);
const heightSchema = makeRule({
  id: 'definition.general-height',
  family: 'definition',
  chapter: 'polyhedra',
  cost: 0,
  bindings: heightBindings,
  bound: {
    domain: (view, binding) => heightSource(view.snapshot, binding) !== null,
    *select(view, binding) {
      const expected = heightPremises(view.snapshot, binding);
      const actual = expected && boundPremises(view, expected);
      if (actual) yield actual;
    },
  },
  hypotheses: heightPremises,
  conclude(snapshot, binding) {
    const figure = heightSource(snapshot, binding);
    return figure
      ? result(
          { kind: 'line-perp-plane', line: line(binding.apex, binding.foot), plane: binding.base },
          { kind: 'length-sq', segment: line(binding.apex, binding.foot), value: radSquare(figure.vertical.value) },
        )
      : null;
  },
});
export const definitionGeneralHeight = paidRule(heightSchema, heightBindings);
export const GENERAL_DEFINITION_RULES: RuleRegistry = Object.freeze([
  definitionGeneralBase,
  definitionGeneralExtrusion,
  definitionGeneralHeight,
]);
