import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact } from '../../math/parse';
import { radEq } from '../../math/rad';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { SECTION_RULES } from './registry';
import { solveSection } from './solve';

afterEach(() => setAppLocale('ru'));

describe('trapezoid area in a regular pyramid', () => {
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
    expect(rows.some((row) => row.includes('KH=4\\sqrt{2}'))).toBe(true);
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
    const closesBoundary = foot?.lines.some((line) => line.includes('ABKP_{1}'));
    if (closesBoundary) {
      expect(foot?.title).toMatch(locale === 'ru' ? /Граница сечения ABKP₁.*высоты KH/ : /Boundary of section ABKP₁.*height KH/);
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
