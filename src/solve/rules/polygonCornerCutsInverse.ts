/** Rectangle cut roles are proposals; original signed divisions and triangle areas justify the subtraction. */
import { RAD_ONE, radCmp, radDiv, radSign } from '../../math/rad';
import { vDot, vSub } from '../../math/vec3';
import { factKey } from '../claim/identity';
import { holds, resolvePoint } from '../claim/truth';
import type { Claim, ClaimPattern, Cycle, RuleBinding, Square } from '../claim/types';
import type { IncrementalGeometryCursor, IncrementalGeometryView } from './incrementalGeometry';

type Cut = Extract<RuleBinding, { kind: 'section.area-corner-cuts' }>['cuts'][number];
export function* polygonCornerCutsInverse(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  if (goal.kind !== 'polygon-area-sq' || goal.cycle.length < 4 || goal.cycle.length > 8) return;
  const shapes = view.factsOfKinds?.('square', 'shape') ?? view.facts?.() ?? [];
  const seen = new Set<string>();
  for (const shape of shapes) {
    while (!view.spend()) yield { kind: 'checkpoint' };
    if (shape.kind !== 'square' && !(shape.kind === 'shape' && shape.property === 'rectangle')) continue;
    if (shape.cycle.length !== 4) continue;
    const key = factKey({ kind: 'convex-polygon', cycle: shape.cycle });
    if (seen.has(key)) continue;
    seen.add(key);
    const rectangle = shape.cycle as Square,
      snapshot = view.snapshot();
    const cuts: Cut[] = [],
      placements: Claim[] = [];
    let supported = true;
    for (let corner = 0; corner < 4; corner++) {
      const at = rectangle[corner],
        previous = rectangle[(corner + 3) % 4],
        next = rectangle[(corner + 1) % 4];
      if (goal.cycle.includes(at)) continue;
      const choices: Extract<Claim, { kind: 'division' }>[][] = [[], []];
      for (const [index, [a, b]] of [
        [previous, at],
        [at, next],
      ].entries()) {
        const start = resolvePoint(snapshot, a),
          end = resolvePoint(snapshot, b);
        if (!start || !end) continue;
        const axis = vSub(end, start),
          norm = vDot(axis, axis);
        for (const point of goal.cycle) {
          while (!view.spend()) yield { kind: 'checkpoint' };
          if (rectangle.includes(point) || !holds(snapshot, { kind: 'on-line', point, line: [a, b] })) continue;
          const position = resolvePoint(snapshot, point);
          const t = position && radDiv(vDot(vSub(position, start), axis), norm);
          if (t && radSign(t) > 0 && radCmp(t, RAD_ONE) < 0) choices[index].push({ kind: 'division', point, a, b, t });
        }
      }
      const incoming = choices[0].sort((a, b) => -radCmp(a.t, b.t))[0];
      const outgoing = choices[1].sort((a, b) => radCmp(a.t, b.t))[0];
      if (!incoming || !outgoing) {
        supported = false;
        break;
      }
      cuts.push({ corner: corner as 0 | 1 | 2 | 3, incoming: incoming.point, outgoing: outgoing.point });
      placements.push(incoming, outgoing);
    }
    if (!supported || !cuts.length) continue;
    const outline: Cycle = rectangle.flatMap((point, corner) => {
      const cut = cuts.find((cut) => cut.corner === corner);
      return cut ? [cut.incoming, cut.outgoing] : [point];
    });
    if (factKey({ kind: 'convex-polygon', cycle: outline }) !== factKey({ kind: 'convex-polygon', cycle: goal.cycle })) continue;
    const premises: ClaimPattern[] = [
      shape,
      { kind: 'polygon-area-sq', cycle: rectangle },
      ...placements,
      ...cuts.map((cut): ClaimPattern => ({ kind: 'triangle-area-sq', triangle: [cut.incoming, rectangle[cut.corner], cut.outgoing] })),
    ];
    yield {
      kind: 'row',
      obligation: { binding: { kind: 'section.area-corner-cuts', rectangle, outline: goal.cycle, cuts }, premises, conditions: [] },
    };
  }
}
