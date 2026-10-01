/**
 * The decision of a proof task, made once and exactly before any method runs.
 *
 * «Докажите, что …» has an answer only when the claim is true, so a false or degenerate claim is
 * refused here — at authoring time, in the sentence that says what is true instead — and every
 * method then sees only a claim that holds (D-069, D-091). Nothing is «disproved» as an answer.
 * The lines are read by `relateLines`, the line against a plane by `segmentMeetsPlane`, the planes
 * by `planeOfSlot`, so a plane given by parallelism is read as every other task reads it (D-097).
 */

import { displayName } from '../math/format';
import { RAD_ONE, type Rad, radCmp, radDiv, radIsZero, radSign } from '../math/rad';
import { type V3, vCross, vDot, vIsZero, vLenSq, vSub } from '../math/vec3';
import { MEETING_POINT_NAMES, freshPointName, nameAmong } from './helpers';
import { planeOfSlot } from './givenPlane';
import { relateLines } from './lineMeeting';
import { segmentMeetsPlane } from './segmentPlane';
import type { SolveInput } from './solvers';
import type { Pt, TaskKind } from './types';

export type ClaimKind =
  | 'prove-lines-parallel'
  | 'prove-line-plane-parallel'
  | 'prove-planes-parallel'
  | 'prove-lines-skew'
  | 'prove-segments-concurrent';

const CLAIM_KINDS: ReadonlySet<TaskKind> = new Set<TaskKind>([
  'prove-lines-parallel', 'prove-line-plane-parallel', 'prove-planes-parallel', 'prove-lines-skew', 'prove-segments-concurrent',
]);

export function isClaimKind(kind: TaskKind): kind is ClaimKind {
  return CLAIM_KINDS.has(kind);
}

const WRONG = 'Утверждение неверно: ';

const label = (a: Pt, b: Pt): string => `${displayName(a.name)}${displayName(b.name)}`;

/** The scene's own name for a point of the meeting, or a fresh letter. */
function meetingName(input: SolveInput, at: V3): string {
  const known = [...(input.allPoints ?? []), ...Object.values(input.slots).flat()];
  return displayName(nameAmong(known)(at) ?? freshPointName(known, MEETING_POINT_NAMES));
}

/** The parameter of `point` on the line `from + t·direction`, when it lies on it and is expressible. */
function parameterOn(from: V3, direction: V3, point: V3): Rad | null {
  return radDiv(vDot(vSub(point, from), direction), vLenSq(direction));
}

export type Concurrency =
  | { ok: true; point: V3; ts: [Rad, Rad, Rad] }
  | { ok: false; refusal: string };

/**
 * The common point of the three segments and each segment's parameter `t` (`P + t·(Q − P)`),
 * or the reason there is none. Every parameter is strictly inside `(0, 1)` when `ok`: a point on
 * an end or on the extension is not what «segments meet in one point» claims.
 */
function decideConcurrency(input: SolveInput): Concurrency {
  const [[a, a1], [b, b1], [c, c1]] = ['s1', 's2', 's3'].map((key) => input.slots[key]);
  const first = label(a, a1);
  const second = label(b, b1);
  const third = label(c, c1);
  const u = vSub(a1.position, a.position);
  const v = vSub(b1.position, b.position);
  const w = vSub(c1.position, c.position);
  const relation = relateLines(a.position, u, b.position, v);
  if (relation.kind === 'inexpressible') return { ok: false, refusal: 'Точку пересечения отрезков не удаётся записать точно.' };
  if (relation.kind === 'coincident') return { ok: false, refusal: `${WRONG}прямые ${first} и ${second} совпадают.` };
  if (relation.kind !== 'intersect') return { ok: false, refusal: `${WRONG}прямые ${first} и ${second} не пересекаются.` };
  const point = relation.point;
  const name = meetingName(input, point);
  if (!vIsZero(vCross(vSub(point, c.position), w))) {
    return { ok: false, refusal: `${WRONG}прямая ${third} не проходит через точку ${name} пересечения ${first} и ${second}.` };
  }
  const ts = [relation.t, parameterOn(b.position, v, point), parameterOn(c.position, w, point)];
  if (ts.some((t) => t === null)) return { ok: false, refusal: 'Точку пересечения отрезков не удаётся записать точно.' };
  const labels = [first, second, third];
  for (let i = 0; i < 3; i += 1) {
    const t = ts[i] as Rad;
    if (radSign(t) <= 0 || radCmp(t, RAD_ONE) >= 0) {
      return { ok: false, refusal: `${WRONG}общая точка ${name} прямых лежит вне отрезка ${labels[i]} (или на его конце).` };
    }
  }
  return { ok: true, point, ts: ts as [Rad, Rad, Rad] };
}

/** The common point of the three segments and each segment's parameter, for the solver; null when the claim fails. */
export function concurrency(input: SolveInput): { point: V3; ts: [Rad, Rad, Rad] } | null {
  const decided = decideConcurrency(input);
  return decided.ok ? { point: decided.point, ts: decided.ts } : null;
}

/** null when the claim holds; otherwise the sentence (D-069). */
export function claimRefusal(kind: ClaimKind, input: SolveInput): string | null {
  switch (kind) {
    case 'prove-lines-parallel':
    case 'prove-lines-skew':
      return linesRefusal(kind, input);
    case 'prove-line-plane-parallel':
      return linePlaneRefusal(input);
    case 'prove-planes-parallel':
      return planesRefusal(input);
    case 'prove-segments-concurrent': {
      const decided = decideConcurrency(input);
      return decided.ok ? null : decided.refusal;
    }
  }
}

function linesRefusal(kind: 'prove-lines-parallel' | 'prove-lines-skew', input: SolveInput): string | null {
  const [a1, a2] = input.slots.l1;
  const [c1, c2] = input.slots.l2;
  const first = label(a1, a2);
  const second = label(c1, c2);
  const relation = relateLines(a1.position, vSub(a2.position, a1.position), c1.position, vSub(c2.position, c1.position));
  const both = `прямые ${first} и ${second}`;
  switch (relation.kind) {
    case 'coincident': return `${WRONG}${both} совпадают.`;
    case 'parallel': return kind === 'prove-lines-parallel' ? null : `${WRONG}${both} параллельны.`;
    case 'skew': return kind === 'prove-lines-skew' ? null : `${WRONG}${both} скрещиваются.`;
    case 'intersect': return `${WRONG}${both} пересекаются в точке ${meetingName(input, relation.point)}.`;
    case 'inexpressible': return `${WRONG}${both} пересекаются.`;
  }
}

function linePlaneRefusal(input: SolveInput): string | null {
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') return given;
  const [m, n] = input.slots.line;
  const line = label(m, n);
  const plane = given.name.display;
  const meeting = segmentMeetsPlane(m.position, n.position, given.plane);
  if (meeting.ok) return `${WRONG}прямая ${line} пересекает плоскость ${plane} в точке ${meetingName(input, meeting.point)}.`;
  switch (meeting.cause) {
    case 'contained': return `${WRONG}прямая ${line} лежит в плоскости ${plane}, а не параллельна ей.`;
    case 'inexpressible': return `${WRONG}прямая ${line} пересекает плоскость ${plane}.`;
    case 'degenerate': return 'Точки прямой совпадают';
    case 'parallel': return null;
  }
}

function planesRefusal(input: SolveInput): string | null {
  const one = planeOfSlot(input, 'plane1');
  if (typeof one === 'string') return one;
  const two = planeOfSlot(input, 'plane2');
  if (typeof two === 'string') return two;
  const both = `плоскости ${one.name.display} и ${two.name.display}`;
  if (!vIsZero(vCross(one.plane.normal, two.plane.normal))) return `${WRONG}${both} пересекаются.`;
  if (radIsZero(vDot(one.plane.normal, vSub(two.plane.point, one.plane.point)))) return `${WRONG}${both} совпадают.`;
  return null;
}
