/** Finite native length derivations; exact coordinates reject candidates but supply no metric premise. */
import { factKey } from '../claim/identity';
import type { LineRef } from '../claim/types';
import type { MetricSpine } from './metricDemands';
import type { ClaimDemand } from './demandTypes';
const line = (a: string, b: string): LineRef => (a < b ? [a, b] : [b, a]);
const length = (a: string, b: string) => ({ kind: 'length-sq' as const, segment: line(a, b) });
const orthogonal = (a: LineRef, b: LineRef) => ({ kind: 'orthogonal-directions' as const, first: line(...a), second: line(...b) });
const same = (a: LineRef, b: LineRef) =>
  factKey({ kind: 'length-sq', segment: a, value: { terms: [] } }) === factKey({ kind: 'length-sq', segment: b, value: { terms: [] } });

/** Source dimensions become available only through their original stated facts. */
export function appendGeneralGivens(plan: MetricSpine): void {
  for (const [source, record] of Object.entries(plan.base.sources))
    if (record.origin.kind === 'template') plan.add({ kind: 'source.admit', source });
  if (
    (plan.base.figure?.kind === 'general-prism' || plan.base.figure?.kind === 'general-pyramid') &&
    plan.base.figure.base.kind === 'parallelogram'
  )
    plan.add({ kind: 'definition.general-base', source: 'figure' });
  if (plan.base.figure?.kind === 'general-prism') plan.add({ kind: 'definition.general-extrusion', source: 'figure' });
}

export function appendGeneralHeight(plan: MetricSpine): { apex: string; foot: string; plane: string } | null {
  const f = plan.base.figure;
  if (f?.kind !== 'general-prism' && f?.kind !== 'general-pyramid') return null;
  const apex = f.kind === 'general-prism' ? f.top[0] : f.apex,
    plane = f.basePlane;
  let foot: string;
  if (f.vertical.foot.kind === 'base-vertex') foot = f.vertical.foot.point;
  else {
    const [a, , c] = f.vertical.foot.cycle;
    foot = plan.addAux({ kind: 'midpoint', a, b: c }, 'O');
    if (!plan.construct(foot)) return null;
    plan.add({ kind: 'section.diagonal-midpoints', cycle: f.base.cycle as readonly [string, string, string, string], point: foot }, [
      { kind: 'shape', cycle: f.base.cycle, property: 'parallelogram' },
      plan.division(foot)!,
    ]);
  }
  if (!plan.membership(foot, { kind: 'plane', plane })) return null;
  const facts: ClaimDemand[] = [{ kind: 'in-plane', point: foot, plane }];
  if (f.vertical.foot.kind === 'parallelogram-centre') {
    const [a, b, c, d] = f.vertical.foot.cycle;
    facts.push(
      { kind: 'shape', cycle: f.base.cycle, property: 'parallelogram' },
      { kind: 'division', point: foot, a, b: c, t: plan.division(foot)!.t },
      { kind: 'division', point: foot, a: b, b: d, t: plan.division(foot)!.t },
    );
  }
  plan.add({ kind: 'definition.general-height', apex, foot, base: plane }, facts);
  return { apex, foot, plane };
}

export function appendGeneralNativeLength(plan: MetricSpine, a: string, b: string): boolean {
  const f = plan.base.figure;
  if (f?.kind !== 'general-prism' && f?.kind !== 'general-pyramid') return false;
  for (const [source, record] of Object.entries(plan.base.sources))
    if (record.origin.kind === 'template') plan.add({ kind: 'source.admit', source });
  if (
    (plan.base.figure?.kind === 'general-prism' || plan.base.figure?.kind === 'general-pyramid') &&
    plan.base.figure.base.kind === 'parallelogram'
  )
    plan.add({ kind: 'definition.general-base', source: 'figure' });
  if (plan.base.figure?.kind === 'general-prism') plan.add({ kind: 'definition.general-extrusion', source: 'figure' });
  const cycle = f.base.cycle;
  const transfer = (target: LineRef, reference: LineRef): boolean => {
    if (!plan.ensureLength(...reference)) return false;
    plan.add({ kind: 'metric.equal-segment', first: line(...reference), second: line(...target) }, [
      length(...reference),
      { kind: 'equal-directed-segments', first: reference, second: target },
    ]);
    return true;
  };
  if (cycle.includes(a) && cycle.includes(b)) {
    const [at, first] = cycle,
      second = cycle[cycle.length - 1];
    if (f.base.kind === 'parallelogram') {
      const [aa, bb, cc, dd] = f.base.cycle;
      if (same([a, b], [bb, cc])) return transfer([bb, cc], [aa, dd]);
      if (same([a, b], [dd, cc])) return transfer([dd, cc], [aa, bb]);
      if (same([a, b], [aa, cc])) {
        if (!plan.ensureLength(aa, bb) || !plan.ensureLength(bb, cc)) return false;
        plan.add({ kind: 'angle.parallelogram-supplement', cycle: f.base.cycle }, [
          { kind: 'shape', cycle, property: 'parallelogram' },
          { kind: 'angle', target: { kind: 'rays', at: aa, first: bb, second: dd } },
        ]);
        plan.add({ kind: 'length.cosine', at: bb, first: aa, second: cc }, [
          length(aa, bb),
          length(bb, cc),
          { kind: 'angle', target: { kind: 'rays', at: bb, first: aa, second: cc } },
        ]);
        return true;
      }
    }
    if (!same([a, b], [first, second]) || f.base.given.mode !== 'sas' || !plan.ensureLength(at, first) || !plan.ensureLength(at, second))
      return false;
    if (f.base.given.angle === '90') {
      plan.add({ kind: 'metric.pythagoras', at, a: first, b: second }, [
        orthogonal([at, first], [at, second]),
        length(at, first),
        length(at, second),
      ]);
    } else
      plan.add({ kind: 'length.cosine', at, first, second }, [
        length(at, first),
        length(at, second),
        { kind: 'angle', target: { kind: 'rays', at, first, second } },
      ]);
    return true;
  }
  const h = appendGeneralHeight(plan);
  if (!h) return false;
  if (f.kind === 'general-pyramid') {
    const vertex = a === f.apex ? b : b === f.apex ? a : null;
    if (!vertex || !cycle.includes(vertex)) return false;
    if (vertex === h.foot) return true;
    return plan.pythagoras(h.foot, f.apex, vertex);
  }
  if (f.top.includes(a) && f.top.includes(b)) return transfer([a, b], [cycle[f.top.indexOf(a)], cycle[f.top.indexOf(b)]]);
  const lower = cycle.includes(a) ? a : cycle.includes(b) ? b : null,
    upper = f.top.includes(a) ? a : f.top.includes(b) ? b : null;
  if (!lower || !upper) return false;
  const foot = cycle[f.top.indexOf(upper)];
  if (lower === foot) {
    if (same([lower, upper], [h.foot, h.apex])) return true;
    return transfer([lower, upper], [h.foot, h.apex]);
  }
  return plan.pythagoras(foot, lower, upper);
}

export function appendGeneralOrthogonal(plan: MetricSpine, first: LineRef, second: LineRef): boolean {
  const f = plan.base.figure;
  if (f?.kind !== 'general-prism' && f?.kind !== 'general-pyramid') return false;
  const stated = Object.entries(plan.base.sources).find(
    ([, r]) => r.claim.kind === 'orthogonal-directions' && factKey(r.claim) === factKey({ ...orthogonal(first, second) }),
  );
  if (stated) {
    plan.add({ kind: 'source.admit', source: stated[0] });
    return true;
  }
  const h = appendGeneralHeight(plan);
  if (!h) return false;
  for (const [normal, inPlane] of [
    [first, second],
    [second, first],
  ] as const) {
    const nativeVertical = f.kind === 'general-prism' ? f.base.cycle.findIndex((p, i) => same(normal, [p, f.top[i]])) : -1;
    if (!same(normal, [h.apex, h.foot]) && nativeVertical < 0) continue;
    if (!plan.contained(inPlane, h.plane)) continue;
    if (!same(normal, [h.apex, h.foot])) {
      plan.add({ kind: 'perpendicular.parallel-normal', normal: line(h.apex, h.foot), line: line(...normal), plane: h.plane }, [
        { kind: 'line-perp-plane', line: line(h.apex, h.foot), plane: h.plane },
        { kind: 'parallel-directions', first: line(h.apex, h.foot), second: line(...normal) },
      ]);
    }
    plan.add({ kind: 'perpendicular.plane-direction', normal: line(...normal), line: line(...inPlane), plane: h.plane }, [
      { kind: 'line-perp-plane', line: line(...normal), plane: h.plane },
      { kind: 'line-in-plane', line: line(...inPlane), plane: h.plane },
    ]);
    return true;
  }
  return false;
}
