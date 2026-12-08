import { describe, expect, it } from 'vitest';
import katex from 'katex';
import { setAppLocale } from '../i18n/locale';
import { RAD_ZERO, RAD_ONE, radFromInt, radNeg } from '../math/rad';
import { parseExact } from '../math/parse';
import { vAdd, vEq, vScale } from '../math/vec3';
import { polygonAreaVector } from '../geometry/section';
import { LIBRARY, type LibraryTask } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { solve } from './solvers';
import { solveSection } from './coordinateSections';
import { CoordinateOperations, replayCoordinateOperations } from './coordinateOperations';
import { polygonStructure } from './polygonStructure';
import type { Pt } from './types';

const point = (id: string, x: number, y: number, z = 0): Pt => ({
  id,
  name: id,
  position: { x: radFromInt(x), y: radFromInt(y), z: radFromInt(z) },
});
const issues = [
  'school-prism6-short-diagonal-section',
  'school-pyramid6-parallel-section',
  'school-tetrahedron-midpoint-square-section',
  'school-octahedron-equatorial-section',
  'school-cube-corner-volume-ratio',
  'school-prism12-volume',
  'supplement1-cube-kind-klm',
  'supplement1-cube-kind-klc1',
  'supplement1-prism-construct-section-pentagon',
];
function result(id: string) {
  const task = LIBRARY.find((task) => task.id === id)!;
  const input = libraryInput(task).input;
  const outcome = solve(task.kind, { ...input, method: 'coordinate' });
  if (!outcome.ok) throw new Error(outcome.error);
  return { solution: outcome.solution, input, task };
}

describe('structural coordinate measures', () => {
  it.each(issues)('retains exact checked provenance and readable formulas for %s', (id) => {
    const { solution, input } = result(id);
    expect(solution.steps.every((step) => step.cues.length && step.note)).toBe(true);
    if (solution.coordinateOperations)
      expect(
        replayCoordinateOperations(
          solution.coordinateOperations,
          solution.steps.map((step) => step.id),
          input,
        ),
      ).toBe(true);
    for (const step of solution.steps)
      for (const line of step.lines) expect(() => katex.renderToString(line, { throwOnError: true })).not.toThrow();
    for (const step of solution.steps)
      expect(step.lines.reduce((n, line) => n + 1 + (line.match(/\\\\/g)?.length ?? 0), 0)).toBeLessThanOrEqual(9);
  });

  it.each(issues.slice(0, 4).concat('school-prism12-volume'))('uses a single structural cross for %s', (id) => {
    const { solution } = result(id);
    const evidence = solution.coordinateOperations!;
    expect(evidence.areaStructures).toHaveLength(1);
    const witness = evidence.areaStructures![0];
    const operations = evidence.uses.filter((use) => use.step === witness.step);
    expect(operations).toHaveLength(1);
    const source = new Map(evidence.points.map((p) => [p.id, p.position]));
    expect(vEq(witness.sum, polygonAreaVector(witness.contour.map((id) => source.get(id)!)))).toBe(true);
  });

  it.each([
    ['4', '1/3', '2/3', '4'],
    ['6', '2/3', '1/3', '24\\sqrt{3}'],
  ])('closes the level contour on a %s-sided pyramid with either orientation of its given shares', (n, share, reverse, area) => {
    const task: LibraryTask = {
      id: 'authored-level-cut',
      title: 'Section at a common share',
      statement: 'Find the area of the section through X, Y and K.',
      kind: 'section',
      template: { id: 'pyramid', params: { n, a: '6', h: '11/3' } },
      extras: [
        { name: 'X', def: { kind: 'on-line', a: 'S', b: 'A', t: share } },
        { name: 'Y', def: { kind: 'on-line', a: 'B', b: 'S', t: reverse } },
        { name: 'K', def: { kind: 'on-line', a: 'S', b: 'C', t: share } },
      ],
      slots: { plane: ['K', 'X', 'Y'] },
    };
    const { input } = libraryInput(task);
    const outcome = solveSection(input);
    if (!outcome.ok) throw Error(outcome.error);
    const { solution } = outcome;
    const shareStep = solution.steps.find(({ id }) => id === 'section-common-share');
    if (!shareStep) throw Error('Expected a checked level contour');
    const contour = shareStep.lines.at(-1)!.split('\\to ');
    expect(contour).toHaveLength(Number(n) + 1);
    expect(contour[0]).toBe(contour.at(-1));
    expect(new Set(contour.slice(0, -1)).size).toBe(Number(n));
    expect(shareStep.lines[0]).toContain('\\overrightarrow{ST}=t\\,\\overrightarrow{SU}');
    expect(shareStep.note).toContain('точку пересечения ребра SU');
    expect(solution.steps.flatMap(({ lines }) => lines).join(' ')).not.toContain("XX'");
    expect(solution.answerTex).toContain(`S = ${area}`);
    expect(
      replayCoordinateOperations(
        solution.coordinateOperations!,
        solution.steps.map(({ id }) => id),
        input,
      ),
    ).toBe(true);
  });

  it.each([
    ['supplement1-cube-kind-klm', 3, 1],
    ['supplement1-cube-kind-klc1', 2, 1],
    ['supplement1-prism-construct-section-pentagon', 2, 2],
  ] as const)('%s solves each distinct endpoint equation once while retaining every unknown corner', (id, corners, equations) => {
    const { solution } = result(id);
    const intersections = solution.steps.filter((step) => step.id.startsWith('section-edge'));
    expect(intersections).toHaveLength(corners);
    expect(intersections.flatMap((step) => step.lines).filter((line) => /t_.*=0$/.test(line))).toHaveLength(equations);
  });

  it('cancels the common determinant and computes the ordered complementary ratio without heights or norms', () => {
    const { solution, input, task } = result('school-cube-corner-volume-ratio');
    expect(solution.answerTex).toContain('\\dfrac{1}{7}');
    expect(solution.steps.some((step) => /height|base-area|pyramid/.test(step.id))).toBe(false);
    expect(solution.coordinateOperations!.volumePartitions).toHaveLength(1);
    const reverse = solve(task.kind, {
      ...input,
      method: 'coordinate',
      targetSlots: {
        numerator: input.targetSlots!.denominator,
        denominator: input.targetSlots!.numerator,
      },
    });
    if (!reverse.ok) throw new Error(reverse.error);
    expect(reverse.solution.answerTex).toMatch(/=7$/);
    expect(
      replayCoordinateOperations(
        reverse.solution.coordinateOperations!,
        reverse.solution.steps.map((s) => s.id),
      ),
    ).toBe(true);
  });

  it('rejects changed contour vertices, sums, and partition shares', () => {
    const { solution } = result('school-pyramid6-parallel-section');
    const evidence = structuredClone(solution.coordinateOperations!);
    const ids = solution.steps.map((s) => s.id);
    (evidence.areaStructures![0].contour as string[]).pop();
    expect(replayCoordinateOperations(evidence, ids)).toBe(false);
    const { solution: volume } = result('school-cube-corner-volume-ratio');
    const bad = structuredClone(volume.coordinateOperations!);
    (bad.volumePartitions![0].partition.shares as unknown[])[0] = radFromInt(1);
    expect(
      replayCoordinateOperations(
        bad,
        volume.steps.map((s) => s.id),
      ),
    ).toBe(false);
  });

  it('checks affine parallelograms across positive scales, translations, cyclic origins and reversed contours', () => {
    const corners = [point('A', 0, 0), point('B', 2, 1, 1), point('C', 3, 4, 2), point('D', 1, 3, 1)];
    for (const scale of [1, 2, 5])
      for (const shift of [point('s', 0, 0).position, point('s', -4, 7, 2).position]) {
        const points = corners.map((p) => ({ ...p, position: vAdd(vScale(p.position, radFromInt(scale)), shift) }));
        for (let start = 0; start < 4; start++)
          for (const reverse of [false, true]) {
            const cycle = points.map((_, i) => points[(start + (reverse ? -i : i) + 4) % 4]);
            const operations = new CoordinateOperations({ allPoints: points });
            const identity = operations.areaStructure(cycle, 'area');
            expect(identity?.structure.kind).toBe('parallelogram');
            expect(vEq(identity!.structure.sum, polygonAreaVector(cycle.map((p) => p.position)))).toBe(true);
            expect(replayCoordinateOperations(operations.evidence(), ['area'])).toBe(true);
          }
      }
    const bent = corners.map((p, i) => (i === 2 ? point(p.id, 3, 4, 3) : p));
    expect(polygonStructure(bent.map((p) => p.position))).toBeNull();
    expect(polygonStructure([corners[0], corners[2], corners[1], corners[3]].map((p) => p.position))).toBeNull();
  });

  it('rejects a regularly wound crossed contour despite equal central triangles and the same vector sum', () => {
    const h = parseExact('sqrt(2)/2');
    const ring = [
      [RAD_ONE, RAD_ZERO],
      [h, h],
      [RAD_ZERO, RAD_ONE],
      [radNeg(h), h],
      [radNeg(RAD_ONE), RAD_ZERO],
      [radNeg(h), radNeg(h)],
      [RAD_ZERO, radNeg(RAD_ONE)],
      [h, radNeg(h)],
    ].map(([x, y], i): Pt => ({ id: `P${i}`, name: `P${i}`, position: { x, y, z: RAD_ZERO } }));
    const star = ring.map((_, i) => ring[(i * 3) % ring.length]);
    expect(vEq(polygonAreaVector(ring.map((p) => p.position)), polygonAreaVector(star.map((p) => p.position)))).toBe(true);
    const context = new CoordinateOperations({ allPoints: ring });
    expect(context.areaStructure(ring, 'area')).not.toBeNull();
    expect(polygonStructure(star.map((p) => p.position))).toBeNull();
    expect(context.areaStructure(star, 'crossed')).toBeNull();
    const evidence = context.evidence();
    const forged = {
      ...evidence,
      areaStructures: evidence.areaStructures!.map((witness, i) => (i === 0 ? { ...witness, contour: star.map((p) => p.id) } : witness)),
    };
    expect(replayCoordinateOperations(forged, ['area'])).toBe(false);
  });

  it('keeps structural area vectors and their norms readable on a large pyramid surface', () => {
    const { input } = result('school-pyramid12-axial-section');
    const outcome = solve('solid-surface-area', { ...input, method: 'coordinate' });
    if (!outcome.ok) throw new Error(outcome.error);
    const steps = outcome.solution.steps.filter((step) => step.id.startsWith('polyhedron-face-areas'));
    expect(steps.some((step) => step.id.endsWith('-value'))).toBe(true);
    for (const step of steps) expect(step.lines.reduce((n, line) => n + 1 + (line.match(/\\\\/g)?.length ?? 0), 0)).toBeLessThanOrEqual(9);
    expect(
      replayCoordinateOperations(
        outcome.solution.coordinateOperations!,
        outcome.solution.steps.map((step) => step.id),
      ),
    ).toBe(true);
  });

  it('localizes the structural explanations without changing formulas', () => {
    setAppLocale('en');
    try {
      for (const id of ['school-prism12-volume', 'school-cube-corner-volume-ratio']) {
        const { solution } = result(id);
        expect(solution.steps.map((step) => step.title + step.note).join('')).not.toMatch(/[А-Яа-яЁё]/);
      }
    } finally {
      setAppLocale('ru');
    }
  });
});

function measureCoordinates(kind: 'solid-volume' | 'solid-surface-area', vertices: readonly (readonly [string, number, number, number])[]) {
  const task: LibraryTask = {
    id: 'authored-solid',
    title: 'Solid from coordinates',
    statement: 'Measure the solid from its vertex coordinates.',
    template: { id: 'empty', params: {} },
    kind,
    slots: {},
    vertices: vertices.map(([name, x, y, z]) => ({ name, x: String(x), y: String(y), z: String(z) })),
  };
  const { input } = libraryInput(task);
  const result = solve(kind, { ...input, method: 'coordinate' });
  if (!result.ok) throw Error(result.error);
  expect(
    replayCoordinateOperations(
      result.solution.coordinateOperations!,
      result.solution.steps.map((step) => step.id),
      input,
    ),
  ).toBe(true);
  return result.solution;
}

it('establishes each pair of translated prism vertices before using the base and height', () => {
  const base = [
    ['A', 0, 0, 0],
    ['B', 4, 0, 0],
    ['C', 6, 2, 0],
    ['D', 4, 5, 0],
    ['E', 1, 6, 0],
    ['F', -1, 3, 0],
  ] as const;
  for (const [xOffset, yOffset, h] of [
    [2, -1, 5],
    [-1, 3, 4],
    [-2, 3, -5],
  ]) {
    const solution = measureCoordinates('solid-volume', [
      ...base,
      ...base.map(([name, x, y, z]): [string, number, number, number] => [name + '1', x + xOffset, y + yOffset, z + h]),
    ]);
    const translation = solution.steps.find((step) => step.id === 'polyhedron-prism-translation')!;
    const used = solution.steps.find((step) => step.id === 'polyhedron-base-area')!;
    expect(solution.steps.indexOf(translation)).toBeLessThan(solution.steps.indexOf(used));
    expect(translation.lines).toHaveLength(6);
    for (const [name] of base) expect(translation.lines.some((line) => line.includes(`\\overrightarrow{${name}${name}_{1}}`))).toBe(true);
    expect(translation.cues.filter((cue) => cue.kind === 'vector')).toHaveLength(6);
    expect(used.lines.join(' ')).not.toContain('vmatrix');
    expect(solution.steps.find((step) => step.id === 'polyhedron-base-area-value')?.lines.join(' ')).not.toContain('sqrt');
    expect(used.cues.filter((cue) => cue.kind === 'segment').map((cue) => cue.label)).toEqual(['AC', 'AD', 'AE']);
    expect(solution.answerTex).toBe(`V = ${29 * Math.abs(h)}`);
  }
});

it('measures coordinate frustum faces with one cross product and names them in the sum', () => {
  const solution = measureCoordinates('solid-surface-area', [
    ['A', 0, 0, 0],
    ['B', 6, 0, 0],
    ['C', 0, 8, 0],
    ['D', 0, 0, 4],
    ['E', 3, 0, 4],
    ['F', 0, 4, 4],
  ]);
  const boundary = solution.steps.find((step) => step.id === 'polyhedron-supporting-planes')!;
  expect(boundary.lines).toEqual([
    'ABC:\\quad z\\geq0',
    'ABED:\\quad y\\geq0',
    'BCFE:\\quad 4x+3y+3z-24\\leq0',
    'ACFD:\\quad x\\geq0',
    'DEF:\\quad z-4\\leq0',
  ]);
  expect(boundary.cues).toHaveLength(5);
  expect(boundary.note).toContain('Каждое ребро принадлежит двум указанным граням');
  const measurements = solution.steps.filter((step) => step.id.startsWith('polyhedron-face-areas'));
  expect(measurements).toHaveLength(5);
  expect(solution.coordinateOperations?.operations).toHaveLength(1);
  expect(solution.coordinateOperations?.areaMeasures).toHaveLength(5);
  for (const [face, sides] of [
    ['ABC', ['AB', 'AC']],
    ['ABED', ['AB', 'DE', 'AD']],
    ['BCFE', ['BC', 'EF', 'BE']],
    ['ACFD', ['AC', 'DF', 'AD']],
    ['DEF', ['DE', 'DF']],
  ] as const) {
    const step = measurements.find((item) => item.title.endsWith(face))!;
    expect(step.cues.filter((cue) => cue.kind === 'segment').map((cue) => cue.label)).toEqual(sides);
    for (const line of step.lines) expect(() => katex.renderToString(line, { throwOnError: true })).not.toThrow();
    expect(step.lines.reduce((count, line) => count + 1 + (line.match(/\\\\/g)?.length ?? 0), 0)).toBeLessThanOrEqual(9);
  }
  const sum = solution.steps.at(-1)!;
  expect(sum.cues.flatMap((cue) => (cue.kind === 'polygon' ? [cue.label] : []))).toEqual(
    expect.arrayContaining(['ABC', 'ABED', 'BCFE', 'ACFD', 'DEF']),
  );
  expect(sum.lines.join(' ')).toContain('S_{BCFE}');
  expect(solution.answerTex).toContain('72+6\\sqrt{34}');
});

it('restores the whole box and subtracts its three clipped triangles', () => {
  const vertices = [
    ['B', 6, 0, 0],
    ['C', 6, 6, 0],
    ['D', 0, 6, 0],
    ['A1', 0, 0, 6],
    ['B1', 6, 0, 6],
    ['C1', 6, 6, 6],
    ['D1', 0, 6, 6],
    ['K', 2, 0, 0],
    ['L', 0, 3, 0],
    ['M', 0, 0, 4],
  ] as const;
  for (const { source, answer, triangles, full } of [
    { source: vertices, answer: '203+\\sqrt{61}', triangles: ['3', '4', '6'], full: '216' },
    {
      source: vertices.map(([name, x, y, z]): [string, number, number, number] => ['P' + name, 7 - z, x - 3, y + 5]),
      answer: '203+\\sqrt{61}',
      triangles: ['3', '4', '6'],
      full: '216',
    },
    {
      source: vertices.map(([name, x, y, z]): [string, number, number, number] => [name, 2 * x, y, z]),
      answer: '340+2\\sqrt{34}',
      triangles: ['6', '6', '8'],
      full: '360',
    },
  ]) {
    const solution = measureCoordinates('solid-surface-area', source);
    const restore = solution.steps.find((step) => step.id === 'polyhedron-restore-box')!;
    expect(restore.defines).toBe('O');
    expect(restore.cues.some((cue) => cue.kind === 'point' && cue.label === 'O')).toBe(true);
    const subtraction = solution.steps.find((step) => step.id === 'polyhedron-removed-box-area')!;
    expect(subtraction.cues.filter((cue) => cue.kind === 'polygon' && cue.label?.startsWith('O'))).toHaveLength(3);
    const areas = subtraction.lines
      .filter((line) => line.startsWith('S_{O'))
      .map((line) => line.split('=').at(-1))
      .sort();
    expect(areas).toEqual(triangles);
    expect(subtraction.lines.some((line) => line.startsWith('S_0') && line.endsWith('=' + full))).toBe(true);
    expect(solution.coordinateOperations?.operations).toHaveLength(1);
    const newFace = solution.steps.find((step) => step.id === 'polyhedron-cut-box-face')!.cues[0];
    expect(solution.steps.at(-1)?.cues).toContainEqual(newFace);
    expect(solution.answerTex).toContain(answer);
    for (const step of solution.steps) {
      expect(step.lines.reduce((count, line) => count + 1 + (line.match(/\\\\/g)?.length ?? 0), 0)).toBeLessThanOrEqual(9);
      for (const line of step.lines) expect(() => katex.renderToString(line, { throwOnError: true })).not.toThrow();
    }
  }

  const sheared = vertices.map(([name, x, y, z]): [string, number, number, number] => [name, x + y, y, z]);
  const fallback = measureCoordinates('solid-surface-area', sheared);
  expect(fallback.steps.some((step) => step.id === 'polyhedron-restore-box')).toBe(false);
  expect(fallback.steps.some((step) => step.id === 'polyhedron-supporting-planes')).toBe(true);
});
