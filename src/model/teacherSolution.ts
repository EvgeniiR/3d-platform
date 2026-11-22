/**
 * A teacher's own step-by-step solution of the drawing (D-104).
 *
 * It is text and references the teacher wrote, presented in the ordinary walkthrough and never
 * checked: it is not a `SolutionMethod` (D-091), it is not read by any solver, and the platform
 * claims nothing about it. It lives in `Scene` beside the sketch, so undo, autosave, sharing and the
 * rebuild of a figure carry it with no code of their own; it names objects by id and so follows
 * the figure, and a reference whose object is gone is ignored where it is drawn.
 *
 * Pure data and pure helpers: no React, no geometry.
 */
import type { Scene } from './types';

/** An object a step lights while it is active, or brings in when it is revealed. */
export type TeacherStepObject =
  | { kind: 'point'; id: string }
  | { kind: 'segment'; id: string }
  | { kind: 'edge'; a: string; b: string }
  | { kind: 'face'; refs: string[] }
  | { kind: 'circle'; id: string }
  | { kind: 'section'; id: string }
  | { kind: 'polyhedron'; id: string }
  | { kind: 'polygon'; id: string }
  | { kind: 'body'; id: string }
  | { kind: 'mark'; id: string };

export const TEACHER_STEP_OBJECT_KINDS = [
  'point',
  'segment',
  'edge',
  'face',
  'circle',
  'section',
  'polyhedron',
  'polygon',
  'body',
  'mark',
] as const;

export interface TeacherStep {
  /** Stable and generated: the reveal and the active step are tracked by it. */
  id: string;
  /** Authored, verbatim. */
  title: string;
  /** Authored prose; may be empty. */
  text: string;
  /** TeX lines; may be empty. */
  lines: string[];
  /** Lit on the drawing while this step is active. */
  show: TeacherStepObject[];
  /** Absent from the drawings until this step is revealed (constructions and marks only). */
  appears: TeacherStepObject[];
}

export interface TeacherSolution {
  steps: TeacherStep[];
  /** TeX; may be empty. */
  answer: string;
  /** The answer in words; may be empty. */
  answerText: string;
}

/** The bounds of the parser and the editor, so a hand-written file cannot grow a card past reading. */
export const TEACHER_SOLUTION_LIMITS = {
  steps: 40,
  title: 200,
  text: 2000,
  lines: 12,
  line: 500,
  answer: 500,
  answerText: 500,
} as const;

export const emptyTeacherSolution = (): TeacherSolution => ({ steps: [], answer: '', answerText: '' });

export const emptyTeacherStep = (id: string): TeacherStep => ({ id, title: '', text: '', lines: [], show: [], appears: [] });

/** The first free `s1`, `s2`, …: ids are never derived from the title, which the teacher edits. */
export function nextTeacherStepId(steps: readonly { id: string }[]): string {
  const used = new Set(steps.map((step) => step.id));
  for (let index = steps.length + 1; ; index += 1) {
    const candidate = `s${index}`;
    if (!used.has(candidate)) return candidate;
  }
}

/** Whether a solution says nothing at all; such a solution is not stored. */
const isEmptyTeacherSolution = (solution: TeacherSolution): boolean =>
  solution.steps.length === 0 && solution.answer === '' && solution.answerText === '';

/** The stored solution, or none: the field is absent while there is nothing in it. */
export function withTeacherSolution<S extends { teacherSolution?: TeacherSolution }>(scene: S, solution: TeacherSolution | null): S {
  const { teacherSolution: _previous, ...rest } = scene;
  return (solution === null || isEmptyTeacherSolution(solution) ? rest : { ...rest, teacherSolution: solution }) as S;
}

/** Whether two scenes are the same in every field but the teacher's solution: what a solver or a capture is sensitive to. */
export function sameSceneBesidesTeacherSolution(one: Scene, two: Scene): boolean {
  if (one === two) return true;
  const keys = new Set([...Object.keys(one), ...Object.keys(two)]);
  keys.delete('teacherSolution');
  return [...keys].every((key) => (one as unknown as Record<string, unknown>)[key] === (two as unknown as Record<string, unknown>)[key]);
}

/** One identity per object, whatever the order of a face's corners or an edge's ends. */
export function teacherObjectKey(object: TeacherStepObject): string {
  switch (object.kind) {
    case 'edge':
      return `edge:${[object.a, object.b].sort().join('|')}`;
    case 'face':
      return `face:${[...object.refs].sort().join('|')}`;
    default:
      return `${object.kind}:${object.id}`;
  }
}

export function sameTeacherObject(one: TeacherStepObject, two: TeacherStepObject): boolean {
  return teacherObjectKey(one) === teacherObjectKey(two);
}

/** The kinds a step may bring in: constructions and marks, never a vertex, edge or face of the figure (D-055). */
export function mayAppear(scene: Scene, object: TeacherStepObject): boolean {
  switch (object.kind) {
    case 'point': {
      const point = scene.points.find((candidate) => candidate.id === object.id);
      return point?.role === 'aux';
    }
    case 'segment':
      return scene.segments.some((segment) => segment.id === object.id && segment.kind === 'drawn');
    case 'circle':
    case 'section':
    case 'polyhedron':
    case 'polygon':
    case 'body':
    case 'mark':
      return true;
    case 'edge':
    case 'face':
      return false;
  }
}

/** Whether the object a reference names is still in the scene. */
export function teacherObjectExists(scene: Scene, object: TeacherStepObject): boolean {
  switch (object.kind) {
    case 'point':
      return scene.points.some((point) => point.id === object.id);
    case 'segment':
      return scene.segments.some((segment) => segment.id === object.id);
    case 'edge':
      return scene.points.some((point) => point.id === object.a) && scene.points.some((point) => point.id === object.b);
    case 'face':
      return object.refs.every((ref) => scene.points.some((point) => point.id === ref));
    case 'circle':
      return scene.circles.some((circle) => circle.id === object.id);
    case 'section':
      return scene.sections.some((section) => section.id === object.id);
    case 'polygon':
      return scene.polygons?.some((polygon) => polygon.id === object.id) ?? false;
    case 'polyhedron':
      return scene.polyhedra.some((polyhedron) => polyhedron.id === object.id);
    case 'body':
      return scene.bodies.some((body) => body.id === object.id);
    case 'mark':
      return (scene.marks ?? []).some((mark) => mark.id === object.id);
  }
}
