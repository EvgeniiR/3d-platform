import { afterEach, expect, it } from 'vitest';
import { footOnPlane, planeFromPoints } from '../geometry/section';
import { setAppLocale } from '../i18n/locale';
import { displayName, escapeName } from '../math/format';
import { parseExact } from '../math/parse';
import { v3, v3int, vEq } from '../math/vec3';
import { addPoint } from '../model/sceneObjects';
import { findLibraryTask } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { templateScene } from '../test/scenes';
import { auditPublishedSolution } from './claim/presentationFinalize';
import { sharedVolumeComparisonStages } from './claim/sharedVolumeComparison';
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
    blocks: result.diagnostics.blocks,
    names: result.diagnostics.names!,
    answer: result.solution.answerTex,
  };
}

const task = (id: string, method: 'volume' | 'synthetic') => {
  const entry = findLibraryTask(id)!;
  return printed(solve(entry.kind, { ...libraryInput(entry).input, method }));
};

it('names the two legs of the apothem triangle before calculating a point-to-edge distance', () => {
  setAppLocale('en');
  const original = task('school-pyramid4-apothem-distance', 'synthetic');
  expect(original.rows.find((row) => row.includes('SO=4'))).toContain('OH=\\dfrac{AB}{2}=\\dfrac{6}{2}=3');
  expect(original.rows).toContain('SH=\\sqrt{SO^2+OH^2}=\\sqrt{4^2+3^2}=5');
  expect(original.notes).toContain('Its leg OH is the inradius of the square');

  const scene = templateScene('pyramid', { n: '4', a: '10', h: '12', origin: 'center' });
  const taskKind = 'distance-point-line';
  const input = assembleSolveInput({ scene, taskKind, slots: { point: ['S'], line: ['D', 'C'] } });
  const measured = printed(solve(taskKind, { ...input, method: 'synthetic' }));
  expect(measured.notes).toContain('Its leg OH is the inradius of the square');
  const lengthsAt = measured.rows.findIndex((row) => row.includes('SO=12') && /OH=\\dfrac\{[CD]{2}\}\{2\}.*=5$/.test(row));
  expect(lengthsAt).toBeGreaterThanOrEqual(0);
  expect(measured.rows[lengthsAt + 1]).toBe('SH=\\sqrt{SO^2+OH^2}=\\sqrt{12^2+5^2}=13');
  expect(measured.rows).not.toContain('h=12');
});

it('constructs the exterior hexagon altitude directly before measuring distance to the side plane', () => {
  setAppLocale('en');
  const original = task('prism6-distance-plane', 'synthetic');
  expect(original.notes).toContain('Draw perpendicular AH from A to line BC.');
  expect(original.notes).toContain('lies on the extension of CB beyond B');
  expect(original.rows).toContain('AH=AB\\sin 60^\\circ=2\\cdot\\dfrac{\\sqrt{3}}{2}=\\sqrt{3}');

  const scene = templateScene('prism', { n: '6', a: '10', h: '7' });
  const taskKind = 'distance-point-plane';
  const input = assembleSolveInput({ scene, taskKind, slots: { point: ['D'], plane: ['B', 'C', 'C1'] } });
  const other = assembleSolveInput({ scene, taskKind, slots: { point: ['E'], plane: ['D1', 'D', 'C'] } });
  const measured = printed(solve(taskKind, { ...input, method: 'synthetic' }));
  expect(measured.notes).toContain('lies on the extension of BC beyond C');
  expect(measured.answer).toContain('5\\sqrt{3}');
  const onOtherSide = printed(solve(taskKind, { ...other, method: 'synthetic' }));
  expect(onOtherSide.answer).toContain('5\\sqrt{3}');
});

it.each(['ru', 'en'] as const)('reads the geometric distance formulas in %s', (locale) => {
  setAppLocale(locale);
  const diagonal = task('school-prism3-point-face-diagonal', 'synthetic');
  expect(diagonal.rows.filter((row) => row.includes('64+36'))).toHaveLength(1);
  expect(diagonal.notes).toMatch(locale === 'ru' ? /равны по двум катетам/ : /congruent by their two legs/);
  const oblique = task('school-prism3-oblique-plane-distance', 'synthetic');
  expect(oblique.rows.join(' ')).toContain('CH=\\left(CC_{1}\\cdot CM\\right):C_{1}M');
  expect(oblique.notes).toMatch(locale === 'ru' ? /пересекаются по C₁M/ : /meet along C₁M/);
  const symmetry = oblique.steps.find((step) => step.note?.includes(locale === 'ru' ? 'симметричны' : 'Point reflection'));
  expect(symmetry).toBe(oblique.steps[0]);
  expect(symmetry?.title).toBe(locale === 'ru' ? 'Центральная симметрия' : 'Central symmetry');
  expect(symmetry?.note).toContain(locale === 'ru' ? 'параллелограмм' : 'parallelogram');
  expect(symmetry?.cues).toContainEqual(expect.objectContaining({ kind: 'segment', label: expect.stringMatching(/^(A₁C|CA₁)$/) }));

  const face = task('school-pyramid4-far-vertex-face-distance', 'volume');
  const sharedStages = sharedVolumeComparisonStages(face.proof);
  expect(
    sharedStages?.map((owners) => owners.length),
    'The proof must expose one altitude stage and one volume comparison stage',
  ).toHaveLength(2);
  expect(
    face.steps.map(({ id }) => face.blocks[id]?.length),
    `Planned stage sizes: ${sharedStages?.map((owners) => owners.length)}`,
  ).toHaveLength(2);
  expect(face.steps.map(({ title }) => title)).toEqual(
    locale === 'ru'
      ? ['Высота боковой грани', 'Сравнение объёмов одного тетраэдра']
      : ['Altitude of the lateral face', 'Comparing two formulas for one tetrahedron'],
  );
  expect(face.steps[0].lines).toContain('SM\\perp MH,\\quad SH\\perp AB');
  expect(face.steps[0].lines).toContain('SH=\\sqrt{SM^2+MH^2}=\\sqrt{4^2+3^2}=5');
  expect(face.rows.join(' ')).toContain('\\dfrac{BC\\cdot SM}{SH}');
  expect(face.rows.join(' ')).toContain('\\dfrac{AB}{6}\\cdot BC\\cdot SM=V_{SCAB}=\\dfrac{AB}{6}\\cdot SH\\cdot d(C,(SAB))');
  expect(face.rows.some((row) => row.startsWith('V_{SCAB}='))).toBe(false);
  expect(face.rows.some((row) => /^S_\{(CAB|SAB)\}=/.test(row))).toBe(false);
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

it('compares the two volumes through a different side of a square pyramid with changed dimensions', () => {
  const scene = templateScene('pyramid', { n: '4', a: '10', h: '12', origin: 'center' });
  const kind = 'distance-point-plane';
  const input = assembleSolveInput({ scene, taskKind: kind, slots: { point: ['D'], plane: ['S', 'B', 'C'] } });
  const result = printed(solve(kind, { ...input, method: 'volume' }));
  expect(result.steps).toHaveLength(2);
  expect(result.steps[0].lines.join(' ')).toContain('\\sqrt{12^2+5^2}=13');
  expect(result.steps[1].lines.join(' ')).toContain('\\dfrac{BC}{6}');
  expect(result.answer).toContain('\\dfrac{120}{13}');
});

it('introduces the symmetry before constructing the perpendicular section of an oblique prism plane', () => {
  const scene = templateScene('prism', { n: '3', a: '8', h: '3', origin: 'center' });
  const kind = 'distance-point-plane';
  const input = assembleSolveInput({ scene, taskKind: kind, slots: { point: ['A1'], plane: ['C1', 'B', 'A'] } });
  const result = printed(solve(kind, { ...input, method: 'synthetic' }));
  const [opening] = result.steps;
  expect(opening.title).toBe('Центральная симметрия');
  expect(opening.note).toContain('параллелограмм');
  expect(opening.note).toContain('симметричны');
  expect(opening.defines).toBe('O');
  expect(opening.lines).toContainEqual(expect.stringMatching(/^(AO=OC_\{1\}|C_\{1\}O=OA)$/));
  const ownerStep = (kind: string) => {
    const application = result.proof.applications.find(({ binding }) => binding.kind === kind);
    return result.steps.findIndex(({ id }) => application && id && result.blocks[id]?.includes(application.id));
  };
  const section = ownerStep('perpendicular.planes');
  const altitude = ownerStep('metric.right-triangle-altitude');
  expect(section).toBeGreaterThan(0);
  expect(altitude).toBeGreaterThan(section);
  expect(result.answer).toContain('\\dfrac{12\\sqrt{19}}{19}');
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
    if (root?.binding.kind !== 'distance.lines-plane') throw Error('Expected a checked receiving plane');
    const projected = root.binding.second.map((point) => displayName(result.names[point])).join('');
    expect(result.notes).toContain(
      locale === 'ru' ? 'Ортогональная проекция ' + projected + ' на' : 'orthogonal projection of ' + projected + ' onto',
    );
    const sourcePoint = escapeName(result.names[root.binding.point]);
    expect(result.rows.some((row) => row.startsWith('d(') && row.includes('=d(' + sourcePoint + ','))).toBe(true);
  }
});

it('introduces the receiving plane before measuring its distance and draws the exact projected crossing', () => {
  const result = task('cube-distance-skew', 'synthetic');
  const root = result.proof.applications.find(({ id }) => id === result.proof.root.app);
  if (root?.binding.kind !== 'distance.lines-plane') throw Error('Expected the checked line-to-plane reduction');
  const { first, second, carrier, point } = root.binding;
  const height = root.premises.find(
    ({ app, output }) => result.proof.applications.find(({ id }) => id === app)?.outputs[output].kind === 'distance-sq',
  );
  if (!height) throw Error('Expected the checked point-to-plane distance');
  const opening = result.steps.findIndex(({ title }) => title === 'Переход к расстоянию до плоскости');
  const measurement = result.steps.findIndex(({ id }) => id !== undefined && result.blocks[id]?.includes(height.app));
  expect(opening).toBeGreaterThanOrEqual(0);
  expect(opening).toBeLessThan(measurement);
  expect(result.steps[opening].note).toContain('Проекция ' + second.map((id) => displayName(result.names[id])).join('') + ' на');
  for (const endpoints of [first, second, carrier]) {
    const [from, to] = endpoints.map((id) => result.proof.points[id]);
    expect(
      result.steps[opening].cues.some(
        (cue) => cue.kind === 'segment' && ((vEq(cue.from, from) && vEq(cue.to, to)) || (vEq(cue.from, to) && vEq(cue.to, from))),
      ),
    ).toBe(true);
  }

  const step = result.steps.at(-1)!;
  const onAB1 = v3(parseExact('8/3'), parseExact('0'), parseExact('8/3'));
  const onBC1 = v3(parseExact('4'), parseExact('4/3'), parseExact('4/3'));
  const pointName = displayName(result.names[point]);
  expect(['A', 'B']).toContain(pointName);
  const fromA = pointName === 'A';
  const foot = fromA
    ? v3(parseExact('4/3'), parseExact('4/3'), parseExact('-4/3'))
    : v3(parseExact('8/3'), parseExact('-4/3'), parseExact('4/3'));
  const [onSecond, crossing] = fromA ? [onAB1, onBC1] : [onBC1, onAB1];
  const projection = fromA ? { direction: v3int(4, 0, 4), label: 'Проекция AB₁' } : { direction: v3int(0, 4, 4), label: 'Проекция BC₁' };
  const producer = result.proof.applications.find(({ id }) => id === height.app)?.binding;
  if (producer?.kind === 'distance.perpendicular' || producer?.kind === 'distance.from-foot') {
    expect(vEq(result.proof.points[producer.foot], foot)).toBe(true);
    expect(step.cues.filter((cue) => cue.kind === 'point' && vEq(cue.at, foot))).toHaveLength(1);
    expect(step.cues).toContainEqual(expect.objectContaining({ kind: 'segment', from: result.proof.points[point], to: foot }));
  }
  expect(step.cues).toContainEqual(expect.objectContaining({ kind: 'line', through: foot, ...projection }));
  expect(step.cues).toContainEqual({ kind: 'point', at: crossing, color: 'result', keepMarkerClear: true });
  expect(step.cues).toContainEqual({ kind: 'point', at: onSecond, color: 'result', keepMarkerClear: true });
  expect(step.cues).toContainEqual({ kind: 'segment', from: onSecond, to: crossing, color: 'result', label: 'd' });
  if (!fromA && (producer?.kind === 'distance.perpendicular' || producer?.kind === 'distance.from-foot')) {
    const similarity = result.steps.find(({ lines }) => lines.some((line) => line.startsWith('BH=') && line.includes('BO')));
    expect(similarity?.cues).toContainEqual(expect.objectContaining({ kind: 'segment', label: expect.stringMatching(/^BO(?: = |$)/u) }));
    expect(similarity?.cues).toContainEqual(expect.objectContaining({ kind: 'segment', label: 'OH' }));
    expect(similarity?.cues).toContainEqual(
      expect.objectContaining({ kind: 'angle', at: foot, toward1: v3int(4, 0, 0), toward2: v3int(2, 0, 2) }),
    );
  }
});

it('constructs the normal section and shows its altitude with an authored oblique-plane point', () => {
  const source = templateScene('prism', { n: '3', a: '6', h: '8', origin: 'vertex' });
  const { scene } = addPoint(source, { name: 'K', role: 'aux', def: { kind: 'ratio', a: 'A', b: 'B', m: '1', n: '2' } });
  const point = scene.points.at(-1)!.id;
  const input = assembleSolveInput({ scene, slots: { point: ['A1'], plane: ['A', point, 'C1'] } });
  const result = printed(solve('distance-point-plane', { ...input, method: 'synthetic' }));
  const normalSection = result.steps.findIndex(({ lines }) => lines.includes('(AKC_{1})\\perp (CC_{1}M)'));
  const altitude = result.steps.findIndex(({ lines }) => lines.includes('CC_{1}\\cdot CM=C_{1}M\\cdot CH'));
  expect(normalSection).toBeGreaterThanOrEqual(0);
  expect(altitude).toBeGreaterThan(normalSection);
  expect(result.proof.applications.map(({ rule }) => rule)).toContain('metric.right-triangle-altitude');
  for (const label of ['CC₁', 'CM', 'C₁M', 'CH']) {
    expect(result.steps[altitude].cues).toContainEqual(
      expect.objectContaining({ kind: 'segment', label: expect.stringMatching(new RegExp(`^${label}(?: = |$)`, 'u')) }),
    );
  }
  expect(result.steps.length).toBeLessThanOrEqual(7);
  const midpoints = result.steps.find(({ note }) => note?.includes('Диагонали параллелограмма делятся пополам'));
  expect(midpoints?.cues).toContainEqual(expect.objectContaining({ kind: 'segment', label: expect.stringMatching(/^(AC₁|C₁A)$/u) }));
  expect(result.steps.at(-1)?.cues).toContainEqual(
    expect.objectContaining({ kind: 'segment', label: expect.stringMatching(/^CH(?: = |$)/u) }),
  );
  expect(result.steps.at(-1)?.lines).toContain('d(A_{1},(AKC_{1}))=d(C,(AKC_{1}))=\\dfrac{24\\sqrt{273}}{91}');
});
