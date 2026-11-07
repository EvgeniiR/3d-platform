import { describe, expect, it } from 'vitest';
import { tryParseExact } from '../math/parse';
import { vApprox } from '../math/vec3';
import { isDraggable } from '../model/drag';
import { computeFigure } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { activeParams, getTemplate } from '../model/templates';
import type { PointDef, Scene } from '../model/types';
import { LIBRARY, loadLibraryTask } from '../tasks/library';
import { questionScene, questionShape } from './questionScene';
import { createInitialState, reducer, type Action, type AppState } from './store';

/**
 * `questionShape` separates the values of a question from its structure: while the teacher
 * follows the answer (D-024) the first recompute the solution in place and the second hide
 * it. Both halves are checked over the whole library rather than over a chosen example,
 * and the values a drag writes are checked over a sweep of positions, because a drag is
 * where the record of a definition can change under the pointer.
 */

function libraryScenes(): { id: string; scene: Scene }[] {
  return LIBRARY.flatMap((task) => {
    const loaded = loadLibraryTask(task);
    return loaded.ok ? [{ id: task.id, scene: loaded.loaded.scene }] : [];
  });
}

/** The same definition with each value it has moved somewhere else; null for no values. */
function withValuesMoved(def: PointDef): PointDef | null {
  switch (def.kind) {
    case 'coords':
      return { ...def, x: `${def.x}+1`, z: `${def.z}+1/2` };
    case 'ratio':
      return { ...def, m: `${def.m}+1` };
    case 'on-line':
      return { ...def, t: `${def.t}+1` };
    case 'on-face':
      return { ...def, u: `${def.u}/2`, v: `${def.v}/3` };
    case 'on-circle':
      return { ...def, u: `${def.u}+1`, chart: def.chart === 'positive' ? 'negative' : 'positive' };
    case 'on-body':
      return { ...def, u: `${def.u}/2`, ...(def.t === undefined ? {} : { t: `${def.t}/2` }) };
    case 'rim-angle':
      return { ...def, angle: `${def.angle}+15` };
    case 'sphere-angle':
      return { ...def, latitude: `${def.latitude}+15`, longitude: `${def.longitude}+30` };
    case 'side-angle':
      return { ...def, angle: `${def.angle}+15`, t: `${def.t}/2` };
    default:
      return null;
  }
}

function withPoint(scene: Scene, id: string, change: (def: PointDef) => PointDef | null): Scene | null {
  const point = scene.points.find((candidate) => candidate.id === id);
  const def = point ? change(point.def) : null;
  return def ? { ...scene, points: scene.points.map((candidate) => (candidate.id === id ? { ...candidate, def } : candidate)) } : null;
}

describe('questionShape keeps what a teacher can move', () => {
  it('keeps the shape of every library question when each point with values is moved', () => {
    let moved = 0;
    for (const { id, scene } of libraryScenes()) {
      const shape = questionShape(scene);
      for (const point of scene.points) {
        const variant = withPoint(scene, point.id, withValuesMoved);
        if (!variant) continue;
        moved += 1;
        expect(questionScene(variant), `${id}: ${point.name} moved is a different question`).not.toBe(questionScene(scene));
        expect(questionShape(variant), `${id}: ${point.name} moved keeps the structure`).toBe(shape);
      }
    }
    expect(moved, 'the library has points to move').toBeGreaterThan(100);
  });

  it('keeps the shape of every library question when each template dimension is typed anew', () => {
    let typed = 0;
    for (const task of LIBRARY) {
      const state = reducer(createInitialState(), { type: 'load-library-task', task });
      const template = getTemplate(task.template.id);
      if (!template || !state.scene.template) continue;
      for (const param of activeParams(template, state.scene.template.params)) {
        if (param.kind !== 'expr') continue;
        // The upper base of a frustum must stay below the lower one (the library's are 2 to 5), so it is typed small.
        const upper = template.id.startsWith('frustum-') && (param.key === 'r2' || param.key === 'b');
        const [first, second] = upper ? ['1', '3'] : ['7', '9'];
        const value = state.templateParams[param.key] === first ? second : first;
        const next = reducer(state, { type: 'set-template-param', key: param.key, value });
        expect(next.templateError, `${task.id}: ${param.key} = ${value}`).toBeNull();
        typed += 1;
        expect(questionScene(next.scene), `${task.id}: ${param.key} changes the question`).not.toBe(questionScene(state.scene));
        expect(questionShape(next.scene), `${task.id}: ${param.key} keeps the structure`).toBe(questionShape(state.scene));
      }
    }
    expect(typed).toBeGreaterThan(LIBRARY.length);
  });

  it('changes the shape with every structural edit of every library question', () => {
    for (const { id, scene } of libraryScenes()) {
      const shape = questionShape(scene);
      const [first, second, third] = scene.points;
      const edits: [string, Scene][] = [
        ['a renamed point', { ...scene, points: scene.points.map((point, index) => (index === 0 ? { ...point, name: 'X' } : point)) }],
        [
          'a point of another role',
          {
            ...scene,
            points: scene.points.map((point, index) =>
              index === 0 ? { ...point, role: point.role === 'vertex' ? 'aux' : 'vertex' } : point,
            ),
          },
        ],
        ['a removed point', { ...scene, points: scene.points.slice(0, -1) }],
        [
          'an added point',
          { ...scene, points: [...scene.points, { id: 'extra', name: 'Q', role: 'aux', def: { kind: 'coords', x: '0', y: '0', z: '0' } }] },
        ],
        [
          'another template',
          { ...scene, template: scene.template ? { ...scene.template, id: `${scene.template.id}-other` } : { id: 'cube', params: {} } },
        ],
      ];
      if (second) {
        edits.push([
          'an added segment',
          { ...scene, segments: [...scene.segments, { id: 'extra-segment', a: first.id, b: second.id, kind: 'drawn' }] },
        ]);
        edits.push([
          'a point of another kind',
          {
            ...scene,
            points: scene.points.map((point, index) =>
              index === 0 ? { ...point, def: { kind: 'reflect-point', point: second.id, center: second.id } } : point,
            ),
          },
        ]);
      }
      if (third) {
        edits.push([
          'an added circle',
          { ...scene, circles: [...scene.circles, { id: 'extra-circle', kind: 'face-incircle', refs: [first.id, second.id, third.id] }] },
        ]);
      }
      // A point attached to other objects is another question, however near it stands.
      for (const point of scene.points) {
        const def = point.def;
        if (def.kind !== 'ratio' && def.kind !== 'midpoint') continue;
        const other = scene.points.find((candidate) => ![def.a, def.b, point.id].includes(candidate.id))!;
        edits.push([`${point.name} re-attached`, withPoint(scene, point.id, () => ({ ...def, a: other.id }))!]);
      }
      for (const body of scene.bodies) {
        edits.push([
          `${body.id} with a radius of another kind`,
          {
            ...scene,
            bodies: scene.bodies.map((candidate) =>
              candidate.id === body.id
                ? {
                    ...candidate,
                    radius:
                      candidate.radius.kind === 'expr' ? { kind: 'to-point', from: first.id, to: first.id } : { kind: 'expr', value: '1' },
                  }
                : candidate,
            ),
          },
        ]);
      }
      for (const [edit, variant] of edits) expect(questionShape(variant), `${id}: ${edit}`).not.toBe(shape);
    }
  });
});

/** A figure with one point of every movable kind that the templates themselves do not make. */
function sweepScenes(): { id: string; state: AppState }[] {
  const add = (state: AppState, def: PointDef): AppState => {
    const next = reducer(state, { type: 'add-derived-point', def });
    expect(next.scene.points.length, `${def.kind} is added`).toBe(state.scene.points.length + 1);
    return next;
  };
  const template = (id: string): AppState => reducer(createInitialState(), { type: 'set-template', id });

  let cube = template('cube');
  const faces = computeFigure(cube.scene, resolveScene(cube.scene)).faces;
  const face = faces[0].ids;
  cube = add(cube, { kind: 'on-face', refs: [...face], u: '1/4', v: '1/2' });
  cube = add(cube, { kind: 'on-line', a: face[0], b: face[1], t: '3/2' });
  cube = add(cube, { kind: 'ratio', a: face[0], b: faces[1].ids[2], m: '1', n: '2' });
  cube = add(cube, { kind: 'coords', x: '1', y: '1', z: '1' });
  cube = reducer(cube, { type: 'add-face-circle', kind: 'face-incircle', refs: [...faces[2].ids] });
  cube = add(cube, { kind: 'on-circle', circleId: cube.scene.circles[0].id, chart: 'positive', u: '0' });

  let cylinder = template('cylinder');
  const cylinderId = cylinder.scene.bodies[0].id;
  cylinder = add(cylinder, { kind: 'rim-angle', bodyId: cylinderId, cap: 'base', angle: '30' });
  cylinder = add(cylinder, { kind: 'side-angle', bodyId: cylinderId, angle: '45', t: '1/2' });
  cylinder = add(cylinder, { kind: 'on-body', bodyId: cylinderId, surface: 'top', u: '1/4', v: '0' });
  cylinder = add(cylinder, { kind: 'on-body', bodyId: cylinderId, surface: 'side', chart: 'negative', u: '1/2', v: '0', t: '1/3' });

  let cone = template('cone');
  const coneId = cone.scene.bodies[0].id;
  cone = add(cone, { kind: 'side-angle', bodyId: coneId, angle: '90', t: '1/4' });
  cone = add(cone, { kind: 'rim-angle', bodyId: coneId, cap: 'base', angle: '120' });

  let sphere = template('sphere');
  const sphereId = sphere.scene.bodies[0].id;
  sphere = add(sphere, { kind: 'sphere-angle', bodyId: sphereId, latitude: '30', longitude: '45' });
  sphere = add(sphere, { kind: 'on-body', bodyId: sphereId, surface: 'sphere', chart: 'positive', u: '1/4', v: '1/4' });

  return [
    { id: 'cube', state: cube },
    { id: 'cylinder', state: cylinder },
    { id: 'cone', state: cone },
    { id: 'sphere', state: sphere },
  ];
}

/** Every value a definition carries, as the strings the document stores. */
function definitionValues(def: PointDef): string[] {
  switch (def.kind) {
    case 'coords':
      return [def.x, def.y, def.z];
    case 'ratio':
      return [def.m, def.n];
    case 'on-line':
      return [def.t];
    case 'on-face':
      return [def.u, def.v];
    case 'on-circle':
      return [def.u];
    case 'on-body':
      return [def.u, def.v, ...(def.t === undefined ? [] : [def.t])];
    case 'rim-angle':
      return [def.angle];
    case 'sphere-angle':
      return [def.latitude, def.longitude];
    case 'side-angle':
      return [def.angle, def.t];
    default:
      return [];
  }
}

describe('a drag moves values only, and every value it writes is exact', () => {
  it('keeps the shape over a sweep of drag positions for every kind of movable point, snapped or not', () => {
    const offsets: [number, number, number][] = [];
    for (const x of [-1.3, 0, 0.9]) for (const y of [-0.8, 0.6]) for (const z of [-1.1, 0.7]) offsets.push([x, y, z]);
    const kinds = new Set<string>();
    let frames = 0;
    for (const { id, state: base } of sweepScenes()) {
      const shape = questionShape(base.scene);
      for (const snap of [true, false]) {
        const snapped = reducer(base, { type: 'set-face-snap', value: snap });
        for (const point of snapped.scene.points) {
          if (!isDraggable(point.def)) continue;
          const origin = resolveScene(snapped.scene).byId.get(point.id)?.position;
          if (!origin) continue;
          const at = vApprox(origin);
          let state = reducer(snapped, { type: 'drag-start', id: point.id });
          for (const [dx, dy, dz] of offsets) {
            const next = reducer(state, { type: 'drag-move', id: point.id, at: [at[0] + dx, at[1] + dy, at[2] + dz] } satisfies Action);
            if (next === state) continue;
            state = next;
            frames += 1;
            const moved = state.scene.points.find((candidate) => candidate.id === point.id)!;
            kinds.add(moved.def.kind);
            expect(questionShape(state.scene), `${id}: ${point.name} dragged (snap ${snap})`).toBe(shape);
            for (const value of definitionValues(moved.def)) {
              expect(value, `${id}: ${point.name} writes a plain number`).toMatch(/^-?\d+(\.\d+)?(\/\d+)?$/);
              expect(tryParseExact(value).ok, `${id}: ${point.name} writes ${value}`).toBe(true);
            }
          }
          const ended = reducer(state, { type: 'drag-end' });
          expect(questionShape(ended.scene)).toBe(shape);
        }
      }
    }
    expect(frames, 'the sweep actually moved points').toBeGreaterThan(100);
    // Each movable kind was produced by the drag itself, including the record changes a
    // round surface makes under the pointer.
    for (const kind of ['coords', 'on-face', 'on-line', 'ratio', 'on-circle', 'on-body', 'rim-angle', 'side-angle', 'sphere-angle']) {
      expect(kinds, kind).toContain(kind);
    }
  });
});

describe('a polyhedron on chosen points in the question', () => {
  it('is part of the question and of its shape, but its colour and hiding are not', () => {
    const scene = libraryScenes()[0].scene;
    const ids = scene.points.slice(0, 4).map((point) => point.id);
    const withOne: Scene = { ...scene, polyhedra: [{ id: `polyhedron-${[...ids].sort().join('+')}`, refs: ids }] };
    expect(questionScene(withOne)).not.toBe(questionScene(scene));
    expect(questionShape(withOne)).not.toBe(questionShape(scene));
    const styled: Scene = { ...withOne, polyhedra: [{ ...withOne.polyhedra[0], color: 'red', bold: true, hidden: true }] };
    expect(questionScene(styled)).toBe(questionScene(withOne));
    // A scene with none keeps the key it had before the object existed.
    expect(questionScene(scene)).not.toContain('polyhedra');
  });
});
