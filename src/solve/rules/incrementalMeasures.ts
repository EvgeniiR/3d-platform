/** General inverse measure roles propose one original theorem at a time; the shared agenda owns all evidence. */
import { parseExact } from '../../math/parse';
import { radEq } from '../../math/rad';
import { canonicalLine, stableKey } from '../claim/identity';
import { factShape } from '../claim/factShape';
import { holds } from '../claim/truth';
import { definitionParents, definitionWitnesses } from '../definitions/declarations';
import { affineScaleRoles, baseHeightRoles } from './tetraVolumeRoles';
import { structuralIndex } from '../planning/structure';
import { acquireIndexedDefinition as acquireMeasureVirtualPoint, acquireSemanticPlane } from './incrementalObjects';
import type { Claim, ClaimPattern, LineRef, RuleBinding, Triple } from '../claim/types';
import type { IncrementalGeometryCursor, IncrementalGeometryEvent, IncrementalGeometryView } from './incrementalGeometry';

const length = (segment: LineRef): ClaimPattern => ({ kind: 'length-sq', segment: canonicalLine(segment) });
const on = (point: string, line: LineRef): ClaimPattern => ({ kind: 'on-line', point, line: canonicalLine(line) });
const member = (point: string, plane: string): ClaimPattern => ({ kind: 'in-plane', point, plane });
const perpendicular = (first: LineRef, second: LineRef): ClaimPattern => ({
  kind: 'orthogonal-directions',
  first: canonicalLine(first),
  second: canonicalLine(second),
});
const row = (binding: RuleBinding, premises: readonly ClaimPattern[]): IncrementalGeometryEvent => ({
  kind: 'row',
  obligation: { binding, premises, conditions: [] },
});

export { acquireIndexedDefinition as acquireMeasureVirtualPoint } from './incrementalObjects';

/** Definition witnesses and retained checked shares offer the same division roles. */
function divisionsAt(view: IncrementalGeometryView, point: string): readonly Extract<Claim, { kind: 'division' }>[] {
  const snapshot = view.snapshot(),
    record = snapshot.points[point];
  const candidates = [...(record ? definitionWitnesses(point, record.definition) : []), ...(view.facts?.() ?? [])];
  const seen = new Set<string>();
  return candidates.filter((claim): claim is Extract<Claim, { kind: 'division' }> => {
    if (claim.kind !== 'division' || claim.point !== point) return false;
    const key = stableKey(claim);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function* triangleAreas(view: IncrementalGeometryView): IncrementalGeometryCursor {
  if (view.goal.kind !== 'triangle-area-sq') return;
  const triangle = view.goal.triangle,
    snapshot = view.snapshot();
  // Common-height subdivision opens its parent area; no whole reduction path or metric script is prepared.
  for (const point of triangle) {
    if (!view.spend()) return;
    const record = snapshot.points[point];
    if (!record) continue;
    for (const division of divisionsAt(view, point)) {
      if (division.kind !== 'division') continue;
      const endpoint = [division.a, division.b].find((id) => triangle.includes(id));
      const fixed = triangle.find((id) => id !== point && id !== endpoint);
      if (!endpoint || !fixed || [division.a, division.b].includes(fixed)) continue;
      yield row({ kind: 'area.edge-scale', fixed, a: division.a, b: division.b, point }, [
        division,
        { kind: 'triangle-area-sq', triangle: [fixed, division.a, division.b] },
      ]);
    }
  }
  // Altitude acquisition supplies a definition only; on-line, perpendicularity and both lengths stay open.
  for (const vertex of triangle) {
    if (!view.spend()) return;
    const line = canonicalLine(triangle.filter((point) => point !== vertex) as unknown as LineRef);
    const foot = yield { kind: 'acquire', request: { kind: 'foot-line', point: vertex, line, preferredName: 'H' } };
    if (!foot || foot === vertex) continue;
    yield row({ kind: 'area.base-altitude', triangle, vertex, foot }, [
      on(foot, line),
      perpendicular([vertex, foot], line),
      length(line),
      length([vertex, foot]),
    ]);
  }
}

function* ratios(view: IncrementalGeometryView): IncrementalGeometryCursor {
  if (view.goal.kind !== 'length-ratio-sq' || !view.spend()) return;
  const { numerator, denominator } = view.goal;
  const needed = new Set<string>(),
    visit = (point: string) => {
      if (needed.has(point)) return;
      needed.add(point);
      const definition = view.snapshot().points[point]?.definition;
      if (definition) definitionParents(definition).forEach(visit);
    };
  [...numerator, ...denominator].forEach(visit);
  for (const [source, record] of Object.entries(view.snapshot().sources)) {
    if (!view.spend()) return;
    if (record.claim.kind === 'division' && needed.has(record.claim.point)) yield row({ kind: 'source.admit', source }, []);
  }
  yield row({ kind: 'measure.ratio-lengths', numerator, denominator }, [length(numerator), length(denominator)]);
  for (const [first, second] of [
    [numerator, denominator],
    [denominator, numerator],
  ] as const) {
    if (!view.spend()) return;
    yield row({ kind: 'measure.ratio-scale', numerator, denominator }, [{ kind: 'equal-directed-segments', first, second }]);
  }
  for (const candidate of ratioRelations(view, numerator, denominator))
    yield row({ kind: 'measure.ratio-scale', numerator, denominator }, [candidate.claim]);
  const same = (a: LineRef, b: LineRef) => stableKey(canonicalLine(a)) === stableKey(canonicalLine(b));
  for (const claim of view.facts?.() ?? []) {
    if (!view.spend()) return;
    if (
      (claim.kind === 'directed-scale' || claim.kind === 'equal-directed-segments') &&
      ((same(claim.first, numerator) && same(claim.second, denominator)) ||
        (same(claim.second, numerator) && same(claim.first, denominator)))
    )
      yield row({ kind: 'measure.ratio-scale', numerator, denominator }, [claim]);
  }
}

/** Numerical shares come only from original definition/theorem checks, never coordinate ratios. */
function* ratioRelations(
  view: IncrementalGeometryView,
  first: LineRef,
  second: LineRef,
): Iterable<{ claim: Extract<Claim, { kind: 'directed-scale' }>; binding: RuleBinding; premises: readonly Claim[] }> {
  const snapshot = view.snapshot(),
    lines = [first, second] as const;
  const same = (a: LineRef, b: LineRef) => stableKey(canonicalLine(a)) === stableKey(canonicalLine(b));
  const divisions = (point: string) => divisionsAt(view, point);
  const attempt = function* (binding: RuleBinding, premises: readonly Claim[]) {
    if (!view.spend()) return;
    const checked = view.rules?.find((rule) => rule.id === binding.kind)?.check(snapshot, binding, premises);
    for (const claim of checked?.outputs ?? []) {
      if (!view.spend()) return;
      if (claim.kind !== 'directed-scale') continue;
      if ((same(claim.first, first) && same(claim.second, second)) || (same(claim.first, second) && same(claim.second, first)))
        yield { claim, binding, premises };
    }
  };
  for (const point of new Set([...first, ...second]))
    for (const division of divisions(point))
      yield* attempt({ kind: 'section.division-scale', division: { point, a: division.a, b: division.b } }, [division]);
  for (const [inner, outer] of [
    [lines[0], lines[1]],
    [lines[1], lines[0]],
  ] as const)
    for (const left of divisions(inner[0]))
      for (const right of divisions(inner[1])) {
        if (!view.spend()) return;
        const apex = [left.a, left.b].find((point) => [right.a, right.b].includes(point));
        if (!apex) continue;
        const a = left.a === apex ? left.b : left.a,
          b = right.a === apex ? right.b : right.a;
        if (a === b || !same([a, b], outer)) continue;
        yield* attempt({ kind: 'section.thales-converse', apex, first: [a, b], second: inner }, [
          { kind: 'noncollinear', triangle: [apex, a, b] },
          left,
          right,
        ]);
      }
}

function* scaledLengths(view: IncrementalGeometryView): IncrementalGeometryCursor {
  if (view.goal.kind !== 'length-sq') return;
  const first = canonicalLine(view.goal.segment),
    candidates = new Map<string, LineRef>();
  const offer = (line: LineRef) => {
    if (line[0] !== line[1] && stableKey(canonicalLine(line)) !== stableKey(first))
      candidates.set(stableKey(canonicalLine(line)), canonicalLine(line));
  };
  for (const point of first) for (const division of divisionsAt(view, point)) offer([division.a, division.b]);
  for (const left of divisionsAt(view, first[0]))
    for (const right of divisionsAt(view, first[1])) {
      if (!view.spend()) return;
      const apex = [left.a, left.b].find((point) => [right.a, right.b].includes(point));
      if (apex) offer([left.a === apex ? left.b : left.a, right.a === apex ? right.b : right.a]);
    }
  const emitted = new Set<string>();
  const emit = function* (claim: Extract<Claim, { kind: 'directed-scale' | 'equal-directed-segments' }>, second: LineRef) {
    const key = stableKey([claim, second]);
    if (emitted.has(key) || !view.spend()) return;
    emitted.add(key);
    yield row({ kind: 'section.scale-length', first, second }, [claim, length(second)]);
  };
  for (const claim of view.facts?.() ?? []) {
    if (claim.kind !== 'directed-scale' && claim.kind !== 'equal-directed-segments') continue;
    const same = (line: LineRef) => stableKey(canonicalLine(line)) === stableKey(first);
    if (same(claim.first)) yield* emit(claim, claim.second);
    else if (same(claim.second)) yield* emit(claim, claim.first);
  }
  for (const second of candidates.values()) for (const relation of ratioRelations(view, first, second)) yield* emit(relation.claim, second);
}

function* exactScaleRelations(view: IncrementalGeometryView): IncrementalGeometryCursor {
  if (view.goal.kind !== 'directed-scale') return;
  for (const candidate of ratioRelations(view, view.goal.first, view.goal.second))
    if (factShape(candidate.claim) === factShape(view.goal)) yield row(candidate.binding, candidate.premises);
}

function* tetrahedra(view: IncrementalGeometryView): IncrementalGeometryCursor {
  if (view.goal.kind !== 'tetra-volume-sq') return;
  const tetra = view.goal.tetra,
    snapshot = view.snapshot(),
    seen = new Set<string>();
  for (const point of Object.keys(snapshot.points))
    for (const division of divisionsAt(view, point)) {
      if (!view.spend()) return;
      if (division.kind !== 'division') continue;
      for (const [a, b] of [
        [division.a, division.b],
        [division.b, division.a],
      ] as const)
        for (const vertex of tetra.filter((id) => id === point || id === b)) {
          const fixed = tetra.filter((id) => id !== vertex) as unknown as Triple;
          if (fixed.includes(point) || fixed.includes(b)) continue;
          const existing = Object.keys(view.snapshot().planes).find((plane) =>
            [a, ...fixed].every((id) => holds(view.snapshot(), member(id, plane) as Extract<ClaimPattern, { kind: 'in-plane' }>)),
          );
          const plane = existing ?? (yield* acquireSemanticPlane(view, fixed));
          if (!plane || !holds(view.snapshot(), member(a, plane) as Extract<ClaimPattern, { kind: 'in-plane' }>)) continue;
          const binding = { kind: 'volume.affine-scale' as const, fixed, a, b, point, plane },
            key = stableKey([binding, vertex]);
          if (seen.has(key)) continue;
          seen.add(key);
          const parent = vertex === point ? b : point;
          yield row(binding, affineScaleRoles(binding, plane, division, { kind: 'tetra-volume-sq', tetra: [parent, ...fixed] }));
        }
    }
  for (const apex of tetra) {
    if (!view.spend()) return;
    const base = tetra.filter((point) => point !== apex) as unknown as Triple;
    const planes = Object.keys(view.snapshot().planes).filter((plane) =>
      base.every((point) => holds(view.snapshot(), member(point, plane) as Extract<ClaimPattern, { kind: 'in-plane' }>)),
    );
    if (!planes.length) {
      const plane = yield* acquireSemanticPlane(view, base);
      if (plane) planes.push(plane);
    }
    for (const plane of planes) {
      if (!view.spend()) return;
      const current = view.snapshot(),
        index = structuralIndex(current),
        proposed = index.foot(apex, plane);
      const candidates: string[] = [];
      if (proposed) {
        // A triangular centre may use any median. Prefer a semantically admitted midpoint,
        // while its incidence and normal remain original checked obligations below.
        const definition = index.virtual.get(proposed);
        if (definition?.kind === 'division' && radEq(definition.t, parseExact('2/3'))) {
          const parent = index.virtual.get(definition.b) ?? current.points[definition.b]?.definition;
          const carrier = parent?.kind === 'midpoint' ? [definition.a, parent.a, parent.b] : base;
          for (const point of Object.keys(current.points)) {
            const median = divisionsAt(view, point).find(
              (division) => radEq(division.t, parseExact('1/2')) && carrier.includes(division.a) && carrier.includes(division.b),
            );
            if (!median) continue;
            const vertex = carrier.find((id) => id !== median.a && id !== median.b)!;
            const foot = yield {
              kind: 'acquire',
              request: {
                kind: 'definition',
                definition: { kind: 'division', a: vertex, b: point, t: parseExact('2/3') },
                preferredName: 'O',
              },
            };
            if (foot) candidates.push(foot);
          }
        }
        if (!candidates.length) {
          const foot = yield* acquireMeasureVirtualPoint(view, proposed);
          if (foot) candidates.push(foot);
        }
      }
      for (const foot of Object.keys(view.snapshot().points)) {
        if (!view.spend()) return;
        if (
          !candidates.includes(foot) &&
          foot !== apex &&
          holds(view.snapshot(), member(foot, plane) as Extract<ClaimPattern, { kind: 'in-plane' }>) &&
          holds(view.snapshot(), { kind: 'line-perp-plane', line: canonicalLine([apex, foot]), plane })
        )
          candidates.push(foot);
      }
      if (!candidates.length) {
        const foot = yield { kind: 'acquire', request: { kind: 'plane-projection', point: apex, plane, preferredName: 'H' } };
        if (foot) candidates.push(foot);
      }
      for (const foot of candidates) {
        if (!view.spend()) return;
        if (foot === apex) continue;
        const normal: ClaimPattern = { kind: 'line-perp-plane', line: canonicalLine([apex, foot]), plane };
        if (
          !holds(view.snapshot(), member(foot, plane) as Extract<ClaimPattern, { kind: 'in-plane' }>) ||
          !holds(view.snapshot(), normal as Extract<ClaimPattern, { kind: 'line-perp-plane' }>)
        )
          continue;
        const binding = { kind: 'volume.base-height' as const, tetra: [apex, ...base] as const, apex, base, basePlane: plane, foot };
        yield row(binding, baseHeightRoles(binding));
      }
    }
  }
}

export function* incrementalMeasures(view: IncrementalGeometryView): IncrementalGeometryCursor {
  if (view.goal.kind === 'length-sq') yield* scaledLengths(view);
  else if (view.goal.kind === 'length-ratio-sq') yield* ratios(view);
  else if (view.goal.kind === 'triangle-area-sq') yield* triangleAreas(view);
  else if (view.goal.kind === 'tetra-volume-sq') yield* tetrahedra(view);
  else if (view.goal.kind === 'directed-scale') yield* exactScaleRelations(view);
}
