import { describe, expect, it } from 'vitest';
import { LIBRARY, type LibraryTask } from '../../tasks/library';
import { enumerateAtlasProbes } from './atlasProbes';
import {
  checkAnswer,
  classifyCorners,
  deriveExpectation,
  hullMeasures,
  lineLineDistance,
  lineLineRelation,
  linePlaneAngle,
  planeNormal,
  planeSection,
  segmentPlaneParameter,
  texValue,
  type Vec,
} from './atlasOracle';

const cube: Vec[] = [0, 1].flatMap((x) => [0, 1].flatMap((y) => [0, 1].map((z): Vec => [3 * x, 3 * y, 3 * z])));

describe('atlas oracle geometry', () => {
  it('measures a hull independently of the solver', () => {
    expect(hullMeasures(cube)).toMatchObject({ faces: 6, vertices: 8 });
    expect(hullMeasures(cube).volume).toBeCloseTo(27);
    expect(hullMeasures(cube).area).toBeCloseTo(54);
    const tetra: Vec[] = [
      [0, 0, 0],
      [3, 3, 0],
      [3, 0, 3],
      [0, 3, 3],
    ];
    expect(hullMeasures(tetra).volume).toBeCloseTo(9);
  });
  it('classifies the sections of a cube by their strongest class', () => {
    const hexagon = planeSection(cube, [1.5, 3, 0], planeNormal([3, 0, 1.5], [3, 1.5, 0], [1.5, 0, 3]));
    expect(hexagon).toHaveLength(6);
    expect(classifyCorners(hexagon)).toBe('regular-hexagon');
    const rectangle = planeSection(cube, [0, 0, 0], planeNormal([0, 0, 0], [3, 0, 3], [0, 3, 0]));
    expect(classifyCorners(rectangle)).toBe('rectangle');
    const triangle = planeSection(cube, [3, 0, 0], planeNormal([3, 0, 0], [0, 3, 0], [0, 0, 3]));
    expect(classifyCorners(triangle)).toBe('equilateral-triangle');
  });
  it('computes line relations, distances and angles', () => {
    expect(lineLineRelation([0, 0, 0], [3, 0, 0], [0, 3, 3], [3, 3, 3])).toBe('parallel');
    expect(lineLineRelation([0, 0, 0], [3, 0, 0], [3, 0, 0], [3, 3, 0])).toBe('intersecting');
    expect(lineLineRelation([0, 0, 0], [3, 0, 0], [0, 3, 3], [0, 3, 0])).toBe('skew');
    expect(lineLineDistance([0, 0, 0], [3, 0, 0], [0, 3, 3], [0, 3, 0])).toBeCloseTo(3);
    expect(linePlaneAngle([0, 0, 0], [3, 3, 3], [0, 0, 1])).toBeCloseTo(35.2643896828);
    expect(segmentPlaneParameter([0, 0, 0], [0, 0, 3], [0, 0, 1], [0, 0, 1])).toBeCloseTo(1 / 3);
    expect(segmentPlaneParameter([0, 0, 0], [3, 0, 0], [0, 0, 1], [0, 0, 1])).toBeNull();
  });
});

describe('printed answer evaluation', () => {
  it.each([
    ['d = \\dfrac{3\\sqrt{2}}{2} \\approx 2,1213', 2.1213203, false],
    ['\\varphi = 45^\\circ', 45, true],
    ['\\varphi = \\operatorname{arcsin}\\left(\\dfrac{\\sqrt{3}}{3}\\right) \\approx 35^\\circ16^{\\prime}', 35.2643897, true],
    ['V = \\dfrac{9}{2}', 4.5, false],
    ['S = 18\\sqrt{3} \\approx 31,1769', 31.1769145, false],
    ['AL:LC = 1:2', 0.5, false],
    ['d = 3', 3, false],
    ['\\varphi = \\operatorname{arctg}\\left(\\dfrac{1}{3}\\right) \\approx 18^\\circ26^{\\prime}', 18.4349488, true],
  ])('reads %s', (tex, value, degrees) => {
    const parsed = texValue(tex);
    expect(parsed?.value).toBeCloseTo(value, 5);
    expect(parsed?.degrees).toBe(degrees);
  });
  it('does not guess at unsupported text', () => {
    expect(texValue('MN\\parallel BD')).toBeNull();
  });
  it('separates verified, weaker, mismatching and unparsed answers', () => {
    const value = { type: 'value', quantity: 'length', value: 3, source: 'coordinate-oracle' } as const;
    expect(checkAnswer(value, { tex: 'd = 3', text: null })).toBe('verified');
    expect(checkAnswer(value, { tex: 'd = 4', text: null })).toBe('mismatch');
    expect(checkAnswer(value, { tex: 'MN \\parallel BD', text: null })).toBe('unparsed');
    const angle = { type: 'value', quantity: 'angle-degrees', value: 45, source: 'coordinate-oracle' } as const;
    expect(checkAnswer(angle, { tex: 'd = 45', text: null })).toBe('unparsed');
    const kind = { type: 'text', anyOf: ['квадрат'], weaker: ['прямоугольник'], source: 'coordinate-oracle' } as const;
    expect(checkAnswer(kind, { tex: '', text: 'Сечение ABCD — квадрат' })).toBe('verified');
    expect(checkAnswer(kind, { tex: '', text: 'Сечение ABCD — прямоугольник' })).toBe('weaker');
    expect(checkAnswer(kind, { tex: '', text: 'Сечение ABCD — трапеция' })).toBe('mismatch');
    expect(checkAnswer({ type: 'contract-probe', note: 'n' }, { tex: 'd = 0', text: null })).toBe('not-applicable');
  });
});

describe('derived expectations', () => {
  const cubeTask = (kind: LibraryTask['kind'], slots: LibraryTask['slots']): LibraryTask => ({
    id: 'oracle-angles',
    title: 'oracle angles',
    statement: 'Angles {figure}',
    template: { id: 'cube', params: { a: '6' } },
    kind,
    slots,
  });
  it('measures the angles between lines, between planes and at an edge', () => {
    const degrees = (task: LibraryTask) => {
      const derived = deriveExpectation(task);
      return derived?.type === 'value' ? derived.value : null;
    };
    expect(degrees(cubeTask('angle-lines', { l1: ['A', 'B1'], l2: ['B', 'C1'] }))).toBeCloseTo(60, 6);
    expect(degrees(cubeTask('angle-lines', { l1: ['A', 'B'], l2: ['C1', 'D1'] }))).toBe(0);
    expect(degrees(cubeTask('angle-planes', { plane1: ['A1', 'B', 'D'], plane2: ['A', 'B', 'C'] }))).toBeCloseTo(
      (Math.acos(1 / Math.sqrt(3)) * 180) / Math.PI,
      6,
    );
    // The faces of the regular tetrahedron A1BDC1 meet at arccos(1/3); the base half-plane towards A and the face BDC1 at arccos(-1/sqrt(3)).
    expect(degrees(cubeTask('dihedral-edge', { edge: ['B', 'D'], p1: ['A1'], p2: ['C1'] }))).toBeCloseTo(
      (Math.acos(1 / 3) * 180) / Math.PI,
      6,
    );
    expect(degrees(cubeTask('dihedral-edge', { edge: ['B', 'D'], p1: ['A'], p2: ['C1'] }))).toBeCloseTo(
      (Math.acos(-1 / Math.sqrt(3)) * 180) / Math.PI,
      6,
    );
    // The dihedral angle is measured between the perpendiculars to the edge in the two faces.
    expect(degrees(cubeTask('dihedral-edge', { edge: ['A', 'B'], p1: ['D'], p2: ['A1'] }))).toBeCloseTo(90, 6);
  });

  it('agree with the task-book answer fixtures wherever both exist (the oracle is itself cross-checked)', () => {
    let compared = 0;
    const disagreements: string[] = [];
    for (const task of LIBRARY) {
      const derived = deriveExpectation(task);
      if (derived?.type !== 'value' || !task.expected) continue;
      const printed = texValue(task.expected);
      if (!printed || (derived.quantity === 'angle-degrees') !== printed.degrees) continue;
      compared += 1;
      if (checkAnswer(derived, { tex: task.expected, text: null }) !== 'verified')
        disagreements.push(`${task.id}: ${task.expected} vs ${derived.value}`);
    }
    expect(compared).toBeGreaterThan(60);
    expect(disagreements).toEqual([]);
  });

  it('reproduces the independent expectation of every numeric probe', () => {
    let compared = 0;
    for (const probe of enumerateAtlasProbes()) {
      const derived = deriveExpectation(probe.task);
      if (probe.expectation.type !== 'value' || derived?.type !== 'value') continue;
      compared += 1;
      expect(derived.value, probe.id).toBeCloseTo(probe.expectation.value, 6);
    }
    expect(compared).toBeGreaterThan(200);
  });

  it('classifies the statements of the task book as the oracle sees them', () => {
    const wrong = LIBRARY.flatMap((task) => {
      const derived = deriveExpectation(task);
      return derived?.type === 'verdict' && !derived.holds ? [task.id] : [];
    });
    // Every task-book statement to prove is true.
    expect(wrong).toEqual([]);
  });
});
