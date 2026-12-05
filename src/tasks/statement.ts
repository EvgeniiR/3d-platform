import { appLocale } from '../i18n/locale';
import { tr } from '../i18n/messages';
import { coordinateList } from '../i18n/numbers';
import {
  statementReferenceNode,
  statementTextNode,
  type StatementNode,
  type StatementReference,
  type StatementState,
} from '../app/document';
import type { AppState } from '../app/store';
import { bodyGenitiveName, roundBodyGivens, statementBodyText } from './bodyStatement';
import { displayName, radToPlain, valueInContextPlain } from '../math/format';
import { dimensionalPlain } from '../math/dimension';
import { tryParseExact } from '../math/parse';
import { radEq, radFromInt } from '../math/rad';
import { bodyBodyRefs, bodyRefs } from '../model/bodies';
import { recognizeFaceCenter } from '../model/faceCenter';
import { computeFigure, topologyEdgeKeys } from '../model/figure';
import {
  circlePointRefs,
  definitionBodyId,
  definitionCircleId,
  definitionRefs,
  definitionSectionId,
  planeShare,
} from '../model/definitions';
import { resolveScene } from '../model/resolveScene';
import { faceRefsForDisplay, lineEndsForDisplay } from '../model/sceneNames';
import { figureFollowsTemplate } from '../model/sceneTemplate';
import { describeDefinition, describePlane, describePolyhedron, onLineEquationParts } from '../model/sceneWording';
import { sceneRoundSectionLocation } from '../model/roundSectionPremises';
import { activeParams, choiceLabel, getTemplate, lowerFirstWord, statedGiven, statedParams, statedPrefix } from '../model/templates';
import { presentTemplate } from '../model/templatePresentation';
import { templateNativeSlots } from '../model/templateNativeSlots';
import { SPACE_TARGET, type Scene, type SceneBody, type ScenePoint } from '../model/types';
import type { CueColor, TaskKind } from '../solve/types';
import {
  FIGURE_TARGET,
  getTaskSpec,
  isPlaneSlotValue,
  slotFilled,
  isPolyhedronId,
  slotIds,
  taskTarget,
  taskTargetAt,
} from '../solve/types';

/**
 * What a statement is read from: the scene, the task and the quantity of the document. The
 * board's state satisfies it, and so does a task that was never loaded onto the board (a
 * class variant); without the solution's progress no object wears an accent.
 */
export type StatementSource = Pick<AppState, 'scene' | 'scale' | 'taskKind' | 'slots' | 'statement'> &
  Partial<Pick<AppState, 'solved' | 'revealed' | 'walkthrough'>>;

export interface ResolvedStatementReference {
  text: string;
  label: string;
  valid: boolean;
  broken: boolean;
  pointIds: string[];
  type: StatementReference['kind'];
  /**
   * The accent this object carries in the drawing of the solution, once there is one.
   * `undefined` means the object is not part of the current solution — or the solution is
   * not on screen — and the token stays coloured by what it is, not by which object it is.
   */
  accent?: FieldAccent;
}

/**
 * The colours that stand for an object of the question, and so can be worn by the word
 * that names it: the first object, the second, the answer. The other two roles of
 * `CueColor` are not accents — `aux` is the muted background of a step (the step that
 * lists coordinates paints every point of the question with it, telling one object from
 * another not at all), and `focus` belongs to the pointer rather than to the solution.
 */
export type FieldAccent = Extract<CueColor, 'a' | 'b' | 'result'>;

/**
 * The accent a task field's object carries in the drawing of the solution.
 *
 * The solvers paint a step: the first object blue, the second violet, the answer crimson,
 * the background of the step muted (`CueColor`, `src/solve/types.ts`). Which colour a
 * given field's object gets is fixed by the solver of its task and holds across every
 * step of it — but it is *not* «the first field is blue»: “distance from a point to a plane” draws the plane blue and the point violet, in the order the formula needs
 * them, not the order the fields are listed in.
 *
 * So this table is a reading of the solvers, and it is not allowed to drift away from
 * them: `statementAccent.test.ts` solves every kind of task, finds the cues that show each
 * field's own object, and fails if the colour they carry is not the one named here.
 *
 * A field whose object is drawn in more than one colour is deliberately absent: the
 * triangle of “area of a triangle” is blue while its sides are being multiplied and
 * crimson once it is the answer, and the vertices of a tetrahedron are three differently
 * coloured vectors out of one corner. There is no single accent to promise for those, and
 * their tokens keep the colour of their kind.
 */
const FIELD_ACCENT: Record<TaskKind, Readonly<Record<string, FieldAccent>>> = {
  'angle-lines': { l1: 'a', l2: 'b' },
  'angle-line-plane': { line: 'a', plane: 'b' },
  'angle-planes': { plane1: 'a', plane2: 'b' },
  'dihedral-edge': { p1: 'a', p2: 'b' },
  'distance-point-plane': { point: 'b', plane: 'a' },
  'distance-point-line': { point: 'b', line: 'a' },
  'distance-skew-lines': { l1: 'a', l2: 'b' },
  'segment-length': {},
  'segment-ratio': { s1: 'a', s2: 'b' },
  'lines-position': { l1: 'a', l2: 'b' },
  'prove-lines-perpendicular': { l1: 'a', l2: 'b' },
  'prove-line-plane-perpendicular': { plane: 'a', line: 'b' },
  'prove-planes-perpendicular': { plane1: 'a', plane2: 'b' },
  'prove-lines-parallel': { l1: 'a', l2: 'b' },
  'prove-line-plane-parallel': { line: 'b' },
  'prove-planes-parallel': { plane2: 'b' },
  'prove-lines-skew': { l1: 'a', l2: 'b' },
  // The third segment is drawn muted (`aux`): it has no accent to promise.
  'prove-segments-concurrent': { s1: 'a', s2: 'b' },
  'segment-plane-ratio': {},
  'segment-plane-length': {},
  'plane-equation': { plane: 'a' },
  'triangle-area': {},
  'tetrahedron-volume': {},
  'solid-volume': { body: 'result' },
  'volume-ratio': { numerator: 'a', denominator: 'b' },
  'solid-surface-area': { body: 'result' },
  // The kind is a word, not a picture: the faces are drawn as auxiliary polygons, no single accent to promise.
  'polyhedron-kind': {},
  section: {},
  'section-kind': {},
  'construct-section': {},
  'construct-parallel-sections': { l1: 'a', l2: 'b' },
  'construct-parallel-line': { point: 'b', line: 'a' },
  'construct-projection': { point: 'b', direction: 'a' },
};

/**
 * The accent declared for this field of this task, if its object has one of its own.
 *
 * `target` is what the field currently holds, and it matters for the one field that
 * accepts two different objects. A round body is the answer and is drawn crimson
 * throughout, so “Volume of a solid” promises `result`; the polyhedron in the same field is
 * drawn face by face — blue while the faces are being measured, crimson in the answer —
 * and therefore has no single colour to promise, exactly like the triangle of “area of a triangle”. Omit `target` to ask what the table declares for the field itself.
 */
export function taskFieldAccent(kind: TaskKind, key: string, target?: string | null): FieldAccent | undefined {
  const field = getTaskSpec(kind).slots.find((slot) => slot.key === key);
  if (field?.target && target === FIGURE_TARGET) return undefined;
  return FIELD_ACCENT[kind][key];
}

/**
 * The accent the token may show right now.
 *
 * Only a solution that is on screen colours anything: before “Solve” and until the first
 * step is opened the drawing carries no step colours at all (`App.tsx` shows cues from
 * `state.revealed` onwards), and a token promising «this word is the blue line» with no
 * blue line to point at would be a promise about nothing. Editing the statement, changing
 * the task or undoing clears `solved` in the reducer, so the accent leaves with the
 * solution rather than outliving it.
 */
function accentOf(state: StatementSource, key: string): FieldAccent | undefined {
  // The solution is visible only in the walkthrough: outside it no token promises a colour.
  if (!state.solved || !state.revealed || state.walkthrough === null) return undefined;
  if (
    state.taskKind === 'volume-ratio' &&
    taskTargetAt(state.taskKind, state.slots, 'numerator') === taskTargetAt(state.taskKind, state.slots, 'denominator')
  )
    return undefined;
  return taskFieldAccent(state.taskKind, key, taskTargetAt(state.taskKind, state.slots, key));
}

export type StatementPart =
  | { id: string; kind: 'text'; text: string }
  | ({ id: string; kind: 'reference'; reference: StatementReference } & ResolvedStatementReference);

function sameFace(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const doubled = [...b, ...b];
  if (doubled.some((_, start) => a.every((id, index) => id === doubled[start + index]))) return true;
  const reversed = [...b].reverse();
  const doubledReversed = [...reversed, ...reversed];
  return doubledReversed.some((_, start) => a.every((id, index) => id === doubledReversed[start + index]));
}

const definitionGeometry = new WeakMap<Scene, ReturnType<typeof resolveScene>>();
function resolvedDefinitions(scene: Scene): ReturnType<typeof resolveScene> {
  let resolved = definitionGeometry.get(scene);
  if (!resolved) {
    resolved = resolveScene(scene);
    definitionGeometry.set(scene, resolved);
  }
  return resolved;
}

function coordinateTuple(state: StatementSource, def: Extract<ScenePoint['def'], { kind: 'coords' }>): string {
  return coordinateList([def.x, def.y, def.z].map((value) => dimensionalPlain(value, 1, state.scale)));
}

const definitionFaces = new WeakMap<Scene, readonly (readonly string[])[]>();

function resolvedDefinitionFaces(scene: Scene): readonly (readonly string[])[] {
  let faces = definitionFaces.get(scene);
  if (!faces) {
    faces = computeFigure(scene, resolvedDefinitions(scene)).faces.map((face) => face.ids);
    definitionFaces.set(scene, faces);
  }
  return faces;
}

/** Full defining relations only: an inspector's abbreviated surface label is not a premise. */
function pointDefinitionText(state: StatementSource, point: ScenePoint, validFaces?: readonly (readonly string[])[]): string | null {
  const { scene } = state;
  const def = point.def;
  if (!resolvedDefinitions(scene).byId.get(point.id)?.position) return null;
  if (def.kind === 'coords') return tr('в прямоугольной системе координат: {{0}}', [coordinateTuple(state, def)]);
  const edges =
    def.kind === 'ratio' ? topologyEdgeKeys((validFaces ?? resolvedDefinitionFaces(scene)).map((ids) => ({ ids }))) : new Set<string>();
  // A given length is stated in the answer's magnitude, like a coordinate (`docs/architecture/model.md`, Dimensions).
  const lengthText =
    (def.kind === 'normal-offset' || def.kind === 'ray-length') && def.length.kind === 'expr'
      ? dimensionalPlain(def.length.value, 1, state.scale)
      : undefined;
  const description = describeDefinition(scene, edges, def, point.id, {
    lengthText,
    statement: state.statement.mode === 'scene' && state.statement.generator?.kind === 'scene',
  });
  const name = (id: string): string => displayName(scene.points.find((candidate) => candidate.id === id)!.name);
  if (
    def.kind === 'face-center' ||
    def.kind === 'on-face' ||
    def.kind === 'face-incenter' ||
    def.kind === 'face-circumcenter' ||
    def.kind === 'face-common-circle-center'
  ) {
    const faces = validFaces ?? resolvedDefinitionFaces(scene);
    if (!faces.some((face) => sameFace(face, def.refs))) return null;
  }
  if (def.kind === 'on-line' && def.axis === undefined) {
    const { from, subject, vector } = onLineEquationParts(scene, def, point.id);
    return tr('на прямой {{0}}, вектор {{1}}{{2}} = {{3}}·вектор {{4}}', [
      lineEndsForDisplay(scene, def.a, def.b).map(name).join(''),
      from,
      subject,
      valueInContextPlain(def.t, 'factor'),
      vector,
    ]);
  }
  if (def.kind === 'on-face') {
    const [a, b] = def.refs,
      d = def.refs.at(-1)!;
    return tr('на грани {{0}}, вектор {{1}}{{2}} = {{3}}·вектор {{1}}{{4}} + {{5}}·вектор {{1}}{{6}}', [
      def.refs.map(name).join(''),
      name(a),
      name(point.id),
      valueInContextPlain(def.u, 'factor'),
      name(b),
      valueInContextPlain(def.v, 'factor'),
      name(d),
    ]);
  }
  if (def.kind === 'face-center') {
    const corners = def.refs.map((id) => resolvedDefinitions(scene).byId.get(id)!.position!);
    const recognized = recognizeFaceCenter(corners);
    if (!recognized.supported || recognized.definition !== def.definition) return null;
    const face = def.refs.map(name).join('');
    return def.definition === 'triangle-medians'
      ? tr('точка пересечения медиан треугольника {{0}}', [face])
      : def.definition === 'parallelogram-diagonals'
        ? tr('точка пересечения диагоналей параллелограмма {{0}}', [face])
        : tr('центр правильного многоугольника {{0}}', [face]);
  }
  // Section certificates state only the incidence or placement needed for this plane.
  if (
    state.taskKind === 'section' &&
    (def.kind === 'on-body' || def.kind === 'side-angle' || def.kind === 'sphere-angle' || def.kind === 'rim-angle')
  ) {
    const plane = state.slots.plane;
    if (plane && !isPlaneSlotValue(plane) && plane.includes(point.id) && taskTarget(state.taskKind, state.slots) === def.bodyId) {
      const location = sceneRoundSectionLocation(scene, def.bodyId, plane);
      const body = scene.bodies.find((candidate) => candidate.id === def.bodyId);
      if (location && body) {
        if (location.kind === 'axial-rim' && location.pointId === point.id && body.kind !== 'sphere') {
          return body.kind === 'cone'
            ? tr('на окружности основания')
            : location.cap === 'base'
              ? tr('на окружности нижнего основания')
              : tr('на окружности верхнего основания');
        }
        if (location.kind === 'central-sphere' && location.surfaceIds.includes(point.id)) {
          const centre = name(location.centreId);
          const relation = tr('на сфере с центром {{0}}', [centre]);
          if (location.surfaceIds[1] !== point.id) return relation;
          const [first, second] = location.surfaceIds.map(name);
          return location.perpendicular
            ? tr('{{0}}. Радиусы {{1}}{{2}} и {{1}}{{3}} перпендикулярны', [relation, centre, first, second])
            : tr('{{0}}. Точки {{1}}, {{2}}, {{3}} неколлинеарны', [relation, centre, first, second]);
        }
        if (location.kind !== 'level' && location.kind !== 'latitude') return null;
        const value = radToPlain(location.value);
        const letters = plane.map(name).join(', ');
        if (location.kind === 'latitude' && body.kind === 'sphere') {
          const relation = tr('на сфере с центром {{0}} на широте {{1}}° относительно горизонтальной плоскости через центр шара', [
            name(body.center),
            value,
          ]);
          return plane[0] === point.id ? tr('{{0}} (точки {{1}} попарно различны)', [relation, letters]) : relation;
        }
        const bodyText = bodyGenitiveName(scene, body);
        const relation =
          body.kind === 'cone'
            ? tr('на образующей {{0}}, доля высоты от основания равна {{1}}', [bodyText, value])
            : tr('на образующей {{0}}, доля высоты от нижнего основания равна {{1}}', [bodyText, value]);
        return plane[0] === point.id ? tr('{{0}}; образующие точек {{1}} попарно различны', [relation, letters]) : relation;
      }
    }
  }
  if (def.kind === 'sphere-angle') {
    const latitude = tryParseExact(def.latitude);
    if (!latitude.ok || (!radEq(latitude.value, radFromInt(90)) && !radEq(latitude.value, radFromInt(-90)))) return null;
    return tr('{{0}}, полюс в {{1}} направлении оси Oz', [
      description,
      radEq(latitude.value, radFromInt(90)) ? tr('положительном') : tr('отрицательном'),
    ]);
  }
  if (
    def.kind === 'sss-point' ||
    def.kind === 'on-circle' ||
    def.kind === 'cross-circle' ||
    def.kind === 'cross-sphere' ||
    def.kind === 'surface-route-crossing' ||
    def.kind === 'cross-axis-plane' ||
    def.kind === 'cross-planes' ||
    ((def.kind === 'on-plane' || def.kind === 'foot-plane' || def.kind === 'cross-plane') && def.form === 'equation') ||
    def.kind === 'rim-angle' ||
    def.kind === 'side-angle' ||
    def.kind === 'on-body' ||
    (def.kind === 'cross-plane' && (planeShare(def.shift)?.n !== 0n || (def.b !== undefined && def.bounds !== undefined)))
  )
    return null;
  if (def.kind === 'polyhedron-center') {
    return `${description} ${def.refs.map(name).join('')}`;
  }
  // Inspector-only angular/chart labels cannot replace a full defining relation.
  // An unavailable reference requires teacher wording, never calculated coordinates.
  return description;
}

/** A reference's display is always built from the current model; the Russian text is not analysed. */
export function resolveStatementReference(
  state: StatementSource,
  reference: StatementReference,
  validFaces?: readonly (readonly string[])[],
  includeFrustumHeight = false,
): ResolvedStatementReference {
  const byId = new Map(state.scene.points.map((point) => [point.id, point]));
  const names = (ids: readonly string[]) => ids.map((id) => byId.get(id)).filter((point) => point !== undefined);
  const displayNames = (ids: readonly string[]) => names(ids).map((point) => displayName(point.name));

  switch (reference.kind) {
    case 'figure': {
      const template = getTemplate(state.scene.template?.id ?? '');
      const verified = template !== undefined && figureFollowsTemplate(state.scene);
      const native = template && verified ? templateNativeSlots(template, state.scene) : null;
      const vertices = native
        ? native.points.flatMap((point) => (point?.role === 'vertex' ? [point] : []))
        : state.scene.points.filter((point) => point.role === 'vertex');
      const designation = vertices.map((point) => displayName(point.name)).join('');
      // Only a figure authored without a template has coordinate givens. A changed
      // template must not turn its calculated vertices into newly asserted data.
      const explicit = !state.scene.template && vertices.every((point) => point.def.kind === 'coords');
      const valid = vertices.length > 0 && (!reference.definition || verified || explicit);
      const text = !valid
        ? tr('фигура не задана')
        : !reference.definition
          ? designation
          : verified
            ? `${lowerFirstWord(tr(template.title))} ${designation}`
            : tr('многогранник {{0}} с вершинами в прямоугольной системе координат: {{1}}', [
                designation,
                vertices
                  .map(
                    (point) =>
                      `${displayName(point.name)}${coordinateTuple(state, point.def as Extract<ScenePoint['def'], { kind: 'coords' }>)}`,
                  )
                  .join(', '),
              ]);
      return {
        text,
        label: tr('Обозначение фигуры'),
        valid,
        broken: !valid,
        pointIds: vertices.map((point) => point.id),
        type: reference.kind,
      };
    }
    case 'body': {
      const body = state.scene.bodies.find((item) => item.id === reference.bodyId);
      if (!body) {
        return {
          text: tr('удалённое тело'),
          label: tr('Тело больше не существует'),
          valid: false,
          broken: true,
          pointIds: [],
          type: reference.kind,
        };
      }
      const text = statementBodyText(state.scene, body, state.scale, includeFrustumHeight);
      const anchors = body.kind === 'sphere' ? [body.center] : body.kind === 'cone' ? [body.base, body.apex] : [body.base, body.top];
      return {
        text,
        label: text.charAt(0).toUpperCase() + text.slice(1),
        valid: true,
        broken: false,
        pointIds: anchors,
        type: reference.kind,
      };
    }
    case 'polyhedron': {
      const polyhedron = state.scene.polyhedra.find((item) => item.id === reference.polyhedronId);
      if (!polyhedron) {
        return {
          text: tr('удалённый многогранник'),
          label: tr('Многогранник больше не существует'),
          valid: false,
          broken: true,
          pointIds: [],
          type: reference.kind,
        };
      }
      // The neutral name: a derived kind is never promoted into the problem's givens (D-012).
      const text = describePolyhedron(state.scene, polyhedron);
      return {
        text,
        label: text.charAt(0).toUpperCase() + text.slice(1),
        valid: true,
        broken: false,
        pointIds: polyhedron.refs.filter((id) => byId.has(id)),
        type: reference.kind,
      };
    }
    case 'point': {
      const point = byId.get(reference.pointId);
      const definition = point && reference.definition ? pointDefinitionText(state, point, validFaces) : undefined;
      const valid = point !== undefined && definition !== null;
      return {
        text: !point
          ? tr('удалённая точка')
          : definition === null
            ? tr('определение точки {{0}} недоступно', [displayName(point.name)])
            : definition === undefined
              ? displayName(point.name)
              : `${displayName(point.name)} — ${definition}`,
        label: !point
          ? tr('Точка больше не существует')
          : definition === null
            ? tr('Автоматическое условие не может точно описать эту точку. Замените ссылку полным математическим определением в условии.')
            : tr('Точка {{0}}', [displayName(point.name)]),
        valid,
        broken: !valid,
        pointIds: point ? [point.id] : [],
        type: reference.kind,
      };
    }
    case 'line': {
      const found = names([reference.a, reference.b]);
      const valid = found.length === 2 && reference.a !== reference.b;
      // The line is named by the figure, not by the click that reached it — the same rule
      // the status strip under the drawing has always used for a selected edge.
      const ends = valid ? lineEndsForDisplay(state.scene, reference.a, reference.b) : [reference.a, reference.b];
      return {
        text: valid ? displayNames(ends).join('') : tr('линия удалена'),
        label: valid ? tr('Прямая через {{0}}', [displayNames(ends).join(tr(' и '))]) : tr('Концы линии больше не существуют'),
        valid,
        broken: !valid,
        pointIds: valid ? ends : found.map((point) => point.id),
        type: reference.kind,
      };
    }
    case 'face': {
      const found = names(reference.refs);
      const topologicallyValid = validFaces === undefined || validFaces.some((face) => sameFace(reference.refs, face));
      const valid = found.length === reference.refs.length && reference.refs.length >= 3 && topologicallyValid;
      // A token prints in the order it stores when that order goes round the face, so an authored
      // «SBC» reads «SBC» and a solution that names the face after it agrees with the statement.
      // Without the figure's faces to check against, or for a stored order that is no cycle of
      // the face, the platform's own traversal names it.
      const goesRound = validFaces?.some((face) => sameFace(reference.refs, face)) === true;
      const shownRefs = goesRound ? reference.refs : faceRefsForDisplay(state.scene, reference.refs);
      return {
        text: valid ? displayNames(shownRefs).join('') : tr('грань недоступна'),
        label: valid ? tr('Грань {{0}}', [displayNames(shownRefs).join('')]) : tr('Эта грань больше не является гранью фигуры'),
        valid,
        broken: !valid,
        pointIds: found.map((point) => point.id),
        type: reference.kind,
      };
    }
    case 'parameter': {
      const template = state.scene.template;
      const sourceModel = template ? getTemplate(template.id) : undefined;
      const model = sourceModel ? presentTemplate(sourceModel, state.scene) : undefined;
      const definition = model && template ? activeParams(model, template.params).find((param) => param.key === reference.key) : undefined;
      const inactive = !definition ? model?.params.find((param) => param.key === reference.key) : undefined;
      const value = template?.params[reference.key];
      // A size is a claim about the figure: «ребро 4» is false once a vertex has been moved off
      // the template (`figureFollowsTemplate`). The statement then says the size is no longer
      // given by the template instead of keeping the number beside a figure that disagrees with
      // it; the teacher repairs it by restoring the template or by rewording (D-061).
      const moved = definition !== undefined && value !== undefined && !figureFollowsTemplate(state.scene);
      const valid = definition !== undefined && value !== undefined && !moved;
      // A given is stated in the same magnitude as the answer (docs/architecture/model.md,
      // «Dimensions and the magnitude of length»): a numeric quantity carries its dimensional label, never
      // a choice such as the n-gon's side count or the coordinate origin. A choice shows
      // its option label, never the stored code.
      // Generated givens keep their label and value in one live reference. Ordinary
      // value references still fit teacher wording such as "the length is <value>".
      const text = moved
        ? tr('размер изменён вручную')
        : inactive
          ? inactive.kind === 'expr'
            ? tr('размер не задан')
            : tr('данные не заданы')
          : !valid
            ? tr('параметр недоступен')
            : definition.kind === 'expr'
              ? `${reference.clause ? statedPrefix(definition) : ''}${dimensionalPlain(value, definition.dimensionPower ?? 1, state.scale)}`
              : reference.clause && definition.kind === 'choice'
                ? statedGiven(definition, value)
                : choiceLabel(definition, value);
      return {
        text,
        label: moved
          ? tr('Вершины фигуры сдвинуты: размер «{{0}}» заготовка больше не задаёт. Верните заготовку или перепишите условие.', [
              definition?.label ?? '',
            ])
          : inactive
            ? inactive.kind === 'expr'
              ? tr('Этот размер больше не задан выбранными данными фигуры. Замените ссылку в условии или выберите прежний способ задания.')
              : tr(
                  'Эти данные больше не заданы выбранным способом задания фигуры. Замените ссылку в условии или выберите прежний способ задания.',
                )
            : valid
              ? `${definition.label}: ${text}`
              : tr('Параметр больше не существует'),
        valid,
        broken: !valid,
        pointIds: valid ? state.scene.points.filter((point) => point.role === 'vertex').map((point) => point.id) : [],
        type: reference.kind,
      };
    }
    case 'taskField': {
      const field = getTaskSpec(state.taskKind).slots.find((candidate) => candidate.key === reference.key);
      const ids = slotIds(state.slots[reference.key]);
      const accent = accentOf(state, reference.key);
      if (field?.target) {
        const target = taskTargetAt(state.taskKind, state.slots, reference.key);
        if (target === 'figure') {
          const resolved = resolveStatementReference(state, { kind: 'figure' }, validFaces);
          return {
            ...resolved,
            label: `${field.label}: ${resolved.text}`,
            type: reference.kind,
            accent: resolved.valid ? accent : undefined,
          };
        }
        if (target && isPolyhedronId(target)) {
          const resolved = resolveStatementReference(state, { kind: 'polyhedron', polyhedronId: target }, validFaces);
          return {
            ...resolved,
            label: `${field.label}: ${resolved.text}`,
            type: reference.kind,
            accent: resolved.valid ? accent : undefined,
          };
        }
        if (target) {
          // The live target carries its dimensions. Standalone body references can accompany an explicit height given.
          const resolved = resolveStatementReference(state, { kind: 'body', bodyId: target }, validFaces, true);
          return {
            ...resolved,
            label: `${field.label}: ${resolved.text}`,
            type: reference.kind,
            accent: resolved.valid ? accent : undefined,
          };
        }
        return {
          text: tr('тело не выбрано'),
          label: tr('{{0}}: не заполнено', [field.label]),
          valid: false,
          broken: false,
          pointIds: [],
          type: reference.kind,
        };
      }
      /*
       * A task field shows what it holds, in the order it holds it.
       *
       * The order is settled where the object enters the field — a line arriving as a
       * line is stored in the figure's own order (`pick-segment` in `app/store/tools.ts`) — and it is
       * not settled a second time here: the chips of «Данные задачи», the label the solver
       * draws on the direction vector and the question over the solution all read the same
       * field, and a name invented at display time would disagree with every one of them.
       */
      const found = names(ids);
      const held = state.slots[reference.key];
      if (field && isPlaneSlotValue(held)) {
        // A plane given by parallelism reads as itself, «(K, L ∥ SC)», not as its letters
        // joined. It is valid when the field's resolution accepts it and every id is still
        // in the drawing; its ids all stand for it wherever the reference is used.
        const text = describePlane(state.scene, held, 'field');
        const valid = field.planeDefinitions === true && slotFilled(field, held) && found.length === ids.length;
        return {
          text,
          label: `${field.label}: ${valid ? text : tr('не заполнено')}`,
          valid,
          broken: found.length !== ids.length,
          accent: valid ? accent : undefined,
          pointIds: found.map((point) => point.id),
          type: reference.kind,
        };
      }
      const valid = field !== undefined && ids.length === field.count && found.length === ids.length;
      const broken = field === undefined || found.length !== ids.length;
      return {
        text:
          found.length > 0 && (valid || broken)
            ? found.map((point) => displayName(point.name)).join('')
            : (field?.label.toLocaleLowerCase(appLocale()) ?? tr('объект не выбран')),
        label: field
          ? `${field.label}: ${valid ? found.map((point) => displayName(point.name)).join('') : tr('не заполнено')}`
          : tr('Поле задачи больше не существует'),
        valid,
        broken,
        accent: valid ? accent : undefined,
        pointIds: found.map((point) => point.id),
        type: reference.kind,
      };
    }
  }
}

type TemplateChunk = string | StatementReference;

const TASK_CLAUSES: Record<TaskKind, TemplateChunk[]> = {
  'angle-lines': [tr(' найдите угол между прямыми '), { kind: 'taskField', key: 'l1' }, tr(' и '), { kind: 'taskField', key: 'l2' }, '.'],
  'angle-line-plane': [
    tr(' найдите угол между прямой '),
    { kind: 'taskField', key: 'line' },
    tr(' и плоскостью '),
    { kind: 'taskField', key: 'plane' },
    '.',
  ],
  'angle-planes': [
    tr(' найдите угол между плоскостями '),
    { kind: 'taskField', key: 'plane1' },
    tr(' и '),
    { kind: 'taskField', key: 'plane2' },
    '.',
  ],
  'dihedral-edge': [
    tr(' найдите двугранный угол при ребре '),
    { kind: 'taskField', key: 'edge' },
    '; ',
    { kind: 'taskField', key: 'p1' },
    tr(' задаёт первую грань, '),
    { kind: 'taskField', key: 'p2' },
    tr(' — вторую.'),
  ],
  'distance-point-plane': [
    tr(' найдите расстояние от точки '),
    { kind: 'taskField', key: 'point' },
    tr(' до плоскости '),
    { kind: 'taskField', key: 'plane' },
    '.',
  ],
  'distance-point-line': [
    tr(' найдите расстояние от точки '),
    { kind: 'taskField', key: 'point' },
    tr(' до прямой '),
    { kind: 'taskField', key: 'line' },
    '.',
  ],
  'distance-skew-lines': [
    tr(' найдите расстояние между прямыми '),
    { kind: 'taskField', key: 'l1' },
    tr(' и '),
    { kind: 'taskField', key: 'l2' },
    '.',
  ],
  'segment-length': [tr(' найдите длину отрезка '), { kind: 'taskField', key: 'segment' }, '.'],
  'segment-ratio': [
    tr(' найдите отношение длин отрезков '),
    { kind: 'taskField', key: 's1' },
    tr(' и '),
    { kind: 'taskField', key: 's2' },
    '.',
  ],
  'lines-position': [
    tr(' определите взаимное расположение прямых '),
    { kind: 'taskField', key: 'l1' },
    tr(' и '),
    { kind: 'taskField', key: 'l2' },
    '.',
  ],
  'prove-lines-perpendicular': [
    tr(' докажите, что прямые '),
    { kind: 'taskField', key: 'l1' },
    tr(' и '),
    { kind: 'taskField', key: 'l2' },
    tr(' перпендикулярны.'),
  ],
  'prove-line-plane-perpendicular': [
    tr(' докажите, что прямая '),
    { kind: 'taskField', key: 'line' },
    tr(' перпендикулярна плоскости '),
    { kind: 'taskField', key: 'plane' },
    '.',
  ],
  'prove-planes-perpendicular': [
    tr(' докажите, что плоскости '),
    { kind: 'taskField', key: 'plane1' },
    tr(' и '),
    { kind: 'taskField', key: 'plane2' },
    tr(' перпендикулярны.'),
  ],
  'prove-lines-parallel': [
    tr(' докажите, что прямые '),
    { kind: 'taskField', key: 'l1' },
    tr(' и '),
    { kind: 'taskField', key: 'l2' },
    tr(' параллельны.'),
  ],
  'prove-line-plane-parallel': [
    tr(' докажите, что прямая '),
    { kind: 'taskField', key: 'line' },
    tr(' параллельна плоскости '),
    { kind: 'taskField', key: 'plane' },
    '.',
  ],
  'prove-planes-parallel': [
    tr(' докажите, что плоскости '),
    { kind: 'taskField', key: 'plane1' },
    tr(' и '),
    { kind: 'taskField', key: 'plane2' },
    tr(' параллельны.'),
  ],
  'prove-lines-skew': [
    tr(' докажите, что прямые '),
    { kind: 'taskField', key: 'l1' },
    tr(' и '),
    { kind: 'taskField', key: 'l2' },
    tr(' скрещиваются.'),
  ],
  'prove-segments-concurrent': [
    tr(' докажите, что отрезки '),
    { kind: 'taskField', key: 's1' },
    ', ',
    { kind: 'taskField', key: 's2' },
    tr(' и '),
    { kind: 'taskField', key: 's3' },
    tr(' пересекаются в одной точке.'),
  ],
  'segment-plane-ratio': [
    tr(' найдите, в каком отношении плоскость '),
    { kind: 'taskField', key: 'plane' },
    tr(' делит отрезок '),
    { kind: 'taskField', key: 'from' },
    { kind: 'taskField', key: 'to' },
    tr(', считая от точки '),
    { kind: 'taskField', key: 'from' },
    '.',
  ],
  'segment-plane-length': [
    tr(' найдите длину отрезка от точки '),
    { kind: 'taskField', key: 'from' },
    tr(' до точки пересечения прямой '),
    { kind: 'taskField', key: 'from' },
    { kind: 'taskField', key: 'to' },
    tr(' с плоскостью '),
    { kind: 'taskField', key: 'plane' },
    '.',
  ],
  'plane-equation': [tr(' составьте уравнение плоскости '), { kind: 'taskField', key: 'plane' }, '.'],
  'triangle-area': [tr(' найдите площадь треугольника '), { kind: 'taskField', key: 'tri' }, '.'],
  'tetrahedron-volume': [tr(' найдите объём тетраэдра '), { kind: 'taskField', key: 'tetra' }, '.'],
  /*
   * These two are the wording of last resort, for a scene with nothing to name at all
   * («Пустая сцена»). Everywhere else `measuredSolidNodes` builds the sentence, because
   * the object being measured is a live choice: fixed words would go on saying «объём
   * многогранника» after the teacher switched the field to a cone standing in the same
   * scene, and that is not a stale hint but a false statement.
   */
  'solid-volume': [tr(' найдите объём тела.')],
  'volume-ratio': [
    tr(' найдите отношение объёмов двух тел: '),
    { kind: 'taskField', key: 'numerator' },
    tr(' и '),
    { kind: 'taskField', key: 'denominator' },
    tr(' (первого тела ко второму).'),
  ],
  'solid-surface-area': [tr(' найдите площадь полной поверхности тела.')],
  'polyhedron-kind': [tr(' определите вид многогранника '), { kind: 'taskField', key: 'body' }, '.'],
  section: [tr(' постройте сечение плоскостью '), { kind: 'taskField', key: 'plane' }, tr(' и найдите его площадь.')],
  'section-kind': [tr(' постройте сечение плоскостью '), { kind: 'taskField', key: 'plane' }, tr(' и определите его вид.')],
  'construct-section': [tr(' постройте сечение плоскостью '), { kind: 'taskField', key: 'plane' }, '.'],
  'construct-parallel-sections': [
    tr(' постройте две параллельные плоскости, проходящие через прямые '),
    { kind: 'taskField', key: 'l1' },
    tr(' и '),
    { kind: 'taskField', key: 'l2' },
    tr(', и сечения ими фигуры.'),
  ],
  'construct-parallel-line': [
    tr(' постройте прямую, проходящую через точку '),
    { kind: 'taskField', key: 'point' },
    tr(' параллельно прямой '),
    { kind: 'taskField', key: 'line' },
    '.',
  ],
  'construct-projection': [
    tr(' постройте проекцию точки '),
    { kind: 'taskField', key: 'point' },
    tr(' на плоскость '),
    { kind: 'taskField', key: 'plane' },
    tr(' вдоль прямой '),
    { kind: 'taskField', key: 'direction' },
    '.',
  ],
};

function nodesFromChunks(chunks: readonly TemplateChunk[]): StatementNode[] {
  return chunks.map((chunk) => (typeof chunk === 'string' ? statementTextNode(chunk) : statementReferenceNode(chunk)));
}

/** The template's own sizes, as the sentence lists them: «длина ребра = 4, высота = 5». */
function templateParameterChunks(state: AppState): TemplateChunk[] {
  const template = getTemplate(state.scene.template?.id ?? '');
  const parameters = template
    ? statedParams(template, state.scene.template?.params ?? {}).filter(
        (parameter) => state.scene.template?.params[parameter.key] !== undefined,
      )
    : [];
  return parameters.flatMap((parameter, index): TemplateChunk[] => [
    { kind: 'parameter', key: parameter.key, clause: true },
    ...(index < parameters.length - 1 ? [', '] : []),
  ]);
}

/** A round template remains the source figure when imported extra bodies precede it. */
function statementSceneBody(scene: Scene): SceneBody | null {
  if (scene.points.some((point) => point.role === 'vertex')) return null;
  const template = scene.template ? getTemplate(scene.template.id) : undefined;
  const native = template ? templateNativeSlots(template, scene)?.bodies.find((body) => body !== null) : undefined;
  return native ?? scene.bodies[0] ?? null;
}

/** The premises needed by the task, in dependency order; unrelated constructions stay out. */
function taskDefinitionChunks(state: AppState, kind: TaskKind): TemplateChunk[] {
  const scene = state.scene;
  const template = scene.template ? getTemplate(scene.template.id) : undefined;
  const slots = template ? templateNativeSlots(template, scene) : null;
  // Template-owned round centres/apices are constructed from the selected givens. Stating
  // their computed coordinates would disclose a derived height as an additional given.
  const native = new Set(slots?.complete && figureFollowsTemplate(scene) ? slots.points.flatMap((point) => (point ? [point.id] : [])) : []);
  const visited = new Set<string>();
  const references: StatementReference[] = [];
  const target = taskTarget(kind, state.slots);
  const shownBody = statementSceneBody(scene)?.id;
  const visit = (id: string): void => {
    if (visited.has(id)) return;
    visited.add(id);
    const point = scene.points.find((candidate) => candidate.id === id);
    if (point) {
      definitionRefs(point.def).forEach(visit);
      const body = definitionBodyId(point.def),
        circle = definitionCircleId(point.def),
        section = definitionSectionId(point.def);
      if (body) visit(body);
      if (circle) visit(circle);
      if (section) visit(section);
      if (point.role === 'aux' && !native.has(id)) references.push({ kind: 'point', pointId: id, definition: true });
      return;
    }
    const body = scene.bodies.find((candidate) => candidate.id === id);
    if (body) {
      bodyRefs(body).forEach(visit);
      bodyBodyRefs(body).forEach(visit);
      if (id !== target && id !== shownBody) references.push({ kind: 'body', bodyId: id });
      return;
    }
    const polyhedron = scene.polyhedra.find((candidate) => candidate.id === id);
    if (polyhedron) {
      polyhedron.refs.forEach(visit);
      return;
    }
    const circle = scene.circles.find((candidate) => candidate.id === id);
    if (circle) {
      circlePointRefs(circle).forEach(visit);
      if (circle.kind === 'center-radius') visit(circle.planeId);
      return;
    }
    const section = scene.sections.find((candidate) => candidate.id === id);
    if (section) {
      section.plane.forEach(visit);
      if (section.target !== undefined && section.target !== SPACE_TARGET) visit(section.target);
    }
  };
  for (const slot of getTaskSpec(kind).slots) slotIds(state.slots[slot.key]).forEach(visit);
  return references.flatMap((reference) => [reference, '. ']);
}

function standaloneClause(kind: TaskKind): TemplateChunk[] {
  const clause = [...TASK_CLAUSES[kind]];
  if (typeof clause[0] === 'string') {
    const first = clause[0].trimStart();
    clause[0] = first.charAt(0).toUpperCase() + first.slice(1);
  }
  return clause;
}

/** The questions asked of the object a body field holds. */
type BodyQuestionKind = 'solid-volume' | 'solid-surface-area' | 'polyhedron-kind';
const isBodyQuestion = (kind: TaskKind): kind is BodyQuestionKind =>
  kind === 'solid-volume' || kind === 'solid-surface-area' || kind === 'polyhedron-kind';

function measuredSolidNodes(state: AppState, kind: BodyQuestionKind): StatementNode[] {
  // The source figure's type and sizes define the construction. The measured object is
  // a separate live field: it can be a polyhedron built on the figure or a round body.
  const parameters = templateParameterChunks(state);
  const definitions = taskDefinitionChunks(state, kind);
  const ask =
    kind === 'solid-volume'
      ? tr('Найдите объём тела: ')
      : kind === 'solid-surface-area'
        ? tr('Найдите площадь полной поверхности тела: ')
        : tr('Определите вид тела: ');
  return nodesFromChunks([
    tr('Дана фигура: '),
    { kind: 'figure', definition: true },
    ...(parameters.length > 0 ? [tr(' с параметрами '), ...parameters] : []),
    '. ',
    ...definitions,
    ask,
    { kind: 'taskField', key: 'body' },
    '.',
  ]);
}

/** The starting wording is an editable statement, not a separate automatic mode. */
function createTaskStatementNodes(state: AppState, kind: TaskKind = state.taskKind): StatementNode[] {
  // A scene without a polyhedron starts with its own body: «фигура не задана» there would be
  // not a hint but an untruth — the figure is given, it just is not a polyhedron.
  const hasVertices = state.scene.points.some((point) => point.role === 'vertex');
  const solid = statementSceneBody(state.scene);
  // A scene with neither a polyhedron nor a round body — `set-template('empty')`, reached
  // through «Пустая сцена» in the template picker — lands here routinely and has nothing to
  // open the sentence with either.
  // «Для фигуры {фигура не задана}» would not be a placeholder waiting to be filled in;
  // it would be a permanent, self-contradicting claim (see `docs/architecture/sketch.md`,
  // “Sketch”). The statement starts at the task's own clause instead.
  const figureless = !hasVertices && !solid;
  const definitions = taskDefinitionChunks(state, kind);
  // The subject is the live target field itself. Repeating a separate body reference
  // would duplicate its dimensions and become misleading after selecting another body.
  if (solid && (kind === 'solid-volume' || kind === 'solid-surface-area')) {
    if (definitions.length > 0)
      return nodesFromChunks([
        tr('Дан ', [], undefined, 'sentence'),
        { kind: 'taskField', key: 'body' },
        '. ',
        ...definitions,
        kind === 'solid-volume' ? tr('Найдите его объём.') : tr('Найдите площадь его полной поверхности.'),
      ]);
    return nodesFromChunks([
      tr('Дан '),
      { kind: 'taskField', key: 'body' },
      kind === 'solid-volume' ? tr(', найдите его объём.') : tr(', найдите площадь его полной поверхности.'),
    ]);
  }
  if (solid && kind === 'section') {
    return nodesFromChunks([
      tr('Дан ', [], undefined, 'sentence'),
      { kind: 'taskField', key: 'target' },
      '. ',
      ...definitions,
      tr('Постройте сечение плоскостью через точки '),
      { kind: 'taskField', key: 'plane' },
      tr(' и найдите его площадь.'),
    ]);
  }
  // A scene with a polyhedron, with or without round bodies beside it: the field names
  // the object, so the sentence follows whichever one the teacher measures.
  if (hasVertices && isBodyQuestion(kind)) {
    return measuredSolidNodes(state, kind);
  }
  const chunks: TemplateChunk[] = figureless
    ? []
    : solid
      ? [tr('Дан ', [], undefined, 'sentence'), { kind: 'body', bodyId: solid.id }]
      : [tr('Дана фигура: '), { kind: 'figure', definition: true }];
  // For a body the dimensions are already named in it — «шар с центром O и радиусом 5»; repeating them
  // as a separate list would write the radius twice and break the phrase into «, Радиус = 5 найдите».
  const parameters = solid || figureless ? [] : templateParameterChunks(state);
  if (parameters.length > 0) chunks.push(tr(' с параметрами '), ...parameters);
  if (!figureless) chunks.push('. ');
  chunks.push(...definitions, ...standaloneClause(kind));
  return nodesFromChunks(chunks);
}

/**
 * Return a task field into the statement text.
 *
 * The placeholder is removed from the sentence, and the place where it stood cannot be restored:
 * the phrase around it may have been rewritten since. So the field is returned as a separate
 * sentence at the end — it is named again, and the teacher edits the wording as ordinary text.
 */
export function statementWithTaskFieldMention(nodes: readonly StatementNode[], key: string, label: string): StatementNode[] {
  return [...nodes, statementTextNode(` ${label}: `), statementReferenceNode({ kind: 'taskField', key }), statementTextNode('.')];
}

export function createSceneStatement(state: AppState, kind: TaskKind = state.taskKind): StatementState {
  return { mode: 'scene', nodes: createTaskStatementNodes(state, kind), edited: false, generator: { kind: 'scene' } };
}

export function statementParts(state: StatementSource, validFaces?: readonly (readonly string[])[]): StatementPart[] {
  if (state.statement.mode === 'plain') {
    return [{ id: 'plain-text', kind: 'text', text: state.statement.text }];
  }
  return state.statement.nodes.map((node) =>
    node.kind === 'text' ? node : { ...node, ...resolveStatementReference(state, node.reference, validFaces) },
  );
}

export function statementText(state: StatementSource): string {
  return statementParts(state)
    .map((part) => part.text)
    .join('');
}

export function statementReferences(statement: StatementState): StatementReference[] {
  return statement.mode === 'scene' ? statement.nodes.flatMap((node) => (node.kind === 'reference' ? [node.reference] : [])) : [];
}

/**
 * A reference that names the figure itself rather than something built on top of it: its
 * own label (`{kind: 'figure'}`) or one of its own size parameters (`{kind: 'parameter'}`,
 * e.g. «Длина ребра = a» — meaningless once there is no figure to measure). Both vanish
 * together with the figure, unlike a point, line, face or body the teacher separately
 * built and could separately delete.
 */
function namesFigureItself(reference: StatementReference): boolean {
  return reference.kind === 'figure' || reference.kind === 'parameter';
}

/** Does a scene-mode statement name the figure itself or one of its own parameters? A plain-text statement is never analysed. */
export function statementReferencesFigure(statement: StatementState): boolean {
  return statement.mode === 'scene' && statement.nodes.some((node) => node.kind === 'reference' && namesFigureItself(node.reference));
}

/**
 * Drop every reference to the figure itself from a scene-mode statement — used when the
 * figure is removed (`set-template('empty')`), so the document does not keep a placeholder
 * that can only ever resolve to "фигура не задана" or "параметр недоступен" going forward.
 * This is the same idiom `objectActions.ts` uses for any other dependent: the action that
 * deletes an object takes what depends on it in the same step, rather than leaving a stale
 * reference for a warning to catch later.
 *
 * Only what names the figure itself is touched. A reference to a point, line, face or body
 * the teacher built and then deleted is left exactly as it was — `broken`, and repaired by
 * hand in the statement editor — because that loss belongs to the object the teacher
 * removed, not to removing the figure.
 */
export function statementWithoutFigureReference(statement: StatementState): StatementState {
  if (statement.mode !== 'scene') return statement;
  const nodes = statement.nodes.filter((node) => !(node.kind === 'reference' && namesFigureItself(node.reference)));
  if (nodes.length === statement.nodes.length) return statement;
  if (nodes.length === 0 || nodes[0].kind === 'reference') nodes.unshift(statementTextNode(''));
  if (nodes.at(-1)?.kind === 'reference') nodes.push(statementTextNode(''));
  return { ...statement, nodes };
}

/** Generated wording has a bounded givens contract; authored text is never guessed from prose. */
export function generatedStatementWarning(state: AppState): string | null {
  if (state.statement.mode !== 'scene' || state.statement.edited) return null;
  if (
    state.statement.nodes.some(
      (node) =>
        node.kind === 'reference' &&
        node.reference.kind === 'point' &&
        node.reference.definition &&
        resolveStatementReference(state, node.reference).broken,
    )
  ) {
    return tr('Автоматическое условие не может точно описать эту точку. Замените ссылку полным математическим определением в условии.');
  }
  // Only a round body has declared givens to check. The polyhedron — the default of the
  // same field — is measured from its own vertices, and there is nothing to ask for.
  const target = taskTarget(state.taskKind, state.slots);
  if (target === null || target === FIGURE_TARGET) return null;
  const body = state.scene.bodies.find((candidate) => candidate.id === target);
  if (!body) return null;
  let { missing } = roundBodyGivens(state.scene, body);
  if (state.taskKind === 'section' && body.kind !== 'sphere' && missing.includes('axis')) {
    // Equal generator fractions suffice independently of the actual axis height. Only three
    // points on generators say so; a plane given by parallelism is no such premise.
    const plane = state.slots.plane;
    if (!isPlaneSlotValue(plane) && sceneRoundSectionLocation(state.scene, body.id, plane ?? [])?.kind === 'level') {
      missing = missing.filter((kind) => kind !== 'axis');
    }
  }
  const at = (id: string) => displayName(state.scene.points.find((point) => point.id === id)?.name ?? '?');
  const descriptions = missing.map((kind) => {
    if (kind === 'axis' && body.kind !== 'sphere')
      return body.kind === 'cone'
        ? tr('положение вершины {{0}} относительно центра основания {{1}}', [at(body.apex), at(body.base)])
        : tr('положение центров оснований {{0}} и {{1}}', [at(body.base), at(body.top)]);
    return body.radius.kind === 'to-point'
      ? tr('длину радиуса {{0}}{{1}}', [at(body.radius.from), at(body.radius.to)])
      : body.radius.kind === 'face-incircle' || body.radius.kind === 'face-circumcircle'
        ? tr('размеры грани {{0}}, определяющей радиус', [body.radius.refs.map(at).join('')])
        : tr('радиус');
  });
  return descriptions.length === 0
    ? null
    : tr(
        'Автоматическое условие не задаёт {{0}}. Допишите исходные размеры или определения нужных точек. Вычисляемое решение использует построенную фигуру.',
        [descriptions.join('; ')],
      );
}
