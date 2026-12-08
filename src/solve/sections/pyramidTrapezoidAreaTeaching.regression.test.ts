import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact } from '../../math/parse';
import { radEq } from '../../math/rad';
import { vEq } from '../../math/vec3';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { SECTION_RULES } from './registry';
import { solveSection } from './solve';

afterEach(() => setAppLocale('ru'));

describe('trapezoid area in a regular pyramid', () => {
  it.each([
    [['A', 'B', 'M'], 'C', '6', '4', '1/2', '7857/16'],
    [['B', 'C', 'M'], 'D', '7', '5', '2/5', '7925701/10000'],
  ] as const)('builds the section altitude through the base projection on %j', (plane, end, a, h, t, squaredArea) => {
    const task = findLibraryTask('school-pyramid4-trapezoid-section')!;
    const loaded = loadLibraryTask({ ...task, template: { ...task.template, params: { ...task.template.params, a, h } } });
    if (!loaded.ok) throw Error(loaded.error);
    const { scene, slots } = loaded.loaded;
    if (t !== '1/2') scene.points.find(({ name }) => name === 'M')!.def = { kind: 'on-line', a: 'S', b: end, t };
    const input = assembleSolveInput({ scene, slots: { ...slots, plane: [...plane] }, taskKind: 'section' });
    const result = solveSection({ ...input, method: 'synthetic' }, 'section');
    if (result.status !== 'proved') throw Error(result.status);
    expect(radEq(result.squaredArea, parseExact(squaredArea))).toBe(true);
    expect(result.derivation.gaps).toEqual([]);
    const rules = result.proof.applications.map(({ rule }) => rule);
    expect(rules).toContain('projection.division');
    expect(rules).toContain('perpendicular.three');
    expect(rules.filter((rule) => rule === 'metric.pythagoras')).toHaveLength(1);
    expect(rules).not.toContain('metric.affine-length');
    expect(result.visibleSteps).toBeLessThanOrEqual(5);
  });

  it.each([
    ['ru', 'traces', /по теореме о трёх перпендикулярах/],
    ['en', 'synthetic', /theorem of three perpendiculars/i],
  ] as const)('uses a right triangle through the base projection in %s by %s', (locale, method, perpendiculars) => {
    setAppLocale(locale);
    const { input } = libraryInput(findLibraryTask('supplement1-pyramid-abk')!);
    const result = solveSection({ ...input, method }, 'section');
    if (result.status !== 'proved') throw Error(result.status);
    expect(radEq(result.squaredArea, parseExact('512'))).toBe(true);
    const rules = result.proof.applications.map(({ rule }) => rule);
    expect(rules).toContain('projection.division');
    expect(rules).toContain('perpendicular.three');
    expect(rules.filter((rule) => rule === 'metric.pythagoras')).toHaveLength(1);
    expect(rules).not.toContain('metric.affine-length');
    expect(result.derivation.gaps).toEqual([]);
    const steps = result.solution.steps;
    const rows = steps.flatMap(({ lines }) => lines);
    expect(steps.some(({ note }) => perpendiculars.test(note ?? ''))).toBe(true);
    expect(rows.some((row) => row.startsWith('KT=') && row.endsWith('=4'))).toBe(true);
    expect(rows.some((row) => row.startsWith('TH=') && row.endsWith('=4'))).toBe(true);
    expect(rows.some((row) => row.startsWith('KH=\\sqrt{KT^{2}+TH^{2}}') && row.endsWith('=4\\sqrt{2}'))).toBe(true);
    const close = steps.findIndex(({ lines }) => lines.some((line) => line.includes('\\cap (ABK)=ABKP_{1}')));
    const centre = steps.findIndex(({ lines }) => lines.some((line) => line.includes('O=AC\\cap BD')));
    const projection = steps.findIndex(({ lines }) => lines.some((line) => line.startsWith('\\dfrac{AT}{AC}=\\tfrac12')));
    expect(close).toBe(0);
    expect(centre).toBe(close + 1);
    expect(projection).toBe(centre + 1);
    expect(steps[projection].lines.at(-1)).toContain('=\\dfrac{2}{3}');
    const defined = (step: (typeof steps)[number]) => step.definedPoints ?? (step.defines ? [step.defines] : []);
    expect(steps.filter((step) => defined(step).includes('T'))).toEqual([steps[projection]]);
    const heightStep = steps[projection + 1];
    expect(defined(heightStep)).toContain('H');
    const perpendicular = heightStep.lines.findIndex((line) => line.startsWith('KH\\perp AB'));
    expect(perpendicular).toBeGreaterThanOrEqual(0);
    expect(perpendicular).toBeLessThan(heightStep.lines.findIndex((line) => line.startsWith('KH=\\sqrt')));
  });

  it('keeps the contour, midpoint and projected height in order when the pyramid is resized and renamed', () => {
    setAppLocale('en');
    const task = findLibraryTask('supplement1-pyramid-abk')!;
    const loaded = loadLibraryTask({ ...task, template: { ...task.template, params: { ...task.template.params, a: '12', h: '12' } } });
    if (!loaded.ok) throw Error(loaded.error);
    const { scene, slots, statement } = loaded.loaded;
    const names: Readonly<Record<string, string>> = { A: 'E', B: 'F', C: 'G', D: 'J', K: 'V', S: 'W' };
    const renamed = { ...scene, points: scene.points.map((point) => ({ ...point, name: names[point.name] ?? point.name })) };
    const input = assembleSolveInput({
      scene: renamed,
      slots,
      taskKind: 'section',
      statement: { mode: 'scene', nodes: statement, edited: false, generator: { kind: 'library', taskId: task.id } },
    });
    const result = solveSection({ ...input, method: 'traces' }, 'section');
    if (result.status !== 'proved') throw Error(result.status);
    expect(radEq(result.squaredArea, parseExact('8192'))).toBe(true);
    expect(result.derivation.gaps).toEqual([]);
    const { steps } = result.solution;
    expect(steps[0].lines).toContain('\\triangle WVP_{1}\\sim\\triangle WGJ');
    expect(steps[1].lines.some((line) => line.includes('O=EG\\cap FJ'))).toBe(true);
    expect(steps[2].lines.some((line) => line.startsWith('\\dfrac{ET}{EG}=\\tfrac12') && line.endsWith('=\\dfrac{2}{3}'))).toBe(true);
    const height = steps.find(({ lines }) => lines.some((line) => line.startsWith('VH=\\sqrt{VT^{2}+TH^{2}}')));
    expect(height?.lines.some((line) => line.endsWith('=8\\sqrt{2}'))).toBe(true);
    const three = result.proof.applications.find(({ binding }) => binding.kind === 'perpendicular.three')?.binding;
    if (three?.kind !== 'perpendicular.three') throw Error('Expected the checked trapezoid altitude');
    const point = result.proof.points[three.point];
    const foot = result.proof.points[three.foot];
    expect(
      height?.cues.some(
        (cue) => cue.kind === 'segment' && ((vEq(cue.from, point) && vEq(cue.to, foot)) || (vEq(cue.to, point) && vEq(cue.from, foot))),
      ),
    ).toBe(true);
  });

  it.each([
    ['S', 'C', '2/5', '67473/125'],
    ['C', 'S', '3/8', '2806245/4096'],
  ])('uses the checked share from %s towards %s at %s', (a, b, t, squaredArea) => {
    const fixture = loadLibraryTask(findLibraryTask('supplement1-pyramid-abk')!);
    if (!fixture.ok) throw Error(fixture.error);
    const { scene, slots } = fixture.loaded;
    scene.points.find(({ name }) => name === 'K')!.def = { kind: 'on-line', a, b, t };
    const input = assembleSolveInput({ scene, slots, taskKind: 'section' });
    const result = solveSection({ ...input, method: 'traces' }, 'section');
    if (result.status !== 'proved') throw Error(result.status);
    expect(radEq(result.squaredArea, parseExact(squaredArea))).toBe(true);
    expect(result.proof.applications.some(({ rule }) => rule === 'projection.division')).toBe(true);
  });

  it.each([
    ['ru', 'traces', /теореме Стюарта/, /^Построение высоты KH/],
    ['en', 'synthetic', /Stewart's theorem/, /^Constructing the height KH/],
  ] as const)('keeps the cevian argument available in %s by %s', (locale, method, theorem, heightTitle) => {
    setAppLocale(locale);
    const { input } = libraryInput(findLibraryTask('supplement1-pyramid-abk')!);
    const rules = SECTION_RULES.filter(({ id }) => id !== 'projection.division');
    const result = solveSection({ ...input, method }, 'section', { rules });
    if (result.status !== 'proved' || result.kind !== 'section') throw Error(result.status);
    expect(radEq(result.squaredArea, parseExact('512'))).toBe(true);
    const proofs = result.proof.applications.map(({ rule }) => rule);
    expect(proofs.filter((rule) => rule === 'metric.pythagoras')).toHaveLength(2);
    expect(proofs).toContain('metric.affine-length');

    const steps = result.solution.steps;
    const rows = steps.flatMap(({ lines }) => lines);
    const similarity = steps.find(({ note }) => /подобны|similar/.test(note ?? ''));
    expect(similarity?.lines.some((line) => line.startsWith('KP_{1}=') && line.endsWith('=2'))).toBe(true);
    expect(steps.some(({ note }) => /SC = SD.*SB = SA.*CB = DA/.test(note ?? ''))).toBe(true);
    expect(rows.filter((line) => /(?:BS|CS)\\right\)\^2=/.test(line))).toHaveLength(1);
    expect(rows.some((line) => /(?:BS=CS|CS=BS)=3\\sqrt\{6\}/.test(line))).toBe(true);
    const foot = steps.find((step) => step.defines === 'H' || step.definedPoints?.includes('H'));
    const closesBoundary = foot?.lines.some((line) => line.includes('\\cap '));
    if (closesBoundary) {
      expect(foot?.title).toMatch(locale === 'ru' ? /Граница сечения .*высоты KH/ : /Boundary of section .*height KH/);
      expect(foot?.lines.some((line) => /(?:ABKP_\{1\}|BAP_\{1\}K)$/.test(line))).toBe(true);
    } else {
      expect(foot?.title).toMatch(heightTitle);
    }
    const cevian = steps.find(({ note }) => theorem.test(note ?? ''));
    expect(cevian?.note).toMatch(/∠(?:SKB|BKS)/);
    expect(cevian?.note).toMatch(/∠(?:BKC|CKB)/);
    const segments = cevian?.cues.flatMap((cue) => (cue.kind === 'segment' && cue.label ? [cue.label] : []));
    expect(segments?.some((label) => /^(?:SK|KS)(?: |$)/.test(label))).toBe(true);
    expect(segments?.some((label) => /^(?:KC|CK)(?: |$)/.test(label))).toBe(true);
    expect(segments?.some((label) => /^(?:BK|KB)(?: |$)/.test(label))).toBe(true);
  });
});
