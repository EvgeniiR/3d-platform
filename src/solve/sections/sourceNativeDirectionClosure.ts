import { RAD_ONE, radDiv } from '../../math/rad';
import { factKey } from '../claim/identity';
import { sectionParallelogram } from '../rules/sectionShapes';
/** Native incidence closes through retained divisions and source-admitted parallel directions. */
import type { Claim, LineRef, RuleBinding } from '../claim/types';
import { bindSourceDeclarationPlanes, definitionBox, definitionPrism, sourceDeclarationPlanes } from '../rules/definitionBoxPrism';
import { definitionGeneralBase, definitionGeneralExtrusion } from '../rules/generalDefinitions';
import { definitionRegularBase } from '../rules/definitionRegular';
import { regularParallelChords } from '../rules/parallelProperties';
import { TraceBoundaryBuilder, direction, member, parallel } from './traceBoundaryBuilder';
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
  for (const rule of [definitionBox, definitionPrism, definitionGeneralBase, definitionGeneralExtrusion]) {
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
export function sourceParallel(
  g: TraceBoundaryBuilder,
  first: LineRef,
  second: LineRef,
  facts: readonly Claim[],
  allowDiagonal = false,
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
        for (const equality of facts) {
          if (
            equality.kind !== 'equal-directed-segments' ||
            factKey(equality) !== factKey({ kind: 'equal-directed-segments', first: [a, b], second: [d, c] })
          )
            continue;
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
      const share = g.share(division.point, anchor, point),
        t = radDiv(RAD_ONE, share.t);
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
    reached = [...known];
  const references = [
    ...sourcePlaneDirections(g).map((line) => ({ line, given: true })),
    ...reached.flatMap((a, i) => reached.slice(i + 1).map((b) => ({ line: [a, b] as LineRef, given: false }))),
  ];
  for (const through of reached)
    for (const point of [...new Set(g.native.flat())]) {
      if (known.has(point)) continue;
      for (const { line: reference, given } of references) {
        const target: LineRef = [through, point];
        if (!sourceParallel(g, target, reference, facts)) continue;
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
