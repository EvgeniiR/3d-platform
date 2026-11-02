/** Generic parallelogram-face closure; source theorems, not realized ratios, authorize proposals. */
import { RAD_ONE, RAD_ZERO, radEq, radSign, radSub } from '../../math/rad';
import { factKey } from '../claim/identity';
import type { Claim, Cycle, LineRef, RuleBinding, Square } from '../claim/types';
import { bindSourceDeclarationPlanes, definitionBox, definitionPrism, sourceDeclarationPlanes } from '../rules/definitionBoxPrism';
import { definitionRegularBase } from '../rules/definitionRegular';
import { definitionGeneralBase, definitionGeneralExtrusion } from '../rules/generalDefinitions';
import { sectionShape } from '../rules/sectionShapes';
import { parallelogramTraceCarriers, parallelogramTraceShare } from '../rules/sectionParallelogramTrace';
import type { SectionBoundaryInventory } from '../rules/sectionBoundaryInventory';
import { TraceBoundaryBuilder, contained, on } from './traceBoundaryBuilder';

const sameEdge = (a: LineRef, b: LineRef) => a.every((point) => b.includes(point));
const sameCycle = (a: Cycle, b: Cycle) => factKey({ kind: 'convex-polygon', cycle: a }) === factKey({ kind: 'convex-polygon', cycle: b });
type Shape = Extract<Claim, { kind: 'square' | 'shape' }>;
const sourceShapes = new WeakMap<TraceBoundaryBuilder, Map<string, Shape>>();
export function nativeFaceShape(g: TraceBoundaryBuilder, face: Square): Shape | null {
  let shapes = sourceShapes.get(g);
  if (!shapes) {
    shapes = new Map();
    const facts: Claim[] = [];
    for (const [source, record] of Object.entries(g.base.sources)) {
      if (record.claim.kind !== 'square' && record.claim.kind !== 'shape') continue;
      g.s.add({ kind: 'source.admit', source });
      facts.push(record.claim);
    }
    const definitions = [definitionBox, definitionPrism, definitionGeneralBase, definitionGeneralExtrusion];
    for (const rule of definitions) {
      const binding = bindSourceDeclarationPlanes(g.s.snapshot, { kind: rule.id, source: 'figure' } as RuleBinding);
      const checked = rule.check(g.s.snapshot, binding, []);
      if (checked) {
        g.s.add(binding);
        facts.push(...checked.outputs);
      }
    }
    for (const cycle of g.native.filter((f) => f.length === 4)) {
      const binding = {
        kind: 'definition.regular-base' as const,
        source: 'figure' as const,
        cycle,
        planes: sourceDeclarationPlanes(g.s.snapshot),
      };
      const checked = definitionRegularBase.check(g.s.snapshot, binding, []);
      if (checked) {
        g.s.add(binding);
        facts.push(...checked.outputs);
      }
      const direct = facts.find(
        (c): c is Shape =>
          (c.kind === 'square' || (c.kind === 'shape' && ['parallelogram', 'rectangle', 'rhombus', 'square'].includes(c.property))) &&
          sameCycle(c.cycle, cycle),
      );
      if (direct) {
        shapes.set(factKey({ kind: 'convex-polygon', cycle }), direct);
        continue;
      }
      const shapeBinding = { kind: 'section.shape' as const, cycle, property: 'parallelogram' as const };
      const parallelPairs: Claim[] = [
        { kind: 'convex-polygon', cycle },
        { kind: 'parallel-directions', first: [cycle[0], cycle[1]], second: [cycle[2], cycle[3]] },
        { kind: 'parallel-directions', first: [cycle[1], cycle[2]], second: [cycle[3], cycle[0]] },
      ];
      if (
        parallelPairs.slice(1).every((claim) => facts.some((fact) => factKey(fact) === factKey(claim))) &&
        sectionShape.check(g.s.snapshot, shapeBinding, parallelPairs)
      ) {
        g.s.add(shapeBinding, parallelPairs);
        shapes.set(factKey({ kind: 'convex-polygon', cycle }), { kind: 'shape', cycle, property: 'parallelogram' });
      }
    }
    sourceShapes.set(g, shapes);
  }
  return shapes.get(factKey({ kind: 'convex-polygon', cycle: face })) ?? null;
}

/** Return one new reached carrier; the caller stops as soon as every boundary slot is proved. */
export function extendParallelFaceTrace(
  g: TraceBoundaryBuilder,
  known: ReadonlySet<string>,
  inventory: SectionBoundaryInventory,
  skip = 0,
): string | null {
  for (const wantGoal of [true, false])
    for (const connect of [2, 1, 0])
      for (const face of g.native) {
        if (face.length !== 4) continue;
        const provedShape = nativeFaceShape(g, face as Square);
        if (!provedShape) continue;
        for (const reverse of [false, true])
          for (let start = 0; start < 4; start++) {
            const cycle = Array.from({ length: 4 }, (_, i) => face[(start + (reverse ? 4 - i : i)) % 4]) as unknown as Square;
            for (const mode of ['adjacent', 'opposite'] as const) {
              const frame = { kind: 'section.parallelogram-trace-direction' as const, cycle, mode, first: '', second: '' };
              const [u, v, target] = parallelogramTraceCarriers(frame);
              const onEdge = (point: string, edge: LineRef) => {
                const share = g.shares.get(point);
                return edge.includes(point) || (!!share && sameEdge([share.a, share.b], edge));
              };
              if ([...known].some((point) => onEdge(point, target))) continue;
              const first = [...known].find((p) => onEdge(p, u));
              const second = [...known].find((p) => onEdge(p, v));
              if (!first || !second || first === second) continue;
              const share = (point: string, edge: LineRef) => {
                if (!edge.includes(point)) return g.share(point, ...edge);
                const t = point === edge[0] ? RAD_ZERO : RAD_ONE;
                return { kind: 'division' as const, point, a: edge[0], b: edge[1], t };
              };
              const p = share(first, u),
                q = share(second, v),
                binding = { ...frame, first, second };
              const t = parallelogramTraceShare(binding, p, q);
              if (!t) continue;
              const endpoint = radEq(t, RAD_ZERO) ? target[0] : radEq(t, RAD_ONE) ? target[1] : null;
              if (endpoint && !inventory.slots.some((slot) => slot.vertex === endpoint)) continue;
              const goal = inventory.goalEdges.some((edge) => sameEdge(edge, target));
              if (goal !== wantGoal) continue;
              // Prefer a meeting that joins another authored point before one
              // that can only continue a dependent trace on the neighboring face.
              const connects = Math.max(
                0,
                ...g.native.flatMap((other) =>
                  other === face || !target.every((p) => other.includes(p))
                    ? []
                    : [...known].flatMap((point) => {
                        const d = g.shares.get(point);
                        const supported = other.includes(point) || (!!d && [d.a, d.b].every((p) => other.includes(p)));
                        return !onEdge(point, target) && supported ? [g.base.points[point]?.origin === 'given' ? 2 : 1] : [];
                      }),
                ),
              );
              if (connects !== connect) continue;
              const interior = radSign(t) > 0 && radSign(radSub(RAD_ONE, t)) > 0;
              // A reached corner is declared only at its source edge; exterior points remain auxiliaries.
              if (
                goal !== interior ||
                (!goal && !endpoint && Object.keys(g.s.auxiliaries).length - g.goals.length >= inventory.auxiliaries) ||
                (goal && g.goals.length >= inventory.goalCorners)
              )
                continue;
              if (skip-- > 0) continue;
              const premises: Claim[] = [
                { kind: 'convex-polygon', cycle },
                provedShape,
                ...(!u.includes(first) ? [p] : []),
                ...(!v.includes(second) ? [q] : []),
              ];
              if (endpoint) {
                // The signed share identifies a named endpoint by a theorem, never by coordinate coincidence.
                g.s.add({ ...binding, kind: 'section.parallelogram-trace-division', point: endpoint }, premises);
                g.register({ kind: 'division', point: endpoint, a: target[0], b: target[1], t });
                const trace: LineRef = [first, second];
                g.contain(trace, g.question.plane);
                g.s.add({ kind: 'incidence.point-on-contained-line', point: endpoint, line: trace, plane: g.question.plane }, [
                  on(endpoint, trace),
                  contained(trace, g.question.plane),
                ]);
                g.events.push({ kind: 'join', carrier: g.facePlane(face), through: trace, target: endpoint, edge: target });
                return endpoint;
              }
              g.s.add(binding, premises);
              const point = g.lineMeet([first, second], target, g.facePlane(face), 'X', goal);
              g.s.add({ ...binding, kind: 'section.parallelogram-trace-division', point }, [
                ...premises,
                on(point, [first, second]),
                on(point, target),
              ]);
              g.register({ kind: 'division', point, a: target[0], b: target[1], t });
              return point;
            }
          }
      }
  return null;
}
