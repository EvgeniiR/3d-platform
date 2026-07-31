/**
 * Точки пересечения, к которым притягивается щелчок.
 *
 * Считаются заранее и целиком: вычисление точное и стоит недёшево, а щелчку и подсветке
 * нужен мгновенный ответ. Пересчитывается только при изменении сцены и только в тех
 * режимах, где по фигуре щёлкают, — в режиме переноса кандидаты не нужны вовсе.
 *
 * Пересечения в вершинах отбрасываются: два отрезка с общим концом «пересекаются» в нём
 * всегда, но это просто вершина, и она разбирается привязкой к концам.
 */

import { crossLines, crossPlane } from '../geometry/cross';
import { planeFromPoints } from '../geometry/section';
import { type V3, vApprox, vDot, vEq, vSub } from '../math/vec3';
import { radToNumber } from '../math/rad';
import type { SegmentCrossing } from './onSegment';
import type { PointDef, ResolvedScene, Scene } from './types';

/** Докуда считаем точку «лежащей на прямой отрезка»: столько же, сколько пускает перенос. */
const SPAN = { min: -3, max: 4 };

interface Placed {
  id: string;
  a: string;
  b: string;
  from: V3;
  to: V3;
}

/** Доля вдоль отрезка, приближённо — только чтобы отсечь слишком далёкие пересечения. */
function shareAlong(segment: Placed, at: V3): number {
  const leg = vSub(segment.to, segment.from);
  const lengthSq = radToNumber(vDot(leg, leg));
  if (lengthSq < 1e-12) return Number.NaN;
  return radToNumber(vDot(vSub(at, segment.from), leg)) / lengthSq;
}

function withinSpan(segment: Placed, at: V3): boolean {
  const t = shareAlong(segment, at);
  return Number.isFinite(t) && t >= SPAN.min && t <= SPAN.max;
}

function isEndpoint(segment: Placed, at: V3): boolean {
  return vEq(at, segment.from) || vEq(at, segment.to);
}

/**
 * Кандидаты по каждому отрезку: с чем он пересекается и где.
 * Ключ — идентификатор отрезка.
 */
export function collectCrossings(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly { ids: string[]; positions: V3[] }[],
): Map<string, SegmentCrossing[]> {
  const result = new Map<string, SegmentCrossing[]>();
  const positionOf = (id: string) => resolved.byId.get(id)?.position ?? null;

  const placed: Placed[] = [];
  for (const segment of scene.segments) {
    const from = positionOf(segment.a);
    const to = positionOf(segment.b);
    if (from && to && !vEq(from, to)) {
      placed.push({ id: segment.id, a: segment.a, b: segment.b, from, to });
    }
  }

  const add = (segment: Placed, at: V3, def: PointDef) => {
    const list = result.get(segment.id) ?? [];
    list.push({ at: vApprox(at), def });
    result.set(segment.id, list);
  };

  for (let i = 0; i < placed.length; i += 1) {
    for (let j = i + 1; j < placed.length; j += 1) {
      const first = placed[i];
      const second = placed[j];
      const outcome = crossLines(
        first.from,
        vSub(first.to, first.from),
        second.from,
        vSub(second.to, second.from),
      );
      if (!outcome.ok) continue;
      // Общий конец — это вершина, а не находка: её отдаёт привязка к концам отрезка.
      if (isEndpoint(first, outcome.at) || isEndpoint(second, outcome.at)) continue;
      if (!withinSpan(first, outcome.at) || !withinSpan(second, outcome.at)) continue;

      const def: PointDef = {
        kind: 'cross-lines',
        a: first.a,
        b: first.b,
        c: second.a,
        d: second.b,
      };
      add(first, outcome.at, def);
      add(second, outcome.at, def);
    }
  }

  for (const segment of placed) {
    for (const face of faces) {
      if (face.ids.length < 3) continue;
      const plane = planeFromPoints(face.positions[0], face.positions[1], face.positions[2]);
      if (!plane) continue;
      const outcome = crossPlane(segment.from, vSub(segment.to, segment.from), plane);
      if (!outcome.ok) continue;
      if (isEndpoint(segment, outcome.at)) continue;
      if (!withinSpan(segment, outcome.at)) continue;

      add(segment, outcome.at, {
        kind: 'cross-plane',
        a: segment.a,
        b: segment.b,
        refs: [...face.ids],
      });
    }
  }

  return result;
}
