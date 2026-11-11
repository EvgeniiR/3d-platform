import { tr } from '../i18n/messages';
/**
 * The decision of a proof task, made once and exactly before any method runs.
 *
 * “Prove that …” has an answer only when the claim is true, so a false or degenerate claim is
 * refused here — at authoring time, in the sentence that says what is true instead — and every
 * method then sees only a claim that holds (D-069, D-091). Nothing is «disproved» as an answer.
 * The lines are read by `relateLines`, the line against a plane by `segmentMeetsPlane`, the planes
 * by `planeOfSlot`, so a plane given by parallelism is read as every other task reads it (D-097).
 */

import { displayName, escapeName, radToTex } from '../math/format';
import { RAD_ONE, type Rad, radAsRat, radCmp, radDiv, radIsZero, radSign, radToNumber } from '../math/rad';
import { type V3, vCross, vDot, vIsZero, vLenSq, vSub } from '../math/vec3';
import { MEETING_POINT_NAMES, freshPointName, nameAmong, ratioAnswerTex, type ExactOrApprox } from './helpers';
import { planeOfSlot } from './givenPlane';
import { relateLines } from './lineMeeting';
import { segmentMeetsPlane } from './segmentPlane';

import type { Pt, TaskKind, SolveInput, PerpendicularTaskKind } from './types';

export type ClaimKind =
  | PerpendicularTaskKind
  | 'prove-lines-parallel'
  | 'prove-line-plane-parallel'
  | 'prove-planes-parallel'
  | 'prove-lines-skew'
  | 'prove-segments-concurrent';

const CLAIM_KINDS: ReadonlySet<TaskKind> = new Set<TaskKind>([
  'prove-lines-perpendicular',
  'prove-line-plane-perpendicular',
  'prove-planes-perpendicular',
  'prove-lines-parallel',
  'prove-line-plane-parallel',
  'prove-planes-parallel',
  'prove-lines-skew',
  'prove-segments-concurrent',
]);

export function isClaimKind(kind: TaskKind): kind is ClaimKind {
  return CLAIM_KINDS.has(kind);
}

const wrong = (): string => tr('Утверждение неверно: ');

const label = (a: Pt, b: Pt): string => `${displayName(a.name)}${displayName(b.name)}`;

/** The scene's own name for a point of the meeting, or a fresh letter. */
function meetingName(input: SolveInput, at: V3): string {
  return displayName(concurrencyPointName(input, at).name);
}

/** The parameter of `point` on the line `from + t·direction`, when it lies on it and is expressible. */
function parameterOn(from: V3, direction: V3, point: V3): Rad | null {
  return radDiv(vDot(vSub(point, from), direction), vLenSq(direction));
}

type Concurrency = { ok: true; point: V3; ts: [Rad, Rad, Rad] } | { ok: false; refusal: string };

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
  if (relation.kind === 'inexpressible') return { ok: false, refusal: tr('Точку пересечения отрезков не удаётся записать точно.') };
  if (relation.kind === 'coincident') return { ok: false, refusal: tr('{{0}}прямые {{1}} и {{2}} совпадают.', [wrong(), first, second]) };
  if (relation.kind !== 'intersect')
    return { ok: false, refusal: tr('{{0}}прямые {{1}} и {{2}} не пересекаются.', [wrong(), first, second]) };
  const point = relation.point;
  const name = meetingName(input, point);
  if (!vIsZero(vCross(vSub(point, c.position), w))) {
    return {
      ok: false,
      refusal: tr('{{0}}прямая {{1}} не проходит через точку {{2}} пересечения {{3}} и {{4}}.', [wrong(), third, name, first, second]),
    };
  }
  const ts = [relation.t, parameterOn(b.position, v, point), parameterOn(c.position, w, point)];
  if (ts.some((t) => t === null)) return { ok: false, refusal: tr('Точку пересечения отрезков не удаётся записать точно.') };
  const labels = [first, second, third];
  for (let i = 0; i < 3; i += 1) {
    const t = ts[i] as Rad;
    if (radSign(t) <= 0 || radCmp(t, RAD_ONE) >= 0) {
      return {
        ok: false,
        refusal: tr('{{0}}общая точка {{1}} прямых лежит вне отрезка {{2}} (или на его конце).', [wrong(), name, labels[i]]),
      };
    }
  }
  return { ok: true, point, ts: ts as [Rad, Rad, Rad] };
}

/** The common point of the three segments and each segment's parameter, for the solver; null when the claim fails. */
export function concurrency(input: SolveInput): { point: V3; ts: [Rad, Rad, Rad] } | null {
  const decided = decideConcurrency(input);
  return decided.ok ? { point: decided.point, ts: decided.ts } : null;
}

/**
 * The name every method gives the common point of the three segments: the scene's own point
 * there, or the first free letter. The methods agree on it, so their answers are one answer.
 */
export function concurrencyPointName(input: SolveInput, at: V3): { name: string; fromScene: boolean } {
  const known = [...(input.allPoints ?? []), ...Object.values(input.slots).flat()];
  const sceneName = nameAmong(known)(at);
  return sceneName === null ? { name: freshPointName(known, MEETING_POINT_NAMES), fromScene: false } : { name: sceneName, fromScene: true };
}

/**
 * The printed answer of a concurrency: the common point `name` and the ratio in which it
 * divides each segment, counted from its first end (`values[i]` for `ends[i]`). Every method
 * prints it in these words.
 */
export function concurrencyAnswer(
  ends: readonly (readonly [Pt, Pt])[],
  name: string,
  values: readonly Rad[],
): { answerText: string; answerTex: string } {
  const nameTex = escapeName(name);
  const display = displayName(name);
  const labels = ends.map(([from, to]) => label(from, to));
  const parts = ends.map(([from, to]) => ({ first: `${escapeName(from.name)}${nameTex}`, second: `${nameTex}${escapeName(to.name)}` }));
  const rational = values.map(ratioText);
  const starts = ends.map(([from]) => displayName(from.name));
  // English puts a serial comma before the last of three or more items; Russian never does.
  const list = (items: readonly string[]): string =>
    items.join(', ').replace(/, ([^,]*)$/, items.length > 2 ? tr(' и $1', [], undefined, 'serial') : tr(' и $1'));
  const all = list(labels);
  let answerText: string;
  if (rational.some((text) => text === null)) answerText = tr('Отрезки {{0}} пересекаются в точке {{1}}', [all, display]);
  else if (rational.every((text) => text === rational[0]))
    answerText = tr('Отрезки {{0}} пересекаются в точке {{1}} и делятся ею в отношении {{2}}, считая от {{3}}', [
      all,
      display,
      rational[0],
      list(starts),
    ]);
  else
    answerText = tr('Отрезки {{0}} пересекаются в точке {{1}} и делятся ею в отношениях {{2}}, считая от {{3}}', [
      all,
      display,
      list(rational as string[]),
      list(starts),
    ]);
  const value = (exact: Rad): ExactOrApprox => ({ exact, tex: radToTex(exact), approx: radToNumber(exact) });
  const answerTex = `${ends.map(([from, to]) => `${escapeName(from.name)}${escapeName(to.name)}`).join('\\cap ')}=${nameTex},\\ ${ends.map((_, i) => ratioAnswerTex(parts[i].first, parts[i].second, value(values[i]))).join(',\\ ')}`;
  return { answerText, answerTex };
}

/** «3 : 1» for a positive rational value, null otherwise. */
function ratioText(value: Rad): string | null {
  const q = radAsRat(value);
  return q !== null && q.n > 0n ? `${q.n} : ${q.d}` : null;
}

/** null when the claim holds; otherwise the sentence (D-069). */
export function claimRefusal(kind: ClaimKind, input: SolveInput): string | null {
  switch (kind) {
    case 'prove-lines-perpendicular': {
      const [a, b] = input.slots.l1;
      const [c, d] = input.slots.l2;
      // Spatial perpendicularity concerns directions, including skew lines.
      return radIsZero(vDot(vSub(b.position, a.position), vSub(d.position, c.position)))
        ? null
        : tr('{{0}}прямые {{1}} и {{2}} не перпендикулярны.', [wrong(), label(a, b), label(c, d)]);
    }
    case 'prove-line-plane-perpendicular': {
      const given = planeOfSlot(input, 'plane');
      if (typeof given === 'string') return given;
      const [a, b] = input.slots.line;
      return vIsZero(vCross(vSub(b.position, a.position), given.plane.normal))
        ? null
        : tr('{{0}}прямая {{1}} не перпендикулярна плоскости {{2}}.', [wrong(), label(a, b), given.name.display]);
    }
    case 'prove-planes-perpendicular': {
      const one = planeOfSlot(input, 'plane1');
      if (typeof one === 'string') return one;
      const two = planeOfSlot(input, 'plane2');
      if (typeof two === 'string') return two;
      return radIsZero(vDot(one.plane.normal, two.plane.normal))
        ? null
        : tr('{{0}}плоскости {{1}} и {{2}} не перпендикулярны.', [wrong(), one.name.display, two.name.display]);
    }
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
  const both = tr('прямые {{0}} и {{1}}', [first, second]);
  switch (relation.kind) {
    case 'coincident':
      return tr('{{0}}{{1}} совпадают.', [wrong(), both]);
    case 'parallel':
      return kind === 'prove-lines-parallel' ? null : tr('{{0}}{{1}} параллельны.', [wrong(), both]);
    case 'skew':
      return kind === 'prove-lines-skew' ? null : tr('{{0}}{{1}} скрещиваются.', [wrong(), both]);
    case 'intersect':
      return tr('{{0}}{{1}} пересекаются в точке {{2}}.', [wrong(), both, meetingName(input, relation.point)]);
    case 'inexpressible':
      return tr('{{0}}{{1}} пересекаются.', [wrong(), both]);
  }
}

function linePlaneRefusal(input: SolveInput): string | null {
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') return given;
  const [m, n] = input.slots.line;
  const line = label(m, n);
  const plane = given.name.display;
  const meeting = segmentMeetsPlane(m.position, n.position, given.plane);
  if (meeting.ok)
    return tr('{{0}}прямая {{1}} пересекает плоскость {{2}} в точке {{3}}.', [wrong(), line, plane, meetingName(input, meeting.point)]);
  switch (meeting.cause) {
    case 'contained':
      return tr('{{0}}прямая {{1}} лежит в плоскости {{2}}, а не параллельна ей.', [wrong(), line, plane]);
    case 'inexpressible':
      return tr('{{0}}прямая {{1}} пересекает плоскость {{2}}.', [wrong(), line, plane]);
    case 'degenerate':
      return tr('Точки, задающие прямую, совпадают');
    case 'parallel':
      return null;
  }
}

function planesRefusal(input: SolveInput): string | null {
  const one = planeOfSlot(input, 'plane1');
  if (typeof one === 'string') return one;
  const two = planeOfSlot(input, 'plane2');
  if (typeof two === 'string') return two;
  const both = tr('плоскости {{0}} и {{1}}', [one.name.display, two.name.display]);
  if (!vIsZero(vCross(one.plane.normal, two.plane.normal))) return tr('{{0}}{{1}} пересекаются.', [wrong(), both]);
  if (radIsZero(vDot(one.plane.normal, vSub(two.plane.point, one.plane.point)))) return tr('{{0}}{{1}} совпадают.', [wrong(), both]);
  return null;
}
