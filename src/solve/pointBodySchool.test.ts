/**
 * The geometric method on a polyhedron on chosen points, swept over figures and bodies: the
 * octahedra of face centres of a cube and of boxes, the octahedron of edge midpoints of a
 * tetrahedron, the prisms of side midpoints of regular prisms n = 3…6, and random subsets of
 * vertices, face centres and edge midpoints of each figure.
 *
 * Every body is asked its kind, volume and surface by the geometric method. An answer must be
 * the coordinate method's word for word, with every note within budget; a refusal must name
 * the coordinate method. The named bodies must be answered — a sweep that only refuses proves
 * nothing.
 */
import { describe, expect, it } from 'vitest';
import { computeFigure, toSolvePoints } from '../model/figure';
import { resolvePolyhedra, withPolyhedron } from '../model/polyhedra';
import { aux, subsetsOf } from '../model/polyhedra.testSupport';
import { templateScene } from '../test/scenes';
import { polyhedronSolveInputs } from '../model/polyhedronInputs';
import { resolveScene } from '../model/resolveScene';
import { defaultParams, getTemplate } from '../model/templates';
import type { Scene } from '../model/types';
import { solve } from './solvers';
import { NOTE_BUDGET, answerKey, type TaskKind, type SolveInput } from './types';

const KINDS = ['polyhedron-kind', 'solid-volume', 'solid-surface-area'] as const;

function inputFor(scene: Scene, kind: TaskKind, id: string): SolveInput {
  const resolved = resolveScene(scene);
  const geometry = computeFigure(scene, resolved);
  return {
    slots: {},
    scene,
    faces: geometry.faces.map((face) => face.positions),
    allPoints: toSolvePoints(geometry),
    polyhedra: polyhedronSolveInputs(scene, resolvePolyhedra(scene, resolved)),
    targets: { [kind]: id },
  };
}

interface Figure {
  scene: Scene;
  vertices: string[];
  /** Face centres by the face's vertex ids, sorted. */
  centres: Map<string, string>;
  /** Edge midpoints by `a|b`. */
  midpoints: Map<string, string>;
}

/** A figure with the centre of every face that has an even number of sides, and the midpoint of every edge. */
function figure(id: string, params: Record<string, string>): Figure {
  let scene = templateScene(id, params);
  const vertices = scene.points.filter((point) => point.role === 'vertex').map((point) => point.id);
  const { faces } = computeFigure(scene, resolveScene(scene));
  const centres = new Map<string, string>(),
    midpoints = new Map<string, string>();
  faces.forEach((face, index) => {
    if (face.ids.length % 2 !== 0) return;
    const name = `O${index + 1}`;
    scene = aux(scene, name, {
      kind: 'face-center',
      refs: [...face.ids],
      definition: face.ids.length === 4 ? 'parallelogram-diagonals' : 'regular-polygon-symmetry',
    });
    centres.set([...face.ids].sort().join('|'), name);
  });
  let serial = 0;
  for (const face of faces) {
    face.ids.forEach((a, at) => {
      const b = face.ids[(at + 1) % face.ids.length];
      const key = [a, b].sort().join('|');
      if (midpoints.has(key)) return;
      serial += 1;
      const name = `T${serial}`;
      scene = aux(scene, name, { kind: 'midpoint', a, b });
      midpoints.set(key, name);
    });
  }
  return { scene, vertices, centres, midpoints };
}

interface Outcome {
  answered: number;
  refused: number;
}

/** Asks the body all three questions by the geometric method and checks each answer against the coordinate one. */
function check(base: Scene, refs: readonly string[], outcome: Outcome, where: string): Set<TaskKind> {
  const scene = withPolyhedron(base, refs);
  const [object] = resolvePolyhedra(scene, resolveScene(scene));
  const answered = new Set<TaskKind>();
  if (object.error !== null) return answered;
  const id = scene.polyhedra[0].id;
  for (const kind of KINDS) {
    const input = inputFor(scene, kind, id);
    const school = solve(kind, { ...input, method: 'synthetic' });
    const exact = solve(kind, { ...input, method: 'coordinate' });
    expect(exact.ok, `${where} ${kind}`).toBe(true);
    if (!exact.ok) continue;
    if (!school.ok) {
      outcome.refused += 1;
      expect(school.error, `${where} ${kind}`).toMatch(/координатно-векторный|Многогранник/);
      continue;
    }
    outcome.answered += 1;
    answered.add(kind);
    expect(answerKey(school.solution), `${where} ${kind}`).toBe(answerKey(exact.solution));
    for (const step of school.solution.steps) {
      expect(step.note && step.note.length > 0 && step.note.length <= NOTE_BUDGET, `${where} ${kind}: ${step.title} — ${step.note}`).toBe(
        true,
      );
    }
  }
  return answered;
}

const BOXES: [string, Record<string, string>][] = [
  ['cube', { a: '4' }],
  ['box', { a: '2', b: '3', c: '4' }],
  ['box', { a: '4', b: '6', c: '8' }],
];

describe('the octahedron of the face centres', () => {
  for (const [id, params] of BOXES) {
    it(`${id} ${JSON.stringify(params)}: kind and volume, and the cube's surface`, () => {
      const f = figure(id, params);
      const outcome = { answered: 0, refused: 0 };
      const answered = check(f.scene, [...f.centres.values()], outcome, id);
      expect([...answered]).toEqual(expect.arrayContaining(['polyhedron-kind', 'solid-volume']));
      // Only the cube's octahedron has equilateral faces; a box's has three different edges.
      expect(answered.has('solid-surface-area')).toBe(id === 'cube');
    });
  }
});

describe('the octahedron of the edge midpoints of a regular tetrahedron', () => {
  for (const a of ['4', '6']) {
    it(`a = ${a}: kind and surface`, () => {
      const f = figure('tetrahedron', { a });
      const outcome = { answered: 0, refused: 0 };
      const answered = check(f.scene, [...f.midpoints.values()], outcome, `tetrahedron ${a}`);
      expect([...answered]).toEqual(expect.arrayContaining(['polyhedron-kind', 'solid-surface-area']));
    });
  }
});

describe('the prism of the side midpoints of a regular prism', () => {
  // A regular pentagon has no exact coordinates, so the sweep takes the bases it can build exactly.
  for (const n of [3, 4, 6]) {
    it(`n = ${n}: the kind, and the volume on a triangle`, () => {
      const f = figure('prism', { n: String(n), a: '6', h: '4', origin: 'vertex' });
      const ring = (offset: number) =>
        Array.from({ length: n }, (_, i) => [f.vertices[offset + i], f.vertices[offset + ((i + 1) % n)]].sort().join('|'));
      const refs = [...ring(0), ...ring(n)].map((key) => f.midpoints.get(key)!);
      const outcome = { answered: 0, refused: 0 };
      const answered = check(f.scene, refs, outcome, `prism ${n}`);
      expect(answered.has('polyhedron-kind')).toBe(true);
      expect(answered.has('solid-volume')).toBe(n === 3);
    });
  }
});

describe('random bodies on the points of a figure', () => {
  const figures: [string, Record<string, string>][] = [
    ...BOXES,
    ['tetrahedron', { a: '6' }],
    ['prism', { n: '3', a: '6', h: '6', origin: 'vertex' }],
    ['prism', { n: '4', a: '4', h: '3', origin: 'vertex' }],
    ['prism', { n: '6', a: '2', h: '5', origin: 'vertex' }],
    ['pyramid', { n: '4', a: '4', h: '3' }],
  ];
  for (const [id, params] of figures) {
    it(`${id} ${JSON.stringify(params)}: the answer is the coordinate one, or the method refuses`, () => {
      const f = figure(id, params);
      const pool = [...f.vertices, ...f.centres.values(), ...f.midpoints.values()];
      const outcome = { answered: 0, refused: 0 };
      for (const refs of subsetsOf(pool, [4, 5, 6], 60, 11)) check(f.scene, refs, outcome, `${id} ${refs.join(',')}`);
      for (const refs of subsetsOf(f.vertices, [4, 5, 6], 20, 5)) check(f.scene, refs, outcome, `${id} ${refs.join(',')}`);
      expect(outcome.answered, id).toBeGreaterThan(0);
      expect(outcome.refused, id).toBeGreaterThan(0);
    });
  }
});

/** Every subset of `pool` of the given size, in a fixed order. */
function combinations(pool: readonly string[], size: number): string[][] {
  if (size === 0) return [[]];
  return pool.flatMap((first, at) => combinations(pool.slice(at + 1), size - 1).map((rest) => [first, ...rest]));
}

describe('the volume of a pyramid on a face of the figure', () => {
  // Every body of four or five vertices of the figure: a pyramid whose apex stands on an edge perpendicular
  // to the face holding its base is answered (and equal to the coordinate answer); everything else that is
  // answered is not this pyramid, and a slanted figure never gets it.
  const right: [string, Record<string, string>][] = [
    ...BOXES,
    ['prism', { n: '3', a: '6', h: '4', origin: 'vertex' }],
    ['prism', { n: '4', a: '4', h: '3', origin: 'vertex' }],
    ['prism', { n: '6', a: '2', h: '5', origin: 'vertex' }],
  ];
  const slanted: [string, Record<string, string>][] = [
    ['tetrahedron', { a: '6' }],
    ['pyramid', { n: '4', a: '4', h: '3' }],
    ['octahedron', { a: '4' }],
    ['parallelepiped', defaultParams(getTemplate('parallelepiped')!)],
    ['general-prism', defaultParams(getTemplate('general-prism')!)],
  ];
  const pyramidVolumes = (id: string, params: Record<string, string>, sizes: number[], cap: number) => {
    const f = figure(id, params);
    let pyramids = 0;
    const pools = sizes.flatMap((size) => combinations(f.vertices, size));
    const refsList = pools.length > cap ? subsetsOf(f.vertices, sizes, cap, 7) : pools;
    for (const refs of refsList) {
      const scene = withPolyhedron(f.scene, refs);
      const [object] = resolvePolyhedra(scene, resolveScene(scene));
      if (object.error !== null) continue;
      const input = inputFor(scene, 'solid-volume', scene.polyhedra[0].id);
      const school = solve('solid-volume', { ...input, method: 'synthetic' });
      const exact = solve('solid-volume', { ...input, method: 'coordinate' });
      expect(exact.ok, `${id} ${refs}`).toBe(true);
      if (!school.ok || !exact.ok) continue;
      expect(answerKey(school.solution), `${id} ${refs}`).toBe(answerKey(exact.solution));
      for (const step of school.solution.steps)
        expect(step.note && step.note.length <= NOTE_BUDGET, `${id} ${refs}: ${step.title}`).toBe(true);
      if (school.solution.steps.some((step) => step.title === 'Объём пирамиды')) pyramids += 1;
    }
    return pyramids;
  };
  for (const [id, params] of right) {
    it(`${id} ${JSON.stringify(params)}: answered where the edge is perpendicular to the base`, () => {
      expect(pyramidVolumes(id, params, [4, 5, 6], 120), id).toBeGreaterThan(0);
    });
  }
  for (const n of [3, 4, 6]) {
    it(`prism n = ${n}: the whole base and the vertex above one of its corners`, () => {
      const f = figure('prism', { n: String(n), a: '6', h: '4', origin: 'vertex' });
      const scene = withPolyhedron(f.scene, [...f.vertices.slice(0, n), f.vertices[n + 1]]);
      const input = inputFor(scene, 'solid-volume', scene.polyhedra[0].id);
      const school = solve('solid-volume', { ...input, method: 'synthetic' });
      expect(school.ok, school.ok ? '' : school.error).toBe(true);
      if (school.ok) expect(school.solution.steps.some((step) => step.title === 'Объём пирамиды')).toBe(true);
    });
  }
  for (const [id, params] of slanted) {
    it(`${id} ${JSON.stringify(params)}: no edge of the figure is perpendicular to a face, nothing is answered`, () => {
      expect(pyramidVolumes(id, params, [4, 5], 120), id).toBe(0);
    });
  }
});

describe('what the geometric method keeps refusing', () => {
  it('names the figure by its definition, not by an argument', () => {
    const f = figure('cube', { a: '4' });
    const resolved = resolveScene(f.scene);
    const geometry = computeFigure(f.scene, resolved);
    const outcome = solve('polyhedron-kind', {
      slots: {},
      scene: f.scene,
      faces: geometry.faces.map((face) => face.positions),
      allPoints: toSolvePoints(geometry),
      method: 'synthetic',
    });
    expect(outcome.ok).toBe(false);
    if (!outcome.ok)
      expect(outcome.error).toMatch(
        /задан её построением, он назван в её определении, и доказывать его нечего\. Выберите координатно-векторный метод\.$/,
      );
  });

  it('refuses a body on free points: there is no figure to argue on', () => {
    let scene = templateScene('empty', {});
    for (const [name, x, y, z] of [
      ['A', 0, 0, 0],
      ['B', 4, 0, 0],
      ['C', 0, 4, 0],
      ['D', 0, 0, 4],
    ] as const) {
      scene = aux(scene, name, { kind: 'coords', x: String(x), y: String(y), z: String(z) });
    }
    const outcome = { answered: 0, refused: 0 };
    check(scene, ['A', 'B', 'C', 'D'], outcome, 'free');
    expect(outcome).toEqual({ answered: 0, refused: 3 });
  });
});

it('presents rectangular face-centre edge lengths by homogeneous geometric classes', () => {
  for (const params of [
    { a: '2', b: '3', c: '4' },
    { a: '1/3', b: '2', c: '5' },
    { a: '4', b: '4', c: '6' },
  ]) {
    const built = figure('box', params),
      body = withPolyhedron(built.scene, [...built.centres.values()]);
    for (const kind of ['polyhedron-kind'] as const) {
      const result = solve(kind, { ...inputFor(body, kind, body.polyhedra[0].id), method: 'synthetic' });
      expect(result.ok, result.ok ? '' : result.error).toBe(true);
      if (!result.ok) continue;
      const lengths = result.solution.steps.filter((step) => step.title.startsWith('Длины рёбер многогранника'));
      expect(lengths.length).toBeGreaterThan(1);
      for (const step of lengths) {
        expect(step.lines.length).toBeLessThanOrEqual(6);
        expect(step.title).toMatch(/— O[₀-₉]+O[₀-₉]+/);
        const positions = new Map(result.solution.steps.map((candidate, index) => [candidate.id, index]));
        for (const dependency of step.dependsOn ?? []) expect(positions.get(dependency)).toBeLessThan(positions.get(step.id)!);
      }
    }
  }
});
