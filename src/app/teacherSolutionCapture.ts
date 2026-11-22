/**
 * How a teacher's step takes its objects: from a press on the drawing (a capture the teacher started, D-042) or
 * from a list of the scene's objects by name, for what cannot be pressed — a mark, a constructed polyhedron.
 */
import { scenePolygons } from '../model/polygons';
import { sceneMarks } from '../model/markDefinition';
import { mayAppear, teacherObjectKey, type TeacherStepObject } from '../model/teacherSolution';
import { describeTeacherObject } from '../model/teacherSolutionWording';
import type { Scene } from '../model/types';
import type { OperandKind, SceneObjectSelection } from './selection';

/** The object a press on the drawing names for a step; null for what a step does not take (an axis, a face of a secondary polyhedron). */
export function teacherObjectOf(selection: SceneObjectSelection): TeacherStepObject | null {
  switch (selection.kind) {
    case 'point':
    case 'segment':
    case 'circle':
    case 'section':
    case 'polygon':
    case 'polyhedron':
    case 'body':
    case 'mark':
      return { kind: selection.kind, id: selection.id };
    case 'edge':
      return { kind: 'edge', a: selection.pointIds[0], b: selection.pointIds[1] };
    case 'face':
      return { kind: 'face', refs: [...selection.ids] };
    case 'polyhedron-face':
    case 'figure':
    case 'axis':
      return null;
  }
}

/** What a press on the drawing may name while a list waits: a step may bring in constructions only. */
export function teacherCaptureKinds(list: 'show' | 'appears'): readonly OperandKind[] {
  return list === 'show'
    ? ['point', 'line', 'face', 'circle', 'section', 'polygon', 'body']
    : ['point', 'line', 'circle', 'section', 'polygon', 'body'];
}

export interface TeacherObjectChoice {
  value: string;
  label: string;
  object: TeacherStepObject;
}

/** Every object of the scene a list can take, named for the by-name picker. */
export function teacherObjectChoices(scene: Scene, list: 'show' | 'appears'): TeacherObjectChoice[] {
  const objects: TeacherStepObject[] = [
    ...scene.points.map((point): TeacherStepObject => ({ kind: 'point', id: point.id })),
    ...scene.segments
      .filter((segment) => segment.kind === 'drawn')
      .map((segment): TeacherStepObject => ({ kind: 'segment', id: segment.id })),
    ...scene.circles.map((circle): TeacherStepObject => ({ kind: 'circle', id: circle.id })),
    ...scenePolygons(scene).map((polygon): TeacherStepObject => ({ kind: 'polygon', id: polygon.id })),
    ...scene.sections.map((section): TeacherStepObject => ({ kind: 'section', id: section.id })),
    ...scene.polyhedra.map((polyhedron): TeacherStepObject => ({ kind: 'polyhedron', id: polyhedron.id })),
    ...scene.bodies.map((body): TeacherStepObject => ({ kind: 'body', id: body.id })),
    ...sceneMarks(scene).map((mark): TeacherStepObject => ({ kind: 'mark', id: mark.id })),
  ];
  return objects
    .filter((object) => list === 'show' || mayAppear(scene, object))
    .flatMap((object) => {
      const label = describeTeacherObject(scene, object);
      return label === null ? [] : [{ value: teacherObjectKey(object), label, object }];
    });
}
