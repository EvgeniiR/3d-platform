import { tr } from '../i18n/messages';
/**
 * How two lines of space lie against each other, and where they meet.
 *
 * The coordinate solution of “Relative position of lines” and the coordinate reading of a point
 * defined as an intersection both use the same exact verdict. Nothing here knows about the
 * drawing or the statement.
 */

import { type Rad, RAD_ONE, radCmp, radDiv, radEq, radIsZero, radSign } from '../math/rad';
import { displayName, escapeName, radToTex, valueInContextTex, vecToTex } from '../math/format';
import { type V3, vAdd, vCross, vDot, vEq, vIsZero, vLenSq, vMid, vNeg, vScale, vSub, vTriple } from '../math/vec3';
import { affineCoefficients, affinePairElimination } from './affineCoordinates';
import { figureFaces } from './claim/sectionTruth';
import type { FigureSource } from './claim/types';
import { equalityChainTex, freshPointName, MEETING_POINT_NAMES, nameAmong, quotientSubstitutionTex, vectorTex } from './helpers';
import type { Pt } from './types';

export type LineRelation =
  | { kind: 'coincident' }
  | { kind: 'parallel' }
  | { kind: 'skew'; triple: Rad }
  /** `t` is the parameter of the first line: the common point is `A + t·(B − A)`. */
  | { kind: 'intersect'; t: Rad; point: V3 }
  | { kind: 'inexpressible' };

/** Where the common point lies against the segment `AB` that the first line's two points bound. */
type MeetingPlace = 'on-segment' | 'beyond-a' | 'beyond-b';

/**
 * Lines `A + t·u` and `C + s·v`, with `u`, `v` non-zero.
 *
 * Collinear directions: the same line if `C` lies on the first, parallel otherwise. Otherwise
 * the mixed product `(AC, u, v)` says whether they share a plane; if so, crossing
 * `A + t·u = C + s·v` with `v` leaves `t·(u × v) = AC × v`, which is solved for `t` by the
 * scalar product with `u × v`.
 */
export function relateLines(a: V3, u: V3, c: V3, v: V3): LineRelation {
  const ac = vSub(c, a);
  const directions = vCross(u, v);
  if (vIsZero(directions)) return vIsZero(vCross(ac, u)) ? { kind: 'coincident' } : { kind: 'parallel' };
  const triple = vTriple(ac, u, v);
  if (!radIsZero(triple)) return { kind: 'skew', triple };
  const t = radDiv(vDot(vCross(ac, v), directions), vLenSq(directions));
  return t === null ? { kind: 'inexpressible' } : { kind: 'intersect', t, point: vAdd(a, vScale(u, t)) };
}

/** The parameter `t` of `A + t·(B − A)` against the ends of the segment: 0 at `A`, 1 at `B`. */
function meetingPlace(t: Rad): MeetingPlace {
  if (radSign(t) < 0) return 'beyond-a';
  return radCmp(t, RAD_ONE) > 0 ? 'beyond-b' : 'on-segment';
}

/** Solve two independent coordinate equations and substitute the parameters on both lines. */
export function meetingParameterLines(
  a: Pt,
  u: V3,
  c: Pt,
  v: V3,
  meeting: Extract<LineRelation, { kind: 'intersect' }>,
  pointTex: string,
): string[] | null {
  const start = escapeName(a.name);
  const other = escapeName(c.name);
  const target = vSub(c.position, a.position);
  const negative = vNeg(v);
  const parameters = affineCoefficients([u, negative], target);
  if (!parameters || !radEq(parameters[0], meeting.t)) return null;
  const equations = affinePairElimination(u, negative, target, ['t', 's']);
  if (!equations) return null;

  const [t, s] = parameters;
  const point = vecToTex(meeting.point);
  const place = meetingPlace(t);
  const comparison = place === 'beyond-a' ? '<0' : place === 'beyond-b' ? '>1' : '';
  return [
    `${start}+t\\,\\vec{a}=${other}+s\\,\\vec{b}`,
    ...equations,
    ...(radEq(t, s) ? [`t=s=${radToTex(t)}${comparison}`] : [`t=${radToTex(t)}${comparison}`, `s=${radToTex(s)}`]),
    equalityChainTex([pointTex, `${start}+${valueInContextTex(radToTex(t), 'factor')}\\,\\vec{a}`, point]),
    `${other}+${valueInContextTex(radToTex(s), 'factor')}\\,\\vec{b}=${point}`,
  ];
}

/**
 * The derivation of the common point of line `A₁A₂` and line `C₁C₂`, in formulas.
 *
 * `pointTex` is the name the point is given. The lines stand alone: they name their vectors
 * and need no `\vec a`, `\vec b` defined earlier in the solution. `along` gives the direction
 * of the first line when it is not `A₁A₂` — a line «through A₁, parallel to CM» — by its own
 * vector and its name; `a2` is then not read.
 */
export function meetingLines(
  a1: Pt,
  a2: Pt,
  c1: Pt,
  c2: Pt,
  meeting: { t: Rad; point: V3 },
  pointTex: string,
  along?: { tex: string; vec: V3 },
): string[] {
  const u = along?.vec ?? vSub(a2.position, a1.position);
  const v = vSub(c2.position, c1.position);
  const ac = vSub(c1.position, a1.position);
  const first = along?.tex ?? vectorTex(a1, a2);
  const second = vectorTex(c1, c2);
  const between = vectorTex(a1, c1);
  const numerator = vDot(vCross(ac, v), vCross(u, v));
  const denominator = vLenSq(vCross(u, v));
  return [
    `t\\,${first}-s\\,${second}=${between}`,
    `t=\\dfrac{\\left(${between}\\times ${second}\\right)\\cdot\\left(${first}\\times ${second}\\right)}{\\left|${first}\\times ${second}\\right|^{2}}`,
    `t=${quotientSubstitutionTex([{ tex: radToTex(numerator) }], [radToTex(denominator)])}=${radToTex(meeting.t)}`,
    `${pointTex}=${escapeName(a1.name)}+t\\,${first}=${vecToTex(meeting.point)}`,
  ];
}

/** What a solution of «Взаимное расположение прямых» answers, the same in every method. */
export interface PositionAnswer {
  text: string;
  tex: string;
  /** For intersecting lines: the common point's letter and where it lies on the first segment. */
  meeting?: { name: string; sceneName: string | null; place: MeetingPlace };
}

type Endpoints = readonly [Pt, Pt];

/** Recognize a center from checked native diagonals and the exact, already established meeting point. */
export function diagonalMeetingAnswer(
  first: Endpoints,
  second: Endpoints,
  meeting: V3,
  name: string,
  readFigure: () => FigureSource | null | undefined,
): Pick<PositionAnswer, 'text' | 'tex'> | null {
  const pairs = [first, second];
  const endpoints = pairs.flat();
  if (new Set(endpoints.map(({ id }) => id)).size !== 4 || !pairs.every(([a, b]) => vEq(vMid(a.position, b.position), meeting)))
    return null;
  const figure = readFigure();
  if (!figure) return null;

  const face = figureFaces(figure).find((cycle) => cycle.length === 4 && pairs.every((pair) => oppositeVertices(cycle, pair)));
  let center: string;
  if (face) {
    const faceName = face.map((id) => displayName(endpoints.find((point) => point.id === id)!.name)).join('');
    center = tr('центр грани {{0}}', [faceName]);
  } else {
    const bases =
      figure.kind === 'box' || figure.kind === 'regular-prism'
        ? [figure.bottom, figure.top]
        : figure.kind === 'general-prism'
          ? [figure.base.cycle, figure.top]
          : null;
    if (!bases || bases[0].length !== 4 || !pairs.every((pair) => oppositeVertices(bases[0], pair, bases[1]))) return null;
    const cube =
      (figure.kind === 'box' && figure.edges.every((length) => radEq(length, figure.edges[0]))) ||
      (figure.kind === 'regular-prism' && radEq(figure.side, figure.height));
    center = cube ? tr('центр куба') : tr('центр параллелепипеда');
  }

  const segment = (points: Endpoints) => points.map((point) => escapeName(point.name)).join('');
  const point = escapeName(name);
  const equalHalves = pairs.map(([a, b]) => `${escapeName(a.name)}${point}=${point}${escapeName(b.name)}`);
  return {
    text: tr('Прямые {{0}} и {{1}} пересекаются в точке {{2}}. Это {{3}}.', [
      ...pairs.map((pair) => pair.map((end) => displayName(end.name)).join('')),
      displayName(name),
      center,
    ]),
    tex: `${segment(first)}\\cap ${segment(second)}=${point},\\quad ${equalHalves.join(',\\quad ')}`,
  };
}

/** Match opposite vertices within one face or across the two bases. */
function oppositeVertices(first: readonly string[], [a, b]: Endpoints, second = first): boolean {
  const isOpposite = (from: string, to: string) => {
    const at = first.indexOf(from);
    return at !== -1 && second[(at + 2) % 4] === to;
  };
  return isOpposite(a.id, b.id) || isOpposite(b.id, a.id);
}

/**
 * The verdict in words and in a formula. One place, so that the coordinate and the geometric
 * solution of the same pair print the same sentence (the tests compare them). A common point
 * the scene names keeps its name; any other gets a fresh letter and its place on the segment.
 */
export function positionAnswer(
  a1: Pt,
  a2: Pt,
  c1: Pt,
  c2: Pt,
  relation: Exclude<LineRelation, { kind: 'inexpressible' }>,
  known: readonly Pt[],
): PositionAnswer {
  const first = `${displayName(a1.name)}${displayName(a2.name)}`;
  const second = `${displayName(c1.name)}${displayName(c2.name)}`;
  const firstTex = `${escapeName(a1.name)}${escapeName(a2.name)}`;
  const secondTex = `${escapeName(c1.name)}${escapeName(c2.name)}`;
  switch (relation.kind) {
    case 'coincident':
      return {
        text: tr('Прямые {{0}} и {{1}} совпадают', [first, second]),
        tex: `${escapeName(c1.name)},${escapeName(c2.name)}\\in ${firstTex}`,
      };
    case 'parallel':
      return { text: tr('Прямые {{0}} и {{1}} параллельны', [first, second]), tex: `${firstTex}\\parallel ${secondTex}` };
    case 'skew':
      return {
        text: tr('Прямые {{0}} и {{1}} скрещиваются', [first, second]),
        tex: `\\left(${vectorTex(a1, c1)},${vectorTex(a1, a2)},${vectorTex(c1, c2)}\\right)\\ne 0`,
      };
    case 'intersect': {
      const sceneName = nameAmong(known)(relation.point);
      const name = sceneName ?? freshPointName(known, MEETING_POINT_NAMES);
      const place = meetingPlace(relation.t);
      const meeting = { name, sceneName, place };
      if (sceneName !== null) {
        return {
          text: tr('Прямые {{0}} и {{1}} пересекаются в точке {{2}}', [first, second, displayName(name)]),
          tex: `${firstTex}\\cap ${secondTex}=${escapeName(name)}`,
          meeting,
        };
      }
      const where =
        place === 'on-segment'
          ? tr('на отрезке {{0}}', [first])
          : tr('на продолжении отрезка {{0}} за точкой {{1}}', [first, displayName(place === 'beyond-b' ? a2.name : a1.name)]);
      return {
        text: tr('Прямые {{0}} и {{1}} пересекаются в точке {{2}} — {{3}}', [first, second, displayName(name), where]),
        tex: `${firstTex}\\cap ${secondTex}=${escapeName(name)},\\quad ${vectorTex(a1, { ...a1, name })}=${radToTex(relation.t)}\\,${vectorTex(a1, a2)}`,
        meeting,
      };
    }
  }
}
