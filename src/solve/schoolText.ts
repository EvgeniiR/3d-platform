import { tr } from '../i18n/messages';
import { planeFromPoints, type Plane } from '../geometry/section';
import { displayName, escapeName } from '../math/format';
import { radEq, radFromInt, radDiv, radSign, radSub } from '../math/rad';
import { abbreviatedName } from './helpers';
import { SchoolProofError } from './schoolProofError';
import type { SchoolProof } from './schoolProof';
import { type Cue, type Pt, type Solution, type SolutionStep } from './types';
import type { Rad } from '../math/rad';

/**
 * How a school argument names what it draws: planes, polygons and the plain-letter titles of its steps. A name is
 * written in the order the task names its figure (`SchoolProof.written`), so every helper takes the proof it speaks
 * for rather than reading a global.
 */

export function planeOf(points: Pt[]): Plane {
  const plane = planeFromPoints(points[0].position, points[1].position, points[2].position);
  if (!plane) throw new SchoolProofError(tr('Три точки плоскости лежат на одной прямой.'));
  return plane;
}
export function planeCue(proof: SchoolProof, points: Pt[], color: Cue['color'] = 'b'): Cue {
  return { kind: 'plane', plane: planeOf(points), outline: points.map((p) => p.position), label: polygonPlain(proof, points), color };
}

/**
 * What the measured polygon is to the figure: the words its explanation calls it by.
 *
 * One area machinery serves a section, a face and a base, and until it was told which, its
 * steps said «сечение» about the base of a pyramid a class was finding the volume of.
 */
export interface AreaSubject {
  nominative: string;
  genitive: string;
}
export const SECTION: AreaSubject = { nominative: tr('сечение'), genitive: tr('сечения') };
export const FACE: AreaSubject = { nominative: tr('грань'), genitive: tr('грани') };
export const BASE: AreaSubject = { nominative: tr('основание'), genitive: tr('основания') };
/**
 * The polygon's name for a step title.
 *
 * A surface is found face by face, so «Площадь прямоугольника» stands three times in one
 * box, and in the walkthrough the counter shows the title alone. Plain letters, shortened
 * the way a formula's name is; a segment is named the same way by `segmentTitle`.
 */
export const polygonTitle = (points: readonly Pt[]): string => {
  const names = points.map((p) => displayName(p.name));
  return names.length <= 6 ? names.join('') : `${names[0]}${names[1]}…${names[names.length - 1]}`;
};

/** A point's name as a title reads it. */
export const texPointName = (p: Pt): string => displayName(p.name);

// A polygon is written in the order the task names it when it names it (`SchoolProof.written`).
export const polygonName = (proof: SchoolProof, points: Pt[]): string => abbreviatedName(proof.written(points).map(texPoint));
export const texPlane = (proof: SchoolProof, points: Pt[]): string => proof.written(points).map(texPoint).join('');
export const polygonPlain = (proof: SchoolProof, points: Pt[]): string =>
  proof
    .written(points)
    .map((p) => displayName(p.name))
    .join('');
export const polygonCue = (points: readonly Pt[], color: Cue['color'] = 'a'): Cue => ({
  kind: 'polygon',
  points: points.map((p) => p.position),
  color,
});

export function solution(question: string, steps: SolutionStep[], answerTex: string, cues: Cue[]): Solution {
  return { question, steps, answerTex, cues, warnings: [] };
}

// ─────────────── the names of points and segments, shared by every argument ───────────────

const HALF = radDiv(radFromInt(1), radFromInt(2))!;
const ONE = radFromInt(1);
export const texPoint = (p: Pt): string => escapeName(p.name);
export const texSegment = (a: Pt, b: Pt): string => texPoint(a) + texPoint(b);
/**
 * A segment's name inside a step title: plain letters, the way a formula names it.
 *
 * In the walkthrough the counter shows the title alone, so a step about one segment
 * pair says which pair in the title itself.
 */
export const segmentTitle = (a: Pt, b: Pt): string => displayName(a.name) + displayName(b.name);
/**
 * What kind of point a construction builds, said in the title the class reads.
 *
 * In the walkthrough the step counter is the class's only navigation, and “step 8 of 17: Auxiliary construction” says nothing about the step: three steps of one
 * construction read alike and only the last of them named what it was for. Everything the
 * title needs is already in the division — the segment and the directed share `t` — so the
 * rule is written once here instead of at each `divide`, where every caller would spell
 * its own variant of the same four cases.
 *
 * A point the task statement gives keeps that provenance: the class is not being asked to
 * build it, and the same sentence distinguishes “Midpoint of segment SC by the statement” from the
 * midpoint the argument adds on the neighbouring edge.
 */
export function divisionTitle(a: Pt, b: Pt, t: Rad, given = false): string {
  const segment = segmentTitle(a, b),
    from = given ? tr(' по условию') : '';
  if (radEq(t, HALF)) return tr('Середина отрезка {{0}}{{1}}', [segment, from]);
  if (radSign(t) < 0) return tr('Точка на продолжении {{0}} за {{1}}{{2}}', [segment, displayName(a.name), from]);
  if (radSign(radSub(t, ONE)) > 0) return tr('Точка на продолжении {{0}} за {{1}}{{2}}', [segment, displayName(b.name), from]);
  return tr('Точка на отрезке {{0}}{{1}}', [segment, from]);
}
export const segmentCue = (a: Pt, b: Pt, color: Cue['color'] = 'aux'): Cue => ({
  kind: 'segment',
  from: a.position,
  to: b.position,
  color,
  label: displayName(a.name) + displayName(b.name),
});
export function combineSteps(...groups: readonly SolutionStep[][]): SolutionStep[] {
  const found = new Set<string>();
  return groups.flat().filter((step) => !found.has(step.id) && Boolean(found.add(step.id)));
}
