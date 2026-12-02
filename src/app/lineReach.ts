/**
 * Points that stand beyond the ends of a line the drawing does not continue.
 *
 * A point may be built past the end of a line on purpose — “point on the extension of HM beyond M”
 * is a statement a task writes, and the trace method builds its first point exactly there.
 * Nothing about it is wrong, and nothing here forbids it. What is wrong is the picture
 * such a point makes when the line stops at its ends: the point hangs alone, with nothing
 * reaching it, and the drawing says less than the document does.
 *
 * The platform itself produces that state: “Remove extension” takes the dashes away, and
 * so does putting an arrow on the line, because a vector ends at its arrowhead. So the
 * answer is the one the inspector already gives for a `cross-plane` point that slid off
 * its segment — we do not forbid it, but we say it — said once, for every definition that
 * names a line, and only while the line is *not* continued: the dashes, when they are
 * there, reach the point and there is nothing to report.
 *
 * The rule lives beside the store rather than in the panel because two surfaces ask it —
 * the object catalogue, in one word beside the row, and the point's own inspector, in a
 * sentence — and a rule asked twice may not be written twice.
 */

import { tr } from '../i18n/messages';
import { radSign, radSub, radToNumber } from '../math/rad';
import { tryParseExact } from '../math/parse';
import { vApprox, vDot, vSub } from '../math/vec3';
import { faceParameters, insideFace, type Vec } from '../model/onFace';
import { canonicalEdgeKey, segmentId } from '../model/sceneObjects';
import type { PointDef, ResolvedScene, Scene, ScenePoint } from '../model/types';
import { edgeLine, lineName, lineNoun, type LineFacts } from './segmentNames';
import type { Action } from './store';

/** A line named by a point's definition that stops short of the point itself. */
export interface UnreachedLine {
  a: string;
  b: string;
  /** How that line is called right now: an edge, a segment, or a vector. */
  facts: LineFacts;
}

/** Which lines a point's definition names. Every other kind keeps it between the ends. */
function linesOf(def: PointDef): [string, string][] {
  // A line «through A, parallel to SC» is not a drawn line: it names no pair of ends.
  // A coordinate axis is a reference, not a line the figure names by its ends.
  if (def.kind === 'on-line') return def.axis === undefined ? [[def.a, def.b]] : [];
  if (def.kind === 'cross-sphere') return [[def.a, def.b]];
  if (def.kind === 'cross-plane') return def.b === undefined ? [] : [[def.a, def.b]];
  // The foot of the common perpendicular lies on the first line, and may lie past the end of a segment.
  if (def.kind === 'common-perpendicular') return [[def.on[0], def.on[1]]];
  if (def.kind === 'cross-lines') {
    return def.b === undefined
      ? [[def.c, def.d]]
      : [
          [def.a, def.b],
          [def.c, def.d],
        ];
  }
  return [];
}

/**
 * How this pair of ends is drawn right now.
 *
 * A drawn segment and a topology edge are the two ways a line reaches the drawing, and a
 * second segment over an edge is refused (D-030), so at most one of them answers. An
 * edge's own presentation is read by the rule that reads it everywhere (`edgeLine`); the
 * one thing said here is whether the hull has that edge at all, because a pair with no
 * line at all still needs a word, and “segment AB” is the word the rest of the interface
 * gives it.
 */
function drawnLine(scene: Scene, edges: ReadonlySet<string>, a: string, b: string): LineFacts {
  const segment = scene.segments.find((candidate) => (candidate.a === a && candidate.b === b) || (candidate.a === b && candidate.b === a));
  if (segment) return segment;
  const key = canonicalEdgeKey(a, b);
  const style = scene.edgeStyles.find((candidate) => candidate.key === key);
  return { ...edgeLine([a, b], style), edge: edges.has(key) };
}

/** Does the point lie strictly beyond the ends of AB — exactly, without one division. */
function beyondEnds(resolved: ResolvedScene, pointId: string, a: string, b: string): boolean {
  const at = resolved.byId.get(pointId)?.position;
  const from = resolved.byId.get(a)?.position;
  const to = resolved.byId.get(b)?.position;
  if (!at || !from || !to) return false;
  const along = vSub(to, from);
  const lengthSq = vDot(along, along);
  if (radSign(lengthSq) <= 0) return false;
  // 0 ≤ (P−A)·(B−A) ≤ (B−A)·(B−A) is «between the ends», exactly and without dividing.
  const share = vDot(vSub(at, from), along);
  return radSign(share) < 0 || radSign(radSub(lengthSq, share)) < 0;
}

/**
 * The lines this point says it lies on and which stop short of it.
 *
 * Empty for every point that stands between the ends, and for every one whose line is
 * continued past them — there the drawing reaches the point and has nothing to explain.
 */
export function unreachedLines(scene: Scene, edges: ReadonlySet<string>, resolved: ResolvedScene, point: ScenePoint): UnreachedLine[] {
  const result: UnreachedLine[] = [];
  for (const [a, b] of linesOf(point.def)) {
    if (!beyondEnds(resolved, point.id, a, b)) continue;
    const facts = drawnLine(scene, edges, a, b);
    if (facts.extend) continue;
    result.push({ a, b, facts });
  }
  return result;
}

/**
 * What continues the line past its ends, as the commands the inspector's own button sends: the dashes of a drawn
 * segment, of an edge of the hull, or — where the pair is named by a definition and no line stands on it — the
 * segment and its dashes together, so the press always leaves the point reached.
 */
export function continueLineActions(scene: Scene, edges: ReadonlySet<string>, line: UnreachedLine): Action[] {
  const segment = scene.segments.find(
    (candidate) => (candidate.a === line.a && candidate.b === line.b) || (candidate.a === line.b && candidate.b === line.a),
  );
  if (segment) return [{ type: 'toggle-segment-extend', id: segment.id }];
  const key = canonicalEdgeKey(line.a, line.b);
  if (edges.has(key)) return [{ type: 'toggle-edge-extend', key }];
  return [
    { type: 'add-segment', a: line.a, b: line.b },
    { type: 'toggle-segment-extend', id: segmentId(line.a, line.b) },
  ];
}

/** “of segment AC” — the phrase a notice about such a line is built from, in its own noun. */
export function unreachedLinePhrase(scene: Scene, line: UnreachedLine): string {
  return `${lineNoun(line.facts).of} ${lineName(scene, line.facts)}`;
}

/**
 * One word for the catalogue row: the line this point stands on does not reach it.
 *
 * The rule itself is `unreachedLines` — «we do not forbid it, but we say it», the same
 * choice and the same voice as `pointOffFace` below. Here it is only shortened to the width of
 * a row, and it borrows the line's own noun so that the row and the object's heading do
 * not call one line by two words.
 */
export function unreachedLineWord(scene: Scene, edges: ReadonlySet<string>, resolved: ResolvedScene, point: ScenePoint): string | null {
  const [line] = unreachedLines(scene, edges, resolved, point);
  return line ? tr('вне {{0}}', [lineNoun(line.facts).of]) : null;
}

/**
 * Whether the point has gone past the edge of its face. Dragging past the edge is not allowed,
 * but the input field accepts any number, and the point silently flew away from the face with
 * the caption «на грани ABCD» (on face ABCD).
 */
export function pointOffFace(def: PointDef, resolved: ResolvedScene): boolean {
  if (def.kind !== 'on-face') return false;
  const u = tryParseExact(def.u);
  const v = tryParseExact(def.v);
  if (!u.ok || !v.ok) return false;

  const corners: Vec[] = [];
  for (const id of def.refs) {
    const position = resolved.byId.get(id)?.position;
    if (!position) return false;
    corners.push(vApprox(position));
  }
  const polygon = corners.map((corner) => faceParameters(corners, corner)).filter((p): p is { u: number; v: number } => p !== null);
  if (polygon.length !== corners.length) return false;
  return !insideFace(polygon, radToNumber(u.value), radToNumber(v.value));
}
