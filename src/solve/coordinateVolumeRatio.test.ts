import { describe, expect, it } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { radToTex } from '../math/format';
import { parseExact } from '../math/parse';
import { loadLibraryTask } from '../tasks/library';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { PART_REFERENCES } from './bench/references.parts';
import { referencePartInput } from './parts/testSupport';
import { replayCoordinateOperations } from './coordinateOperations';
import { solve } from './solvers';
import type { SolveInput } from './types';

function ratioInput(fixture: string, numerator: string, denominator: string): SolveInput {
  const source = referencePartInput(fixture, { kind: 'solid-volume-ratio', numerator, denominator });
  const slots = Object.fromEntries(Object.entries(source.targetSlots!).map(([key, id]) => [key, [id]]));
  return assembleSolveInput({ scene: source.scene!, taskKind: 'volume-ratio', slots });
}

describe('the coordinate volume ratio', () => {
  const ratios = PART_REFERENCES.filter((reference) => reference.question.kind === 'solid-volume-ratio');

  it('covers the independently authored ratio references', () => {
    expect(ratios.length).toBeGreaterThan(10);
  });

  it.each(ratios.map((reference) => [reference.task, reference] as const))('%s: gives the authored ratio', (_task, reference) => {
    const question = reference.question;
    if (question.kind !== 'solid-volume-ratio') throw Error('Expected a ratio reference');
    const input = ratioInput(reference.fixture, question.numerator, question.denominator);
    const result = solve('volume-ratio', { ...input, method: 'coordinate' });
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;
    // The reference states the value independently of the solver; the answer ends with that exact number.
    expect(result.solution.answerTex.endsWith(`=${radToTex(parseExact(reference.expected.tex)!)}`), result.solution.answerTex).toBe(true);
    expect(new Set(result.solution.steps.map((step) => step.id)).size).toBe(result.solution.steps.length);
    expect(result.solution.steps.every((step) => step.lines.length > 0 && step.cues.length > 0)).toBe(true);
    // The geometric argument, where the parts family admits the figure, prints the very same answer.
    const school = solve('volume-ratio', { ...input, method: 'synthetic' });
    if (school.ok) expect(school.solution.answerTex).toBe(result.solution.answerTex);
  });

  it('is language-independent in its answer and has no Russian text in English', () => {
    const input = ratioInput('parts-box', 'H', 'S');
    const russian = solve('volume-ratio', { ...input, method: 'coordinate' });
    setAppLocale('en');
    try {
      const english = solve('volume-ratio', { ...input, method: 'coordinate' });
      expect(russian.ok && english.ok && english.solution.answerTex).toBe(russian.ok && russian.solution.answerTex);
      if (!english.ok) throw Error(english.error);
      const text = english.solution.steps.flatMap((step) => [step.title, step.note ?? '']).join(' ');
      expect(text).not.toMatch(/[А-Яа-яЁё]/);
    } finally {
      setAppLocale('ru');
    }
  });

  it('keeps the identity quotient of one body named twice to a single measurement', () => {
    const result = solve('volume-ratio', { ...ratioInput('parts-cube', 'S', 'S'), method: 'coordinate' });
    expect(result.ok && result.solution.answerTex).toBe('\\dfrac{V_{APQR}}{V_{APQR}}=1');
  });
});

const pentagon = [
  ['A', 0, 0],
  ['B', 5, 0],
  ['C', 7, 3],
  ['D', 3, 6],
  ['E', -1, 3],
] as const;

function commonPrismInput({ rotate = false, slope = 0, raise = 0, reverse = false } = {}): SolveInput {
  const kind = 'volume-ratio';
  const layers = [false, true].flatMap((upper) =>
    pentagon.map(([name, x, y]) => {
      const z = upper ? 4 + (name === 'B' ? raise : 0) : 0;
      const shifted = upper ? x + slope : x;
      const [a, b, c] = rotate ? [z, shifted, y] : [shifted, y, z];
      return { name: upper ? name + '1' : name, x: String(a), y: String(b), z: String(c) };
    }),
  );
  const loaded = loadLibraryTask({
    id: 'prism-ratio-from-coordinates',
    title: 'Prism volumes from coordinates',
    statement: 'Find the ratio of the selected prism volumes.',
    template: { id: 'empty', params: {} },
    kind,
    vertices: layers,
    polyhedra: [
      ['A', 'B', 'C', 'A1', 'B1', 'C1'],
      ['A', 'C', 'D', 'E', 'A1', 'C1', 'D1', 'E1'],
    ],
    slots: { numerator: ['polyhedron-1'], denominator: ['polyhedron-2'] },
  });
  if (!loaded.ok) throw Error(loaded.error);
  const { scene, slots } = loaded.loaded;
  return assembleSolveInput({
    scene,
    taskKind: kind,
    slots: reverse ? { numerator: slots.denominator, denominator: slots.numerator } : slots,
  });
}

describe('common prism height from coordinates', () => {
  it.each([
    [{}, '\\dfrac{5}{16}'],
    [{ rotate: true, slope: 2, reverse: true }, '\\dfrac{16}{5}'],
  ] as const)('uses the two exact base areas with the ordered ratio for %j', (options, ratio) => {
    const input = commonPrismInput(options);
    const result = solve('volume-ratio', { ...input, method: 'coordinate' });
    if (!result.ok) throw Error(result.error);
    const { solution } = result;
    const ids = solution.steps.map((step) => step.id);
    expect(ids).toContain('prism-ratio-layers');
    expect(ids.some((id) => id.startsWith('polyhedron-'))).toBe(false);
    expect(solution.answerTex.endsWith('=' + ratio)).toBe(true);
    const evidence = solution.coordinateOperations!;
    expect(evidence.operations).toHaveLength(2);
    expect(evidence.areaMeasures).toHaveLength(2);
    const quad = solution.steps.find((step) => step.title.endsWith('ACDE'));
    expect(quad?.cues.filter((cue) => cue.kind === 'polygon').map(({ label }) => label)).toEqual(['ACD', 'ADE']);
    expect(replayCoordinateOperations(evidence, ids, input)).toBe(true);
  });

  it('keeps the independent volume calculation if a vertex leaves the common top plane', () => {
    const result = solve('volume-ratio', { ...commonPrismInput({ raise: 3 }), method: 'coordinate' });
    if (!result.ok) throw Error(result.error);
    expect(result.solution.steps.some((step) => step.id === 'prism-ratio-layers')).toBe(false);
    expect(result.solution.answerTex).toMatch(/=\\dfrac\{25\}\{64\}$/);
  });
});

function affineTetrahedraInput(reverse: boolean): SolveInput {
  const loaded = loadLibraryTask({
    id: 'oblique-tetrahedra-ratio',
    title: 'Tetrahedra in an oblique parallelepiped',
    statement: 'Find the ratio of the selected tetrahedron volumes.',
    template: { id: 'parallelepiped', params: { a: '5', b: '7', angle: '60', h: '8', foot: 'center' } },
    kind: 'volume-ratio',
    extras: [
      { name: 'M', def: { kind: 'midpoint', a: 'A', b: 'B' } },
      { name: 'N', def: { kind: 'ratio', a: 'A', b: 'D', m: '2', n: '3' } },
      { name: 'K', def: { kind: 'ratio', a: 'A', b: 'A1', m: '3', n: '1' } },
    ],
    polyhedra: [
      ['A', 'M', 'N', 'K'],
      ['A', 'D', 'C', 'A1'],
    ],
    slots: { numerator: ['polyhedron-1'], denominator: ['polyhedron-2'] },
  });
  if (!loaded.ok) throw Error(loaded.error);
  const { scene, slots } = loaded.loaded;
  return assembleSolveInput({
    scene,
    taskKind: 'volume-ratio',
    slots: reverse ? { numerator: slots.denominator, denominator: slots.numerator } : slots,
  });
}

describe('tetrahedron volumes in one affine frame', () => {
  it.each([
    [false, '\\dfrac{3}{20}'],
    [true, '\\dfrac{20}{3}'],
  ] as const)('cancels the basis factor and keeps the requested order when reverse is %s', (reverse, ratio) => {
    const result = solve('volume-ratio', { ...affineTetrahedraInput(reverse), method: 'coordinate' });
    if (!result.ok) throw Error(result.error);
    expect(result.solution.answerTex.endsWith('=' + ratio)).toBe(true);
    expect(result.solution.coordinateFrame).toBe('affine');
    expect(result.solution.steps).toHaveLength(3);
    expect(result.solution.steps[0].id).toBe('affine-basis');
    expect(result.solution.steps[1].lines).toHaveLength(3);
    expect(result.solution.steps[2].id).toBe('compare-tetrahedra-determinants');
  });
});

function pyramidPartitionInput(denominator: string, displaced = false, reverse = false): SolveInput {
  const contour = [
    ['A', '0', '0', '0'],
    ['B', '0', '8', '0'],
    ['C', '0', '5', '4'],
    ['D', '0', '1', '4'],
  ];
  const loaded = loadLibraryTask({
    id: 'trapezoid-pyramid-ratio',
    title: 'A cut of a trapezoid-based pyramid',
    statement: 'Find the ratio of the selected pyramid part volumes.',
    template: { id: 'empty', params: {} },
    kind: 'volume-ratio',
    vertices: [...contour, ['S', '6', '2', '1']].map(([name, x, y, z]) => ({ name, x, y, z })),
    extras: ['K', 'L', 'M', 'N'].map((name, i) => ({
      name,
      def: { kind: 'ratio', a: 'S', b: contour[i][0], m: '1', n: displaced && i === 0 ? '2' : denominator },
    })),
    polyhedra: [
      ['S', 'K', 'L', 'M', 'N'],
      ['A', 'B', 'C', 'D', 'K', 'L', 'M', 'N'],
    ],
    slots: { numerator: ['polyhedron-1'], denominator: ['polyhedron-2'] },
  });
  if (!loaded.ok) throw Error(loaded.error);
  const { scene, slots } = loaded.loaded;
  return assembleSolveInput({
    scene,
    taskKind: 'volume-ratio',
    slots: reverse ? { numerator: slots.denominator, denominator: slots.numerator } : slots,
  });
}

describe('complementary polygonal pyramid volumes', () => {
  it.each([
    ['1', false, '\\dfrac{1}{7}'],
    ['2', true, '26'],
  ] as const)('uses the cube of the share 1 : %s in the requested order', (denominator, reverse, ratio) => {
    const input = pyramidPartitionInput(denominator, false, reverse);
    const result = solve('volume-ratio', { ...input, method: 'coordinate' });
    if (!result.ok) throw Error(result.error);
    const { solution } = result;
    const ids = solution.steps.map((step) => step.id);
    expect(ids).toEqual(['volume-homothetic-pyramid', 'volume-ratio']);
    expect(solution.answerTex.endsWith('=' + ratio)).toBe(true);
    expect(solution.steps[0].cues.filter((cue) => cue.kind === 'polygon').map(({ label }) => label)).toEqual(['KLMN', 'ABCD']);
    expect(replayCoordinateOperations(solution.coordinateOperations!, ids, input)).toBe(true);
  });

  it('keeps separate volume calculations when one edge has a different share', () => {
    const result = solve('volume-ratio', { ...pyramidPartitionInput('1', true), method: 'coordinate' });
    if (!result.ok) throw Error(result.error);
    expect(result.solution.steps.some((step) => step.id === 'volume-homothetic-pyramid')).toBe(false);
    expect(result.solution.steps.some((step) => step.id.startsWith('polyhedron-'))).toBe(true);
  });
});

function tetrahedronCutInput(
  shares: readonly (readonly [string, string] | string | null)[],
  { reverse = false, oblique = false, changeFirst = false, omitFirst = false } = {},
): SolveInput {
  const corners = ['A', 'B', 'C', 'D'];
  const names = 'EFGHKLMNPQRT';
  const extras = corners.flatMap((apex, i) => {
    const share = shares[i];
    if (!share) return [];
    return corners
      .filter((corner) => corner !== apex)
      .map((end, j) => {
        const name = names[i * 3 + j];
        if (typeof share === 'string') return { name, def: { kind: 'on-line' as const, a: apex, b: end, t: share } };
        const [m, n] = changeFirst && i === 0 && j === 0 ? ['1', '4'] : share;
        return {
          name,
          def: reverse ? { kind: 'ratio' as const, a: end, b: apex, m: n, n: m } : { kind: 'ratio' as const, a: apex, b: end, m, n },
        };
      });
  });
  const retained = [...corners.filter((_, i) => !shares[i]), ...extras.slice(omitFirst ? 1 : 0).map(({ name }) => name)];
  const kind = 'volume-ratio';
  const loaded = loadLibraryTask({
    id: 'tetrahedron-corner-cut-ratio',
    title: 'Tetrahedron after corner cuts',
    statement: 'Compare the volumes of the retained solid and the original tetrahedron.',
    template: oblique ? { id: 'empty', params: {} } : { id: 'tetrahedron', params: { a: '12' } },
    ...(oblique
      ? {
          vertices: [
            { name: 'A', x: '-2', y: '1', z: '3' },
            { name: 'B', x: '6', y: '1', z: '3' },
            { name: 'C', x: '0', y: '5', z: '3' },
            { name: 'D', x: '1', y: '2', z: '10' },
          ],
        }
      : {}),
    extras,
    polyhedra: [retained.reverse()],
    kind,
    slots: { numerator: ['polyhedron-1'] },
  });
  if (!loaded.ok) throw Error(loaded.error);
  const { scene, slots } = loaded.loaded;
  const input = assembleSolveInput({ scene, taskKind: kind, slots });
  return reverse
    ? { ...input, targetSlots: { numerator: input.targetSlots!.denominator, denominator: input.targetSlots!.numerator } }
    : input;
}

describe('complementary volumes of tetrahedron corner cuts', () => {
  it('identifies all four cutting planes and proves the retained hull before subtracting the cuts', () => {
    const input = tetrahedronCutInput([
      ['1', '2'],
      ['1', '3'],
      ['1', '2'],
      ['1', '3'],
    ]);
    setAppLocale('en');
    try {
      const result = solve('volume-ratio', { ...input, method: 'coordinate' });
      if (!result.ok) throw Error(result.error);
      const { solution } = result;
      expect(solution.answerTex).toMatch(/=\\dfrac\{773\}\{864\}$/);
      expect(solution.steps.map(({ id }) => id)).toEqual([
        'tetrahedron-cut-shares',
        'tetrahedron-cut-half-spaces',
        'tetrahedron-cut-vertices',
        'tetrahedron-cut-determinants',
        'volume-ratio',
      ]);
      const [, bounds, hull] = solution.steps;
      expect(bounds.lines).toContain('\\lambda_i\\le 1-s_i\\quad(i\\in I)');
      expect(bounds.cues.filter(({ kind }) => kind === 'polygon')).toHaveLength(4);
      expect(hull.lines).toContain('\\lambda_i=1>1-s_i\\quad(i\\in I)');
      expect(hull.lines).toContain('s_i<1-s_j\\quad(i,j\\in I,\\ i\\ne j)');
      expect(hull.note).toContain('allowed only at an uncut vertex');
      expect(hull.note).toContain('convex hull');
      const retained = input.polyhedra![0];
      expect(solution.cues).toEqual(retained.faces.map((points) => ({ kind: 'polygon', points, color: 'result', filled: true })));
      expect(solution.steps.at(-1)?.cues).toEqual(solution.cues);
      expect(solution.steps.map(({ title, note }) => title + note).join(' ')).not.toMatch(/[А-Яа-яЁё]/);
    } finally {
      setAppLocale('ru');
    }
  });

  it('subtracts a grouped radical volume fraction for an exact edge parameter', () => {
    const input = tetrahedronCutInput(['2-sqrt(3)', null, null, null]);
    const result = solve('volume-ratio', { ...input, method: 'coordinate' });
    if (!result.ok) throw Error(result.error);
    const conclusion = result.solution.steps.find(({ id }) => id === 'volume-ratio');
    expect(conclusion?.lines.join(' ')).toContain(String.raw`1-\left(26-15\sqrt{3}\right)`);
  });

  it('allows an oblique tetrahedron and two disjoint cuts when one reaches beyond its edge midpoints', () => {
    const input = tetrahedronCutInput([['2', '1'], ['1', '4'], null, null], { reverse: true, oblique: true });
    const result = solve('volume-ratio', { ...input, method: 'coordinate' });
    if (!result.ok) throw Error(result.error);
    expect(result.solution.answerTex).toMatch(/=\\dfrac\{3375\}\{2348\}$/);
    const hull = result.solution.steps.find(({ id }) => id === 'tetrahedron-cut-vertices');
    expect(hull?.lines).toContain('\\lambda_i=1,\\quad\\lambda_j=\\lambda_k=\\lambda_l=0\\quad(i\\notin I)');
  });

  it.each([{ changeFirst: true }, { omitFirst: true }])(
    'uses the general volume calculation for a retained hull with changed corner data %j',
    (options) => {
      const input = tetrahedronCutInput([['1', '2'], ['1', '3'], null, null], options);
      const result = solve('volume-ratio', { ...input, method: 'coordinate' });
      if (!result.ok) throw Error(result.error);
      expect(result.solution.steps.some(({ id }) => id.startsWith('tetrahedron-cut-'))).toBe(false);
      expect(result.solution.steps.some(({ id }) => id.startsWith('polyhedron-'))).toBe(true);
    },
  );

  it('rejects the subtraction shortcut when two proposed cut tetrahedra overlap', () => {
    const input = tetrahedronCutInput([['2', '1'], ['3', '2'], null, null]);
    const result = solve('volume-ratio', { ...input, method: 'coordinate' });
    if (!result.ok) throw Error(result.error);
    expect(result.solution.steps.some(({ id }) => id.startsWith('tetrahedron-cut-'))).toBe(false);
  });
});
