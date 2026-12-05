/** Equal radii and the common height give congruent lateral right triangles. */
import { RAD_ONE, radEq, radSign, radSub, type Rad } from '../../math/rad';
import { factKey } from '../claim/identity';
import type { Claim, FigureSource, ProofSnapshot, RuleBinding } from '../claim/types';
import { definitionWitnesses } from '../definitions/declarations';
import { holds } from '../claim/truth';
import { homothetyRatios } from './homothetyRatios';
import { validateFigureSource } from './figureSources';
import { boundPremises, findClaim, makeRule, result, sameLine } from './pilotIncidence';

export const sectionPyramidLateralCongruence = makeRule({
  id: 'section.pyramid-lateral-congruence',
  family: 'planimetry',
  chapter: 'polyhedra',
  cost: 2,
  print: 'step',
  *bindings(v) {
    for (const b of v.requestedBindings ?? []) {
      if (!v.spend()) return;
      if (b.kind === 'section.pyramid-lateral-congruence') yield b;
    }
  },
  hypotheses(s, b) {
    const f = validateFigureSource(s);
    if (
      f?.kind !== 'regular-pyramid' ||
      ![3, 4].includes(f.base.length) ||
      f.apex !== b.apex ||
      factKey({ kind: 'regular-polygon', cycle: f.base }) !== factKey({ kind: 'regular-polygon', cycle: b.cycle }) ||
      b.cycle.includes(b.centre) ||
      b.centre === b.apex
    )
      return null;
    return [
      ...b.cycle.map((point) => ({ kind: 'in-plane' as const, point, plane: f.basePlane })),
      { kind: 'not-in-plane', point: b.apex, plane: f.basePlane },
      { kind: 'regular-polygon', cycle: b.cycle },
      { kind: 'polygon-centre', point: b.centre, cycle: b.cycle },
      { kind: 'line-perp-plane', line: [b.apex, b.centre], plane: f.basePlane },
    ];
  },
  conclude(_s, b) {
    if (b.cycle.length === 3) {
      const claims: Claim[] = [];
      for (let i = 0; i < 3; i++)
        for (let j = i + 1; j < 3; j++)
          claims.push(
            { kind: 'equal-length', first: [b.apex, b.cycle[i]], second: [b.apex, b.cycle[j]] },
            { kind: 'equal-length', first: [b.cycle[i], b.cycle[(i + 1) % 3]], second: [b.cycle[j], b.cycle[(j + 1) % 3]] },
          );
      return result(...claims);
    }
    const [a, bb, c, d] = b.cycle;
    return result(
      { kind: 'equal-length', first: [b.apex, a], second: [b.apex, bb] },
      { kind: 'equal-length', first: [b.apex, d], second: [b.apex, c] },
      { kind: 'equal-length', first: [a, d], second: [bb, c] },
    );
  },
});
type Binding = Extract<RuleBinding, { kind: 'section.congruent-cevians' }>;

/** In a regular base, chords with the same cyclic separation have equal length. */
function congruentPyramidTriangles(figure: FigureSource | null, binding: Binding): boolean {
  if (figure?.kind !== 'regular-pyramid') return false;
  const separation = ([apex, a, b]: Binding['firstTriangle']) => {
    const first = figure.base.indexOf(a),
      second = figure.base.indexOf(b);
    if (apex !== figure.apex || first < 0 || second < 0 || first === second) return 0;
    const steps = Math.abs(first - second);
    return Math.min(steps, figure.base.length - steps);
  };
  const steps = separation(binding.firstTriangle);
  return steps > 0 && steps === separation(binding.secondTriangle);
}

function interiorShare(t: Rad): boolean {
  return radSign(t) > 0 && radSign(radSub(RAD_ONE, t)) > 0;
}

function premises(snapshot: ProofSnapshot, b: Binding, f: readonly Claim[]): readonly Claim[] | null {
  const [o, a, v] = b.firstTriangle,
    [p, c, w] = b.secondTriangle;
  if (new Set([o, a, v]).size !== 3 || new Set([p, c, w]).size !== 3 || b.first === b.second) return null;
  const first = findClaim(f, 'division', (d) => d.point === b.first && sameLine([d.a, d.b], [o, a]));
  const second = findClaim(f, 'division', (d) => d.point === b.second && sameLine([d.a, d.b], [p, c]));
  if (!first || !second) return null;
  const t = first.a === o ? first.t : radSub(RAD_ONE, first.t),
    u = second.a === p ? second.t : radSub(RAD_ONE, second.t);
  if (!radEq(t, u) || !interiorShare(t)) return null;
  if (b.source === 'regular-pyramid') return congruentPyramidTriangles(validateFigureSource(snapshot), b) ? [first, second] : null;
  return [
    { kind: 'equal-length', first: [o, a], second: [p, c] },
    { kind: 'equal-length', first: [o, v], second: [p, w] },
    { kind: 'equal-length', first: [a, v], second: [c, w] },
    first,
    second,
  ];
}
export const sectionCongruentCevians = makeRule({
  id: 'section.congruent-cevians',
  theorem: {
    backwardEarly: true,
    backwardFacts: ['division'],
    outputKinds: ['equal-length'],
    reads: ['division', 'equal-length'],
    outputs: ({ firstTriangle, secondTriangle, first, second }) => [
      { kind: 'equal-length', first: [firstTriangle[2], first], second: [secondTriangle[2], second] },
    ],
    dependencies: ({ firstTriangle, secondTriangle, first, second }) => ({
      points: [...firstTriangle, ...secondTriangle, first, second],
      planes: [],
    }),
  },
  backwardKinds: ['equal-length'],
  *backward(view) {
    const { goal, snapshot } = view,
      figure = snapshot.figure;
    if (goal.kind !== 'equal-length' || figure?.kind !== 'regular-pyramid' || sameLine(goal.first, goal.second)) return;
    const endpoints = (segment: typeof goal.first) => {
      const vertex = segment.find((point) => figure.base.includes(point)),
        cut = segment.find((point) => point !== figure.apex && !figure.base.includes(point));
      return vertex && cut ? { vertex, cut } : null;
    };
    const first = endpoints(goal.first),
      second = endpoints(goal.second);
    if (!first || !second || first.cut === second.cut) return;
    const { apex, base } = figure;
    const checked = view.factsOfKind?.('division') ?? view.facts ?? [];
    for (const [{ cut, vertex }, opposite] of [
      [first, second],
      [second, first],
    ] as const) {
      const definition = snapshot.points[cut]?.definition;
      for (const claim of [...(definition ? definitionWitnesses(cut, definition) : []), ...checked]) {
        if (!view.spend()) return;
        if (claim.kind !== 'division' || claim.point !== cut) continue;
        if (claim.a !== apex && claim.b !== apex) continue;
        const end = claim.a === apex ? claim.b : claim.a,
          t = claim.a === apex ? claim.t : radSub(RAD_ONE, claim.t);
        if (!base.includes(end) || end === vertex || !interiorShare(t)) continue;
        for (const other of base) {
          if (!view.spend()) return;
          if (other === opposite.vertex || other === end) continue;
          const binding: Binding = {
            kind: 'section.congruent-cevians',
            source: 'regular-pyramid',
            firstTriangle: [apex, end, vertex],
            secondTriangle: [apex, other, opposite.vertex],
            first: cut,
            second: opposite.cut,
          };
          if (!congruentPyramidTriangles(figure, binding)) continue;
          const needed: Claim = { kind: 'division', point: binding.second, a: apex, b: other, t };
          if (holds(snapshot, needed)) yield { binding, premises: [claim, needed], conditions: [] };
        }
      }
    }
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 3,
  print: 'step',
  *bindings(v) {
    for (const b of v.requestedBindings ?? []) {
      if (!v.spend()) return;
      if (b.kind === 'section.congruent-cevians') yield b;
    }
  },
  bound: {
    domain: () => true,
    *select(v, b) {
      const e = premises(
          v.snapshot,
          b,
          v.facts.map((f) => f.claim),
        ),
        p = e && boundPremises(v, e);
      if (p) yield p;
    },
  },
  hypotheses: (snapshot, binding, facts) => premises(snapshot, binding, facts),
  conclude: (_s, b) => result({ kind: 'equal-length', first: [b.firstTriangle[2], b.first], second: [b.secondTriangle[2], b.second] }),
});
/** A homothety takes equal lateral edges of a regular pyramid to equal sides of the cut.
 * Incidence only chooses the candidate rays; the same signed division on all three is proved. */
export const homotheticLateralEdges = makeRule({
  id: 'section.homothetic-lateral-edges',
  family: 'planimetry',
  chapter: 'polyhedra',
  cost: 1,
  print: 'step',
  theorem: {
    backwardEarly: true,
    backwardFacts: ['division'],
    outputKinds: ['equal-length'],
    reads: ['division'],
    outputs: ({ image: [k, p, q] }) => [{ kind: 'equal-length', first: [k, p], second: [k, q] }],
    dependencies: ({ centre, image, reference }) => ({ points: [centre, ...image, ...reference], planes: [] }),
  },
  backwardKinds: ['equal-length'],
  *backward(view) {
    const goal = view.goal,
      figure = view.snapshot.figure;
    if (goal.kind !== 'equal-length' || figure?.kind !== 'regular-pyramid') return;
    const k = goal.first.find((point) => goal.second.includes(point));
    if (!k || sameLine(goal.first, goal.second)) return;
    const p = goal.first.find((point) => point !== k)!,
      q = goal.second.find((point) => point !== k)!;
    const image = [k, p, q] as const;
    if (image.some((point) => figure.apex === point || figure.base.includes(point))) return;
    for (const centre of figure.base) {
      if (!view.spend()) return;
      const rayContains = (point: string, end: string) =>
        end !== centre && holds(view.snapshot, { kind: 'on-line', point, line: [centre, end] });
      if (!rayContains(k, figure.apex)) continue;
      const a = figure.base.find((end) => rayContains(p, end));
      const b = figure.base.find((end) => rayContains(q, end));
      if (!a || !b || a === b) continue;
      const reference = [figure.apex, a, b] as const;
      const given = (view.factsOfKind?.('division') ?? view.facts ?? []).find((claim) => {
        if (claim.kind !== 'division') return false;
        const i = image.indexOf(claim.point);
        return i >= 0 && sameLine([claim.a, claim.b], [centre, reference[i]]);
      });
      if (given?.kind !== 'division') continue;
      const t = given.a === centre ? given.t : radSub(RAD_ONE, given.t);
      yield {
        binding: { kind: 'section.homothetic-lateral-edges', centre, image, reference },
        premises: image.map((point, i) => ({ kind: 'division' as const, point, a: centre, b: reference[i], t })),
        conditions: [],
      };
    }
  },
  *bindings(view) {
    for (const binding of view.requestedBindings ?? []) {
      if (!view.spend()) return;
      if (binding.kind === 'section.homothetic-lateral-edges') yield binding;
    }
  },
  hypotheses(snapshot, { centre, image, reference }, facts) {
    const figure = validateFigureSource(snapshot),
      [apex, a, b] = reference;
    if (
      figure?.kind !== 'regular-pyramid' ||
      apex !== figure.apex ||
      !figure.base.includes(a) ||
      !figure.base.includes(b) ||
      new Set([centre, ...image, ...reference]).size !== 7
    )
      return null;
    return homothetyRatios(snapshot, centre, image, reference, facts)?.divisions ?? null;
  },
  conclude: (_snapshot, { image: [k, p, q] }) => result({ kind: 'equal-length', first: [k, p], second: [k, q] }),
});
export const SECTION_CONGRUENCE_RULES = [sectionPyramidLateralCongruence, sectionCongruentCevians, homotheticLateralEdges] as const;
