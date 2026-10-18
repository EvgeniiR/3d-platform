/** Square-pyramid roles select school criteria; coordinates only validate their realizations. */
import { radEq, radFromRat } from '../../math/rad';
import { rat } from '../../math/rational';
import { canonicalLine, stableKey } from '../claim/identity';
import { planeTriple } from '../claim/planes';
import type { LineRef, ProofSnapshot, Square } from '../claim/types';
import { MetricSpine, orthogonalDemand } from '../planning/metricDemands';
import type { PerpendicularPlannerInput, PerpendicularRecipe } from './types';

const same = (a: LineRef, b: LineRef) => stableKey(canonicalLine(a)) === stableKey(canonicalLine(b));

export function planPyramidPerpendicular({ base: supplied, context, question }: PerpendicularPlannerInput): readonly PerpendicularRecipe[] {
  // Replanning a certified snapshot reconstructs its paid midpoint instead of treating it as a given.
  const base: ProofSnapshot = {
    ...supplied,
    points: Object.fromEntries(Object.entries(supplied.points).filter(([, p]) => p.origin !== 'auxiliary')),
  };
  const f = base.figure;
  if (!base.admission || f?.kind !== 'regular-pyramid' || f.base.length !== 4 || context.method !== 'synthetic' || base.section) return [];
  const b = f.base as Square,
    native = new Set([...b, f.apex]);
  if (
    Object.entries(base.points).some(([id, p]) => {
      if (native.has(id)) return p.origin !== 'given';
      const d = p.definition;
      return (
        p.origin !== 'given' ||
        !(d.kind === 'midpoint' || (d.kind === 'division' && radEq(d.t, radFromRat(rat(1, 2))))) ||
        !b.includes(d.a) ||
        !b.includes(d.b) ||
        Math.abs(b.indexOf(d.a) - b.indexOf(d.b)) !== 2
      );
    })
  )
    return [];
  const spine = new MetricSpine(base),
    o = spine.centre(b),
    height = canonicalLine([f.apex, o]);
  const diagonals = [canonicalLine([b[0], b[2]]), canonicalLine([b[1], b[3]])] as const;
  const diagonal = (line: LineRef) => diagonals.findIndex((d) => same(d, line));
  // -1 denotes the base, 0/1 the two diagonal planes, -2 an unsupported carrier.
  const role = (id: string) => {
    const triple = planeTriple(base, id);
    if (!triple) return -2;
    if (triple.every((p) => b.includes(p))) return -1;
    const index = diagonals.findIndex((d) => triple.includes(f.apex) && triple.every((p) => p === f.apex || d.includes(p)));
    return index < 0 ? -2 : index;
  };
  const centreOn = (line: LineRef) => {
    spine.add({ kind: 'regular.diameter-incidence', cycle: b, centre: o, diameter: line }, [
      { kind: 'regular-polygon', cycle: b },
      { kind: 'polygon-centre', point: o, cycle: b },
    ]);
  };
  const contained = (line: LineRef, plane: string): boolean => {
    for (const p of line) {
      if (p !== o) {
        if (!spine.membership(p, { kind: 'plane', plane })) return false;
      } else if (role(plane) >= 0) {
        const d = diagonals[role(plane)];
        centreOn(d);
        if (!spine.contained(d, plane)) return false;
        spine.add({ kind: 'incidence.point-on-contained-line', point: o, line: d, plane }, [
          { kind: 'on-line', point: o, line: d },
          { kind: 'line-in-plane', line: d, plane },
        ]);
      } else if (!spine.membership(o, { kind: 'plane', plane })) return false;
    }
    spine.add(
      { kind: 'incidence.line-in-plane', line, plane },
      line.map((point) => ({ kind: 'in-plane', point, plane })),
    );
    return true;
  };
  const heightGiven = () =>
    spine.add({ kind: 'pyramid.height-direction', apex: f.apex, centre: o, base: f.basePlane }, [
      { kind: 'polygon-centre', point: o, cycle: b },
    ]);
  const heightDirection = (line: LineRef) => {
    heightGiven();
    if (!contained(line, f.basePlane)) return false;
    spine.add({ kind: 'perpendicular.plane-direction', normal: height, line, plane: f.basePlane }, [
      { kind: 'line-perp-plane', line: height, plane: f.basePlane },
      { kind: 'line-in-plane', line, plane: f.basePlane },
    ]);
    return true;
  };
  const diagonalNormal = (line: LineRef, plane: string) => {
    const i = diagonal(line),
      r = role(plane);
    if (i < 0 || r !== 1 - i || !spine.orthogonal(line, diagonals[r]) || !heightDirection(line)) return false;
    const cross = diagonals[r];
    if (!contained(cross, plane) || !contained(height, plane)) return false;
    centreOn(cross);
    if (!spine.membership(o, { kind: 'line', line: height })) return false;
    spine.add({ kind: 'perpendicular.two-directions', line, first: cross, second: height, plane, intersection: o }, [
      orthogonalDemand(line, cross),
      orthogonalDemand(line, height),
      { kind: 'line-in-plane', line: cross, plane },
      { kind: 'line-in-plane', line: height, plane },
      { kind: 'on-line', point: o, line: cross },
      { kind: 'on-line', point: o, line: height },
    ]);
    return true;
  };
  let id: string;
  if (question.kind === 'prove-lines-perpendicular') {
    const a = canonicalLine(question.first),
      c = canonicalLine(question.second);
    if (diagonal(a) >= 0 && diagonal(c) === 1 - diagonal(a)) {
      if (!spine.orthogonal(a, c)) return [];
      id = 'perpendicular.pyramid-diagonals';
    } else {
      const line = same(a, height) ? c : same(c, height) ? a : null;
      if (!line || !line.every((p) => b.includes(p) || p === o) || !heightDirection(line)) return [];
      id = 'perpendicular.pyramid-height-direction';
    }
  } else if (question.kind === 'prove-line-plane-perpendicular') {
    if (same(question.line, height) && role(question.plane) === -1) heightGiven();
    else if (!diagonalNormal(canonicalLine(question.line), question.plane)) return [];
    id = 'perpendicular.pyramid-line-plane';
  } else {
    const first = role(question.first),
      second = role(question.second);
    if (first < -1 || second < -1 || first === second) return [];
    let normal: LineRef, carrier: string, target: string;
    if (first === -1 || second === -1) {
      normal = height;
      carrier = first === -1 ? question.second : question.first;
      target = first === -1 ? question.first : question.second;
      heightGiven();
    } else {
      normal = diagonals[first];
      carrier = question.first;
      target = question.second;
      if (!diagonalNormal(normal, target)) return [];
    }
    if (!contained(normal, carrier)) return [];
    spine.add({ kind: 'perpendicular.planes', first: carrier, second: target, line: normal }, [
      { kind: 'line-in-plane', line: normal, plane: carrier },
      { kind: 'line-perp-plane', line: normal, plane: target },
    ]);
    id = 'perpendicular.pyramid-contained-normal';
  }
  const recipe = spine.finish(id);
  if (!recipe || recipe.demands.length > 32 || Object.keys(recipe.auxiliaries).length > 1) return [];
  return [recipe];
}
