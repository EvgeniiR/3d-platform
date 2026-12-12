/** The exact geometry behind a name in the open solution. The drawing never acquires new scene objects. */
import { convexHullFaces } from '../geometry/hull';
import { crossSection, footOnPlane, type Plane } from '../geometry/section';
import { tr } from '../i18n/messages';
import { displayName, plainName } from '../math/format';
import { V3_ZERO, vAdd, vCross, vEq, vIsZero, vSub, type V3 } from '../math/vec3';
import {
  axisDirection,
  axisLabel,
  COORDINATE_AXES,
  COORDINATE_PLANES,
  coordinatePlaneLabel,
  planeNormalAxis,
} from '../model/coordinateFrame';
import type { FigureFace } from '../model/figure';
import { MAX_POLYGON_VERTICES, polygonId, resolvePolygonBoundary, scenePolygons } from '../model/polygons';
import { polyhedronId, type ResolvedPolyhedron } from '../model/polyhedra';
import { segmentId } from '../model/sceneObjects';
import type { ResolvedSection } from '../model/sections';
import type { Scene } from '../model/types';
import { sameCue, uniqueCues } from '../scene/cueStrokes';
import { givenPlane, parallelSectionPlanes } from '../solve/givenPlane';
import { designatedMeasureBases } from '../solve/solidMeasureOptions';
import {
  FIGURE_TARGET,
  getTaskSpec,
  isPlaneSlotValue,
  isSectionTask,
  slotIds,
  taskTarget,
  type Cue,
  type Pt,
  type SlotValue,
  type SolutionStep,
  type TaskKind,
} from '../solve/types';
import type { HiddenObjects } from './visibility';

export interface SolutionScene {
  scene: Scene;
  points: readonly Pt[];
  faces: readonly FigureFace[];
  polyhedra: readonly ResolvedPolyhedron[];
  sections: readonly ResolvedSection[];
  hidden: HiddenObjects;
}

export type NotationRole =
  | 'name'
  | 'plane'
  | 'polygon'
  | 'solid'
  | 'angle'
  | 'vector'
  | 'line'
  | 'segment'
  | 'section'
  | 'measure'
  | 'body'
  | 'lateral'
  | 'distance';

export interface SolutionFocus {
  label: string;
  cues: Cue[];
}

type NamedPoint = { id?: string; name: string; position: V3 };
/** Generated labels may themselves carry a TeX index, e.g. the centre O_1. */
export const notationName = (source: string) => plainName(source.replace(/_\{(\d+)\}|_(\d)/g, '$1$2').replace(/\\ldots\s*/g, '…'));
const face = (points: V3[]): Cue => ({ kind: 'polygon', points, color: 'focus', filled: true });
const side = (from: V3, to: V3): Cue => ({ kind: 'segment', from, to, color: 'focus' });
const vertex = ({ name, position }: NamedPoint): Cue => ({ kind: 'point', at: position, label: displayName(name), color: 'focus' });

/** Read a complete run only. In a scene with A, B and AB the bare word AB has two readings. */
function splitNames(word: string, points: ReadonlyMap<string, NamedPoint>): NamedPoint[] | null {
  const parts = new Map<number, NamedPoint[] | null>([[0, []]]);
  for (let i = 0; i < word.length; i++) {
    const prefix = parts.get(i);
    if (prefix === undefined) continue;
    for (const [name, point] of points) {
      if (!word.startsWith(name, i)) continue;
      const end = i + name.length;
      parts.set(end, parts.has(end) || !prefix || prefix.length >= MAX_POLYGON_VERTICES ? null : [...prefix, point]);
    }
  }
  return parts.get(word.length) ?? null;
}

function angle(at: V3, toward1: V3, toward2: V3): Cue[] {
  if (vIsZero(vCross(vSub(toward1, at), vSub(toward2, at)))) return [];
  return [side(at, toward1), side(at, toward2), { kind: 'angle', at, toward1, toward2, color: 'focus' }];
}

function planeFocus(cue: { plane: Plane; outline?: V3[] }): Cue[] {
  // The full orthographic drawing can show the finite boundary even when it has no plane window.
  return [
    { kind: 'plane', plane: cue.plane, outline: cue.outline, color: 'focus' },
    ...(cue.outline ? [{ kind: 'polygon' as const, points: cue.outline, color: 'focus' as const }] : []),
  ];
}

/** The local drawing owns short names (h, n, φ, …). Do not carry a measurement or an answer label into a preview. */
function namedCue(word: string, role: NotationRole, cues: readonly Cue[]): SolutionFocus | null {
  const matches = uniqueCues(
    cues
      .filter((cue) => {
        if (!('label' in cue) || cue.kind === 'point') return false;
        if (role !== 'name' && cue.kind !== role) return false;
        return cue.label && notationName(cue.label) === word;
      })
      .map((cue) => ({ ...cue, color: 'focus' as const })),
  );
  if (matches.length !== 1) return null;
  const cue = matches[0];
  const name = displayName(word);
  switch (cue.kind) {
    case 'vector':
      return { label: tr('Вектор {{0}}', [name]), cues: [{ kind: 'vector', from: cue.from, to: cue.to, color: 'focus' }] };
    case 'segment':
      return { label: tr('Отрезок') + ' ' + name, cues: [side(cue.from, cue.to)] };
    case 'line':
      return { label: tr('Прямая') + ' ' + name, cues: [{ ...cue, color: 'focus', label: undefined }] };
    case 'plane':
      return { label: tr('Плоскость {{0}}', [name]), cues: planeFocus(cue) };
    case 'polygon':
      return { label: tr('Многоугольник') + ' ' + name, cues: [face(cue.points)] };
    case 'circle':
      return { label: tr('Окружность') + ' ' + name, cues: [{ ...cue, label: undefined, color: 'focus' }] };
    case 'angle':
      return { label: tr('Угол') + ' ' + name, cues: angle(cue.at, cue.toward1, cue.toward2) };
    default:
      return null;
  }
}

function frameFocus(word: string): SolutionFocus | null {
  for (const axis of COORDINATE_AXES)
    if (axisLabel(axis) === word)
      return { label: word, cues: [{ kind: 'line', through: V3_ZERO, direction: axisDirection(axis), color: 'focus' }] };
  for (const plane of COORDINATE_PLANES)
    if (coordinatePlaneLabel(plane) === word)
      return {
        label: tr('Плоскость {{0}}', [word]),
        cues: planeFocus({ plane: { point: V3_ZERO, normal: axisDirection(planeNormalAxis(plane)) } }),
      };
  return null;
}

export function solutionFocus(
  scene: SolutionScene,
  task: { taskKind: TaskKind; slots: Readonly<Record<string, SlotValue>> } | null,
  disclosed: readonly Cue[],
) {
  const byId = new Map<string, NamedPoint>();
  const unavailable = new Set<string>();
  const register = (label: string, position: V3, id?: string) => {
    const name = notationName(label);
    const known = byId.get(name);
    if (!name || unavailable.has(name)) return;
    if ((id && scene.hidden.points.has(id)) || (known && !vEq(known.position, position))) {
      unavailable.add(name);
      byId.delete(name);
    } else byId.set(name, { id: id ?? known?.id, name, position });
  };
  for (const point of scene.points) register(point.name, point.position, point.id);
  for (const cue of disclosed) if (cue.kind === 'point' && cue.label) register(cue.label, cue.at);
  const visible = new Map(scene.points.filter((p) => !scene.hidden.points.has(p.id)).map((p) => [p.id, p]));
  const slotPoints = (key: string) => slotIds(task?.slots[key]).flatMap((id) => visible.get(id) ?? []);
  const slotName = (key: string) =>
    slotPoints(key)
      .map((p) => notationName(p.name))
      .join('');
  const planes = new Map<string, { plane: Plane; outline?: V3[] }>();
  if (task) {
    for (const slot of getTaskSpec(task.taskKind).slots) {
      if (!slot.plane) continue;
      const value = task.slots[slot.key];
      const given = givenPlane(isPlaneSlotValue(value) ? value : { refs: slotIds(value) }, visible);
      if (typeof given === 'string') continue;
      const shape = { plane: given.plane, outline: given.form === 'points' ? given.through.map((p) => p.position) : undefined };
      planes.set(notationName(given.name.display), shape);
      if (
        isSectionTask(task.taskKind) ||
        task.taskKind === 'construct-projection' ||
        task.taskKind === 'segment-plane-length' ||
        task.taskKind === 'segment-plane-ratio'
      )
        planes.set('α', shape);
    }
    if (task.taskKind === 'construct-parallel-sections') {
      const pair = parallelSectionPlanes({ slots: { l1: slotPoints('l1'), l2: slotPoints('l2') } });
      if (typeof pair !== 'string') {
        planes.set('α', pair.alpha);
        planes.set('β', pair.beta);
      }
    }
  } else {
    for (const section of scene.sections) {
      if (section.geometry?.kind !== 'window' || scene.hidden.sections.has(section.id)) continue;
      const name = scene.scene.sections.find((s) => s.id === section.id)?.name;
      if (name) planes.set(name, section.geometry);
    }
  }
  const target = task && taskTarget(task.taskKind, task.slots);
  const solidFaces =
    target === FIGURE_TARGET ? scene.faces : scene.polyhedra.find(({ id }) => id === target && !scene.hidden.polyhedra.has(id))?.faces;
  const cache = new Map<string, SolutionFocus | null>();
  const vertices = new Set(scene.faces.flatMap((f) => f.ids));
  const coordinates = disclosed.some((cue) => cue.kind === 'coordinate-frame');

  function sectionFocus(word: string, cues: readonly Cue[]): SolutionFocus | null {
    if (word !== 'S' && !planes.has(word)) return null;
    const label = tr('Сечение') + ' ' + word;
    const plane = planes.get('α')?.plane;
    if (task?.taskKind === 'section' && target === FIGURE_TARGET && plane) {
      const cut = crossSection(
        scene.faces.map((f) => f.positions),
        plane,
      );
      if (cut.ok && cut.section.kind === 'polygon') return { label, cues: [face(cut.section.polygon)] };
      return null;
    }
    const sections = uniqueCues(cues.filter((cue) => cue.kind === 'circle' || (cue.kind === 'polygon' && cue.color === 'result')));
    if (sections.length !== 1) return null;
    const section = sections[0];
    return { label, cues: [section.kind === 'polygon' ? face(section.points) : { ...section, color: 'focus' }] };
  }

  function bodyFocus(word: string, lateral: boolean): SolutionFocus | null {
    if (solidFaces?.length && target) {
      const bases = lateral ? designatedMeasureBases(scene.scene, target) : [];
      if (lateral && !bases.length) return null;
      const selected = solidFaces.filter(
        (f) => !bases.some((base) => f.ids.length === base.length && f.ids.every((id) => base.includes(id))),
      );
      return {
        label: lateral ? tr('Площадь боковой поверхности') : tr('Многогранник') + ' ' + word,
        cues: selected.map((f) => face(f.positions)),
      };
    }
    if (target && !lateral && !scene.hidden.bodies.has(target) && scene.scene.bodies.some((b) => b.id === target))
      return { label: tr('Тело') + ' ' + word, cues: [{ kind: 'body', id: target, color: 'focus' }] };
    return null;
  }

  // The long-contour notation gives the first two vertices and the last. It must
  // match one whole boundary already on the drawing, never a triangle of those three.
  function abbreviated(word: string, cues: readonly Cue[]): SolutionFocus | null {
    const ends = splitNames(word.replace('…', ''), byId);
    if (ends?.length !== 3) return null;
    const [first, next, last] = ends.map((p) => p.position);
    const cycles = [...scene.faces.map((f) => f.positions), ...cues.flatMap((c) => (c.kind === 'polygon' ? [c.points] : []))];
    const matches = cycles.filter((points) => {
      const start = points.findIndex((p) => vEq(first, p));
      if (start < 0 || points.length <= 3) return false;
      const a = points[(start + 1) % points.length],
        b = points[(start + points.length - 1) % points.length];
      return (vEq(a, next) && vEq(b, last)) || (vEq(a, last) && vEq(b, next));
    });
    const found = matches[0];
    if (!found || matches.some((other) => other.length !== found.length || other.some((p) => !found.some((q) => vEq(p, q))))) return null;
    return { label: tr('Многоугольник') + ' ' + word, cues: [face(found)] };
  }

  function figure(word: string, role: NotationRole): SolutionFocus | null {
    if (!task && (role === 'name' || role === 'polygon')) {
      const named = scenePolygons(scene.scene).filter((p) => p.name && notationName(p.name) === word && !scene.hidden.polygons.has(p.id));
      if (named.length) {
        if (named.length !== 1 || (role === 'name' && splitNames(word, byId))) return null;
        const { positions } = resolvePolygonBoundary({ byId: visible }, named[0].refs);
        return positions ? { label: tr('Многоугольник') + ' ' + named[0].name, cues: [face(positions)] } : null;
      }
    }
    const points = splitNames(word, byId);
    if (!points?.length) return null;
    // A teacher can stage an object for a later step even when all its vertices are visible now.
    const refs = points.flatMap((p) => p.id ?? []);
    if (!task && refs.length === points.length) {
      if (refs.length === 2 && scene.hidden.segments.has(segmentId(refs[0], refs[1]))) return null;
      if ((role === 'polygon' || role === 'name') && refs.length >= 3 && scene.hidden.polygons.has(polygonId(refs))) return null;
      if ((role === 'solid' || role === 'name') && refs.length >= 4 && scene.hidden.polyhedra.has(polyhedronId(refs))) return null;
    }
    const name = points.map((p) => displayName(p.name)).join('');
    const positions = points.map((p) => p.position);
    const [a, b, c] = positions;
    const result = (kind: string, cues: Cue[]): SolutionFocus | null =>
      cues.length ? { label: kind + ' ' + name, cues: [...cues, ...points.map(vertex)] } : null;
    if (points.length === 1) return role === 'name' ? { label: tr('Точка {{0}}', [name]), cues: [vertex(points[0])] } : null;
    if (points.length === 2 && !vEq(a, b)) {
      if (role === 'vector') return result(tr('Вектор'), [{ kind: 'vector', from: a, to: b, color: 'focus' }]);
      if (role === 'line') return result(tr('Прямая'), [{ kind: 'line', through: a, direction: vSub(b, a), color: 'focus' }, side(a, b)]);
      if (role === 'name' || role === 'segment') return result(tr('Отрезок'), [side(a, b)]);
    }
    if (role === 'angle' && points.length === 3) return result(tr('Угол'), angle(b, a, c));
    if (role !== 'polygon' && role !== 'solid' && role !== 'name' && role !== 'plane') return null;
    const ids = points.map((p) => p.name);
    const boundary = resolvePolygonBoundary({ byId }, ids);
    if (boundary.positions && role !== 'solid') {
      if (role === 'plane') return result(tr('Плоскость'), planeFocus({ plane: boundary.plane, outline: positions }));
      return result(points.length === 3 ? tr('Треугольник') : tr('Многоугольник'), [face(positions)]);
    }
    if (boundary.error !== 'nonplanar' || (role !== 'solid' && role !== 'name')) return null;
    // Reuse the resolved hull for the common case of naming the whole model.
    if (points.length === vertices.size && refs.length === points.length && refs.every((id) => vertices.has(id))) {
      return result(
        points.length === 4 ? tr('Тетраэдр') : tr('Многогранник'),
        scene.faces.map((f) => face(f.positions)),
      );
    }
    const hull = convexHullFaces(points.map((p) => ({ id: p.name, position: p.position })));
    if (hull.warning || new Set(hull.faces.flat()).size !== points.length) return null;
    return result(
      points.length === 4 ? tr('Тетраэдр') : tr('Многогранник'),
      hull.faces.map((cycle) => face(cycle.map((id) => byId.get(id)!.position))),
    );
  }

  function resolve(word: string, role: NotationRole, cues: readonly Cue[], symbols?: SolutionStep['symbolFigures']): SolutionFocus | null {
    const declared = symbols?.find((item) => item.symbol === word);
    if (declared && role === 'name') return { label: displayName(word), cues: declared.cues };
    if (role === 'distance') {
      const [point, through] = word.split(',');
      const start = byId.get(point);
      const plane = resolve(through, 'plane', cues)?.cues.find((c) => c.kind === 'plane');
      const end = start && plane && footOnPlane(start.position, plane.plane);
      if (!start || !end || vEq(start.position, end)) return null;
      return { label: tr('Отрезок') + ' d', cues: [side(start.position, end)] };
    }
    if (word.includes('…') && (role === 'name' || role === 'polygon')) return abbreviated(word, cues);
    if (role === 'body' || role === 'lateral') return bodyFocus(word, role === 'lateral');
    if (role === 'measure') {
      if (word === 'S' && task?.taskKind === 'triangle-area') return resolve(slotName('tri'), 'polygon', cues);
      if (word === 'V' && task?.taskKind === 'tetrahedron-volume') return resolve(slotName('tetra'), 'solid', cues);
      if ((word === 'S' && task?.taskKind === 'solid-surface-area') || (word === 'V' && task?.taskKind === 'solid-volume'))
        return bodyFocus(word, false);
      if (word === 'S' && task?.taskKind === 'section') return resolve(word, 'section', cues);
      role = 'name';
    }
    if (role === 'section') return sectionFocus(word, cues);
    if (coordinates || !task || (role === 'plane' && cues.some((cue) => cue.kind === 'plane'))) {
      const frame = frameFocus(word);
      if (
        frame &&
        (coordinates ||
          !task ||
          cues.some((cue) => cue.kind === 'plane' && sameCue({ kind: 'plane', plane: cue.plane, color: 'focus' }, frame.cues[0])))
      )
        return frame;
    }
    if (role === 'name' && (word === 'φ' || word === 'ρ' || word === 'd')) {
      const results = uniqueCues(cues.filter((cue) => cue.color === 'result'));
      const angles = results.filter((cue) => cue.kind === 'angle');
      const distances = results.filter((cue) => cue.kind === 'segment');
      if (word === 'φ' && angles.length === 1) {
        const { at, toward1, toward2 } = angles[0];
        return { label: tr('Угол') + ' ' + word, cues: angle(at, toward1, toward2) };
      }
      if (word === 'φ' && task?.taskKind === 'angle-line-plane' && !angles.length) {
        const [a, b] = slotPoints('line');
        const plane = planes.values().next().value?.plane;
        if (a && b && plane) {
          const first = footOnPlane(a.position, plane),
            second = footOnPlane(b.position, plane);
          if (first && second) {
            const arms = angle(a.position, b.position, vAdd(a.position, vSub(second, first)));
            if (arms.length) return { label: tr('Угол') + ' φ', cues: arms };
          }
        }
      }
      if (word !== 'φ' && task?.taskKind.startsWith('distance-') && distances.length === 1) {
        const { from, to } = distances[0];
        return { label: tr('Отрезок') + ' ' + word, cues: [side(from, to)] };
      }
    }
    if (role === 'name' && (planes.has(word) || cues.some((cue) => cue.kind === 'plane' && cue.label && notationName(cue.label) === word)))
      role = 'plane';
    const key = role + ':' + word;
    if (!cache.has(key)) cache.set(key, figure(word, role));
    const local = cache.get(key) ?? namedCue(word, role, cues);
    if (local) return local;
    const plane = planes.get(word);
    if (role === 'plane' && plane) return { label: tr('Плоскость {{0}}', [word]), cues: planeFocus(plane) };
    return role === 'vector' || /^[nhHrRlφ]\d*$/.test(word) ? namedCue(word, role, disclosed) : null;
  }
  return resolve;
}
