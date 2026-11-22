/**
 * The teacher's solution as an ordinary `Solution` record (D-104).
 *
 * `WalkthroughCard`, the step remote, the caption, the two-press reveal and the drawing of cues all read
 * a `Solution`, so the teacher's steps become one rather than a second card. Nothing is computed about
 * their content: the lines are the teacher's TeX, the answer is the teacher's, `method` stays unset and
 * `warnings` stays empty (that the platform did not check it is the card's label, not a warning).
 *
 * Cues are rebuilt from the resolved positions on every call, so they follow the figure when a point is
 * moved or a dimension typed. A reference to an object that is no longer there lights nothing.
 */
import { tr } from '../i18n/messages';
import { faceBoundaryEdges, type FigureFace, type FigureGeometry } from '../model/figure';
import type { ResolvedCircle } from '../model/circles';
import { describePolygon, type ResolvedPolygon } from '../model/polygons';
import type { ResolvedPolyhedron } from '../model/polyhedra';
import type { ResolvedSection } from '../model/sections';
import { canonicalFaceKey } from '../model/sceneObjects';
import { describeSection } from '../model/sceneWording';
import { vCentroid } from '../math/vec3';
import { lookAcross } from '../solve/stepViews';
import { boundaryPlane } from './workspaceView/trueShape';
import type { HiddenObjects } from './visibility';
import type { TeacherSolution, TeacherStep, TeacherStepObject } from '../model/teacherSolution';
import type { Scene } from '../model/types';
import type { Cue, CueColor, Solution, SolutionStep, StepView } from '../solve/types';

/** What the cues are read from: the same resolved objects the drawings use. */
export interface TeacherSolutionModel {
  scene: Scene;
  geometry: FigureGeometry;
  circles: readonly ResolvedCircle[];
  polyhedra: readonly ResolvedPolyhedron[];
  polygons?: readonly ResolvedPolygon[];
  hiddenPolygons?: ReadonlySet<string>;
  staged?: Pick<HiddenObjects, 'circles' | 'polygons' | 'sections'> | null;
  sections: readonly ResolvedSection[];
}

/** The colours the objects of one step take in turn; `aux` is the muted background and is never used. */
const ROLES: readonly CueColor[] = ['a', 'b', 'result'];

function cuesOf(object: TeacherStepObject, color: CueColor, model: TeacherSolutionModel): Cue[] {
  const positionOf = (id: string) => model.geometry.points.find((point) => point.id === id)?.position;
  const between = (aId: string, bId: string): Cue[] => {
    const from = positionOf(aId);
    const to = positionOf(bId);
    return from && to ? [{ kind: 'segment', from, to, color }] : [];
  };
  const polygon = (faces: readonly FigureFace[], refs: readonly string[]): Cue[] => {
    const key = canonicalFaceKey(refs);
    const face = faces.find((candidate) => canonicalFaceKey(candidate.ids) === key);
    return face ? [{ kind: 'polygon', points: face.positions, color, filled: true }] : [];
  };
  switch (object.kind) {
    case 'point': {
      const at = positionOf(object.id);
      return at ? [{ kind: 'point', at, color }] : [];
    }
    case 'segment': {
      const segment = model.scene.segments.find((candidate) => candidate.id === object.id);
      return segment ? between(segment.a, segment.b) : [];
    }
    case 'edge':
      return between(object.a, object.b);
    case 'face': {
      const own = polygon(model.geometry.faces, object.refs);
      return own.length > 0 ? own : model.polyhedra.flatMap((polyhedron) => polygon(polyhedron.faces, object.refs));
    }
    case 'circle': {
      if (model.staged?.circles.has(object.id)) return [];
      const circle = model.circles.find((candidate) => candidate.id === object.id)?.geometry;
      return circle ? [{ kind: 'circle', center: circle.center, normal: circle.normal, radiusSq: circle.radiusSq, color }] : [];
    }
    case 'polygon': {
      if (model.hiddenPolygons?.has(object.id) || model.staged?.polygons.has(object.id)) return [];
      const positions = model.polygons?.find((candidate) => candidate.id === object.id)?.positions;
      return positions ? [{ kind: 'polygon', points: positions, color, filled: true }] : [];
    }
    case 'section': {
      if (model.staged?.sections.has(object.id)) return [];
      const geometry = model.sections.find((candidate) => candidate.id === object.id)?.geometry;
      if (!geometry || geometry.kind === 'window') return [];
      if (geometry.kind === 'circle') {
        return [{ kind: 'circle', center: geometry.center, normal: geometry.normal, radiusSq: geometry.radiusSq, color }];
      }
      if (geometry.kind === 'conic') return [{ kind: 'plane', plane: geometry.plane, color }];
      return geometry.polygon.length >= 3 ? [{ kind: 'polygon', points: geometry.polygon, color, filled: true }] : [];
    }
    case 'polyhedron': {
      const found = model.polyhedra.find((candidate) => candidate.id === object.id);
      if (!found || found.error !== null) return [];
      return faceBoundaryEdges(found.faces).flatMap(([a, b]) => between(a, b));
    }
    case 'body':
      return model.scene.bodies.some((body) => body.id === object.id) ? [{ kind: 'body', id: object.id, color }] : [];
    // A mark is drawn by its own object; a step brings it in (`appears`) but has no second drawing of it.
    case 'mark':
      return [];
  }
}

/**
 * A step that names one auxiliary polygon or polygonal cut can lay out that exact boundary.
 * A step that names several such figures leaves the choice of drawing to the teacher.
 */
function teacherStepView(step: TeacherStep, model: TeacherSolutionModel, cues: readonly Cue[]): StepView | undefined {
  const subjects = step.show.filter((object) => object.kind === 'section' || object.kind === 'polygon');
  if (subjects.length !== 1 || cues.filter((cue) => cue.kind === 'polygon').length !== 1) return undefined;
  const subject = subjects[0];
  // A visible face can also supply a polygon cue. The plane has to come from this subject.
  const [outline] = cuesOf(subject, ROLES[0], model);
  if (outline?.kind !== 'polygon') return undefined;
  const points = outline.points;
  const plane = boundaryPlane(points);
  if (!plane) return undefined;

  const cut = subject.kind === 'section' && model.scene.sections.find((section) => section.id === subject.id);
  const polygon = subject.kind === 'polygon' && model.polygons?.find((item) => item.id === subject.id);
  const name = cut ? describeSection(model.scene, cut) : polygon ? describePolygon(model.scene, polygon) : null;
  if (!name) return undefined;
  return lookAcross(
    plane.normal,
    tr('перпендикулярно плоскости объекта «{{0}}»', [name]),
    plane.point,
    { full: name, short: name },
    vCentroid(points),
  );
}

/** The cues of a step: its objects in the order written, taking the colour roles in turn. */
export function teacherStepCues(step: TeacherStep, model: TeacherSolutionModel): Cue[] {
  return step.show.flatMap((object, index) => cuesOf(object, ROLES[index % ROLES.length], model));
}

/**
 * `question` is the statement's question when the task has one; a drawing with no task is headed by a
 * neutral phrase. A step with no title is numbered, so the row of the card is never blank.
 */
export function teacherSolutionView(solution: TeacherSolution, model: TeacherSolutionModel, question?: string): Solution {
  const steps = solution.steps.map((step, index): SolutionStep => {
    const cues = teacherStepCues(step, model);
    const view = teacherStepView(step, model, cues);
    return {
      id: step.id,
      title: step.title.trim() === '' ? tr('Шаг {{0}}', [index + 1]) : step.title,
      lines: step.lines,
      ...(step.text === '' ? {} : { note: step.text }),
      ...(view ? { view } : {}),
      cues,
    };
  });
  return {
    question: question ?? tr('Решение учителя'),
    steps,
    answerTex: solution.answer,
    ...(solution.answerText === '' ? {} : { answerText: solution.answerText }),
    cues: [],
    warnings: [],
  };
}
