import { RAD_ONE, radDiv, radEq, radIsZero, radSub } from '../../math/rad';
import { factKey } from '../claim/identity';
import { sectionParallelogram } from '../rules/sectionShapes';
/** Native incidence closes through retained divisions and source-admitted parallel directions. */
import type { Claim, LineRef, RuleBinding } from '../claim/types';
import { bindSourceDeclarationPlanes, definitionBox, definitionPrism, sourceDeclarationPlanes } from '../rules/definitionBoxPrism';
import { definitionGeneralBase, definitionGeneralExtrusion } from '../rules/generalDefinitions';
import { definitionOctahedron } from '../rules/definitionOctahedron';
import { definitionRegularBase } from '../rules/definitionRegular';
import { regularParallelChords } from '../rules/parallelProperties';
import { TraceBoundaryBuilder, direction, equal, member, nc, parallel } from './traceBoundaryBuilder';
const sameLine = (a: LineRef, b: LineRef) => a.every((p) => b.includes(p));
const regularCache = new WeakMap<TraceBoundaryBuilder, readonly (readonly string[])[]>();
export function regularNativeCycles(g: TraceBoundaryBuilder) {
  let cycles = regularCache.get(g);
  if (!cycles) {
    cycles = g.native.filter(
      (cycle) =>
        definitionRegularBase.check(
          g.s.snapshot,
          { kind: 'definition.regular-base', source: 'figure', cycle, planes: sourceDeclarationPlanes(g.s.snapshot) },
          [],
        ) !== null,
    );
    regularCache.set(g, cycles);
  }
  return cycles;
}
export function nativeParallelFacts(g: TraceBoundaryBuilder): Claim[] {
  const facts: Claim[] = [];
  for (const rule of [definitionBox, definitionPrism, definitionGeneralBase, definitionGeneralExtrusion, definitionOctahedron]) {
    const binding = bindSourceDeclarationPlanes(g.s.snapshot, { kind: rule.id, source: 'figure' as const } as RuleBinding);
    const checked = rule.check(g.s.snapshot, binding, []);
    if (checked) {
      g.s.add(binding);
      facts.push(...checked.outputs);
    }
  }
  for (const [source, record] of Object.entries(g.base.sources))
    if (record.claim.kind === 'parallel-directions') {
      g.s.add({ kind: 'source.admit', source });
      facts.push(record.claim);
    }
  return facts;
}
const equalityIndex = new WeakMap<readonly Claim[], Map<string, Claim[]>>();
/** Equal directed segments by fact key: a boundary walk asks for the same few keys for every candidate line pair. */
function equalitiesByKey(facts: readonly Claim[]): Map<string, Claim[]> {
  let index = equalityIndex.get(facts);
  if (!index) {
    index = new Map();
    for (const fact of facts) {
      if (fact.kind !== 'equal-directed-segments') continue;
      const key = factKey(fact);
      index.set(key, [...(index.get(key) ?? []), fact]);
    }
    equalityIndex.set(facts, index);
  }
  return index;
}
export function sourceParallel(
  g: TraceBoundaryBuilder,
  first: LineRef,
  second: LineRef,
  facts: readonly Claim[],
  allowDiagonal = false,
  derive = true,
): boolean {
  if (sameLine(first, second)) {
    g.subparallel(first, second);
    return true;
  }
  if (
    facts.some(
      (c) =>
        c.kind === 'parallel-directions' &&
        ((sameLine(c.first, first) && sameLine(c.second, second)) || (sameLine(c.second, first) && sameLine(c.first, second))),
    )
  )
    return true;
  for (const left of facts) {
    if (left.kind !== 'parallel-directions') continue;
    for (const [from, via] of [
      [left.first, left.second],
      [left.second, left.first],
    ] as const) {
      if (!sameLine(from, first) || sameLine(via, second)) continue;
      if (
        facts.some(
          (right) =>
            right.kind === 'parallel-directions' &&
            ((sameLine(right.first, via) && sameLine(right.second, second)) ||
              (sameLine(right.second, via) && sameLine(right.first, second))),
        )
      ) {
        g.transitive(first, via, second);
        return true;
      }
    }
  }
  for (const cycle of regularNativeCycles(g)) {
    if (![...first, ...second].every((p) => cycle.includes(p))) continue;
    const binding = { kind: 'regular.parallel-chords' as const, cycle, first, second };
    const premise: Claim = { kind: 'regular-polygon', cycle };
    if (regularParallelChords.check(g.s.snapshot, binding, [premise])) {
      g.s.add(binding, [premise]);
      return true;
    }
  }
  if (allowDiagonal)
    for (const [a, d] of [first, [first[1], first[0]]] as readonly LineRef[])
      for (const [b, c] of [second, [second[1], second[0]]] as readonly LineRef[]) {
        const cycle = [a, b, c, d] as const;
        if (new Set(cycle).size !== 4) continue;
        const binding = { kind: 'section.parallelogram' as const, cycle };
        for (const equality of equalitiesByKey(facts).get(factKey({ kind: 'equal-directed-segments', first: [a, b], second: [d, c] })) ??
          []) {
          const checked = sectionParallelogram.check(g.s.snapshot, binding, [equality]);
          if (
            !checked ||
            !checked.outputs.some(
              (claim) => claim.kind === 'parallel-directions' && sameLine(claim.first, first) && sameLine(claim.second, second),
            )
          )
            continue;
          g.s.add(binding, [equality]);
          return true;
        }
      }
  for (const c of facts) {
    if (c.kind !== 'parallel-directions') continue;
    for (const [via, end] of [
      [c.first, c.second],
      [c.second, c.first],
    ] as const) {
      if (!sameLine(end, second) || sameLine(via, first)) continue;
      for (const cycle of regularNativeCycles(g)) {
        if (![...first, ...via].every((p) => cycle.includes(p))) continue;
        const binding = { kind: 'regular.parallel-chords' as const, cycle, first, second: via };
        const premise: Claim = { kind: 'regular-polygon', cycle };
        if (!regularParallelChords.check(g.s.snapshot, binding, [premise])) continue;
        g.s.add(binding, [premise]);
        g.transitive(first, via, second);
        return true;
      }
    }
  }
  return derive && (thalesParallel(g, first, second, facts) || thalesParallel(g, second, first, facts));
}
/**
 * `line` lies on a native edge, and `chord` joins two points that divide two other lines through a common apex in the same
 * nonzero ratio, so the chord is parallel to the segment between the far ends (the converse of Thales). When that segment is
 * parallel to the edge by a source fact, `line` and `chord` are parallel by transitivity. Every condition is checked before
 * the first theorem request, so a refusal leaves the construction unchanged.
 */
function thalesParallel(g: TraceBoundaryBuilder, line: LineRef, chord: LineRef, facts: readonly Claim[]): boolean {
  const onEdge = (point: string, edge: LineRef) => {
    const d = g.shares.get(point);
    return edge.includes(point) || (!!d && sameLine([d.a, d.b], edge));
  };
  const edge = g.native
    .flatMap((cycle) => cycle.map((p, at) => [p, cycle[(at + 1) % cycle.length]] as LineRef))
    .find((e) => line.every((p) => onEdge(p, e)));
  const first = g.shares.get(chord[0]),
    second = g.shares.get(chord[1]);
  if (!edge || !first || !second) return false;
  for (const apex of [first.a, first.b]) {
    if (![second.a, second.b].includes(apex)) continue;
    const p = first.a === apex ? first.b : first.a,
      q = second.a === apex ? second.b : second.a;
    if (p === q) continue;
    const firstShare = g.share(chord[0], apex, p),
      secondShare = g.share(chord[1], apex, q);
    if (radIsZero(firstShare.t) || !radEq(firstShare.t, secondShare.t)) continue;
    const far: LineRef = [p, q];
    if (!sourceParallel(g, edge, far, facts, false, false)) continue;
    g.noncollinearTriangle([apex, p, q]);
    g.s.add({ kind: 'section.thales-converse', apex, first: far, second: chord }, [nc([apex, p, q]), firstShare, secondShare]);
    if (!sameLine(edge, line)) {
      g.subparallel(line, edge);
      g.transitive(line, edge, far);
    }
    g.transitive(line, far, chord);
    return true;
  }
  return false;
}

/** Equal shares on translated sides let a chord ending at either share carry a direction to the other face. */
function translatedShareParallel(g: TraceBoundaryBuilder, [h, v]: LineRef, reference: LineRef, facts: readonly Claim[]): boolean {
  const first = g.shares.get(h);
  if (!first || new Set([h, v, ...reference]).size !== 4) return false;
  const equalities = equalitiesByKey(facts);
  for (const [m, w] of [reference, [reference[1], reference[0]]] as const) {
    const second = g.shares.get(m);
    if (!second) continue;
    const nativeShift: LineRef = [v, w];
    for (const [p, q] of [
      [second.a, second.b],
      [second.b, second.a],
    ] as const) {
      const { a, b } = first;
      const corresponding = g.share(m, p, q);
      if (!radEq(first.t, corresponding.t)) continue;
      const bases = equalities.get(factKey(equal([a, b], [p, q])))?.[0];
      const edgeShift: LineRef = [a, p];
      const shift = equalities.get(factKey(equal(edgeShift, nativeShift)))?.[0];
      if (!bases || !shift) continue;
      const shareShift: LineRef = [h, m];
      const parallelogram = { kind: 'section.parallelogram' as const, cycle: [h, m, w, v] as const };
      const side = { kind: 'directed-scale' as const, first: shareShift, second: nativeShift, scale: RAD_ONE };
      if (!sectionParallelogram.check(g.s.snapshot, parallelogram, [side])) continue;
      const kind = radEq(first.t, radSub(RAD_ONE, first.t)) ? 'parallel.midpoint-transfer' : 'section.parallel-division-transfer';
      g.s.add({ kind, a, b, p, q, h, m }, [bases, first, corresponding]);
      g.compose(shareShift, edgeShift, nativeShift, equal(shareShift, edgeShift), shift);
      g.s.add(parallelogram, [side]);
      return true;
    }
  }
  return false;
}

export function extendNativeDirectionTrace(g: TraceBoundaryBuilder, known: ReadonlySet<string>, skip = 0): string | null {
  // A retained nonzero division and two plane memberships also expose its other native endpoint.
  // This adds no point: the inverse relation and transported incidence keep their original theorem ports.
  const native = new Set(g.native.flat());
  for (const division of g.shares.values()) {
    if (!known.has(division.point)) continue;
    for (const [anchor, point] of [
      [division.a, division.b],
      [division.b, division.a],
    ]) {
      if (!known.has(anchor) || known.has(point) || !native.has(point)) continue;
      const share = g.share(division.point, anchor, point);
      // An endpoint share has no inverse ratio: the point is the anchor itself.
      const t = radIsZero(share.t) ? null : radDiv(RAD_ONE, share.t);
      if (!t) continue;
      if (skip-- > 0) continue;
      const inverse = g.solveDivision({ point, a: anchor, b: division.point }, t, [division]);
      g.s.add({ kind: 'incidence.affine', point, carrier: { kind: 'plane', plane: g.question.plane } }, [
        inverse,
        member(anchor, g.question.plane),
        member(division.point, g.question.plane),
      ]);
      return point;
    }
  }
  const facts = nativeParallelFacts(g),
    references = reachedPlaneDirections(g, known);
  for (const through of known)
    for (const point of [...new Set(g.native.flat())]) {
      if (known.has(point)) continue;
      for (const { line: reference, given } of references) {
        const target: LineRef = [through, point];
        if (!sourceParallel(g, target, reference, facts, true) && !translatedShareParallel(g, target, reference, facts)) continue;
        if (skip-- > 0) continue;
        if (!given) g.inDirection(reference, g.question.plane);
        g.s.add({ kind: 'section.parallel-membership', point, through, direction: reference, plane: g.question.plane }, [
          member(through, g.question.plane),
          parallel(target, reference),
          direction(reference, g.question.plane),
        ]);
        return point;
      }
    }
  return null;
}

export interface PlaneDirection {
  readonly line: LineRef;
  /** A given direction is already a source fact of the plane; a chord of two reached points needs its containment proved. */
  readonly given: boolean;
}
/** Directions of the question plane: the given ones, then every chord of two reached points. */
export function reachedPlaneDirections(g: TraceBoundaryBuilder, known: ReadonlySet<string>): readonly PlaneDirection[] {
  const reached = [...known];
  return [
    ...sourcePlaneDirections(g).map((line) => ({ line, given: true })),
    ...reached.flatMap((a, i) => reached.slice(i + 1).map((b) => ({ line: [a, b] as LineRef, given: false }))),
  ];
}

/** A plane specified by parallelism retains directions even before it contains two reached points. */
export function sourcePlaneDirections(g: TraceBoundaryBuilder): readonly LineRef[] {
  const record = g.s.planes[g.question.plane];
  if (!record || !('definition' in record)) return [];
  const definition = record.definition;
  if (definition.form === 'parallel-line') return [definition.line];
  if (definition.form === 'parallel-lines') return definition.lines;
  const [a, b, c] = definition.reference;
  return [
    [a, b],
    [a, c],
    [b, c],
  ];
}
