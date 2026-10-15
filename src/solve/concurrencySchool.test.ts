/**
 * The school proof of three concurrent segments (J): the three task-book entries by name, then a
 * sweep over tetrahedra — regular ones, regular triangular pyramids and a general tetrahedron —
 * through every triple of the segments that meet at the centroid (the four medians to the face
 * centres and the three segments between midpoints of opposite edges) and the three medians of
 * each face. Every answer is compared with the coordinate method's, and a refusal must name it.
 */
import { describe, expect, it } from 'vitest';
import { computeFigure, toSolvePoints } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { addPoint } from '../model/sceneObjects';
import type { Scene } from '../model/types';
import { LIBRARY } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { solve } from './solvers';
import { answerKey, NOTE_BUDGET, type Solution, type SolveInput } from './types';
import { templateScene } from '../test/scenes';

/** No step prints an internal id, and every note fits. */
function expectReadable(solution: Solution, where: string): void {
  for (const step of solution.steps) {
    const text = [step.title, ...step.lines, step.note ?? ''].join('\n');
    expect(text, where).not.toMatch(/planar-|meeting-|concurrency-|school-/);
    expect((step.note ?? '').length, where).toBeLessThanOrEqual(NOTE_BUDGET);
    expect((step.note ?? '').length, where).toBeGreaterThan(0);
  }
}

describe('the task-book entries', () => {
  const titles: Record<string, string[]> = {
    'supplement1-tetrahedron-proof-face-centre-cevians': [
      'Сечение через ребро AB и середину L ребра CD',
      'Точка пересечения AM₁ и BM₂',
      'Подобие треугольников LBA и LM₁M₂',
      'Подобные треугольники AKB и M₁KM₂',
      'Сечение через ребро AC и середину N ребра BD',
      'Точка пересечения AM₁ и CM₃',
      'Подобие треугольников NCA и NM₁M₃',
      'Подобные треугольники AK₁C и M₁K₁M₃',
      'Три отрезка проходят через точку K',
    ],
    'supplement1-tetrahedron-proof-bimedians': [
      'Стороны KMLN — средние линии граней',
      'Точка пересечения KL и MN',
      'Диагонали параллелограмма KMLN',
      'Стороны KPLQ — средние линии граней',
      'Точка пересечения KL и PQ',
      'Диагонали параллелограмма KPLQ',
      'Три отрезка проходят через точку T',
    ],
  };
  for (const id of [
    'supplement1-tetrahedron-proof-face-centre-cevians',
    'supplement1-tetrahedron-proof-bimedians',
    'supplement1-tetrahedron-proof-cevian-bimedians',
  ]) {
    it(id, () => {
      const task = LIBRARY.find((entry) => entry.id === id)!;
      const { input } = libraryInput(task);
      const school = solve(task.kind, { ...input, method: 'synthetic' });
      const exact = solve(task.kind, { ...input, method: 'coordinate' });
      expect(school.ok, school.ok ? '' : school.error).toBe(true);
      if (!school.ok || !exact.ok) return;
      expect(answerKey(school.solution)).toBe(answerKey(exact.solution));
      expect(school.solution.answerTex).toBe(task.expected);
      if (titles[id]) expect(school.solution.steps.map((step) => step.title)).toEqual(titles[id]);
      expectReadable(school.solution, id);
      // The coordinates never enter the argument.
      expect(school.solution.steps.flatMap((step) => step.lines).join(' ')).not.toMatch(/\\vec|\\overrightarrow|t_\d/);
    });
  }
});

interface Figure {
  name: string;
  template: string;
  params: Record<string, string>;
}

const FIGURES: Figure[] = [
  { name: 'regular tetrahedron a=6', template: 'tetrahedron', params: { a: '6' } },
  { name: 'regular tetrahedron a=2√3', template: 'tetrahedron', params: { a: '2*sqrt(3)' } },
  { name: 'triangular pyramid a=6, h=4', template: 'pyramid', params: { n: '3', a: '6', h: '4' } },
  { name: 'triangular pyramid a=2, h=5', template: 'pyramid', params: { n: '3', a: '2', h: '5' } },
  { name: 'general tetrahedron', template: 'general-tetrahedron', params: { a: '4', b: '3', angle: '60', h: '4', foot: 'centroid' } },
];

/**
 * The figure with the midpoint of every edge and, when asked, the centre of every face, named
 * after their places. The medians of a face meet in its centre, which is then a point of the
 * task; that case has its own test below.
 */
function figure({ template, params }: Figure, centres: boolean): { scene: Scene; names: string[] } {
  let scene = templateScene(template, params);
  const vertices = scene.points.filter((point) => point.role === 'vertex');
  expect(vertices.length).toBe(4);
  const names = vertices.map((point) => point.name);
  for (let i = 0; i < 4; i += 1) {
    for (let j = i + 1; j < 4; j += 1) {
      scene = addPoint(scene, { name: `E${i}${j}`, role: 'aux', def: { kind: 'midpoint', a: vertices[i].id, b: vertices[j].id } }).scene;
    }
    const face = vertices.filter((_, k) => k !== i).map((point) => point.id);
    if (centres)
      scene = addPoint(scene, {
        name: `F${i}`,
        role: 'aux',
        def: { kind: 'face-center', refs: face, definition: 'triangle-medians' },
      }).scene;
  }
  return { scene, names };
}

type Segment = [string, string];
const mid = (i: number, j: number): string => `E${Math.min(i, j)}${Math.max(i, j)}`;

/** The seven segments through the centroid: a vertex to the centre of the opposite face, and the midpoints of opposite edges. */
function throughCentroid(names: string[]): Segment[] {
  return [...names.map((name, i): Segment => [name, `F${i}`]), [mid(0, 1), mid(2, 3)], [mid(0, 2), mid(1, 3)], [mid(0, 3), mid(1, 2)]];
}

/** The three medians of every face, from each vertex to the midpoint of the opposite side. */
function faceMedians(names: string[]): Segment[][] {
  return [0, 1, 2, 3].map((skip) => {
    const face = [0, 1, 2, 3].filter((k) => k !== skip);
    return face.map((k): Segment => {
      const [p, q] = face.filter((other) => other !== k);
      return [names[k], mid(p, q)];
    });
  });
}

function triples<T>(items: readonly T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += 1)
    for (let j = i + 1; j < items.length; j += 1) for (let k = j + 1; k < items.length; k += 1) out.push([items[i], items[j], items[k]]);
  return out;
}

function inputOf(scene: Scene, segments: Segment[]): SolveInput {
  const geometry = computeFigure(scene, resolveScene(scene));
  const points = toSolvePoints(geometry);
  const named = (name: string) => points.find((point) => point.name === name)!;
  const slots = Object.fromEntries(segments.map((segment, i) => [`s${i + 1}`, segment.map(named)]));
  return { scene, allPoints: points, faces: geometry.faces.map((face) => face.positions), slots };
}

describe('a sweep over tetrahedra: every triple of segments through the centroid, and the medians of each face', () => {
  const answered = new Map<string, number>();
  const asked = new Map<string, number>();
  for (const shape of FIGURES) {
    const withCentres = figure(shape, true),
      bare = figure(shape, false);
    const cases = [
      ...triples(throughCentroid(withCentres.names)).map((segments) => ({ scene: withCentres.scene, segments })),
      ...faceMedians(bare.names).map((segments) => ({ scene: bare.scene, segments })),
    ];
    // One reversed segment in every other case: the ratio is then counted from the other end.
    const oriented = cases.map(({ scene, segments }, index) => ({
      scene,
      segments: index % 2 === 1 ? [segments[0], [segments[1][1], segments[1][0]] as Segment, segments[2]] : segments,
    }));
    for (const { scene, segments } of oriented) {
      const where = `${shape.name}: ${segments.map((segment) => segment.join('')).join(', ')}`;
      it(where, () => {
        const input = inputOf(scene, segments);
        const exact = solve('prove-segments-concurrent', { ...input, method: 'coordinate' });
        expect(exact.ok, exact.ok ? '' : exact.error).toBe(true);
        if (!exact.ok) return;
        asked.set(shape.name, (asked.get(shape.name) ?? 0) + 1);
        const school = solve('prove-segments-concurrent', { ...input, method: 'synthetic' });
        if (!school.ok) {
          expect(school.error, where).toMatch(/координатно-векторный/);
          return;
        }
        answered.set(shape.name, (answered.get(shape.name) ?? 0) + 1);
        expect(answerKey(school.solution), where).toBe(answerKey(exact.solution));
        expectReadable(school.solution, where);
      });
    }
  }

  it('answers every case on a figure the geometric method knows, and none on a general tetrahedron', () => {
    for (const shape of FIGURES) {
      const expected = shape.template === 'general-tetrahedron' ? 0 : asked.get(shape.name);
      expect(answered.get(shape.name) ?? 0, shape.name).toBe(expected);
    }
  });
});

describe('a point of the task at the meeting', () => {
  const regular = FIGURES[0];

  it('is the meeting by its definition when the task builds it as the crossing of two of the segments', () => {
    let { scene } = figure(regular, true);
    const id = (name: string) => scene.points.find((point) => point.name === name)!.id;
    scene = addPoint(scene, {
      name: 'G',
      role: 'aux',
      def: { kind: 'cross-lines', a: id('A'), b: id('F0'), c: id('B'), d: id('F1') },
    }).scene;
    const input = inputOf(scene, [
      ['C', 'F2'],
      ['A', 'F0'],
      ['B', 'F1'],
    ]);
    const school = solve('prove-segments-concurrent', { ...input, method: 'synthetic' });
    const exact = solve('prove-segments-concurrent', { ...input, method: 'coordinate' });
    expect(school.ok, school.ok ? '' : school.error).toBe(true);
    if (!school.ok || !exact.ok) return;
    expect(answerKey(school.solution)).toBe(answerKey(exact.solution));
    expect(school.solution.answerText).toContain('в точке G');
    const named = school.solution.steps.find((step) => step.lines[0]?.startsWith('G='));
    expect(named?.note).toContain('по условию');
    expect(named?.defines).toBeUndefined();
    expectReadable(school.solution, 'G');
  });

  it('is refused when the task defines it otherwise: the centre of a face is not shown to be the meeting of its medians', () => {
    const { scene, names } = figure(regular, true);
    const school = solve('prove-segments-concurrent', { ...inputOf(scene, faceMedians(names)[0]), method: 'synthetic' });
    expect(school.ok).toBe(false);
    if (!school.ok) expect(school.error).toMatch(/задачи, заданная не как пересечение двух из них.*координатно-векторный/);
  });
});
