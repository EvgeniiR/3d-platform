/** Two corresponding cuts of equilateral triangles give equal chords by SAS. */
import { RAD_ONE, radAdd, radDiv, radEq, radMul, radSign, radSqrt, radSquare, radSub, type Rad } from '../../math/rad';
import { vDot, vLenSq, vSub } from '../../math/vec3';
import { figureVertices } from '../claim/sectionTruth';
import { holds, resolvePoint } from '../claim/truth';
import type { Claim, ClaimPattern, LineRef, ProofSnapshot, RuleBinding, Triple } from '../claim/types';
import { boundPremises, findClaim, line, makeRule, result, sameLine } from './pilotIncidence';
import { sectionNativeFaces } from './sectionIncidence';

type Binding = Extract<RuleBinding, { kind: 'metric.congruent-corner-cuts' }>;
type Division = Extract<Claim, { kind: 'division' }>;
type Length = Extract<Claim, { kind: 'length-sq' }>;
const edges = ([at, a, b]: Triple): readonly LineRef[] => [
  [at, a],
  [at, b],
  [a, b],
];
const portion = (cut: Division, from: string) => (cut.a === from ? cut.t : radSub(RAD_ONE, cut.t));
const interior = (t: Rad) => radSign(t) > 0 && radSign(radSub(RAD_ONE, t)) > 0;
const distinct = ({ carriers, chords }: Binding) =>
  carriers.every((face, i) => new Set([...face, ...chords[i]]).size === 5) && !sameLine(...chords);

function operands(
  carrier: Triple,
  chord: LineRef,
  divide: (point: string, edge: LineRef) => Division | undefined,
  measure: (edge: LineRef) => Length | undefined,
) {
  const [firstEdge, secondEdge, opposite] = edges(carrier);
  const first = divide(chord[0], firstEdge);
  const second = divide(chord[1], secondEdge);
  const a = measure(firstEdge);
  const b = measure(secondEdge);
  const c = measure(opposite);
  if (!first || !second || !a || !b || !c || radSign(a.value) <= 0 || !radEq(a.value, b.value) || !radEq(a.value, c.value)) return null;
  const t = portion(first, carrier[0]);
  const u = portion(second, carrier[0]);
  if (!interior(t) || !interior(u)) return null;
  return {
    premises: [first, second, a, b, c] as const,
    first: radMul(radSquare(t), a.value),
    second: radMul(radSquare(u), a.value),
  };
}

function matches(first: { first: Rad; second: Rad }, second: typeof first) {
  return radEq(first.first, second.first) && radEq(first.second, second.second);
}
function hypotheses(binding: Binding, facts: readonly Claim[]) {
  if (!distinct(binding)) return null;
  const split = (point: string, edge: LineRef) =>
    findClaim(facts, 'division', (claim) => claim.point === point && sameLine([claim.a, claim.b], edge));
  const measure = (edge: LineRef) => findClaim(facts, 'length-sq', (claim) => sameLine(claim.segment, edge));
  const first = operands(binding.carriers[0], binding.chords[0], split, measure);
  const second = operands(binding.carriers[1], binding.chords[1], split, measure);
  return first && second && matches(first, second) ? { first, second } : null;
}

export const congruentCornerCuts = makeRule({
  id: 'metric.congruent-corner-cuts',
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 3,
  print: 'step',
  backwardKinds: ['length-sq'],
  *backward(view) {
    const { goal, snapshot } = view;
    if (goal.kind !== 'length-sq') return;
    for (const root of view.requestedGoals?.() ?? []) {
      if (root.kind !== 'triangle-area-sq') continue;
      if (!view.spend()) return;
      if (!goal.segment.every((point) => root.triangle.includes(point))) continue;
      const remaining = root.triangle.find((point) => !goal.segment.includes(point));
      if (!remaining) continue;
      for (const [vertex, opposite] of [goal.segment, [goal.segment[1], goal.segment[0]]] as const) {
        if (holds(snapshot, { kind: 'equal-length', first: goal.segment, second: [opposite, remaining] })) continue;
        const cornerCuts = congruentCornerCutObligation(snapshot, [goal.segment, [vertex, remaining]], view.spend);
        if (cornerCuts) yield cornerCuts;
      }
    }
  },
  theorem: {
    backwardEarly: true,
    outputs: ({ chords }) => chords.map((segment) => ({ kind: 'length-sq', segment })),
    dependencies: ({ carriers, chords }) => ({ points: [...carriers.flat(), ...chords.flat()], planes: [] }),
  },
  *bindings(view) {
    for (const binding of view.requestedBindings ?? []) {
      if (!view.spend()) return;
      if (binding.kind === 'metric.congruent-corner-cuts') yield binding;
    }
  },
  bound: {
    domain: (_view, binding) => distinct(binding),
    *select(view, binding) {
      const divide = (point: string, edge: LineRef) =>
        view.find('division', (claim) => claim.point === point && sameLine([claim.a, claim.b], edge));
      const measure = (segment: LineRef) => [...view.matchingShape({ kind: 'length-sq', segment })][0];
      const first = operands(binding.carriers[0], binding.chords[0], divide, measure);
      const second = operands(binding.carriers[1], binding.chords[1], divide, measure);
      if (!first || !second || !matches(first, second)) return;
      const premises = boundPremises(view, [...first.premises, ...second.premises]);
      if (premises) yield premises;
    },
  },
  hypotheses(_snapshot, binding, facts) {
    const checked = hypotheses(binding, facts);
    return checked ? [...checked.first.premises, ...checked.second.premises] : null;
  },
  conclude(_snapshot, binding, premises) {
    const checked = hypotheses(binding, premises);
    if (!checked) return null;
    const { first, second } = checked.first;
    // Both included angles are 60 degrees. The cosine term is the product of the two sides.
    const product = radSqrt(radMul(first, second));
    if (!product) return null;
    const value = radSub(radAdd(first, second), product);
    return radSign(value) > 0
      ? result(...binding.chords.map(([a, b]) => ({ kind: 'length-sq' as const, segment: line(a, b), value })))
      : null;
  },
});

/** Exact positions propose the two native corner triangles. Their divisions and side lengths remain open proof obligations. */
export function congruentCornerCutObligation(snapshot: ProofSnapshot, chords: readonly [LineRef, LineRef], spend: () => boolean) {
  if (!snapshot.figure) return null;
  const vertices = new Set(figureVertices(snapshot.figure));
  if (chords.some((chord) => chord.some((point) => vertices.has(point)))) return null;
  if (chords.some((chord) => chord.some((point) => !resolvePoint(snapshot, point)))) return null;
  const measured = (segment: LineRef): Length | undefined => {
    const first = resolvePoint(snapshot, segment[0]);
    const second = resolvePoint(snapshot, segment[1]);
    return first && second ? { kind: 'length-sq', segment, value: vLenSq(vSub(first, second)) } : undefined;
  };
  const divide = (point: string, [a, b]: LineRef): Division | undefined => {
    const first = resolvePoint(snapshot, a);
    const second = resolvePoint(snapshot, b);
    const cut = resolvePoint(snapshot, point);
    if (!first || !second || !cut) return;
    const ray = vSub(second, first);
    const t = radDiv(vDot(ray, vSub(cut, first)), vLenSq(ray));
    if (!t || !interior(t)) return;
    const division: Division = { kind: 'division', point, a, b, t };
    return holds(snapshot, division) ? division : undefined;
  };
  const triangularFaces = sectionNativeFaces(snapshot.figure).filter((face): face is Triple => face.length === 3);
  const candidates = (leg: LineRef) => {
    const found: { carrier: Triple; chord: LineRef; evidence: NonNullable<ReturnType<typeof operands>> }[] = [];
    for (const face of triangularFaces) {
      if (!spend()) return [];
      if (leg.some((point) => face.includes(point))) continue;
      for (const at of face) {
        const [a, b] = face.filter((vertex) => vertex !== at);
        for (const carrier of [
          [at, a, b],
          [at, b, a],
        ] as const) {
          if (!spend()) return [];
          const evidence = operands(carrier, leg, divide, measured);
          if (evidence) found.push({ carrier, chord: leg, evidence });
        }
      }
    }
    return found;
  };
  const firsts = candidates(chords[0]);
  if (!firsts.length) return null;
  const seconds = [...candidates(chords[1]), ...candidates([chords[1][1], chords[1][0]])];
  for (const first of firsts)
    for (const second of seconds) {
      if (!spend()) return null;
      if (!matches(first.evidence, second.evidence)) continue;
      const binding: Binding = {
        kind: 'metric.congruent-corner-cuts',
        carriers: [first.carrier, second.carrier],
        chords: [first.chord, second.chord],
      };
      const premises: ClaimPattern[] = [...first.evidence.premises, ...second.evidence.premises].map((claim) =>
        claim.kind === 'division' ? claim : { kind: 'length-sq', segment: claim.segment },
      );
      return { binding, premises, conditions: [] as const };
    }
  return null;
}
