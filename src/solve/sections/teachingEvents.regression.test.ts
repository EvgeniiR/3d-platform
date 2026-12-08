/** Classroom events and proof coverage are independent contracts. */
import { localesFor } from '../../test/deep.testSupport';
import { afterEach, describe, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput, taskSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import { solve } from '../solvers';
import { assertSectionPresentation, SECTION_EXTENSIONS } from './presentationContract';
import { auditPublishedSolution } from '../claim/presentationFinalize';
import { reviewedTraceInput } from '../traceOptimization.testSupport';
import type { Solution } from '../types';

function input(id: string, scale?: string, renamed = false) {
  const task = findLibraryTask(id)!;
  const loaded = loadLibraryTask(scale ? { ...task, template: { ...task.template, params: { ...task.template.params, a: scale } } } : task);
  if (!loaded.ok) throw Error(loaded.error);
  if (renamed) {
    loaded.loaded.scene.points.reverse();
    loaded.loaded.scene.points.forEach((point, i) => (point.name = `V${i + 1}`));
  }
  const built = taskSolveInput({
    ...loaded.loaded,
    scale: { kind: 'plain' },
    taskKind: task.kind,
    statement: { mode: 'scene', edited: false, nodes: loaded.loaded.statement, generator: { kind: 'library', taskId: id } },
  });
  if (!built) throw Error('Expected a resolved library input');
  return { task, input: built };
}
function readable(solution: Solution, locale: 'ru' | 'en') {
  expect(new Set(solution.steps.map((step) => step.title)).size).toBe(solution.steps.length);
  for (const step of solution.steps) {
    expect(step.cues.length).toBeGreaterThan(0);
    // Ceiling in printed rows: Heron's formula and its substitution each take three rows when written out in an aligned block.
    expect(step.lines.reduce((n, line) => n + 1 + (line.match(/\\\\/g)?.length ?? 0), 0)).toBeLessThanOrEqual(10);
    expect(step.note!.length).toBeLessThanOrEqual(340);
    step.lines.forEach((line) => expect(() => renderToString(line, { throwOnError: true })).not.toThrow());
    if (locale === 'en') expect(`${step.title} ${step.note}`).not.toMatch(/[А-Яа-я]/);
  }
  for (let i = 1; i < solution.steps.length; i++) expect(solution.steps[i].lines).not.toEqual(solution.steps[i - 1].lines);
}
afterEach(() => setAppLocale('ru'));
describe('complete teaching events over retained school proofs', () => {
  // The generic cube argument retains four trace/similarity events, independent
  // diagonal/side calculations and four Heron areas. The prism keeps a cosine
  // calculation and its constructed altitude; these are different complete proofs
  // from the compact retained recipes.
  const families = ['cube-section-triangle', 'school-box-diagonal-section', 'school-pyramid12-axial-section'] as const;
  // The default tier renders the first family in both languages and each other family in one (`localesFor`).
  const cases = families.flatMap((id, at) =>
    (['synthetic', 'traces'] as const).flatMap((method) => localesFor(at).map((locale) => ({ id, method, locale }))),
  );
  const fixtures = new Map(families.map((id) => [id, input(id)]));
  const resultFor = ({ id, method, locale }: (typeof cases)[number]) => {
    setAppLocale(locale);
    const f = fixtures.get(id)!;
    const result = solve(f.task.kind, { ...f.input, method });
    if (!result.ok || result.diagnostics?.kind !== 'semantic-proof')
      throw Error(result.ok ? 'Expected complete semantic proof' : result.error);
    return { ...result, diagnostics: result.diagnostics };
  };
  it.each(['ru', 'en'] as const)('pairs each constructed trace with its checked edge placement in %s', (locale) => {
    setAppLocale(locale);
    const f = input('supplement1-prism-construct-section-pentagon', undefined, locale === 'en');
    const result = solve(f.task.kind, { ...f.input, method: 'traces' });
    if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a checked trace construction');
    const { proof, blocks, derivation, snapshot } = result.diagnostics;
    expect(derivation?.gaps).toEqual([]);
    const rules = result.solution.steps.map((step) => proof.applications.filter((a) => blocks[step.id].includes(a.id)).map((a) => a.rule));
    expect(
      rules.filter((group) => group.includes('construction.line-intersection') || group.includes('construction.parallel-intersection')),
    ).toEqual([
      expect.arrayContaining(['construction.line-intersection', 'section.parallelogram-trace-division']),
      expect.arrayContaining(['construction.line-intersection', 'section.menelaus']),
      expect.arrayContaining(['construction.parallel-intersection', 'section.triangle-scale', 'section.scale-as-division']),
    ]);
    expect(result.solution.steps).toHaveLength(4);
    const [extension, meeting, parallel] = result.solution.steps;
    expect(extension.note).toMatch(/продлим|extend/i);
    expect(meeting.lines.join(' ')).toContain('\\cap');
    expect(meeting.note).toMatch(/внутри треугольника|inside the triangle/);
    expect(meeting.lines.join(' ')).not.toContain('\\dfrac');
    const rendered = { steps: result.solution.steps, names: result.diagnostics.names!, diagnostics: blocks };
    expect(() => assertSectionPresentation(proof, rendered, snapshot)).not.toThrow();
    const missingPlacements = {
      ...rendered,
      steps: rendered.steps.map((step) => (step.id === meeting.id ? { ...step, lines: step.lines.slice(1) } : step)),
    };
    expect(() => assertSectionPresentation(proof, missingPlacements)).toThrow();

    expect(parallel.lines[0]).toContain('\\parallel');
    expect(parallel.lines.join(' ')).toContain('\\dfrac{3}{7}');
    expect(parallel.lines.at(-1)).toContain('<');
    expect(parallel.note).toMatch(/луче|ray/);
    expect(result.solution.steps.flatMap((s) => s.lines).join(' ')).not.toContain('\\overrightarrow');
    readable(result.solution, locale);
  });
  it('groups a compound edge share when substituting it as a factor in a trace ratio', () => {
    const f = reviewedTraceInput('supplement1-prism-construct-section-pentagon', (task) => {
      task.extras = task.extras!.map((entry) =>
        entry.name === 'L' ? { ...entry, def: { kind: 'on-line', a: 'B1', b: 'C1', t: 'sqrt(2)-1' } } : entry,
      );
    });
    const result = solve(f.task.kind, f.input);
    if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a checked trace construction');
    expect(result.solution.steps.flatMap((step) => step.lines).join(' ')).toContain('\\cdot\\left(2-\\sqrt{2}\\right)');
  });
  it.each(['ru', 'en'] as const)('shows the exterior trace and all three interior placements of the box section in %s', (locale) => {
    setAppLocale(locale);
    const f = input('supplement1-box-construct-section-hexagon');
    const result = solve(f.task.kind, { ...f.input, method: 'traces' });
    if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a checked box trace construction');
    const { proof, blocks, names, snapshot } = result.diagnostics;
    const { steps } = result.solution;
    expect(steps).toHaveLength(5);
    expect(steps[0].lines[0]).toContain('B\\in [B_{1}X]');
    expect(steps[1].lines).toContain('\\triangle XBP_{1}\\sim\\triangle KAP_{1}');
    expect(steps[1].lines.join(' ')).toContain('\\dfrac{\\overline{BP_{1}}}{\\overline{BA}}=\\dfrac{2}{2+1}=\\dfrac{2}{3}');
    expect(steps[2].lines[0]).toContain('KP_{2}\\parallel LM');
    expect(steps[3].lines[0]).toContain('P_{2}P_{3}\\parallel MP_{1}');
    expect(steps[4].lines[0]).toContain(result.solution.answerTex);
    expect(steps[4].title).toContain('MP₁KP₂P₃L');
    expect(steps[4].cues).not.toContainEqual(expect.objectContaining({ kind: 'point', label: 'X' }));
    expect(result.solution.cues).not.toContainEqual(expect.objectContaining({ kind: 'point', label: 'X' }));
    expect(steps.flatMap((step) => step.lines).join(' ')).not.toMatch(/\\dfrac\{\\dfrac/);
    expect(steps[1].lines.join(' ')).toContain('\\dfrac{1}{2} : \\dfrac{1}{4}=2');
    expect(auditPublishedSolution(result.solution, result.diagnostics, SECTION_EXTENSIONS).gaps).toEqual([]);
    expect(() => assertSectionPresentation(proof, { steps, names: names!, diagnostics: blocks }, snapshot)).not.toThrow();
    readable(result.solution, locale);
  });
  it.each(['ru', 'en'] as const)('pairs the three complete traces of the box triangle with their supporting faces in %s', (locale) => {
    setAppLocale(locale);
    const f = input('school-box-triangular-section');
    const result = solve(f.task.kind, { ...f.input, method: 'synthetic' });
    if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a checked box section');
    const [boundary] = result.solution.steps;
    expect(boundary.note).toContain(
      locale === 'ru'
        ? 'Отрезки A₁B, BD и DA₁ — полные следы секущей плоскости на гранях ABB₁A₁, ABCD и DAA₁D₁ соответственно.'
        : 'Segments A₁B, BD, and DA₁ are the complete traces on faces ABB₁A₁, ABCD, and DAA₁D₁, respectively.',
    );
    expect(boundary.note).toContain(locale === 'ru' ? 'замыкают контур BDA₁' : 'closed cycle BDA₁');
    expect(result.solution.answerTex).toContain('6\\sqrt{26}');
    expect(auditPublishedSolution(result.solution, result.diagnostics, SECTION_EXTENSIONS).gaps).toEqual([]);
  });
  it.each(['ru', 'en'] as const)('establishes the tetrahedron edge crossing and draws both projection segments in %s', (locale) => {
    setAppLocale(locale);
    const f = input('supplement1-tetrahedron-mnk');
    const result = solve(f.task.kind, { ...f.input, method: 'traces' });
    if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a checked tetrahedron trace proof');
    const membership = /^P_\{1\}\\in\[(AD|DA)\]$/;
    const landing = result.solution.steps.find(({ lines }) => lines.some((line) => membership.test(line)));
    if (!landing) throw Error('Missing the interior edge crossing');
    expect(landing.note).toMatch(/отрезки KX и DA пересекаются|segments KX and DA therefore cross/);
    const ratio = landing.lines.findIndex((line) => line.startsWith('\\dfrac{AP_{1}}{P_{1}D}'));
    expect(ratio).toBeGreaterThan(landing.lines.findIndex((line) => membership.test(line)));
    expect(landing.cues).toContainEqual(
      expect.objectContaining({
        kind: 'segment',
        label: expect.stringMatching(/^(AX|XA)$/),
        dashed: true,
      }),
    );
    const angle = result.solution.steps.find(({ title }) => /между плоскостями|between the planes/.test(title));
    expect(angle?.cues).toContainEqual(expect.objectContaining({ kind: 'point', label: 'H₁', keepMarkerClear: true }));
    expect(result.solution.steps.at(-1)?.cues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'segment', label: 'KH' }),
        expect.objectContaining({ kind: 'segment', label: expect.stringMatching(/^(AP₁|P₁A)$/) }),
      ]),
    );
    expect(result.solution.answerTex).toContain('3\\sqrt{41}');
  });
  it('derives the tetrahedron triangle area from congruent cevians and the median altitude', () => {
    const f = reviewedTraceInput('school-tetrahedron-median-plane-area', (task) => {
      task.extras = [{ name: 'M', def: { kind: 'ratio', a: 'B', b: 'C', m: '1', n: '2' } }];
    });
    const result = solve(f.task.kind, { ...f.input, method: 'synthetic' });
    if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a checked tetrahedron triangle proof');
    const { proof, blocks } = result.diagnostics;
    const cevians = proof.applications.find((app) => app.rule === 'metric.equilateral-cevians');
    const area = proof.applications.find((app) => app.id === proof.root.app);
    if (!cevians || !area) throw Error('Missing the common cevian calculation or the area conclusion');
    expect(area.binding).toMatchObject({ kind: 'area.isosceles', vertex: 'M' });
    expect(
      area.premises
        .filter(({ app }) => app === cevians.id)
        .map(({ output }) => output)
        .sort(),
    ).toEqual([0, 1]);
    const cevianStep = result.solution.steps.find((step) => blocks[step.id]?.includes(cevians.id));
    expect(cevianStep?.note).toContain('Треугольники ABM и DBM равны по двум сторонам и углу между ними.');
    expect(cevianStep?.note).toContain('Их стороны AM и DM равны, поэтому достаточно одного применения теоремы косинусов.');
    const areaStep = result.solution.steps.find((step) => blocks[step.id]?.includes(area.id));
    expect(areaStep?.note).toContain('медиана к основанию AD — высота');
    expect(areaStep?.note).toContain('затем умножаем на половину основания');
    expect(result.solution.answerTex).toContain('3\\sqrt{19}');
    expect(auditPublishedSolution(result.solution, result.diagnostics).gaps).toEqual([]);
  });
  it.each(['ru', 'en'] as const)('computes the common equilateral median once in %s', (locale) => {
    setAppLocale(locale);
    const scene = templateScene('tetrahedron', { a: '7' });
    scene.points.push({ id: 'M', name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } });
    const request = assembleSolveInput({ scene, taskKind: 'triangle-area', slots: { tri: ['C', 'M', 'D'] } });
    const result = solve('triangle-area', { ...request, method: 'synthetic' });
    if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a checked tetrahedron triangle proof');
    const rows = result.solution.steps.flatMap(({ lines }) => lines);
    expect(rows.filter((row) => /^(?:CM|DM)\^2=AB\^2/.test(row))).toHaveLength(1);
    expect(rows).toContainEqual(expect.stringMatching(/^(?:CM=DM|DM=CM)=\\dfrac\{7\\sqrt\{3\}\}\{2\}$/));
    expect(rows.filter((row) => row.includes('=\\dfrac{7\\sqrt{3}}{2}=\\dfrac{7\\sqrt{3}}{2}'))).toEqual([]);
    expect(auditPublishedSolution(result.solution, result.diagnostics).gaps).toEqual([]);
    readable(result.solution, locale);
  });
  it('states the proved parallel before transferring perpendicularity', () => {
    const scene = templateScene('pyramid', { n: '4', a: '7', h: '5', origin: 'center' });
    scene.points.push({ id: 'M', name: 'M', role: 'aux', def: { kind: 'ratio', a: 'S', b: 'C', m: '2', n: '3' } });
    const request = assembleSolveInput({ scene, taskKind: 'distance-point-plane', slots: { point: ['M'], plane: ['B', 'C', 'D'] } });
    const result = solve('distance-point-plane', { ...request, method: 'synthetic' });
    if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a checked distance proof');
    const rows = result.solution.steps.flatMap(({ lines }) => lines);
    const parallel = rows.indexOf('MH\\parallel SO');
    expect(parallel).toBeGreaterThanOrEqual(0);
    expect(rows.indexOf('MH\\perp (BCD)')).toBeGreaterThan(parallel);
    const note = result.solution.steps.map(({ note }) => note).join(' ');
    expect(note.match(/по обратной теореме Фалеса/gi)).toHaveLength(1);
    expect(auditPublishedSolution(result.solution, result.diagnostics).gaps).toEqual([]);
    readable(result.solution, 'ru');
  });
  it('explains calculating a Heron area with squared sides', () => {
    const scene = templateScene('general-prism', { baseMode: 'sss', a: '4', b: '5', c: '6', h: '3', foot: 'A' });
    const taskInput = assembleSolveInput({ scene, taskKind: 'triangle-area', slots: { tri: ['A', 'B', 'C'] } });
    const result = solve('triangle-area', { ...taskInput, method: 'synthetic' });
    if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a checked Heron area proof');
    const { proof, blocks } = result.diagnostics;
    const area = proof.applications.find((app) => app.id === proof.root.app);
    expect(area?.binding.kind).toBe('area.heron');
    const calculation = result.solution.steps.find((step) => blocks[step.id]?.includes(proof.root.app));
    expect(calculation?.note).toContain('попарно группируем множители, чтобы считать в квадратах сторон');
    expect(result.solution.answerTex.split(' \\approx ')[0]).toBe('S = \\dfrac{15\\sqrt{7}}{4}');
    expect(auditPublishedSolution(result.solution, result.diagnostics).gaps).toEqual([]);
  });
  it.each([
    ['K', 'L', 'M'],
    ['U', 'V', 'W'],
  ])('uses a checked side ratio to classify the hexagon through %s, %s, %s', (k, l, m) => {
    const f = reviewedTraceInput('supplement1-cube-kind-klm', (task) => {
      task.extras = task.extras!.map((entry) =>
        entry.name === 'K'
          ? { name: k, def: { kind: 'ratio', a: 'A', b: 'B', m: '1', n: '2' } }
          : { ...entry, name: entry.name === 'L' ? l : m },
      );
      task.slots = { plane: [k, l, m] };
      task.statement = '';
    });
    const result = solve(f.task.kind, f.input);
    if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a checked classification proof');
    const { steps, answerText, answerTex } = result.solution;
    expect(steps).toHaveLength(6);
    const { proof } = result.diagnostics;
    const root = proof.applications.find((app) => app.id === proof.root.app)!;
    const claims = root.premises.map(({ app, output }) => proof.applications.find((producer) => producer.id === app)!.outputs[output]);
    expect(claims.map((claim) => claim.kind)).toEqual(['section-boundary', 'convex-polygon', 'directed-scale']);
    expect(proof.applications.some((app) => app.rule === 'metric.pythagoras')).toBe(false);
    expect(steps[0].title).toContain('за ребром');
    expect(steps[0].lines.join(' ')).toContain('C\\in [DX]');
    expect(steps[0].lines.join(' ')).not.toContain('-\\dfrac');
    expect(steps[1].lines.some((line) => line.includes(`\\triangle C_{1}${m}P_{3}\\sim\\triangle C${m}X`))).toBe(true);
    expect(steps.slice(2, 4).every((step) => step.title.startsWith('Параллельный след'))).toBe(true);
    expect(steps.at(-1)?.note).toContain(`${m}P₃ ∥ P₁${k}`);
    expect(steps.at(-1)?.note).toContain('Поэтому многоугольник неправильный');
    expect(answerText).toContain('шестиугольник');
    expect(answerTex).toContain(`${k}P_{1}\\parallel P_{3}${m}`);
    expect(auditPublishedSolution(result.solution, result.diagnostics, SECTION_EXTENSIONS).gaps).toEqual([]);
    readable(result.solution, 'ru');
  });
  it.each(cases)('$id/$method/$locale covers every checked application independently of layout', (cell) => {
    const result = resultFor(cell);
    const assigned = Object.values(result.diagnostics.blocks).flat();
    expect(assigned.length).toBe(new Set(assigned).size);
    expect([...assigned].sort()).toEqual(result.diagnostics.proof.applications.map((a) => a.id).sort());
    for (const step of result.solution.steps.filter((step) =>
      (result.diagnostics.blocks[step.id] ?? []).some((id) =>
        result.diagnostics.proof.applications.some((app) => app.id === id && app.rule === 'section.parallelogram-trace-division'),
      ),
    )) {
      expect(step.lines.some((line) => line.includes('\\cap'))).toBe(true);
      expect(step.lines.some((line) => line.includes('\\sim'))).toBe(true);
      expect(step.lines.some((line) => line.startsWith('p='))).toBe(true);
      expect(step.lines.some((line) => line.startsWith('q='))).toBe(true);
    }
  });
  it.each(cases)('$id/$method/$locale has readable, independently navigable teaching events', (cell) => {
    const result = resultFor(cell);
    readable(result.solution, cell.locale);
  });
});
