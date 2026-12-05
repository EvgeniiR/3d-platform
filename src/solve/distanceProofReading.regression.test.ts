import { afterEach, expect, it } from 'vitest';
import { footOnPlane, planeFromPoints } from '../geometry/section';
import { setAppLocale } from '../i18n/locale';
import { parseExact } from '../math/parse';
import { v3, v3int, vEq } from '../math/vec3';
import { addPoint } from '../model/sceneObjects';
import { findLibraryTask } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { templateScene } from '../test/scenes';
import { auditPublishedSolution } from './claim/presentationFinalize';
import { SKEW_RULES } from './skew/registry';
import { solveSkew } from './skew/solve';
import { solve } from './solvers';
import type { SolveOutcome } from './types';

afterEach(() => setAppLocale('ru'));

function printed(result: SolveOutcome) {
  if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a checked geometric proof');
  expect(auditPublishedSolution(result.solution, result.diagnostics).gaps).toEqual([]);
  return {
    rows: result.solution.steps.flatMap(({ lines }) => lines),
    notes: result.solution.steps.map(({ note }) => note).join(' '),
    steps: result.solution.steps,
    proof: result.diagnostics.proof,
    answer: result.solution.answerTex,
  };
}

const task = (id: string, method: 'volume' | 'synthetic') => {
  const entry = findLibraryTask(id)!;
  return printed(solve(entry.kind, { ...libraryInput(entry).input, method }));
};

it.each(['ru', 'en'] as const)('reads the geometric distance formulas in %s', (locale) => {
  setAppLocale(locale);
  const diagonal = task('school-prism3-point-face-diagonal', 'synthetic');
  expect(diagonal.rows.filter((row) => row.includes('64+36'))).toHaveLength(1);
  expect(diagonal.notes).toMatch(locale === 'ru' ? /равны по двум катетам/ : /congruent by their two legs/);
  const oblique = task('school-prism3-oblique-plane-distance', 'synthetic');
  expect(oblique.rows.join(' ')).toContain('CH=\\left(CC_{1}\\cdot CM\\right):C_{1}M');
  expect(oblique.notes).toMatch(locale === 'ru' ? /пересекаются по C₁M/ : /meet along C₁M/);
  const symmetry = oblique.steps.find((step) => step.note?.includes(locale === 'ru' ? 'симметричны' : 'Point reflection'));
  expect(symmetry?.cues).toContainEqual(expect.objectContaining({ kind: 'segment', label: expect.stringMatching(/^(A₁C|CA₁)$/) }));

  const face = task('school-pyramid4-far-vertex-face-distance', 'volume');
  expect(face.rows.join(' ')).toContain('\\dfrac{BC\\cdot SM}{SH}');
  expect(face.rows.join(' ')).toContain('\\dfrac{AB}{6}\\cdot BC\\cdot SM=V_{SCAB}=\\dfrac{AB}{6}\\cdot SH\\cdot d(C,SAB)');
  expect(face.rows.some((row) => row.startsWith('V_{SCAB}='))).toBe(false);
  expect(face.notes).toMatch(locale === 'ru' ? /сокращается общий множитель AB\/6/ : /cancels the common factor AB\/6/);
  const entry = findLibraryTask('school-pyramid4-far-vertex-face-distance')!;
  const { slots } = libraryInput(entry).input;
  const [first, second, third] = slots.plane.map(({ position }) => position);
  const origin = slots.point[0].position;
  const foot = footOnPlane(origin, planeFromPoints(first, second, third)!)!;
  const cues = face.steps.at(-1)!.cues;
  expect(cues).toContainEqual(expect.objectContaining({ kind: 'segment', from: origin, to: foot, label: 'd' }));
  expect(cues).toContainEqual(expect.objectContaining({ kind: 'angle', at: foot, toward1: origin }));
});

it('uses a proved regular-face centre and names both bases of the equal-height volume comparison', () => {
  setAppLocale('en');
  const source = templateScene('tetrahedron', { a: '9' });
  const { scene } = addPoint(source, { name: 'M', role: 'aux', def: { kind: 'ratio', a: 'A', b: 'D', m: '2', n: '3' } });
  const view = assembleSolveInput({ scene, slots: { point: ['M'], plane: ['B', 'C', 'D'] } });
  const { proof, notes, rows, answer } = printed(solve('distance-point-plane', { ...view, method: 'volume' }));
  expect(proof.applications.map(({ rule }) => rule)).toContain('pyramid.height-direction');
  expect(proof.applications.some(({ rule }) => rule === 'metric.pythagoras-converse')).toBe(false);
  expect(notes).toContain('bases MCD and ACD share height');
  expect(rows.join(' ')).toContain('\\dfrac{MD}{AD}\\cdot BM_{2}');
  expect(rows.join(' ')).toContain('\\dfrac{3}{5}\\cdot 3\\sqrt{6}');
  expect(answer).toContain('\\dfrac{9\\sqrt{6}}{5}');
});

it.each(['ru', 'en'] as const)('reads the two cosine applications and reuses the signed foot share for skew lines in %s', (locale) => {
  setAppLocale(locale);
  const entry = findLibraryTask('cube-distance-skew')!;
  const out = solveSkew(
    { ...libraryInput(entry).input, method: 'synthetic' },
    { rules: SKEW_RULES.filter(({ id }) => id !== 'distance.lines-plane' && id !== 'distance.lines-volume') },
  );
  if (out.status !== 'proved') throw Error('Expected the checked common perpendicular');
  expect(out.derivation.gaps).toEqual([]);
  const result = {
    notes: out.solution.steps.map(({ note }) => note).join(' '),
    rows: out.solution.steps.flatMap(({ lines }) => lines),
  };
  expect(out.solution.answerTex).toContain('\\dfrac{4\\sqrt{3}}{3}');
  expect(result.notes).toMatch(locale === 'ru' ? /даёт ли это деление общий перпендикуляр/ : /this division gives a common perpendicular/);
  expect(result.notes).toMatch(locale === 'ru' ? /косинусами смежных углов/ : /cosine terms for the supplementary angles/);
  expect(result.notes).toMatch(locale === 'ru' ? /направленную проекцию BM/ : /signed projection of BM/);
  const numeric = result.rows.filter((row) => row.includes('\\dfrac{80}{9}') && row.includes('\\dfrac{176}{9}'));
  expect(numeric).toHaveLength(1);
  expect(result.rows.find((row) => row.includes('MN') && row.includes('\\dfrac{16}{3}'))).toContain('\\dfrac{1}{3}');
});

it.each(['ru', 'en'] as const)('uses an intersecting in-plane carrier for both descriptions of a skew line in %s', (locale) => {
  setAppLocale(locale);
  const scene = templateScene('cube', { a: '4' });
  const { scene: expanded } = addPoint(scene, { name: 'K', role: 'aux', def: { kind: 'ratio', a: 'A', b: 'B1', m: '1', n: '2' } });
  const id = expanded.points.at(-1)!.id;

  for (const [source, secondPoint] of [
    [scene, 'B1'],
    [expanded, id],
  ] as const) {
    const taskKind = 'distance-skew-lines';
    const input = assembleSolveInput({ scene: source, taskKind, slots: { l1: ['A', secondPoint], l2: ['B', 'C1'] } });
    const result = printed(solve(taskKind, { ...input, method: 'synthetic' }));
    const root = result.proof.applications.find(({ id }) => id === result.proof.root.app);
    expect(root?.binding.kind).toBe('distance.lines-plane');
    expect(result.answer).toContain('\\dfrac{4\\sqrt{3}}{3}');
    expect(result.proof.applications.map(({ rule }) => rule)).not.toContain('metric.affine-length');
    expect(result.notes).toMatch(locale === 'ru' ? /проекция BC₁ на .* пересекает/ : /orthogonal projection of BC₁ onto .* meets/);
    expect(result.rows.some((row) => row.startsWith('d(') && row.includes('=d(B,'))).toBe(true);
  }
});

it('shows the checked height and the crossing of the projected skew line in the conclusion', () => {
  const result = task('cube-distance-skew', 'synthetic');
  const step = result.steps.at(-1)!;
  const foot = v3(parseExact('8/3'), parseExact('-4/3'), parseExact('4/3'));
  const crossing = v3(parseExact('8/3'), parseExact('0'), parseExact('8/3'));
  expect(step.cues.filter((cue) => cue.kind === 'point' && vEq(cue.at, foot))).toHaveLength(1);
  expect(step.cues).toContainEqual(expect.objectContaining({ kind: 'segment', from: v3int(4, 0, 0), to: foot }));
  expect(step.cues).toContainEqual(
    expect.objectContaining({ kind: 'line', through: foot, direction: v3int(0, 4, 4), label: 'Проекция BC₁' }),
  );
  const onSecond = v3(parseExact('4'), parseExact('4/3'), parseExact('4/3'));
  expect(step.cues).toContainEqual({ kind: 'point', at: crossing, color: 'result', keepMarkerClear: true });
  expect(step.cues).toContainEqual({ kind: 'point', at: onSecond, color: 'result', keepMarkerClear: true });
  expect(step.cues).toContainEqual({ kind: 'segment', from: onSecond, to: crossing, color: 'result', label: 'd' });
  const similarity = result.steps.find(({ lines }) => lines.some((line) => line.startsWith('BH=') && line.includes('BO')));
  expect(similarity?.cues).toContainEqual(expect.objectContaining({ kind: 'segment', label: expect.stringMatching(/^BO(?: = |$)/u) }));
  expect(similarity?.cues).toContainEqual(expect.objectContaining({ kind: 'segment', label: 'OH' }));
  expect(similarity?.cues).toContainEqual(
    expect.objectContaining({ kind: 'angle', at: foot, toward1: v3int(4, 0, 0), toward2: v3int(2, 0, 2) }),
  );
});

it('shows the converse Pythagoras check and the distance witnesses with an authored oblique-plane point', () => {
  const source = templateScene('prism', { n: '3', a: '6', h: '8', origin: 'vertex' });
  const { scene } = addPoint(source, { name: 'K', role: 'aux', def: { kind: 'ratio', a: 'A', b: 'B', m: '1', n: '2' } });
  const point = scene.points.at(-1)!.id;
  const input = assembleSolveInput({ scene, slots: { point: ['A1'], plane: ['A', point, 'C1'] } });
  const result = printed(solve('distance-point-plane', { ...input, method: 'synthetic' }));
  const converse = result.steps.find(({ note }) => note?.includes('обратной теореме Пифагора'));
  expect(converse?.lines).toContain('AH^2+CH^2=\\dfrac{1548}{91}+\\dfrac{1728}{91}=36=AC^2\\quad\\Rightarrow\\quad AH\\perp CH');
  for (const label of ['AH', 'CH', 'AC']) {
    expect(converse?.cues).toContainEqual(expect.objectContaining({ kind: 'segment', label }));
  }
  expect(result.steps.length).toBeLessThanOrEqual(7);
  const midpoints = result.steps.find(({ note }) => note?.includes('делят друг друга пополам'));
  expect(midpoints?.cues).toContainEqual(expect.objectContaining({ kind: 'segment', label: expect.stringMatching(/^(AC₁|C₁A)$/u) }));
  expect(result.steps.at(-1)?.cues).toContainEqual(
    expect.objectContaining({ kind: 'segment', label: expect.stringMatching(/^CH(?: = |$)/u) }),
  );
});
