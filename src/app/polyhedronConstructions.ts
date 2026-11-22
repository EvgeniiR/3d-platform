import { appLocale } from '../i18n/locale';
import { tr } from '../i18n/messages';
/**
 * Building a polyhedron on chosen points: the one planner behind the button, the several-object
 * request and the reducer (D-072).
 *
 * The object stores the points and nothing else (D-030), so what can be refused is decided by
 * the same `resolvePolyhedra` the drawing reads — a set that is flat, has a point inside, or
 * names one twice is answered in a sentence before anything is built (D-069), and the same
 * sentence stands in the catalogue beside an object that has stopped being buildable.
 */

import { radEq, radSign } from '../math/rad';
import { parseExact } from '../math/parse';
import { type V3, vAdd, vCross as crossOf, vDot, vEq, vLenSq, vSub } from '../math/vec3';
import { findPointByDefinition, addPoint, isFreePointName, suggestAuxName } from '../model/sceneObjects';
import { resolveScene } from '../model/resolveScene';
import { computeFigure } from '../model/figure';
import { pointName } from '../model/sceneNames';
import {
  polyhedronCornerIds,
  polyhedronId,
  polyhedronOnPoints,
  resolvedPolyhedraOf,
  resolvePolyhedra,
  withPolyhedron,
} from '../model/polyhedra';
import { describePolyhedron, polyhedronKindGender } from '../model/sceneWording';
import { taskTarget } from '../solve/types';
import type { OffsetLength, PointDef, ResolvedScene, Scene, ScenePolyhedron } from '../model/types';
import type { AppState } from './store';

/** The part of the state that decides whether a polyhedron's kind may be said. */
export type PolyhedronTask = Pick<AppState, 'taskKind' | 'slots'>;

/** The most points one polyhedron can stand on: the platform's own limit on a figure. */
export const MOST_POLYHEDRON_POINTS = 40;

/** How few make a body at all: three points span a triangle, not a volume. */
export const LEAST_POLYHEDRON_POINTS = 4;

/**
 * “5 points (at least 4 needed)” — how far the open-ended request has come. The noun follows
 * the number the way Russian does: одна точка, две точки, пять точек.
 */
export function pointsProgress(named: number, atLeast: number): string {
  const lastTwo = named % 100;
  const last = named % 10;
  const noun =
    appLocale() === 'en'
      ? named === 1
        ? tr('точка')
        : tr('точек')
      : lastTwo >= 11 && lastTwo <= 14
        ? tr('точек')
        : last === 1
          ? tr('точка')
          : last >= 2 && last <= 4
            ? tr('точки')
            : tr('точек');
  return tr('{{0}} {{1}} (нужно не меньше {{2}})', [named, noun, atLeast]);
}

export type PolyhedronPlan =
  | {
      ok: true;
      /** The points in the order the teacher named them: the order the object is called by. */
      refs: string[];
      id: string;
      /** «MNKPQR», the letters the object will be named with. */
      letters: string;
      /** The same set is already an object: pressing selects it and builds nothing. */
      existing: boolean;
    }
  | { ok: false; reason: string };

export function planPolyhedron(scene: Scene, resolved: ResolvedScene, refs: readonly string[]): PolyhedronPlan {
  if (refs.length < LEAST_POLYHEDRON_POINTS) {
    return { ok: false, reason: tr('Для многогранника нужно не меньше четырёх точек') };
  }
  if (refs.length > MOST_POLYHEDRON_POINTS) {
    return { ok: false, reason: tr('У многогранника может быть не больше {{0}} вершин', [MOST_POLYHEDRON_POINTS]) };
  }
  if (new Set(refs).size !== refs.length) {
    return { ok: false, reason: tr('Каждую точку можно указать только один раз') };
  }
  const missing = refs.find((ref) => !scene.points.some((point) => point.id === ref));
  if (missing !== undefined) return { ok: false, reason: tr('Одной из точек в сцене больше нет') };

  const existing = polyhedronOnPoints(scene, refs) !== null;
  const trial = existing ? scene : withPolyhedron(scene, refs);
  const id = polyhedronId(refs);
  const outcome = resolvePolyhedra(trial, resolved).find((candidate) => candidate.id === id);
  if (outcome?.error) return { ok: false, reason: outcome.error };
  return {
    ok: true,
    refs: [...refs],
    id,
    letters: refs.map((ref) => pointName(scene, ref)).join(''),
    existing,
  };
}

/**
 * Whether the kind of this polyhedron may be said: not while the task asks it (D-059, D-024).
 * A caller that passes no task data gets the neutral name, so a forgotten argument can never
 * leak the answer.
 */
export function polyhedronKindShown(task: PolyhedronTask | undefined, id: string): boolean {
  if (task === undefined) return false;
  return !(task.taskKind === 'polyhedron-kind' && taskTarget('polyhedron-kind', task.slots) === id);
}

/**
 * How the display places call a polyhedron on points: by its exact kind («правильный октаэдр
 * O₁…O₆») or, when the kind is the plain «polyhedron» or is withheld, «многогранник X».
 * Sentences with fixed grammar around the object (the statement, the solver label, notices)
 * stay on the neutral `describePolyhedron` (D-012).
 */
export function polyhedronTitle(
  scene: Scene,
  polyhedron: ScenePolyhedron,
  task?: PolyhedronTask,
): { label: string; gender: 'masculine' | 'feminine' } {
  return nameOf(scene, polyhedron, polyhedronKindShown(task, polyhedron.id));
}

/** The name the exact classifier gives a polyhedron on points: «параллелепипед», «куб», «многогранник». */
export function polyhedronKindLabel(scene: Scene, polyhedron: ScenePolyhedron): string {
  return nameOf(scene, polyhedron, true).label;
}

function nameOf(scene: Scene, polyhedron: ScenePolyhedron, saidKind: boolean): { label: string; gender: 'masculine' | 'feminine' } {
  // The water of a liquid level is what it is called, not the prism or the polyhedron on its corners.
  if (polyhedron.color === 'water') return { label: tr('жидкость'), gender: 'feminine' };
  const resolved = saidKind ? resolvedPolyhedraOf(scene).find((found) => found.id === polyhedron.id) : undefined;
  const kind = resolved?.pyramidBase === 'stale' ? null : (resolved?.kind ?? null);
  return { label: describePolyhedron(scene, polyhedron, kind), gender: polyhedronKindGender(kind) };
}

/** What a base of four points is: a square, a rectangle, or neither — decided exactly, in the order around. */
export function baseShape(corners: readonly V3[]): 'square' | 'rectangle' | null {
  if (corners.length !== 4) return null;
  const [a, b, c, d] = corners;
  const across = vSub(b, a);
  const along = vSub(d, a);
  if (radSign(vLenSq(across)) === 0 || radSign(vLenSq(along)) === 0) return null;
  if (!vEq(vAdd(a, c), vAdd(b, d)) || radSign(vDot(across, along)) !== 0) return null;
  return radEq(vLenSq(across), vLenSq(along)) ? 'square' : 'rectangle';
}

/**
 * Standing outside the figure, a base on a face of it: the first vertex of the figure, in scene
 * order, off the base plane — the side the figure is on. `opposite` leaves it.
 */
export function outwardSide(scene: Scene, resolved: ResolvedScene, base: readonly string[]): { point: string; opposite: true } | null {
  const inside = figureSide(scene, resolved, base);
  return inside ? { point: inside, opposite: true } : null;
}

function figureSide(scene: Scene, resolved: ResolvedScene, base: readonly string[]): string | null {
  const [a, b, c] = base.slice(0, 3).map((id) => resolved.byId.get(id)?.position);
  if (!a || !b || !c) return null;
  const normal = crossOf(vSub(b, a), vSub(c, a));
  for (const point of scene.points) {
    if (point.role !== 'vertex' || base.includes(point.id)) continue;
    const position = resolved.byId.get(point.id)?.position;
    if (position && radSign(vDot(vSub(position, a), normal)) !== 0) return point.id;
  }
  return null;
}

export interface BoxRequest {
  shape: 'cube' | 'box';
  /** The four corners of the base, in order around it. */
  base: readonly [string, string, string, string];
  /** The cuboid's height; a cube's is its base side. */
  height?: OffsetLength;
  /** The tops stand on the side of `point`, or on the other side with `opposite`. */
  side: { point: string; opposite: boolean };
}

export type BoxPlan = { ok: true; scene: Scene; id: string; title: string; existing: boolean } | { ok: false; reason: string };

/**
 * A cube or a cuboid on a rectangle of the scene: four dependent points raised perpendicular to
 * the base, and the polyhedron on the eight (D-001, D-030). The one planner behind the form and
 * the reducer (D-072). Every refusal is a sentence (D-069), and the name comes from the exact
 * classifier on the built body, not from the request (D-013).
 */
export function planBox(scene: Scene, resolved: ResolvedScene, request: BoxRequest): BoxPlan {
  const { base, side } = request;
  const refuse = (reason: string): BoxPlan => ({ ok: false, reason });
  if (new Set(base).size !== base.length) return refuse(tr('Каждую точку можно указать только один раз'));
  const letters = base.map((id) => pointName(scene, id)).join('');
  const corners: V3[] = [];
  for (const id of [...base, side.point]) {
    if (!scene.points.some((point) => point.id === id)) return refuse(tr('Одной из точек в сцене больше нет'));
    const position = resolved.byId.get(id)?.position;
    if (!position) return refuse(tr('У точки {{0}} нет координат{{1}}', [pointName(scene, id), '']));
    corners.push(position);
  }
  const shape = baseShape(corners.slice(0, 4));
  if (shape === null) return refuse(tr('{{0}} — не прямоугольник', [letters]));
  if (request.shape === 'cube' && shape !== 'square') return refuse(tr('{{0}} — не квадрат: у куба основание квадратное', [letters]));

  let length: OffsetLength;
  if (request.shape === 'cube') {
    length = { kind: 'to-point', from: base[0], to: base[1] };
  } else if (request.height?.kind === 'expr') {
    const parsed = tryParse(request.height.value);
    if (parsed === null || radSign(parsed) <= 0) return refuse(tr('Длина перпендикуляра должна быть положительной'));
    length = request.height;
  } else if (request.height?.kind === 'to-point') {
    const { from, to } = request.height;
    const ends = [from, to].map((id) => resolved.byId.get(id)?.position);
    if (!ends[0] || !ends[1]) return refuse(tr('Одной из точек в сцене больше нет'));
    if (radSign(vLenSq(vSub(ends[1], ends[0]))) <= 0) return refuse(tr('Длина перпендикуляра должна быть положительной'));
    length = request.height;
  } else {
    return refuse(tr('Задайте высоту'));
  }

  const [first, second, third] = corners;
  if (radSign(vDot(vSub(corners[4], first), crossOf(vSub(second, first), vSub(third, first)))) === 0) {
    return refuse(
      tr('Точка {{0}} лежит в плоскости основания {{1}}: непонятно, по какую сторону от основания строить', [
        pointName(scene, side.point),
        letters,
      ]),
    );
  }

  // The tops: the same construction already in the scene is reused (D-039); a new one takes the next letter.
  const stored = base.map((id) => scene.points.find((point) => point.id === id)!.name);
  const tidy = stored.every((name) => /^\p{L}$/u.test(name)) && stored.every((name) => isFreePointName(scene, `${name}1`));
  let built = scene;
  const tops: string[] = [];
  let created = 0;
  for (const [index, id] of base.entries()) {
    const def: PointDef = {
      kind: 'normal-offset',
      point: id,
      refs: [base[0], base[1], base[2]],
      length,
      toward: side.point,
      ...(side.opposite ? { opposite: true as const } : {}),
    };
    const known = findPointByDefinition(built, def);
    if (known) {
      tops.push(known.id);
      continue;
    }
    const added = addPoint(built, { name: tidy ? `${stored[index]}1` : suggestAuxName(built), role: 'aux', def });
    built = added.scene;
    tops.push(added.id);
    created += 1;
  }

  const refs = [...base, ...tops];
  const existing = created === 0 && polyhedronOnPoints(built, refs) !== null;
  const trial = withPolyhedron(built, refs);
  const trialResolved = resolveScene(trial);
  for (const id of tops) {
    const error = trialResolved.byId.get(id)?.error;
    if (error) return refuse(error);
  }
  const id = polyhedronId(refs);
  const outcome = resolvePolyhedra(trial, trialResolved).find((candidate) => candidate.id === id);
  if (outcome?.error) return refuse(outcome.error);
  if (outcome) {
    const main = computeFigure(scene, resolved);
    const mainCorners = [...polyhedronCornerIds(main.faces)].map((id) => resolved.byId.get(id)!.position!);
    const builtCorners = [...polyhedronCornerIds(outcome.faces)].map((id) => trialResolved.byId.get(id)!.position!);
    // Equal extreme vertices give the same convex surface, regardless of point ids or face order.
    if (
      main.analysis.capabilities.faces &&
      mainCorners.length === builtCorners.length &&
      builtCorners.every((point) => mainCorners.some((other) => vEq(point, other)))
    ) {
      return refuse(tr('Все грани нового тела совпадают с гранями основной фигуры. Выберите другое основание или сторону построения.'));
    }
  }
  const polyhedron = trial.polyhedra.find((candidate) => candidate.id === id)!;
  return { ok: true, scene: trial, id, title: nameOf(trial, polyhedron, true).label, existing };
}

function tryParse(text: string): ReturnType<typeof parseExact> | null {
  try {
    return parseExact(text);
  } catch {
    return null;
  }
}
