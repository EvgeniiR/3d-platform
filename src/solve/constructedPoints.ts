/**
 * The points a scene defines as an intersection, derived inside the coordinate solution.
 *
 * The first step of the coordinate method lists the coordinates of the points the question
 * uses. For a point that is *given* — a vertex, a midpoint, a point dividing a segment — that
 * is all there is to say. For a point defined as the intersection of a line with a plane or of
 * two lines it hides the problem: finding that point is the argument, and a solution that
 * opens with its coordinates as data skips it (D-091). So such a point is not listed with the
 * given ones: the solution finds it in a step of its own, `derive-<id>`, from the line and the
 * plane or the second line, and the points those need are listed instead (recursively, in
 * dependency order).
 *
 * Which points are derived: `cross-plane` without `shift` and `cross-lines`, each with either
 * end of the first line or `along`, any plane form. Everything else stays given — a moved
 * section's corner, a foot, a reflection, a centre — a limit of this pass, not a claim that
 * those are given by the condition.
 *
 * Nothing here decides geometry: the meeting is `segmentPlane.ts`' (line and plane) and
 * `lineMeeting.ts`' (two lines), and a point whose derivation does not reproduce its resolved
 * position is listed as given rather than derived wrongly.
 */

import { displayName, escapeName } from '../math/format';
import { type V3, vAdd, vEq, vSub } from '../math/vec3';
import type { PointDef, ScenePoint } from '../model/types';
import { givenPlane } from './givenPlane';
import { coordsStep, cuttingPlaneStep } from './planeSteps';
import { meetingLines, relateLines } from './lineMeeting';
import { planeMeetingLines, segmentMeetsPlane } from './segmentPlane';
import { vectorTex } from './helpers';
import type { SolveInput } from './solvers';
import type { Cue, Pt, SolutionStep } from './types';

type Derived = Extract<PointDef, { kind: 'cross-plane' | 'cross-lines' }>;

function derivedDefinition(point: ScenePoint | undefined): Derived | null {
  const def = point?.def;
  if (!def) return null;
  if (def.kind === 'cross-lines') return def;
  return def.kind === 'cross-plane' && def.shift === undefined ? def : null;
}

interface Built {
  /** The points the derivation is written from, in the order they are needed. */
  refs: Pt[];
  step: SolutionStep;
}

/** The first line of a derived point: from `a`, along `b − a` or along the `along` pair. */
function firstLine(def: Derived, at: (id: string) => Pt | undefined): { origin: Pt; end: Pt; direction: { tex: string; vec: V3 }; words: string; label: string; refs: Pt[] } | null {
  const origin = at(def.a);
  if (!origin) return null;
  if (def.b !== undefined) {
    const end = at(def.b);
    if (!end) return null;
    return {
      origin, end, refs: [origin, end],
      direction: { tex: vectorTex(origin, end), vec: vSub(end.position, origin.position) },
      words: `прямой ${displayName(origin.name)}${displayName(end.name)}`,
      label: `${displayName(origin.name)}${displayName(end.name)}`,
    };
  }
  const [from, to] = def.along.map(at);
  if (!from || !to) return null;
  return {
    origin, end: origin, refs: [origin, from, to],
    direction: { tex: vectorTex(from, to), vec: vSub(to.position, from.position) },
    words: `прямой, проведённой через ${displayName(origin.name)} параллельно ${displayName(from.name)}${displayName(to.name)}`,
    label: `${displayName(from.name)}${displayName(to.name)}`,
  };
}

function buildDerivation(point: Pt, def: Derived, input: SolveInput, at: (id: string) => Pt | undefined, byId: ReadonlyMap<string, Pt>): Built | null {
  const first = firstLine(def, at);
  if (!first) return null;
  const name = displayName(point.name);
  const nameTex = escapeName(point.name);
  const lineCue: Cue = { kind: 'line', through: first.origin.position, direction: first.direction.vec, color: 'b', label: first.label };
  const pointCue: Cue = { kind: 'point', at: point.position, label: name, color: 'b' };

  if (def.kind === 'cross-plane') {
    const given = givenPlane({ refs: def.refs, form: def.form }, byId);
    if (typeof given === 'string') return null;
    const cutting = cuttingPlaneStep(given, input.scale);
    if (!cutting) return null;
    const meeting = segmentMeetsPlane(first.origin.position, vAdd(first.origin.position, first.direction.vec), given.plane);
    if (!meeting.ok || !vEq(meeting.point, point.position)) return null;
    return {
      refs: [...first.refs, ...cutting.points],
      step: {
        id: `derive-${point.id}`,
        title: `Точка ${name}`,
        lines: [...cutting.step.lines, ...planeMeetingLines(first.origin, first.direction, given.through[0], cutting.normal, meeting, nameTex)],
        note: `Точка ${name} задана как пересечение ${first.words} с плоскостью ${given.name.display}. Её координаты находим здесь, из уравнения плоскости, а не берём готовыми.`,
        cues: [cutting.step.cues[0], lineCue, pointCue],
      },
    };
  }

  const c = at(def.c);
  const d = at(def.d);
  if (!c || !d) return null;
  const v = vSub(d.position, c.position);
  const relation = relateLines(first.origin.position, first.direction.vec, c.position, v);
  if (relation.kind !== 'intersect' || !vEq(relation.point, point.position)) return null;
  return {
    refs: [...first.refs, c, d],
    step: {
      id: `derive-${point.id}`,
      title: `Точка ${name}`,
      lines: meetingLines(first.origin, first.end, c, d, relation, nameTex, first.direction),
      note: `Точка ${name} задана как пересечение ${first.words} и прямой ${displayName(c.name)}${displayName(d.name)}. `
        + 'Общая точка лежит на обеих прямых: исключаем параметр второй прямой, находим t и подставляем его в уравнение первой.',
      cues: [
        { ...lineCue, color: 'a' },
        { kind: 'line', through: c.position, direction: v, color: 'b', label: `${displayName(c.name)}${displayName(d.name)}` },
        pointCue,
      ],
    },
  };
}

/**
 * The first steps of a coordinate solution: the coordinates of the given points, then one
 * step per point the scene defines as an intersection, in dependency order.
 *
 * With nothing derived — no scene, or none of `points` is an intersection — this is the one
 * `coords` step every solution has always opened with, unchanged.
 */
export function coordinateSteps(input: SolveInput, points: readonly Pt[]): SolutionStep[] {
  const scene = input.scene;
  const sceneById = new Map((scene?.points ?? []).map((point) => [point.id, point]));
  if (!scene || !points.some((point) => derivedDefinition(sceneById.get(point.id)) !== null)) return [coordsStep([...points])];

  const byId = new Map<string, Pt>();
  for (const point of [...(input.allPoints ?? []), ...points]) byId.set(point.id, point);
  const at = (id: string) => byId.get(id);

  const given: Pt[] = [];
  const derivations: SolutionStep[] = [];
  const settled = new Set<string>();
  const visiting = new Set<string>();
  const visit = (point: Pt): void => {
    if (settled.has(point.id)) return;
    const def = visiting.has(point.id) ? null : derivedDefinition(sceneById.get(point.id));
    const built = def ? buildDerivation(point, def, input, at, byId) : null;
    if (!built) {
      settled.add(point.id);
      given.push(point);
      return;
    }
    visiting.add(point.id);
    for (const ref of built.refs) visit(ref);
    visiting.delete(point.id);
    settled.add(point.id);
    derivations.push(built.step);
  };
  for (const point of points) visit(point);
  return [coordsStep(given), ...derivations];
}
