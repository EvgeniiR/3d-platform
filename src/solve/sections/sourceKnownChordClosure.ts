/** A given direction whose line passes through a reached point of an edge starts a native-face trace by Thales. */
import { RAD_ONE, radDiv, radEq, radIsZero, radSign, radSub } from '../../math/rad';
import type { LineRef } from '../claim/types';
import type { SectionBoundaryInventory } from '../rules/sectionBoundaryInventory';
import { TraceBoundaryBuilder, nc, on, parallel } from './traceBoundaryBuilder';
import { sourcePlaneDirections } from './sourceNativeDirectionClosure';
const sameEdge = (a: LineRef, b: LineRef) => a.every((point) => b.includes(point));

/**
 * The direction `[k, v]` joins a reached point `k` of the edge `apex u` to a vertex `v` of the face `apex u v`. A reached
 * point `through` of that edge sees `k` at the share `t(through) / t(k)`, so the parallel to `kv` through it meets `apex v`
 * at the same share (Thales in the triangle `apex k v`).
 */
export function extendKnownChordTrace(
  g: TraceBoundaryBuilder,
  known: ReadonlySet<string>,
  inventory: SectionBoundaryInventory,
  skip = 0,
): string | null {
  const seeds = sourcePlaneDirections(g);
  const vertices = new Set(g.native.flat());
  for (const seed of seeds)
    for (const [k, v] of [seed, [seed[1], seed[0]] as LineRef]) {
      const dk = g.shares.get(k);
      if (!dk || !vertices.has(v) || vertices.has(k)) continue;
      for (const [apex, u] of [
        [dk.a, dk.b],
        [dk.b, dk.a],
      ]) {
        if (v === apex || v === u) continue;
        const face = g.native.find((cycle) => [apex, u, v].every((point) => cycle.includes(point)));
        if (!face) continue;
        const target: LineRef = [apex, v];
        if (
          [...known].some(
            (point) =>
              target.includes(point) || (g.shares.has(point) && sameEdge([g.shares.get(point)!.a, g.shares.get(point)!.b], target)),
          )
        )
          continue;
        const tk = g.share(k, apex, u).t;
        if (radIsZero(tk)) continue;
        for (const through of known) {
          const d = g.shares.get(through);
          if (through === k || !d || !sameEdge([d.a, d.b], [apex, u])) continue;
          const tt = g.share(through, apex, u).t;
          const t = radDiv(tt, tk);
          if (!t || radIsZero(t)) continue;
          const goal = inventory.goalEdges.some((edge) => sameEdge(edge, target));
          const interior = radSign(t) > 0 && radSign(radSub(RAD_ONE, t)) > 0;
          if (
            radEq(t, RAD_ONE) ||
            goal !== interior ||
            (goal && g.goals.length >= inventory.goalCorners) ||
            (!goal && Object.keys(g.s.auxiliaries).length - g.goals.length >= inventory.auxiliaries)
          )
            continue;
          if (skip-- > 0) continue;
          const plane = g.facePlane(face),
            chord: LineRef = [k, v],
            side: LineRef = [apex, k];
          g.inDirection(chord, plane);
          g.nonparallel(target, chord, [apex, k, v]);
          const point = g.parallelMeet(through, chord, target, plane, 'X', goal);
          // The share of `through` on `apex u` is restated on `apex k` by composing the two scales of `apex u`.
          const toEdge = g.divisionScale(through, apex, u),
            kToEdge = g.divisionScale(k, apex, u),
            relation = g.compose([apex, through], [apex, u], side, toEdge, kToEdge);
          g.s.add({ kind: 'section.scale-as-division', point: through, a: apex, b: k }, [relation]);
          const seen = { kind: 'division' as const, point: through, a: apex, b: k, t };
          g.online(apex, side);
          g.online(k, side);
          g.s.add({ kind: 'incidence.affine', point: through, carrier: { kind: 'line', line: side } }, [seen, on(apex, side), on(k, side)]);
          g.noncollinearTriangle([apex, k, v]);
          g.online(point, target);
          g.s.add({ kind: 'section.thales', apex, first: chord, second: [through, point] }, [
            nc([apex, k, v]),
            on(through, side),
            on(point, target),
            parallel([through, point], chord),
            seen,
          ]);
          g.register({ kind: 'division', point, a: apex, b: v, t });
          return point;
        }
      }
    }
  return null;
}
