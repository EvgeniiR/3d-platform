import { describe, expect, it } from 'vitest';
import { radToPlain } from '../math/format';
import { addPoint } from '../model/sceneObjects';
import { resolveScene } from '../model/resolveScene';
import type { PointDef, Scene } from '../model/types';
import { solve } from './solvers';
import type { SolveInput } from './types';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { templateScene } from '../test/scenes';

/** Sections of round bodies whose plane the construction determines are argued by the school
 * formula; the sweeps below compare every such solution with the coordinate derivation of the
 * same section, which is what a point redefined by raw coordinates falls back to. */

const COORDINATE_TITLES = ['Система координат для круглого тела', 'Вектор оси', 'Координаты точки', 'Точка '];

function withPoints(scene: Scene, defs: readonly PointDef[], names = ['M', 'N', 'K']): Scene {
  defs.forEach((def, index) => {
    scene = addPoint(scene, { name: names[index], role: 'aux', def }).scene;
  });
  return scene;
}

function input(scene: Scene, plane: readonly string[]): SolveInput {
  expect(resolveScene(scene).errors).toEqual([]);
  return assembleSolveInput({ scene, taskKind: 'section', slots: { plane: [...plane], target: ['body-1'] } });
}
function run(data: SolveInput) {
  const result = solve('section', data);
  if (!result.ok) throw new Error(result.error);
  return result.solution;
}

/** The same points, the first one given by its coordinates: no level, latitude or axis is certified. */
function asCoordinates(scene: Scene, id: string): Scene {
  const point = resolveScene(scene).byId.get(id)!.position!;
  const def: PointDef = { kind: 'coords', x: radToPlain(point.x), y: radToPlain(point.y), z: radToPlain(point.z) };
  return { ...scene, points: scene.points.map((candidate) => (candidate.id === id ? { ...candidate, def } : candidate)) };
}

/** The decimal after ≈ in an answer such as `S = 4\\pi \\approx 12,5664`. */
const approximation = (answerTex: string) => Number(/approx ([\d,]+)/.exec(answerTex)![1].replace(',', '.'));
const ids = (steps: { id: string }[]) => steps.map((step) => step.id);
const noCoordinates = (steps: { title: string }[]) =>
  expect(steps.filter((step) => COORDINATE_TITLES.some((title) => step.title.startsWith(title)))).toEqual([]);

const ANGLES: readonly (readonly [number, number, number])[] = [
  [0, 90, 180],
  [15, 135, 255],
  [45, 165, 300],
];

describe('cone sections parallel to the base', () => {
  it('uses both authored base directions and the fraction on a generator, or keeps the coordinate fallback', () => {
    const directions = [0, 180, 90, 270].map((angle): PointDef => ({
      kind: 'rim-angle',
      bodyId: 'body-1',
      cap: 'base',
      angle: String(angle),
    }));
    for (const t of ['2/5', '1/2', '3/4']) {
      const scene = withPoints(
        templateScene('cone', { r: '7', h: '10' }),
        [...directions, { kind: 'side-angle', bodyId: 'body-1', angle: '45', t }],
        ['A', 'B', 'C', 'D', 'M'],
      );
      for (const refs of [
        ['M', 'A', 'B', 'C', 'D'],
        ['M', 'D', 'C', 'B', 'A'],
      ]) {
        const parallelInput = (scene: Scene) =>
          assembleSolveInput({ scene, taskKind: 'section', slots: { plane: { form: 'parallel-lines', refs }, target: ['body-1'] } });
        const solution = run(parallelInput(scene));
        expect(ids(solution.steps)).toEqual(['body-section-parallel', 'body-section-circle', 'body-section-area']);
        const [plane, radius, area] = solution.steps;
        expect(plane.lines[1]).toBe('\\beta\\parallel\\alpha');
        expect(plane.cues.filter((cue) => cue.kind === 'segment').map((cue) => cue.label)).toEqual([refs[1] + refs[2], refs[3] + refs[4]]);
        expect(plane.cues.some((cue) => cue.kind === 'point' && cue.label === 'M')).toBe(true);
        expect(radius.cues.filter((cue) => cue.kind === 'point').map((cue) => cue.label)).toEqual(['O₁', 'M', 'X', 'O', 'S']);
        expect(area.lines[0]).toMatch(/^S_\{\\beta\}/u);
        const [numerator, denominator] = t.split('/').map(Number);
        expect(approximation(solution.answerTex)).toBeCloseTo(Math.PI * 49 * (1 - numerator / denominator) ** 2, 3);
        for (const unproved of ['M', 'A']) {
          const fallback = run(parallelInput(asCoordinates(scene, unproved)));
          expect(fallback.steps.some((step) => step.title.startsWith('Система координат'))).toBe(true);
          expect(solution.answerTex).toBe(fallback.answerTex);
        }
      }
    }
  });

  it.each([
    ['3', '4'],
    ['4', '6'],
    ['3', '6'],
  ])('r=%s, h=%s: the section is the image of the base under dilation', (r, h) => {
    for (const t of ['1/4', '1/3', '1/2', '2/3'])
      for (const angles of ANGLES) {
        const scene = withPoints(
          templateScene('cone', { r, h }),
          angles.map((angle) => ({ kind: 'side-angle', bodyId: 'body-1', angle: String(angle), t })),
        );
        const solution = run(input(scene, ['M', 'N', 'K']));
        expect(ids(solution.steps)).toEqual(['body-section-parallel', 'body-section-circle', 'body-section-area']);
        const [plane, radius, area] = solution.steps;
        expect(plane.lines[0]).toMatch(/^k=/u);
        expect(plane.lines[1]).toBe('(MNK)\\parallel\\alpha');
        expect(plane.note).toContain(t === '1/2' ? 'концы образующих в их середины' : 'на доле k высоты от вершины');
        expect(radius.definedPoints).toEqual(['X', 'O₁']);
        expect(radius.view?.along).toBe('на плоскость SOM');
        expect(radius.lines[0]).toContain('R=kr');
        expect(area.lines[0]).toMatch(/^S_\{\(MNK\)\} = \\pi R\^2 = \\pi\\cdot/u);
        noCoordinates(solution.steps);
        // The independent check: the coordinate derivation of the same plane gives the same answer.
        const fallback = run(input(asCoordinates(scene, 'M'), ['M', 'N', 'K']));
        expect(fallback.steps.some((step) => step.id === 'coords' || step.title.startsWith('Система координат'))).toBe(true);
        expect(solution.answerTex).toBe(fallback.answerTex);
        const [n, d] = t.split('/').map(Number);
        expect(approximation(solution.answerTex)).toBeCloseTo(Math.PI * Number(r) ** 2 * ((d - n) / d) ** 2, 3);
      }
  });

  it('needs no height: the share and the radius suffice', () => {
    const scene = withPoints(
      templateScene('cone', { r: '4', h: '√3' }),
      [0, 90, 180].map((angle) => ({ kind: 'side-angle', bodyId: 'body-1', angle: String(angle), t: '1/2' })),
    );
    expect(run(input(scene, ['M', 'N', 'K'])).answerTex).toBe('S = 4\\pi \\approx 12,5664');
  });

  it('a share of 0 is the base itself, on on-body points as on side-angle ones', () => {
    for (const defs of [
      [0, 90, 180].map((angle) => ({ kind: 'side-angle', bodyId: 'body-1', angle: String(angle), t: '0' }) as PointDef),
      [0, 1, 2].map(
        (u) => ({ kind: 'on-body', bodyId: 'body-1', surface: 'side', chart: 'positive', u: String(u), v: '0', t: '0' }) as PointDef,
      ),
    ]) {
      const solution = run(input(withPoints(templateScene('cone', { r: '3', h: '4' }), defs), ['M', 'N', 'K']));
      expect(ids(solution.steps)).toEqual(['body-section-circle', 'body-section-area']);
      expect(solution.steps[0].lines[0]).toContain('(MNK)=\\alpha');
      expect(solution.answerTex).toBe('S = 9\\pi \\approx 28,2743');
    }
  });

  it('mixed shares are no level: the oblique plane keeps the honest refusal', () => {
    const scene = withPoints(templateScene('cone', { r: '4', h: '6' }), [
      { kind: 'side-angle', bodyId: 'body-1', angle: '0', t: '1/2' },
      { kind: 'side-angle', bodyId: 'body-1', angle: '90', t: '1/3' },
      { kind: 'side-angle', bodyId: 'body-1', angle: '180', t: '1/2' },
    ]);
    expect(solve('section', input(scene, ['M', 'N', 'K'])).ok).toBe(false);
  });
});

describe('sphere sections', () => {
  it.each(['3', '4'])('r=%s: three points of one latitude lie in a plane parallel to the equator', (r) => {
    for (const latitude of ['0', '30', '-30', '45', '60'])
      for (const longitudes of ANGLES) {
        const scene = withPoints(
          templateScene('sphere', { r }),
          longitudes.map((longitude) => ({ kind: 'sphere-angle', bodyId: 'body-1', latitude, longitude: String(longitude) })),
        );
        const solution = run(input(scene, ['M', 'N', 'K']));
        expect(ids(solution.steps)).toEqual(
          latitude === '0'
            ? ['body-section-level', 'body-section-centre', 'body-section-area']
            : ['body-section-level', 'body-section-circle', 'body-section-area'],
        );
        noCoordinates(solution.steps);
        const planes = solution.steps[0].cues.filter((cue) => cue.kind === 'plane');
        expect(planes.map((cue) => cue.label)).toEqual(latitude === '0' ? ['α'] : ['α', '(MNK)']);
        if (latitude !== '0') {
          expect(solution.steps[1].note).toContain('теореме Пифагора');
          expect(solution.steps[1].note).toContain('Опустим из O перпендикуляр');
          expect(solution.steps[1].note).toContain('Проведём окружность с центром O₁ через M');
          const angle = Math.abs(Number(latitude));
          expect(solution.steps[1].lines).toHaveLength(3);
          expect(solution.steps[1].lines[0]).toBe(`r=OM,\\qquad R=O_{1}M,\\qquad \\angle OMO_{1}=${angle}^\\circ`);
          expect(solution.steps[1].lines[1]).toBe(`R=r\\cos ${angle}^\\circ`);
          expect(solution.steps[2].lines[0]).toMatch(/^S_\{\(MNK\)\} = \\pi R\^2 = \\pi\\cdot/u);
        }
        const fallback = run(input(asCoordinates(scene, 'M'), ['M', 'N', 'K']));
        expect(fallback.steps.some((step) => step.title.startsWith('Система координат'))).toBe(true);
        expect(solution.answerTex).toBe(fallback.answerTex);
        expect(approximation(solution.answerTex)).toBeCloseTo(
          Math.PI * Number(r) ** 2 * Math.cos((Number(latitude) * Math.PI) / 180) ** 2,
          3,
        );
      }
  });

  it('a plane through the centre is a great circle whatever the other two points are', () => {
    const pairs: [PointDef, PointDef][] = [
      [
        { kind: 'sphere-angle', bodyId: 'body-1', latitude: '0', longitude: '0' },
        { kind: 'sphere-angle', bodyId: 'body-1', latitude: '0', longitude: '90' },
      ],
      [
        { kind: 'sphere-angle', bodyId: 'body-1', latitude: '45', longitude: '0' },
        { kind: 'sphere-angle', bodyId: 'body-1', latitude: '-30', longitude: '135' },
      ],
      [
        { kind: 'sphere-angle', bodyId: 'body-1', latitude: '60', longitude: '30' },
        { kind: 'sphere-angle', bodyId: 'body-1', latitude: '15', longitude: '210' },
      ],
    ];
    for (const r of ['3', '5'])
      for (const pair of pairs) {
        const scene = withPoints(templateScene('sphere', { r }), pair);
        const solution = run(input(scene, ['O', 'M', 'N']));
        expect(ids(solution.steps)).toEqual(['body-section-centre', 'body-section-area']);
        expect(solution.answerTex).toContain(`${Number(r) ** 2}\\pi`);
        expect(solution.steps[0].lines).toEqual([`O\\in(OMN),\\qquad R=r=${r}`]);
        const construction = solution.steps[0];
        expect(construction.cues.some((cue) => cue.kind === 'circle')).toBe(true);
        expect(construction.cues.flatMap((cue) => (cue.kind === 'segment' ? [cue.label] : []))).toEqual(['OM', 'ON']);
      }
  });

  it('mixed latitudes keep the coordinate derivation and its answer', () => {
    const scene = withPoints(templateScene('sphere', { r: '4' }), [
      { kind: 'sphere-angle', bodyId: 'body-1', latitude: '30', longitude: '0' },
      { kind: 'sphere-angle', bodyId: 'body-1', latitude: '30', longitude: '90' },
      { kind: 'sphere-angle', bodyId: 'body-1', latitude: '45', longitude: '180' },
    ]);
    const solution = run(input(scene, ['M', 'N', 'K']));
    expect(solution.steps.some((step) => step.title.startsWith('Система координат'))).toBe(true);
    expect(solution.steps.some((step) => step.id === 'body-section-level')).toBe(false);
  });

  it('the poles are one point: no latitude argument', () => {
    const scene = withPoints(templateScene('sphere', { r: '4' }), [
      { kind: 'sphere-angle', bodyId: 'body-1', latitude: '90', longitude: '0' },
      { kind: 'sphere-angle', bodyId: 'body-1', latitude: '90', longitude: '90' },
      { kind: 'sphere-angle', bodyId: 'body-1', latitude: '0', longitude: '90' },
    ]);
    expect(solve('section', input(scene, ['M', 'N', 'K'])).ok).toBe(false);
  });
});

describe('axial sections', () => {
  it.each([
    ['3', '4'],
    ['4', '6'],
  ])('r=%s, h=%s: the plane contains the two ends of the axis', (r, h) => {
    for (const angle of [0, 90, 135]) {
      const rim: PointDef = { kind: 'rim-angle', bodyId: 'body-1', cap: 'base', angle: String(angle) };
      const cone = withPoints(templateScene('cone', { r, h }), [rim]);
      const coneSolution = run(input(cone, ['O', 'S', 'M']));
      expect(ids(coneSolution.steps)).toEqual(['body-section-axis', 'body-section-area']);
      noCoordinates(coneSolution.steps);
      expect(coneSolution.answerTex).toBe(`S = ${Number(r) * Number(h)}`);
      const [triangle, area] = coneSolution.steps;
      expect(triangle.definedPoints).toEqual(['P₁']);
      expect(triangle.cues.some((cue) => cue.kind === 'segment' && cue.label === 'SP₁')).toBe(true);
      expect(area.cues.some((cue) => cue.kind === 'segment' && cue.label === 'MP₁')).toBe(true);
      expect(area.cues.some((cue) => cue.kind === 'segment' && cue.label === 'OS')).toBe(true);
      for (const cap of ['base', 'top'] as const) {
        const cylinder = withPoints(templateScene('cylinder', { r, h }), [{ ...rim, cap }]);
        const cylinderSolution = run(input(cylinder, ['O', 'O1', 'M']));
        expect(ids(cylinderSolution.steps)).toEqual(['body-section-axis', 'body-section-area']);
        noCoordinates(cylinderSolution.steps);
        expect(cylinderSolution.answerTex).toBe(`S = ${2 * Number(r) * Number(h)}`);
        const construction = cylinderSolution.steps[0];
        expect(construction.definedPoints).toHaveLength(3);
        expect(construction.cues.filter((cue) => cue.kind === 'segment')).toHaveLength(5);
        expect(construction.cues.some((cue) => cue.kind === 'segment' && cue.label === 'OO₁')).toBe(true);
        expect(construction.cues.some((cue) => cue.kind === 'angle')).toBe(true);
      }
    }
  });

  it('uses a diameter in either base and a parallel generator without deriving their coordinates', () => {
    for (const cap of ['base', 'top'] as const) {
      const scene = withPoints(
        templateScene('cylinder', { r: '3', h: '10' }),
        [
          { kind: 'rim-angle', bodyId: 'body-1', cap, angle: '15' },
          { kind: 'rim-angle', bodyId: 'body-1', cap, angle: '195' },
          { kind: 'side-angle', bodyId: 'body-1', angle: '75', t: '1/5' },
          { kind: 'side-angle', bodyId: 'body-1', angle: '75', t: '3/5' },
        ],
        ['U', 'V', 'J', 'K'],
      );
      const axial = (current: Scene) =>
        assembleSolveInput({
          scene: current,
          taskKind: 'section',
          slots: { plane: { form: 'parallel-line', refs: ['U', 'V', 'J', 'K'] }, target: ['body-1'] },
        });
      const solution = run(axial(scene));
      expect(ids(solution.steps)).toEqual(['body-section-diameter-axis', 'body-section-axis', 'body-section-area']);
      expect(solution.steps[0].cues.some((cue) => cue.kind === 'segment' && cue.label === 'OO₁')).toBe(true);
      expect(solution.answerTex).toBe('S = 60');
      expect(run(axial(asCoordinates(scene, 'K'))).answerTex).toBe(solution.answerTex);
    }
  });

  it('one end of the axis is not enough: the plane of a rim point and a generator keeps its refusal', () => {
    const scene = withPoints(templateScene('cone', { r: '3', h: '4' }), [
      { kind: 'rim-angle', bodyId: 'body-1', cap: 'base', angle: '0' },
      { kind: 'rim-angle', bodyId: 'body-1', cap: 'base', angle: '90' },
    ]);
    expect(solve('section', input(scene, ['S', 'M', 'N'])).ok).toBe(false);
  });
});


describe('sphere sections through an interior point of a radius', () => {
  it('uses the named foot on the equatorial radius and writes its distance once', () => {
    const meridian = (current: Scene) =>
      assembleSolveInput({
        scene: current,
        taskKind: 'section',
        slots: { plane: { form: 'parallel-plane', refs: ['M', 'O', 'Q', 'T'] }, target: ['body-1'] },
      });
    for (const division of [
      { kind: 'ratio', a: 'O', b: 'P', m: '2', n: '3' },
      { kind: 'ratio', a: 'P', b: 'O', m: '3', n: '2' },
    ] as const) {
      const scene = withPoints(
        templateScene('sphere', { radiusMode: 'diameter', diameter: '20' }),
        [
          { kind: 'sphere-angle', bodyId: 'body-1', latitude: '0', longitude: '30' },
          { kind: 'sphere-angle', bodyId: 'body-1', latitude: '0', longitude: '120' },
          { kind: 'sphere-angle', bodyId: 'body-1', latitude: '-90', longitude: '0' },
          division,
        ],
        ['P', 'Q', 'T', 'M'],
      );
      const solution = run(meridian(scene));
      expect(ids(solution.steps)).toEqual(['solid-r-diameter', 'body-section-distance', 'body-section-circle', 'body-section-area']);
      expect(solution.steps[1].lines.at(-1)).toBe('d=OM=r\\cdot\\dfrac{2}{2+3}=4');
      expect(solution.steps[2].cues.some((cue) => cue.kind === 'point' && cue.label === 'M')).toBe(true);
      expect(solution.steps[2].definedPoints ?? []).not.toContain('M');
      expect(solution.answerTex).toContain('S = 84\\pi');
      expect(solution.question).toContain('α, проходящей через M параллельно плоскости (OQT)');
      const view = solution.steps[3].view;
      expect(view?.trueShape && view.plane.short).toBe('α');
      const fallback = run(meridian(asCoordinates(scene, 'M')));
      expect(ids(fallback.steps)).toContain('cutting-plane');
      expect(fallback.answerTex).toBe(solution.answerTex);
    }
  });
});
