/** Midpoint quadrilaterals and the bimedians of a box's diagonal parallelograms close central sections. */
import { RAD_ONE, radDiv, radEq, radFromInt } from '../../math/rad';
import { auxiliaryId, canonicalLine } from '../claim/identity';
import { sameDefinition } from '../definitions/declarations';
import type { Claim, LineRef, Square } from '../claim/types';
import type { SectionBoundaryInventory } from '../rules/sectionBoundaryInventory';
import { directedScaleValue } from '../rules/sectionRatios';
import { nativeParallelFacts } from './sourceNativeDirectionClosure';
import { TraceBoundaryBuilder, contained, member, nc, on, parallel } from './traceBoundaryBuilder';

const HALF = radDiv(RAD_ONE, radFromInt(2))!;
type Relation = Extract<Claim, { kind: 'equal-directed-segments' | 'directed-scale' }>;
function frame(g: TraceBoundaryBuilder) {
  const figure = g.base.figure;
  if (figure?.kind !== 'box') return null;
  const vertices = [...figure.bottom, ...figure.top],
    bits = [0, 1, 3, 2, 4, 5, 7, 6];
  const labels = new Map(vertices.map((point, index) => [point, bits[index]]));
  const vertex = (bit: number) => vertices[bits.indexOf(bit)];
  const opposite = (point: string) => vertex(labels.get(point)! ^ 7);
  const edge = ([a, b]: LineRef) => {
    const x = labels.get(a),
      y = labels.get(b);
    if (x === undefined || y === undefined) return false;
    const axis = x ^ y;
    return axis === 1 || axis === 2 || axis === 4;
  };
  return { vertices, labels, vertex, opposite, edge };
}
function unit(g: TraceBoundaryBuilder, first: LineRef, second: LineRef, facts: readonly Claim[]) {
  const relations = facts.filter((claim): claim is Relation => claim.kind === 'equal-directed-segments' || claim.kind === 'directed-scale');
  const direct = relations.find((claim) => radEq(directedScaleValue(claim, first, second) ?? radFromInt(0), RAD_ONE));
  if (direct) return direct;
  const native = frame(g)!;
  const axis = native.labels.get(first[0])! ^ native.labels.get(first[1])!;
  const reference: LineRef = [native.vertex(0), native.vertex(axis)];
  const left = relations.find((claim) => directedScaleValue(claim, first, reference));
  const right = relations.find((claim) => directedScaleValue(claim, reference, second));
  if (!left || !right) throw Error('A native axis needs its original equal-directed declarations');
  const relation = g.compose(first, reference, second, left, right);
  if (!radEq(relation.scale, RAD_ONE)) throw Error('A diagonal parallelogram needs equal oriented sides');
  return relation;
}
export function addBoxParallelogram(g: TraceBoundaryBuilder, cycle: Square, facts: readonly Claim[]): Claim {
  const [a, b, c, d] = cycle;
  const relation = unit(g, [a, b], [d, c], facts);
  g.s.add({ kind: 'section.parallelogram', cycle }, [relation]);
  return { kind: 'shape', cycle, property: 'parallelogram' };
}
function diagonalHalves(g: TraceBoundaryBuilder, point: string, a: string, d: string, facts: readonly Claim[]) {
  const native = frame(g)!;
  const original: Claim = { kind: 'division', point, a, b: d, t: HALF };
  for (const v of native.vertices) {
    const opposite = native.opposite(v);
    if (v === a || v === d || native.labels.get(v)! > native.labels.get(opposite)!) continue;
    let cycle: Square = [a, v, d, opposite];
    if (!native.edge([a, v])) cycle = [v, d, opposite, a];
    const shape = addBoxParallelogram(g, cycle, facts);
    g.s.add({ kind: 'section.diagonal-midpoints', cycle, point }, [shape, original]);
  }
}

export function extendMidpointCentreTrace(g: TraceBoundaryBuilder, known: ReadonlySet<string>, skip = 0): string | null {
  const native = frame(g);
  if (!native) return null;
  const halves = [...known].flatMap((point) => {
    const share = g.shares.get(point);
    return share && radEq(share.t, HALF) && native.edge([share.a, share.b]) ? [share] : [];
  });
  for (const middle of halves)
    for (const [b, c] of [
      [middle.a, middle.b],
      [middle.b, middle.a],
    ])
      for (const first of halves)
        for (const last of halves) {
          if (
            new Set([first.point, middle.point, last.point]).size !== 3 ||
            ![first.a, first.b].includes(b) ||
            ![last.a, last.b].includes(c)
          )
            continue;
          const a = first.a === b ? first.b : first.a,
            d = last.a === c ? last.b : last.a;
          if (new Set([a, b, c, d]).size !== 4 || native.opposite(a) !== d) continue;
          const definition = { kind: 'midpoint' as const, a, b: d };
          const existing =
            Object.entries(g.s.snapshot.points).find(([, record]) => sameDefinition(record.definition, definition))?.[0] ??
            auxiliaryId(definition);
          if (known.has(existing)) continue;
          if (skip-- > 0) continue;
          const point = g.s.addAux(definition, 'O');
          if (!g.s.construct(point)) throw Error('A central section needs its original diagonal midpoint');
          g.register({ kind: 'division', point, a, b: d, t: HALF });
          const inner: LineRef = [first.point, middle.point],
            reference: LineRef = [a, c],
            opposite: LineRef = [point, last.point];
          g.noncollinearTriangle([b, a, c]);
          g.s.add({ kind: 'section.thales-converse', apex: b, first: reference, second: inner }, [
            nc([b, a, c]),
            g.share(first.point, b, a),
            g.share(middle.point, b, c),
          ]);
          g.noncollinearTriangle([d, a, c]);
          g.s.add({ kind: 'section.thales-converse', apex: d, first: reference, second: opposite }, [
            nc([d, a, c]),
            g.share(point, d, a),
            g.share(last.point, d, c),
          ]);
          g.transitive([last.point, point], reference, inner, parallel(opposite, reference), parallel(inner, reference));
          g.inDirection(inner, g.question.plane);
          g.s.add({ kind: 'section.parallel-membership', point, through: last.point, direction: inner, plane: g.question.plane }, [
            member(last.point, g.question.plane),
            parallel([last.point, point], inner),
            { kind: 'direction-in-plane', line: inner, plane: g.question.plane },
          ]);
          diagonalHalves(g, point, a, d, nativeParallelFacts(g));
          return point;
        }
  return null;
}

export function extendOppositeMidpointTrace(
  g: TraceBoundaryBuilder,
  known: ReadonlySet<string>,
  inventory: SectionBoundaryInventory,
  skip = 0,
): string | null {
  const native = frame(g);
  if (!native) return null;
  for (const centre of known) {
    const diagonal = g.shares.get(centre);
    if (
      !diagonal ||
      !native.labels.has(diagonal.a) ||
      !native.labels.has(diagonal.b) ||
      !radEq(diagonal.t, HALF) ||
      native.opposite(diagonal.a) !== diagonal.b
    )
      continue;
    for (const first of known) {
      const share = g.shares.get(first);
      if (!share || !radEq(share.t, HALF) || !native.edge([share.a, share.b])) continue;
      const a = share.a,
        b = share.b,
        c = native.opposite(a),
        d = native.opposite(b);
      const edge: LineRef = [c, d];
      if (
        !inventory.goalEdges.some((candidate) => candidate.every((point) => edge.includes(point))) ||
        [...known].some((point) => {
          const h = g.shares.get(point);
          return h && [h.a, h.b].every((p) => edge.includes(p));
        })
      )
        continue;
      if (skip-- > 0) continue;
      const facts = nativeParallelFacts(g);
      diagonalHalves(g, centre, diagonal.a, diagonal.b, facts);
      const cycle: Square = [a, b, c, d],
        shape = addBoxParallelogram(g, cycle, facts);
      const point = g.s.addAux({ kind: 'midpoint', a: c, b: d }, 'P');
      if (!g.s.construct(point)) throw Error('An opposite corner needs its original edge midpoint');
      const half: Claim = { kind: 'division', point, a: c, b: d, t: HALF };
      g.register(half as Extract<Claim, { kind: 'division' }>);
      g.s.add({ kind: 'section.parallelogram-bimedian', cycle, centre, first, second: point }, [
        shape,
        { kind: 'division', point: centre, a, b: c, t: HALF },
        share,
        half,
      ]);
      const carrier = canonicalLine([first, centre]);
      g.s.add(
        { kind: 'incidence.line-in-plane', line: carrier, plane: g.question.plane },
        carrier.map((vertex) => member(vertex, g.question.plane)),
      );
      g.s.add({ kind: 'incidence.point-on-contained-line', point, line: carrier, plane: g.question.plane }, [
        on(point, carrier),
        contained(carrier, g.question.plane),
      ]);
      g.goals.push({ point, edge });
      g.online(point, edge);
      return point;
    }
  }
  return null;
}
