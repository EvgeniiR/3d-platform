import { tr } from '../i18n/messages';
import type { AppState } from '../app/store';
import type { StatementReference } from '../app/document';
import { displayName } from '../math/format';
import { faceName, lineEndsForDisplay } from '../model/sceneNames';
import { choiceLabel, getTemplate, statedParams } from '../model/templates';
import { presentTemplate } from '../model/templatePresentation';
import { getTaskSpec, type SlotSpec } from '../solve/types';
import { slotAcceptsReference } from '../app/slotFill';
import { resolveStatementReference } from './statement';

export interface ReferenceOption {
  key: string;
  label: string;
  group: string;
  reference: StatementReference;
}

/**
 * The objects that can be named in the statement.
 *
 * With `forSlot` the list narrows to what this task field accepts: for a “Plane” there
 * remain points and faces, for a “Round solid” — bodies and, if the field allows it, the
 * polyhedron itself. The acceptance rule here is not its own — it is the same one by which
 * the field accepts a click on the drawing (`src/app/slotFill.ts`).
 */
export function referenceOptions(state: AppState, faces: readonly { ids: readonly string[] }[], forSlot?: SlotSpec): ReferenceOption[] {
  const nameOf = (id: string) => displayName(state.scene.points.find((point) => point.id === id)?.name ?? '?');
  // Auto-created first endpoints disappear if their unfinished line is cancelled. A
  // statement outlives that private gesture, so it may only offer durable scene points.
  const provisionalPointIds = new Set(state.pendingSegmentPointIds);
  const options: ReferenceOption[] = [];
  for (const field of getTaskSpec(state.taskKind).slots) {
    const resolved = resolveStatementReference(state, { kind: 'taskField', key: field.key });
    options.push({
      key: `taskField:${field.key}`,
      label: resolved.label,
      group: tr('Данные задачи'),
      reference: { kind: 'taskField', key: field.key },
    });
  }
  for (const point of state.scene.points) {
    if (provisionalPointIds.has(point.id)) continue;
    options.push({
      key: `point:${point.id}`,
      label: tr('Точка {{0}}', [displayName(point.name)]),
      group: tr('Точки'),
      reference: { kind: 'point', pointId: point.id },
    });
  }
  const lineKeys = new Set<string>();
  const addLine = (from: string, to: string) => {
    if (provisionalPointIds.has(from) || provisionalPointIds.has(to)) return;
    const key = [from, to].sort().join('|');
    if (from === to || lineKeys.has(key)) return;
    lineKeys.add(key);
    // The list offers a line under the name the figure gives it, and inserts the very same
    // pair — a face traversal that happens to run B→A must not put «Прямая BA» in a list
    // whose token then reads AB.
    const [a, b] = lineEndsForDisplay(state.scene, from, to);
    options.push({
      key: `line:${key}`,
      label: tr('Прямая {{0}}{{1}}', [nameOf(a), nameOf(b)]),
      group: tr('Прямые'),
      reference: { kind: 'line', a, b },
    });
  };
  for (const face of faces) {
    for (let index = 0; index < face.ids.length; index += 1) {
      addLine(face.ids[index], face.ids[(index + 1) % face.ids.length]);
    }
  }
  for (const segment of state.scene.segments) addLine(segment.a, segment.b);
  for (const face of faces) {
    if (face.ids.some((id) => provisionalPointIds.has(id))) continue;
    options.push({
      key: `face:${face.ids.join('|')}`,
      label: tr('Грань {{0}}', [faceName(state.scene, face.ids)]),
      group: tr('Грани'),
      reference: { kind: 'face', refs: [...face.ids] },
    });
  }
  const definition = getTemplate(state.scene.template?.id ?? '');
  const template = definition ? presentTemplate(definition, state.scene) : null;
  for (const parameter of template ? statedParams(template, state.scene.template?.params ?? {}) : []) {
    const stored = state.scene.template?.params[parameter.key];
    if (stored === undefined) continue;
    options.push({
      key: `parameter:${parameter.key}`,
      label: `${parameter.label} (${parameter.kind === 'choice' ? choiceLabel(parameter, stored) : stored})`,
      group: tr('Параметры фигуры'),
      reference:
        parameter.kind === 'choice' && parameter.given === 'phrase'
          ? { kind: 'parameter', key: parameter.key, clause: true }
          : { kind: 'parameter', key: parameter.key },
    });
  }
  for (const body of state.scene.bodies) {
    options.push({
      key: `body:${body.id}`,
      label: resolveStatementReference(state, { kind: 'body', bodyId: body.id }).text,
      group: tr('Круглые тела'),
      reference: { kind: 'body', bodyId: body.id },
    });
  }
  for (const polyhedron of state.scene.polyhedra) {
    options.push({
      key: `polyhedron:${polyhedron.id}`,
      label: resolveStatementReference(state, { kind: 'polyhedron', polyhedronId: polyhedron.id }).text,
      group: tr('Многогранники на точках'),
      reference: { kind: 'polyhedron', polyhedronId: polyhedron.id },
    });
  }
  options.push({ key: 'figure', label: tr('Обозначение фигуры'), group: tr('Фигура'), reference: { kind: 'figure' } });
  if (!forSlot) return options;
  return (
    options
      .filter((option) => slotAcceptsReference(forSlot, option.reference))
      // In a task field the figure is not a label in the text but the subject: «what we cut — the polyhedron».
      .map((option) => (option.reference.kind === 'figure' ? { ...option, label: tr('Многогранник'), group: tr('Фигура') } : option))
  );
}
