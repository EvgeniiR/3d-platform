/** Two parallel planes cut by a third: the lines of intersection are parallel. */
import { vCross, vIsZero } from '../../math/vec3';
import { planeTriple } from '../claim/planes';
import { holds } from '../claim/truth';
import type { Claim, LineRef, ProofSnapshot, RuleBinding } from '../claim/types';
import { validateFigureSource } from './figureSources';
import { direction, makeRule, planeNormal, result, sameLine } from './pilotIncidence';

type Binding = Extract<RuleBinding, { kind: 'position.parallel-plane-traces' }>;
const contained = (line: LineRef, plane: string): Claim => ({ kind: 'line-in-plane', line, plane });
type FacePairs = readonly (readonly [readonly string[], readonly string[]])[];
/** A prism over a parallelogram has three pairs of parallel faces: its bases and its two pairs of lateral faces. */
function parallelepipedFaces(bottom: readonly string[], top: readonly string[]): FacePairs {
  const [a, b, c, d] = bottom,
    [e, f, g, h] = top;
  return [
    [bottom, top],
    [
      [a, b, f, e],
      [d, c, g, h],
    ],
    [
      [b, c, g, f],
      [a, d, h, e],
    ],
  ];
}
/** The pairs of opposite faces a prism or a box has by its definition. */
function oppositeFaces(snapshot: ProofSnapshot): FacePairs {
  const figure = validateFigureSource(snapshot);
  if (figure?.kind === 'regular-prism')
    return figure.bottom.length === 4 ? parallelepipedFaces(figure.bottom, figure.top) : [[figure.bottom, figure.top]];
  if (figure?.kind === 'box') return parallelepipedFaces(figure.bottom, figure.top);
  if (figure?.kind !== 'general-prism') return [];
  return figure.base.kind === 'parallelogram' ? parallelepipedFaces(figure.base.cycle, figure.top) : [[figure.base.cycle, figure.top]];
}
const opposite = (snapshot: ProofSnapshot, first: string, second: string) => {
  const [one, other] = [first, second].map((plane) => planeTriple(snapshot, plane));
  const on = (triple: readonly string[] | null | undefined, face: readonly string[]) => !!triple?.every((point) => face.includes(point));
  return oppositeFaces(snapshot).some(([p, q]) => (on(one, p) && on(other, q)) || (on(one, q) && on(other, p)));
};

/** Opposite faces are parallel by the figure's definition; any other pair of planes needs its parallelism proved. */
const premises = (snapshot: ProofSnapshot, { first, second, firstPlane, secondPlane, cutting }: Binding): readonly Claim[] => [
  ...(opposite(snapshot, firstPlane, secondPlane) ? [] : [{ kind: 'planes-parallel' as const, first: firstPlane, second: secondPlane }]),
  contained(first, firstPlane),
  contained(second, secondPlane),
  contained(first, cutting),
  contained(second, cutting),
];
const valid = (snapshot: ProofSnapshot, b: Binding) =>
  !sameLine(b.first, b.second) &&
  !!direction(snapshot, b.first) &&
  !!direction(snapshot, b.second) &&
  [b.firstPlane, b.secondPlane, b.cutting].every((plane) => !!planeNormal(snapshot, plane));

const positionParallelPlaneTraces = makeRule({
  id: 'position.parallel-plane-traces',
  theorem: {
    backwardEarly: true,
    reads: ['planes-parallel', 'line-in-plane'],
    outputKinds: ['parallel-directions'],
    outputs: ({ first, second }) => [{ kind: 'parallel-directions', first, second }],
    dependencies: ({ first, second, firstPlane, secondPlane, cutting }) => ({
      points: [...first, ...second],
      planes: [firstPlane, secondPlane, cutting],
    }),
  },
  backwardKinds: ['parallel-directions'],
  /** The question's plane is the third plane; only a pair of named planes that carry the two lines is offered, and the exact model only selects it. */
  *backward(view) {
    const goal = view.goal,
      cutting = view.snapshot.section?.plane;
    if (!view.early || goal.kind !== 'parallel-directions' || !cutting) return;
    const carries = (line: LineRef, plane: string) =>
      holds(view.snapshot, contained(line, plane) as Extract<Claim, { kind: 'line-in-plane' }>);
    if (!carries(goal.first, cutting) || !carries(goal.second, cutting)) return;
    const planes = Object.keys(view.snapshot.planes).filter((plane) => plane !== cutting);
    for (const firstPlane of planes.filter((plane) => carries(goal.first, plane)))
      for (const secondPlane of planes.filter((plane) => carries(goal.second, plane))) {
        const one = planeNormal(view.snapshot, firstPlane),
          other = planeNormal(view.snapshot, secondPlane);
        if (firstPlane === secondPlane || !one || !other || !vIsZero(vCross(one, other)) || carries(goal.first, secondPlane)) continue;
        if (!view.spend()) return;
        const binding: Binding = {
          kind: 'position.parallel-plane-traces',
          first: goal.first,
          second: goal.second,
          firstPlane,
          secondPlane,
          cutting,
        };
        yield { binding, premises: premises(view.snapshot, binding), conditions: [] };
      }
  },
  family: 'stereometry',
  chapter: 'parallelism',
  cost: 1,
  print: 'step',
  *bindings(view) {
    for (const binding of view.requestedBindings ?? []) {
      if (!view.spend()) return;
      if (binding.kind === 'position.parallel-plane-traces') yield binding;
    }
  },
  bound: {
    domain: ({ snapshot }, binding) => valid(snapshot, binding),
    *select(view, binding) {
      const found = premises(view.snapshot, binding).map((claim) => view.lookup(claim));
      if (found.every((claim): claim is Claim => !!claim) && view.spend()) yield found;
    },
  },
  hypotheses: (snapshot, binding) => (valid(snapshot, binding) ? premises(snapshot, binding) : null),
  conclude: (_snapshot, { first, second }) => result({ kind: 'parallel-directions', first, second }),
});

export const PARALLEL_PLANE_TRACE_RULES = [positionParallelPlaneTraces] as const;
