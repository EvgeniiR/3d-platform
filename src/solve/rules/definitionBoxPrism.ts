import { radEq } from '../../math/rad';
import { compare, factKey } from '../claim/identity';
import type { Claim, LineRef, ProofSnapshot, Square } from '../claim/types';
import { line, makeRule, orthogonal, result } from './pilotIncidence';
import { validateFigureSource } from './figureSources';

/** A declared native face authorizes its remaining vertices, never coordinate-selected membership. */
export function nativeFaceIncidence(snapshot: ProofSnapshot, cycle: readonly string[]): Claim[] {
  const claims: Claim[] = [];
  for (const [plane, record] of Object.entries(snapshot.planes).sort(([a], [b]) => compare(a, b))) {
    if (!('triple' in record) || !record.triple.every((point) => cycle.includes(point))) continue;
    for (const point of cycle) if (!record.triple.includes(point)) claims.push({ kind: 'in-plane', point, plane });
  }
  return claims;
}
function unique(claims: readonly Claim[]): Claim[] {
  return [...new Map(claims.map((claim) => [factKey(claim), claim])).values()];
}
function equalParallel(first: LineRef, second: LineRef): Claim[] {
  return [
    { kind: 'equal-directed-segments', first, second },
    { kind: 'parallel-directions', first, second },
  ];
}
export const definitionBox = makeRule({
  id: 'definition.box',
  family: 'definition',
  chapter: 'foundations',
  cost: 0,
  *bindings(view) {
    if (view.snapshot.figure?.kind === 'box') yield { kind: 'definition.box', source: 'figure' };
  },
  bound: {
    domain: (view, binding) => binding.source === 'figure' && view.snapshot.figure?.kind === 'box',
    *select() {
      yield [];
    },
  },
  hypotheses: () => [],
  conclude(snapshot, binding) {
    const figure = validateFigureSource(snapshot);
    if (binding.source !== 'figure' || figure?.kind !== 'box') return null;
    const b = figure.bottom,
      t = figure.top;
    // Each group follows one positively directed native axis, independent of display labels.
    const axes: readonly (readonly LineRef[])[] = [
      [
        [b[0], b[1]],
        [b[3], b[2]],
        [t[0], t[1]],
        [t[3], t[2]],
      ],
      [
        [b[0], b[3]],
        [b[1], b[2]],
        [t[0], t[3]],
        [t[1], t[2]],
      ],
      b.map((point, at) => [point, t[at]] as LineRef),
    ];
    const claims: Claim[] = [];
    for (const group of axes)
      for (let i = 0; i < group.length; i++) for (let j = i + 1; j < group.length; j++) claims.push(...equalParallel(group[i], group[j]));
    for (const point of [...b, ...t]) {
      const edges = axes.map((group) => group.find((edge) => edge.includes(point))!);
      for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) claims.push(orthogonal(edges[i], edges[j]));
    }
    const faces: readonly { cycle: readonly string[]; axis: number }[] = [
      { cycle: b, axis: 2 },
      { cycle: t, axis: 2 },
      ...b.map((point, at) => ({ cycle: [point, b[(at + 1) % 4], t[(at + 1) % 4], t[at]], axis: at % 2 === 0 ? 1 : 0 })),
    ];
    for (const { cycle, axis } of faces) {
      // Equal declared adjacent edges make a native rectangle a square; no
      // diagonal length or centre construction is needed for this structural given.
      const adjacent = [0, 1, 2].filter((index) => index !== axis);
      if (figure.mode === 'edges' && radEq(figure.edges[adjacent[0]], figure.edges[adjacent[1]]))
        claims.push({ kind: 'square', cycle: cycle as Square });
      claims.push(...nativeFaceIncidence(snapshot, cycle));
      for (const [plane, record] of Object.entries(snapshot.planes).sort(([a], [b]) => compare(a, b)))
        if ('triple' in record && record.triple.every((point) => cycle.includes(point)))
          for (const edge of axes[axis]) claims.push({ kind: 'line-perp-plane', line: line(...edge), plane });
    }
    return result(...unique(claims));
  },
});
export const definitionPrism = makeRule({
  id: 'definition.prism',
  family: 'definition',
  chapter: 'foundations',
  cost: 0,
  *bindings(view) {
    if (view.snapshot.figure?.kind === 'regular-prism') yield { kind: 'definition.prism', source: 'figure' };
  },
  bound: {
    domain: (view, binding) => binding.source === 'figure' && view.snapshot.figure?.kind === 'regular-prism',
    *select() {
      yield [];
    },
  },
  hypotheses: () => [],
  conclude(snapshot, binding) {
    const figure = validateFigureSource(snapshot);
    if (binding.source !== 'figure' || figure?.kind !== 'regular-prism') return null;
    const b = figure.bottom,
      t = figure.top,
      n = b.length;
    const lateral = b.map((point, at) => [point, t[at]] as LineRef),
      claims: Claim[] = [];
    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n;
      claims.push(...equalParallel([b[i], b[next]], [t[i], t[next]]));
      claims.push(...nativeFaceIncidence(snapshot, [b[i], b[next], t[next], t[i]]));
      for (let j = i + 1; j < n; j++) claims.push(...equalParallel(lateral[i], lateral[j]));
    }
    for (const cycle of [b, t])
      for (const [plane, record] of Object.entries(snapshot.planes).sort(([a], [b]) => compare(a, b)))
        if ('triple' in record && record.triple.every((point) => cycle.includes(point)))
          for (const edge of lateral) claims.push({ kind: 'line-perp-plane', line: line(...edge), plane });
    return result(...unique(claims));
  },
});
