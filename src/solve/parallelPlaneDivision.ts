/** Equal prism-edge shares determine a parallel section and its divisions on every native transversal. */
import { RAD_ONE, radAdd, radEq, radSub } from '../math/rad';
import { vEq } from '../math/vec3';
import { freezeSnapshot } from './claim/identity';
import { holds, resolvePoint } from './claim/truth';
import type { LineRef, RuleBinding, Triple } from './claim/types';
import { prepareSectionSource } from './sections/prepare';
import { TraceBoundaryBuilder, member, nc, parallel, direction } from './sections/traceBoundaryBuilder';
import { solvePreparedPlaneDivision } from './traceSchoolContinuation';
import type { MeasureQuestion } from './measures/types';
import type { MethodSolveOutcome, SolveInput } from './types';

export function prepareParallelPlaneDivision(kind: 'segment-plane-ratio' | 'segment-plane-length', input: SolveInput) {
  if (input.route || (input.method !== 'synthetic' && input.method !== 'traces')) return null;
  const admitted = prepareSectionSource(input, 'section');
  if (admitted.status !== 'ready') return null;
  const { base, context } = admitted,
    f = base.figure!;
  if (f.kind !== 'box' && f.kind !== 'regular-prism' && f.kind !== 'general-prism') return null;
  const bottom = f.kind === 'general-prism' ? f.base.cycle : f.bottom;
  const [from] = input.slots.from,
    [to] = input.slots.to;
  if (![from, to].every((p) => base.points[p.id] && vEq(resolvePoint(base, p.id)!, p.position))) return null;
  const forward = bottom.includes(from.id) && f.top.includes(to.id);
  const a = forward ? from.id : to.id,
    b = forward ? to.id : from.id;
  if (!bottom.includes(a) || !f.top.includes(b)) return null;
  const record = base.planes[base.section!.plane];
  if (!('triple' in record)) return null;
  const g = new TraceBoundaryBuilder(base, base.section!);
  const shares = record.triple.map((p) => {
    const d = g.s.division(p);
    if (!d) return null;
    const at = bottom.findIndex((v, i) => [v, f.top[i]].every((id) => [d.a, d.b].includes(id)));
    return at < 0 ? null : { point: p, at, t: d.a === bottom[at] ? d.t : radSub(RAD_ONE, d.t) };
  });
  if (shares.some((d) => !d) || !shares.every((d) => radEq(d!.t, shares[0]!.t))) return null;
  const t = shares[0]!.t,
    at = f.top.indexOf(b),
    c = bottom[at];
  if (a === c) return null;
  const m = shares.find((d) => d!.at === at)?.point;
  if (!m) return null;
  // The model selects a reference chord; its parallelism remains an open original-theorem obligation.
  let reference: LineRef | null = null;
  for (let i = 0; i < 3 && !reference; i++)
    for (let j = i + 1; j < 3; j++) {
      const edge = [record.triple[i], record.triple[j]] as const;
      if (holds(g.s.snapshot, { kind: 'parallel-directions', first: [a, c], second: edge })) {
        reference = edge;
        break;
      }
    }
  if (!reference) return null;
  // Equal shares of two equal parallel edges: the chord between them is equal and parallel to the segment between the edges' ends.
  const ends = (point: string) => {
    const share = shares.find((d) => d!.point === point)!;
    return { point, from: bottom[share.at], to: f.top[share.at] };
  };
  const [h, n] = reference.map(ends);
  if ([h.from, n.from].every((end) => [a, c].includes(end)))
    g.s.add(
      {
        kind: radEq(radAdd(t, t), RAD_ONE) ? 'parallel.midpoint-transfer' : 'section.parallel-division-transfer',
        a: h.from,
        b: h.to,
        p: n.from,
        q: n.to,
        h: h.point,
        m: n.point,
      },
      [
        { kind: 'equal-directed-segments', first: [h.from, h.to], second: [n.from, n.to] },
        { kind: 'division', point: h.point, a: h.from, b: h.to, t },
        { kind: 'division', point: n.point, a: n.from, b: n.to, t },
      ],
    );
  g.contain(reference, base.section!.plane);
  g.s.add({ kind: 'section.direction-contained', line: reference, plane: base.section!.plane }, [
    { kind: 'line-in-plane', line: reference, plane: base.section!.plane },
  ]);
  g.s.add({ kind: 'section.direction-transfer', line: [a, c], reference, plane: base.section!.plane }, [
    parallel([a, c], reference),
    direction(reference, base.section!.plane),
  ]);
  const bottomPlane = g.facePlane(bottom);
  for (const point of [a, c]) g.inPlane(point, bottomPlane);
  g.s.add({ kind: 'position.native-outside', point: b, plane: bottomPlane, face: bottom });
  const triangle: Triple = [a, c, b];
  g.s.add({ kind: 'incidence.noncollinear-plane', triangle, plane: bottomPlane }, [
    member(a, bottomPlane),
    member(c, bottomPlane),
    { kind: 'not-in-plane', point: b, plane: bottomPlane },
  ]);
  const point = g.s.addAux({ kind: 'division', a, b, t }, 'N');
  if (!g.s.construct(point)) return null;
  const d = g.s.division(point)!,
    md = g.s.division(m)!;
  g.s.add({ kind: 'section.thales-converse', apex: b, first: [a, c], second: [point, m] }, [nc(triangle), d, md]);
  g.s.add({ kind: 'section.parallel-membership', point, through: m, direction: [a, c], plane: base.section!.plane }, [
    member(m, base.section!.plane),
    parallel([m, point], [a, c]),
    direction([a, c], base.section!.plane),
  ]);
  const question: MeasureQuestion =
    kind === 'segment-plane-ratio'
      ? { kind: 'segment-ratio', numerator: [from.id, point], denominator: [point, to.id] }
      : { kind: 'segment-length', segment: [from.id, point] };
  const target: Extract<RuleBinding, { kind: 'measure.trace-meeting' }> = {
    kind: 'measure.trace-meeting',
    point,
    a: from.id,
    b: to.id,
    plane: base.section!.plane,
    measure: kind === 'segment-plane-ratio' ? 'ratio' : 'length',
  };
  g.s.add(target, [
    d,
    member(point, base.section!.plane),
    ...(kind === 'segment-plane-length' ? [{ kind: 'length-sq' as const, segment: [from.id, to.id] as LineRef }] : []),
  ]);
  const { id: _planningId, ...snapshotInput } = g.s.snapshot;
  const snapshot = freezeSnapshot({ ...snapshotInput, admission: base.admission, section: base.section });
  return {
    status: 'ready' as const,
    snapshot,
    context,
    question,
    demands: g.s.demands,
    names: {},
    target,
    route: { kind: 'traces' as const, sections: [] },
  };
}

export function parallelPlaneDivision(kind: 'segment-plane-ratio' | 'segment-plane-length', input: SolveInput): MethodSolveOutcome | null {
  const prepared = prepareParallelPlaneDivision(kind, input);
  return prepared
    ? solvePreparedPlaneDivision(prepared, 'parallel-plane.transversal', {
        id: 'parallel-plane-transversal',
        partition: planeDivisionParagraphs,
        split: (block) => [block.applications.map((a) => a.id)],
      })
    : null;
}

/** Definition readings belong to the theorem paragraph that first consumes them. */
export function planeDivisionParagraphs(proof: import('./claim/types').ReplayedProof) {
  const archive = new Map(proof.applications.map((a) => [a.id, a])),
    owned = new Set<string>();
  const hidden = (a: import('./claim/types').Application) =>
    (a.rule.startsWith('incidence.') && a.rule !== 'incidence.noncollinear-plane') ||
    a.rule === 'definition.box' ||
    a.rule === 'definition.prism' ||
    a.rule === 'definition.regular-base' ||
    a.rule === 'section.direction-contained' ||
    a.rule === 'parallel.on-line';
  const groups: string[][] = [];
  const take = (id: string, group: string[]) => {
    if (owned.has(id)) return;
    const a = archive.get(id)!;
    for (const r of a.premises) if (hidden(archive.get(r.app)!)) take(r.app, group);
    owned.add(id);
    group.push(id);
  };
  for (const a of proof.applications)
    if (!hidden(a)) {
      const group: string[] = [];
      take(a.id, group);
      groups.push(group);
    }
  for (const a of proof.applications) if (!owned.has(a.id)) groups.at(-1)!.push(a.id);
  return groups;
}
