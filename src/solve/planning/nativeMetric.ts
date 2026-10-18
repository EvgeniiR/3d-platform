/** Native right triangles are preferred before a general affine-length identity. */
import { radIsZero } from '../../math/rad';
import { vDot, vSub } from '../../math/vec3';
import { resolvePoint } from '../claim/truth';
import type { Cycle, LineRef } from '../claim/types';
import type { MetricSpine } from './metricDemands';

const length = (a: string, b: string) => ({ kind: 'length-sq' as const, segment: [a, b] as LineRef });

function regularMetricCycles(s: MetricSpine): readonly Cycle[] {
  const f = s.base.figure;
  return f?.kind === 'regular-prism' ? [f.bottom, f.top] : f?.kind === 'regular-pyramid' ? [f.base] : [];
}

/** Coordinates select a possible altitude; the regular polygon theorem proves it. */
export function appendNativeAltitude(s: MetricSpine, first: LineRef, second: LineRef): boolean {
  for (const cycle of regularMetricCycles(s)) {
    if (![3, 4, 6].includes(cycle.length)) continue;
    for (const [rawSide, altitude] of [
      [first, second],
      [second, first],
    ] as const) {
      const side: LineRef = rawSide[0] < rawSide[1] ? rawSide : [rawSide[1], rawSide[0]];
      if (!cycle.some((p, i) => side.includes(p) && side.includes(cycle[(i + 1) % cycle.length]))) continue;
      const foot = side.find((p) => altitude.includes(p)),
        vertex = altitude.find((p) => p !== foot);
      if (!foot || !vertex || !cycle.includes(vertex)) continue;
      const [a, b, c] = [side[0], side[1], vertex].map((p) => resolvePoint(s.snapshot, p));
      const h = resolvePoint(s.snapshot, foot);
      if (!a || !b || !c || !h || !radIsZero(vDot(vSub(a, b), vSub(c, h)))) continue;
      if (!s.ensureLength(...side) || !s.membership(foot, { kind: 'line', line: side })) continue;
      s.add({ kind: 'regular.side-altitude', cycle, side, vertex, foot }, [
        { kind: 'regular-polygon', cycle },
        length(...side),
        { kind: 'on-line', point: foot, line: side },
      ]);
      return true;
    }
  }
  return false;
}

/** A hexagon's native short diagonal is an altitude; its diameter follows by Pythagoras. */
export function appendNativeChord(s: MetricSpine, cycle: Cycle, a: string, b: string): boolean {
  if (cycle.length !== 6) return false;
  const i = cycle.indexOf(a),
    j = cycle.indexOf(b);
  if (i < 0 || j < 0) return false;
  const gap = Math.min((j - i + 6) % 6, (i - j + 6) % 6);
  if (gap === 2) {
    for (const [foot, vertex] of [
      [a, b],
      [b, a],
    ])
      for (const end of cycle) if (end !== foot && appendNativeAltitude(s, [foot, end], [foot, vertex])) return true;
  }
  if (gap === 3) {
    for (const at of cycle)
      if (at !== a && at !== b) {
        const [p, q, r] = [at, a, b].map((id) => resolvePoint(s.snapshot, id));
        if (p && q && r && radIsZero(vDot(vSub(q, p), vSub(r, p))) && s.pythagoras(at, a, b)) return true;
      }
  }
  return false;
}

/** A known division on a perpendicular carrier supplies a real school right triangle. */
export function appendDivisionRightTriangle(s: MetricSpine, a: string, b: string): boolean {
  for (const [point, vertex] of [
    [a, b],
    [b, a],
  ]) {
    const d = s.division(point);
    if (!d) continue;
    for (const foot of [d.a, d.b]) {
      if (foot === vertex || foot === point) continue;
      const [p, q, r] = [foot, point, vertex].map((id) => resolvePoint(s.snapshot, id));
      if (!p || !q || !r || !radIsZero(vDot(vSub(q, p), vSub(r, p)))) continue;
      if (s.pythagoras(foot, point, vertex)) return true;
    }
  }
  return false;
}
