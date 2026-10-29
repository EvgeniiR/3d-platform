import { parseExact } from '../../../math/parse';
/** Open distance schemes; coordinates propose roles and original checkers discharge every hypothesis. */
import { canonicalLine } from '../../claim/identity';
import { vDot, vSub, vEq } from '../../../math/vec3';
import { radIsZero, radEq } from '../../../math/rad';
import type { BackwardObligation, ClaimPattern, LineRef } from '../../claim/types';
import type { StructuralIndex, PlaneInput } from '../structure/types';
import type { TechniqueProposal, TechniqueProposalWork } from './types';
import { techniqueObjects, techniqueMetricFrame } from './objects';
import { normalWitnesses } from './normalWitnesses';
import type { SectionRole } from './pointPlaneSection';
export const line = (...ends: [string, string]) => canonicalLine(ends);
export const length = (a: string, b: string): ClaimPattern => ({ kind: 'length-sq', segment: line(a, b) });
export const on = (point: string, line: LineRef): ClaimPattern => ({ kind: 'on-line', point, line });
export const member = (point: string, plane: string): ClaimPattern => ({ kind: 'in-plane', point, plane });
export const contained = (line: LineRef, plane: string): ClaimPattern => ({ kind: 'line-in-plane', line, plane });
export const orthogonal = (first: LineRef, second: LineRef): ClaimPattern => ({ kind: 'orthogonal-directions', first, second });
export function distanceScheme(index: StructuralIndex, work: TechniqueProposalWork) {
  const objects = techniqueObjects(index),
    rows: TechniqueProposal['rows'][number][] = [],
    normals: NonNullable<TechniqueProposal['normalGoals']>[number][] = [],
    segments: LineRef[] = [],
    formulaTargets: ClaimPattern[] = [];
  let requestedFrame: readonly string[] | undefined;
  const metricFrame = (points: readonly string[]) => {
    requestedFrame = [...new Set([...(requestedFrame ?? []), ...points])];
  };
  const add = (target: ClaimPattern, binding: BackwardObligation['binding'], premises: readonly ClaimPattern[]) => {
    const row = { target, obligation: { binding, premises, conditions: [] } };
    if (!work.retain || work.retain(row)) rows.push(row);
  };
  const normal = (carrier: LineRef, plane: PlaneInput) => {
    const p = objects.plane(plane);
    const g = { kind: 'line-perp-plane' as const, line: carrier, plane: p };
    normals.push(g);
    rows.push(...normalWitnesses(index, objects, carrier, plane, work));
    return g;
  };
  const altitude = (point: string, carrier: LineRef, chosen?: string) => {
    const positions = [point, ...carrier].map((p) => index.position(p));
    const right = positions.every(Boolean) && radIsZero(vDot(vSub(positions[1]!, positions[0]!), vSub(positions[2]!, positions[0]!)));
    const known = chosen ?? (right ? null : index.footOnLine(point, carrier));
    const foot = known ? objects.point(known, 'H') : objects.construct({ kind: 'foot-line', point, line: carrier }, 'H');
    const target = length(point, foot),
      footClaim = { kind: 'foot-line' as const, point, line: carrier, foot };
    formulaTargets.push(target);
    const ends = [...carrier];
    for (const at of [point, ...carrier]) {
      const others = [point, ...carrier].filter((p) => p !== at);
      if (others.length !== 2) continue;
      const ps = [at, ...others].map((p) => index.position(p));
      if (ps.some((p) => !p)) continue;
      if (!radIsZero(vDot(vSub(ps[1]!, ps[0]!), vSub(ps[2]!, ps[0]!)))) continue;
      // The altitude from the right vertex is a checked compound school theorem.
      if (at === point)
        add(target, { kind: 'metric.right-triangle-altitude', at, a: ends[0], b: ends[1], foot }, [
          orthogonal(line(at, ends[0]), line(at, ends[1])),
          length(at, ends[0]),
          length(at, ends[1]),
          length(...carrier),
          footClaim,
        ]);
    }
    add(target, { kind: 'metric.foot-line-lengths', point, a: carrier[0], b: carrier[1], foot }, [
      footClaim,
      length(...carrier),
      length(point, carrier[0]),
      length(point, carrier[1]),
    ]);
    const definition = index.base.points[foot]?.definition ?? objects.auxiliaries[foot]?.definition;
    if (definition && (definition.kind === 'midpoint' || definition.kind === 'division')) {
      const half = definition.kind === 'midpoint' ? parseExact('1/2') : definition.t;
      if (radEq(half, parseExact('1/2'))) {
        // A point introduced on another carrier still needs a checked midpoint relation on this altitude's base.
        const premises: ClaimPattern[] = [
          { kind: 'division', point: foot, a: carrier[0], b: carrier[1], t: half },
          length(point, carrier[0]),
          length(point, carrier[1]),
          length(...carrier),
        ];
        const binding = { kind: 'metric.isosceles-altitude' as const, vertex: point, a: carrier[0], b: carrier[1], midpoint: foot };
        add(target, binding, premises);
        add(orthogonal(line(point, foot), carrier), binding, premises);
      }
    }
    segments.push(carrier, line(point, carrier[0]), line(point, carrier[1]), line(point, foot));
    return foot;
  };
  const footDistance = (point: string, plane: PlaneInput, known?: string) => {
    const p = objects.plane(plane),
      candidate = known ?? index.foot(point, plane);
    if (!candidate || candidate === point) return null;
    const foot = objects.point(candidate, 'H');
    normal(line(point, foot), plane);
    const target = { kind: 'distance-sq' as const, point, plane: p };
    add(target, { kind: 'distance.from-foot', point, plane: p, foot }, [
      { kind: 'foot-plane', point, plane: p, foot },
      length(point, foot),
    ]);
    segments.push(line(point, foot));
    return { target, foot };
  };
  const nativeDistance = (point: string, plane: PlaneInput) => {
    const foot = index.foot(point, plane);
    if (!foot || foot === point || index.base.points[foot]?.origin !== 'given') return;
    const p = objects.plane(plane);
    objects.point(foot);
    normal(line(point, foot), plane);
    segments.push(line(point, foot));
    add({ kind: 'distance-sq', point, plane: p }, { kind: 'distance.perpendicular', point, foot, plane: p }, [
      member(foot, p),
      { kind: 'line-perp-plane', line: line(point, foot), plane: p },
      length(point, foot),
    ]);
  };
  const sectionDistance = (point: string, plane: PlaneInput, role: SectionRole, normalDeclared = false) => {
    const p = objects.plane(plane),
      section = objects.plane(role.section),
      trace = role.trace.map((p) => objects.point(p)) as unknown as LineRef;
    objects.point(point);
    role.normal.forEach((p) => objects.point(p));
    if (!normalDeclared) normal(role.normal, role.section);
    const foot = altitude(point, trace),
      alt = line(point, foot);
    const perpendicular = { kind: 'planes-perpendicular' as const, first: p, second: section };
    add(perpendicular, { kind: 'perpendicular.planes', first: p, second: section, line: role.normal }, [
      contained(role.normal, p),
      { kind: 'line-perp-plane', line: role.normal, plane: section },
    ]);
    const norm = { kind: 'line-perp-plane' as const, line: alt, plane: p };
    add(norm, { kind: 'perpendicular.plane-section', first: section, second: p, edge: trace, line: alt, at: foot }, [
      perpendicular,
      contained(trace, section),
      contained(trace, p),
      contained(alt, section),
      orthogonal(alt, trace),
      on(foot, trace),
      on(foot, alt),
    ]);
    const target = { kind: 'distance-sq' as const, point, plane: p };
    add(target, { kind: 'distance.from-foot', point, plane: p, foot }, [
      { kind: 'foot-plane', point, plane: p, foot },
      length(point, foot),
    ]);
    return { target, foot };
  };
  const parallelEvidence = (first: LineRef, second: LineRef): ClaimPattern[] => {
    const result: ClaimPattern[] = [{ kind: 'parallel-directions', first, second }];
    for (const a of [first, [first[1], first[0]] as LineRef])
      for (const b of [second, [second[1], second[0]] as LineRef]) {
        if (!work.spend()) return result;
        const ps = [...a, ...b].map((p) => index.position(p));
        if (ps.every(Boolean) && vEq(vSub(ps[1]!, ps[0]!), vSub(ps[3]!, ps[2]!)))
          result.push({ kind: 'equal-directed-segments', first: a, second: b });
      }
    return result;
  };
  const parallel = (first: LineRef, second: LineRef) => {
    const target = { kind: 'parallel-directions' as const, first, second };
    for (const [carrier, other] of [
      [first, second],
      [second, first],
    ] as const) {
      const anchors = index.onLine(carrier).filter((p) => index.base.points[p]);
      for (let i = 0; i < anchors.length; i++)
        for (let j = i + 1; j < anchors.length; j++) {
          if (!work.spend()) return;
          const via = line(anchors[i], anchors[j]);
          if (JSON.stringify(via) === JSON.stringify(carrier) || JSON.stringify(via) === JSON.stringify(other)) continue;
          const related = { kind: 'parallel-directions' as const, first: carrier, second: via };
          add(
            related,
            { kind: 'parallel.on-line', first: carrier, second: via },
            carrier.map((point) => on(point, via)),
          );
          for (const relation of parallelEvidence(via, other))
            add(target, { kind: 'parallel.transitive', first: carrier, via, second: other }, [related, relation]);
        }
    }
  };
  const finish = (root: ClaimPattern): TechniqueProposal => ({
    root,
    formulaTargets,
    ...(requestedFrame ? { exactMetricFrame: true as const } : {}),
    auxiliaries: objects.auxiliaries,
    planes: objects.planes,
    rows,
    normalGoals: normals,
    metricFrame:
      requestedFrame ??
      techniqueMetricFrame(
        index,
        objects,
        segments,
        [...new Set(segments.flat())].filter((point) => !!index.position(point)),
        work,
      ),
  });

  return {
    objects,
    add,
    normal,
    altitude,
    footDistance,
    nativeDistance,
    sectionDistance,
    finish,
    segments,
    rows,
    parallel,
    parallelEvidence,
    metricFrame,
  };
}
