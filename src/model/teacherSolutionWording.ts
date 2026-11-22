/**
 * The objects of a teacher's step in words, for the editor's lists: what each reference names now, or `null`
 * when the object is no longer in the scene (D-104). Display text only; nothing here is stored.
 */
import { describePolygon, scenePolygons } from './polygons';
import { describeBody, describeCircle, describeMark, describePolyhedron, describeSection } from './sceneWording';
import { edgeName, faceName, lineNameForDisplay, pointName } from './sceneNames';
import { teacherObjectExists, type TeacherStepObject } from './teacherSolution';
import { tr } from '../i18n/messages';
import type { Scene } from './types';

export function describeTeacherObject(scene: Scene, object: TeacherStepObject): string | null {
  if (!teacherObjectExists(scene, object)) return null;
  switch (object.kind) {
    case 'point':
      return tr('точка {{0}}', [pointName(scene, object.id)]);
    case 'segment': {
      const segment = scene.segments.find((candidate) => candidate.id === object.id);
      return segment ? tr('отрезок {{0}}', [lineNameForDisplay(scene, segment.a, segment.b)]) : null;
    }
    case 'edge':
      return tr('ребро {{0}}', [edgeName(scene, object.a, object.b)]);
    case 'face':
      return tr('грань {{0}}', [faceName(scene, object.refs)]);
    case 'circle': {
      const circle = scene.circles.find((candidate) => candidate.id === object.id);
      return circle ? describeCircle(scene, circle) : null;
    }
    case 'section': {
      const section = scene.sections.find((candidate) => candidate.id === object.id);
      return section ? describeSection(scene, section) : null;
    }
    case 'polygon': {
      const polygon = scenePolygons(scene).find((candidate) => candidate.id === object.id);
      return polygon ? describePolygon(scene, polygon) : null;
    }
    case 'polyhedron': {
      const polyhedron = scene.polyhedra.find((candidate) => candidate.id === object.id);
      return polyhedron ? describePolyhedron(scene, polyhedron) : null;
    }
    case 'body': {
      const body = scene.bodies.find((candidate) => candidate.id === object.id);
      return body ? describeBody(scene, body) : null;
    }
    case 'mark': {
      const mark = (scene.marks ?? []).find((candidate) => candidate.id === object.id);
      return mark ? describeMark(scene, mark) : null;
    }
  }
}
