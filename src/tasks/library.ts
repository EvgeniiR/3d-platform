import { tr } from '../i18n/messages';
import { statementBodyText } from './bodyStatement';
import { PLAIN_SCALE } from '../math/dimension';
/**
 * The task book: the record every task is written as, the list of all tasks (`LIBRARY`, assembled
 * from the collections of `book/`) and the loader that turns a record into a scene, a statement
 * and filled slots.
 */

import { displayName } from '../math/format';
import { computeFigure, topologyEdgeKeys } from '../model/figure';
import { polyhedronId, resolvePolyhedra, withPolyhedron } from '../model/polyhedra';
import { choiceLabel, getTemplate, statedGiven } from '../model/templates';
import { mapDefinitionRefs } from '../model/definitions';
import { resolveScene } from '../model/resolveScene';
import { faceRefsForDisplay, traversalForDisplay } from '../model/sceneNames';
import { addPoint, withSegment } from '../model/sceneObjects';
import { sceneFromTemplate } from '../model/sceneTemplate';
import { recognizeFaceCenter, type FaceCenterDefinition } from '../model/faceCenter';
import { recognizePolyhedronCenter, type PolyhedronCenterDefinition } from '../model/polyhedronCenter';
import type { PointDef, Scene } from '../model/types';
import {
  getTaskSpec,
  isPolyhedronId,
  targetTakes,
  threePointPlaneOnly,
  type SlotValue,
  type SolutionMethod,
  type TaskKind,
} from '../solve/types';
import { PERPENDICULAR_PLANE_TASK, formatPlane, readPlaneRef, type PlaneForm, type PlaneNames } from '../model/planeRef';
import type { StatementNode } from '../app/document';
import { compileStatementTemplate } from '../app/statementSource';
import type { RouteCode } from '../solve/routes';
import { CORE_BOOK } from './book/core';
import { SCHOOL_CORPUS } from './book/schoolCorpus';
import { SOLID_PRACTICE } from './book/solidPractice';
import { SUPPLEMENT1 } from './book/supplement1';

/**
 * A point definition as a task-book entry writes it: every reference is a name, either a
 * vertex or an extra listed earlier. The circle-based kinds are absent: the task book
 * authors no circles. A centre may omit its `definition`; the loader recognises it exactly
 * as the editor does and refuses a mismatch.
 */
export type LibraryPointDef =
  | Exclude<PointDef, { kind: 'face-center' | 'polyhedron-center' | 'on-circle' | 'cross-circle' }>
  | (Omit<Extract<PointDef, { kind: 'face-center' }>, 'definition'> & { definition?: FaceCenterDefinition })
  | (Omit<Extract<PointDef, { kind: 'polyhedron-center' }>, 'definition'> & { definition?: PolyhedronCenterDefinition });

export interface LibraryExtraPoint {
  name: string;
  def: LibraryPointDef;
}

/**
 * A field of a task-book record, in point names: the list every field holds, or — in a plane
 * field that accepts it (`SlotSpec.planeDefinitions`) — a plane given by parallelism, `refs`
 * in the flat layout of its form: «(K, L ∥ SC)» is `{ refs: ['K', 'L', 'S', 'C'], form:
 * 'parallel-line' }`.
 */
export type LibrarySlotValue = string[] | { refs: string[]; form: PlaneForm };

export interface LibraryTask {
  id: string;
  title: string;
  /** The authored wording with explicit subject placeholders `{figure}`, `{field:key}` and the like. */
  statement: string;
  template: { id: string; params: Record<string, string> };
  /**
   * A polyhedron given by its vertices; only with `template: { id: 'empty', params: {} }`.
   * The loaded scene has no template, so no premises by definition apply (D-030).
   */
  vertices?: { name: string; x: string; y: string; z: string }[];
  /** Auxiliary points (edge midpoints and the like), given by vertex names. */
  extras?: LibraryExtraPoint[];
  /** Segments worth drawing for clarity (by point names). */
  drawn?: [string, string][];
  /**
   * Polyhedra on chosen points, each as the names of its points in the order the statement
   * names them. A body field refers to one by `polyhedron-N` (1-based index into this list):
   * the loader builds the objects after the extras and maps the token to the derived id.
   */
  polyhedra?: string[][];
  kind: TaskKind;
  /** Filling of the task's slots with point names. */
  slots: Record<string, LibrarySlotValue>;
  /** Oracle fixture: used only by the test that checks the tasks against the solver. */
  expected?: string;
  /** Oracle fixture for `Solution.answerText`, the answer in words; absent when the answer has none. */
  expectedText?: string;
  /** Preferred classroom method; advertised alternatives are covered by corpus checks. */
  method?: SolutionMethod;
  /**
   * The route of that method the entry pins, with point *names* as the entry spells them (the
   * loader maps them to ids): the textbook's own argument where the cheapest route is another.
   * Absent means the default route.
   */
  route?: RouteCode;
  methods?: SolutionMethod[];
  level?: 'foundation' | 'standard' | 'exam';
  /** Which collection the task belongs to; absent means the core taskbook (`catalogMetadata.ts`). */
  collection?: 'core' | 'supplement-1';
  topic?:
    | 'right-triangles'
    | 'cosine-rule'
    | 'projections'
    | 'linear-angle'
    | 'areas'
    | 'volumes'
    | 'similarity'
    | 'sections'
    | 'coordinates'
    | 'round-solids'
    | 'parallelism';
  /** A learning objective, shown without disclosing the answer. */
  focus?: string;
  sourceFamily?: 'platform-school';
}

export const LIBRARY: LibraryTask[] = [...CORE_BOOK, ...SCHOOL_CORPUS, ...SOLID_PRACTICE, ...SUPPLEMENT1];

/** Names written in a task-book record, spoken the way the board speaks them. */
const RECORD_NAMES: PlaneNames = {
  point: displayName,
  line: (a, b) => displayName(a) + displayName(b),
  // The board's one traversal (`faceRefsForDisplay`), not the order the entry was written in.
  plane: (refs) =>
    traversalForDisplay<string>(refs, (name) => [name, name])
      .map(displayName)
      .join(''),
};

const POLYHEDRON_TOKEN = /^polyhedron-(\d+)$/;

/** The points of the polyhedron a body field names as `polyhedron-N`, or null when the value is no such token. */
function polyhedronTokenOf(task: LibraryTask, value: string): string[] | null {
  const match = POLYHEDRON_TOKEN.exec(value);
  return match ? (task.polyhedra?.[Number(match[1]) - 1] ?? null) : null;
}

/** A field of a record as the card shows it: its points, or its plane in the field style. */
function libraryFieldText(value: LibrarySlotValue | undefined, task: LibraryTask): string {
  if (value === undefined) return '';
  if (Array.isArray(value)) {
    const object = value.length === 1 ? polyhedronTokenOf(task, value[0]) : null;
    if (object) return tr('многогранник {{0}}', [object.map(displayName).join('')]);
    return value.map(displayName).join('');
  }
  const def = readPlaneRef(value);
  return typeof def === 'string' ? value.refs.map(displayName).join('') : formatPlane(def, RECORD_NAMES, 'field');
}

/** Flat text is needed by the taskbook cards; the working document gets structured nodes. */
export function libraryStatementText(task: LibraryTask): string {
  // Preview text needs names, not a resolved hull or lesson constructions.
  const built = sceneFromTemplate(task.template.id, task.template.params);
  const figure = task.vertices
    ? task.vertices.map((vertex) => displayName(vertex.name)).join('')
    : built.ok
      ? built.scene.points
          .filter((point) => point.role === 'vertex')
          .map((point) => displayName(point.name))
          .join('')
      : tr('фигура');
  return tr(task.statement).replace(/\{(figure|body|field|param|given|point|line|face)(?::([^}]+))?\}/g, (_, kind: string, raw = '') => {
    if (kind === 'figure') return figure;
    if (kind === 'body' && built.ok) {
      const body = built.scene.bodies.find((candidate) => candidate.id === raw);
      // A task-book card previews the entry itself, which is written in plain numbers;
      // the magnitude belongs to the document a teacher opens it into.
      return body ? statementBodyText(built.scene, body, PLAIN_SCALE) : tr('тело');
    }
    if (kind === 'field') return libraryFieldText(task.slots[raw], task);
    if (kind === 'param') {
      const value = task.template.params[raw];
      if (value === undefined) return '?';
      const definition = getTemplate(task.template.id)?.params.find((param) => param.key === raw);
      return definition?.kind === 'choice' ? choiceLabel(definition, value) : value;
    }
    if (kind === 'given') {
      const value = task.template.params[raw];
      const definition = getTemplate(task.template.id)?.params.find((param) => param.key === raw);
      return value !== undefined && definition?.kind === 'choice' ? statedGiven(definition, value) : '?';
    }
    if (kind === 'point') return displayName(raw);
    // A line or a face is named as the opened statement names it — one traversal for the platform.
    if (kind === 'line' || kind === 'face')
      return traversalForDisplay<string>(raw.split(','), (name) => [name, name])
        .map(displayName)
        .join('');
    return '?';
  });
}

export interface LoadedTask {
  scene: Scene;
  method: SolutionMethod;
  /** The pinned route over point ids, when the entry pins one. */
  route?: RouteCode;
  /** The task slots, filled with point identifiers. */
  slots: Record<string, SlotValue>;
  statement: StatementNode[];
}

export type LoadOutcome = { ok: true; loaded: LoadedTask } | { ok: false; error: string };

/** Expanding a taskbook entry into a ready state of the platform. */
export function loadLibraryTask(task: LibraryTask): LoadOutcome {
  const built = sceneFromTemplate(task.template.id, task.template.params);
  if (!built.ok) return { ok: false, error: built.error };

  let scene = built.scene;
  // A library title is a product label, reconstructed from the task id until the teacher names it.
  scene = { ...scene, title: '' };

  const idByName = new Map(scene.points.map((p) => [p.name, p.id]));
  const resolveName = (name: string): string | null => idByName.get(name) ?? null;

  if (task.vertices) {
    if (task.template.id !== 'empty' || Object.keys(task.template.params).length > 0) {
      return { ok: false, error: tr('Многогранник по координатам задаётся только с пустой заготовкой') };
    }
    for (const vertex of task.vertices) {
      if (idByName.has(vertex.name)) {
        return { ok: false, error: tr('Вершина {{0}} названа дважды', [displayName(vertex.name)]) };
      }
      const added = addPoint(scene, {
        name: vertex.name,
        role: 'vertex',
        def: { kind: 'coords', x: vertex.x, y: vertex.y, z: vertex.z },
      });
      scene = added.scene;
      idByName.set(vertex.name, added.id);
    }
    // Typed-in vertices are no template's figure: nothing about them is true by definition.
    scene = { ...scene, template: null };
  }

  const extras = task.extras ?? [];
  const hullFaces = extras.length > 0 ? computeFigure(scene, resolveScene(scene)).faces : [];
  const vertexPositions = resolveScene(scene).byId;

  for (const extra of extras) {
    if (idByName.has(extra.name)) {
      return { ok: false, error: tr('Точка {{0}} уже есть в фигуре', [displayName(extra.name)]) };
    }
    const unknown: string[] = [];
    const mapRef = (name: string): string => {
      const id = idByName.get(name);
      if (!id) unknown.push(name);
      return id ?? name;
    };
    let converted = mapDefinitionRefs(extra.def as PointDef, mapRef);
    if (unknown.length > 0) {
      return { ok: false, error: tr('Не найдена точка «{{0}}» для точки {{1}}', [displayName(unknown[0]), displayName(extra.name)]) };
    }

    if (
      converted.kind === 'face-center' ||
      converted.kind === 'face-incenter' ||
      converted.kind === 'face-circumcenter' ||
      converted.kind === 'face-common-circle-center' ||
      converted.kind === 'on-face'
    ) {
      const refs = converted.refs;
      const face = hullFaces.find((candidate) => sameSet(candidate.ids, refs));
      const notFace = {
        ok: false as const,
        error: tr('Точка {{0}}: {{1}} — не грань фигуры', [
          displayName(extra.name),
          refs.map((id) => displayName(nameOfId(scene, id))).join(''),
        ]),
      };
      if (!face) return notFace;
      if (converted.kind === 'on-face') {
        // u and v are measured from the first, second and last vertex: the order is the author's, but must go round the face.
        if (!isCyclicOrder(refs, face.ids)) return notFace;
      } else {
        const shown = faceRefsForDisplay(scene, face.ids);
        converted = { ...converted, refs: shown };
        if (converted.kind === 'face-center') {
          const positions = shown.map((id) => vertexPositions.get(id)!.position!);
          const recognized = recognizeFaceCenter(positions);
          if (!recognized.supported) return { ok: false, error: tr('Точка {{0}}: {{1}}', [displayName(extra.name), recognized.reason]) };
          const given = (extra.def as { definition?: string }).definition;
          if (given !== undefined && given !== recognized.definition) {
            return {
              ok: false,
              error: tr('Точка {{0}}: центр грани не «{{1}}», а «{{2}}»', [displayName(extra.name), given, recognized.definition]),
            };
          }
          converted = { ...converted, definition: recognized.definition };
        }
      }
    } else if (converted.kind === 'polyhedron-center') {
      const positions = converted.refs.map((id) => vertexPositions.get(id)?.position ?? null);
      if (positions.some((position) => position === null)) {
        return { ok: false, error: tr('Точка {{0}}: у вершины нет координат', [displayName(extra.name)]) };
      }
      const recognized = recognizePolyhedronCenter(positions as NonNullable<(typeof positions)[number]>[]);
      if (!recognized.supported) return { ok: false, error: tr('Точка {{0}}: {{1}}', [displayName(extra.name), recognized.reason]) };
      const given = (extra.def as { definition?: string }).definition;
      if (given !== undefined && given !== recognized.definition) {
        return {
          ok: false,
          error: tr('Точка {{0}}: центр многогранника не «{{1}}», а «{{2}}»', [displayName(extra.name), given, recognized.definition]),
        };
      }
      converted = { ...converted, definition: recognized.definition };
    }

    const added = addPoint(scene, { name: extra.name, role: 'aux', def: converted });
    scene = added.scene;
    idByName.set(extra.name, added.id);
  }

  // The vertices are entered — the figure's edges are already known, and constructions on them are not drawn.
  const edges = topologyEdgeKeys(computeFigure(scene, resolveScene(scene)).faces);
  for (const [from, to] of task.drawn ?? []) {
    const a = resolveName(from);
    const b = resolveName(to);
    if (!a || !b) return { ok: false, error: tr('Не удалось построить отрезок {{0}}{{1}}', [from, to]) };
    scene = withSegment(scene, edges, a, b, 'drawn');
  }

  // Polyhedra on chosen points, after the points they stand on; an object that cannot be built never reaches the board.
  const polyhedronIds: string[] = [];
  for (const names of task.polyhedra ?? []) {
    const refs: string[] = [];
    for (const name of names) {
      const id = resolveName(name);
      if (!id)
        return {
          ok: false,
          error: tr('Не найдена точка «{{0}}» для многогранника {{1}}', [displayName(name), names.map(displayName).join('')]),
        };
      refs.push(id);
    }
    const id = polyhedronId(refs);
    if (polyhedronIds.includes(id)) return { ok: false, error: tr('Многогранник {{0}} задан дважды', [names.map(displayName).join('')]) };
    scene = withPolyhedron(scene, refs);
    const built = resolvePolyhedra(scene, resolveScene(scene)).find((candidate) => candidate.id === id);
    if (built?.error) return { ok: false, error: tr('Многогранник {{0}}: {{1}}', [names.map(displayName).join(''), built.error]) };
    polyhedronIds.push(id);
  }

  const slots: Record<string, SlotValue> = {};
  const bodyIds = new Set(scene.bodies.map((body) => body.id));
  const specs = getTaskSpec(task.kind).slots;
  for (const [key, value] of Object.entries(task.slots)) {
    const names = Array.isArray(value) ? value : value.refs;
    const ids: string[] = [];
    for (const name of names) {
      const token = POLYHEDRON_TOKEN.exec(name);
      const id = resolveName(name) ?? (bodyIds.has(name) ? name : token ? (polyhedronIds[Number(token[1]) - 1] ?? null) : null);
      if (!id) return { ok: false, error: tr('В задаче не найден объект {{0}}', [name]) };
      ids.push(id);
    }
    if (Array.isArray(value)) {
      // A polyhedron on points goes only where the field takes one: the section is never cut through it (D-001).
      const field = specs.find((candidate) => candidate.key === key);
      if (field?.target && ids.some(isPolyhedronId) && !targetTakes(field.target, 'polyhedron')) {
        return { ok: false, error: tr('Поле {{0}}: многогранник на точках здесь не принимается', [key]) };
      }
      slots[key] = ids;
      continue;
    }
    // A plane given by parallelism: the same checks the document parser makes, so a record
    // that no saved lesson could hold never reaches the board.
    const spec = specs.find((candidate) => candidate.key === key);
    if (!spec?.planeDefinitions) return { ok: false, error: spec ? threePointPlaneOnly(spec) : tr('В задаче нет поля {{0}}', [key]) };
    if (value.form === 'perpendicular-line') return { ok: false, error: tr('Поле {{0}}: {{1}}', [key, PERPENDICULAR_PLANE_TASK]) };
    const read = readPlaneRef({ refs: ids, form: value.form });
    if (typeof read === 'string') return { ok: false, error: tr('Поле {{0}}: {{1}}', [key, read]) };
    slots[key] = { refs: ids, form: value.form };
  }

  const resolved = resolveScene(scene);
  if (resolved.errors.length > 0) {
    return {
      ok: false,
      error: tr('Ошибка в координатах точки {{0}}: {{1}}', [displayName(resolved.errors[0].name), resolved.errors[0].message]),
    };
  }

  const statement = compileStatementTemplate(tr(task.statement), (name) => idByName.get(name) ?? null);
  if (!statement.ok) return { ok: false, error: tr('Условие задачи из задачника: {{0}}', [statement.error]) };

  let route: RouteCode | undefined;
  if (task.route) {
    const unknown: string[] = [];
    const ids = (names: readonly string[]): string[] => names.map((name) => resolveName(name) ?? (unknown.push(name), name));
    const pinned = task.route;
    route =
      pinned.kind === 'plane'
        ? { ...pinned, points: ids(pinned.points), ...(pinned.via ? { via: pinned.via.map(ids) } : {}) }
        : pinned.kind === 'projection'
          ? { ...pinned, points: ids(pinned.points), along: ids(pinned.along) as [string, string] }
          : pinned.kind === 'parallel-plane'
            ? { ...pinned, along: ids(pinned.along) as [string, string] }
            : { ...pinned, sections: pinned.sections.map(ids) };
    if (unknown.length > 0) return { ok: false, error: tr('Ход решения: не найдена точка «{{0}}»', [displayName(unknown[0])]) };
  }

  return {
    ok: true,
    loaded: { scene, method: task.method ?? 'coordinate', ...(route ? { route } : {}), slots, statement: statement.nodes },
  };
}

export function findLibraryTask(id: string): LibraryTask | undefined {
  return LIBRARY.find((task) => task.id === id);
}

function sameSet(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && new Set(left).size === left.length && left.every((id) => right.includes(id));
}

function nameOfId(scene: Scene, id: string): string {
  return scene.points.find((point) => point.id === id)?.name ?? id;
}

/** `order` visits the face's vertices round its boundary, from any start and in either direction. */
function isCyclicOrder(order: readonly string[], face: readonly string[]): boolean {
  const n = face.length;
  if (order.length !== n) return false;
  for (const direction of [1, n - 1]) {
    const start = face.indexOf(order[0]);
    if (start < 0) return false;
    if (order.every((id, index) => face[(start + index * direction) % n] === id)) return true;
  }
  return false;
}
