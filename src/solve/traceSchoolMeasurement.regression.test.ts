/** Real source tasks through public dispatch; frozen complete trace yardsticks stay unchanged. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToString } from 'katex';
import { setAppLocale } from '../i18n/locale';
import { findLibraryTask } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { solve } from './solvers';
import { sectionInput } from './sections/prepare.testSupport';
import { schoolTraceMeasurement } from './traceSchoolMeasurement';
import * as sections from './sections/solve';
import { sectionTraceProofCertificate } from './sections/traceCertificate';
import { routeKey } from './routes';
import { measureTraceSection, proveTraceVertices } from './traceMeasurement';
import { solveTraces } from './traces';

afterEach(() => {
  setAppLocale('ru');
  vi.restoreAllMocks();
});
describe('complete school trace measurement', () => {
  it('preserves a supported saved route and marks a fallback from an unavailable route', () => {
    vi.spyOn(sections, 'solvePreparedSection').mockReturnValue({ status: 'not-found', reason: 'search' } as never);
    const input = { ...sectionInput('pyramid'), method: 'traces' as const, route: { kind: 'traces' as const, sections: [] } };
    const result = schoolTraceMeasurement('section', input);
    expect(result?.ok).toBe(true);
    if (!result?.ok) throw Error('The explicitly requested face route must remain independent');
    expect(routeKey(result.solution.route!)).toBe('traces:');
    expect(result.solution.steps.some((step) => step.id === 'traces-coordinate-frame')).toBe(true);
    expect(result.diagnostics).toBeUndefined();
    const diagonal = {
      kind: 'traces' as const,
      sections: [
        ['S', 'B', 'D'],
        ['S', 'A', 'C'],
      ],
    };
    const continued = schoolTraceMeasurement('section', { ...input, route: diagonal });
    expect(continued?.ok).toBe(true);
    if (!continued?.ok) throw Error('The legacy route fallback must remain explicitly identified');
    expect(routeKey(continued.solution.route!)).toBe('traces:');
    expect(continued.solution.routeFallback).toBe(true);
    expect(continued.solution.argument).toBe('traces-coordinate');
    expect(continued.diagnostics).toBeUndefined();
  });

  it('identifies the coordinate continuation when a school attempt cannot finish', () => {
    vi.spyOn(sections, 'solvePreparedSection').mockReturnValue({ status: 'not-found', reason: 'search' } as never);
    const outcome = schoolTraceMeasurement('section', { ...sectionInput(), method: 'traces' });
    expect(outcome?.ok && outcome.solution.argument).toBe('traces-coordinate');
    expect(outcome?.ok && outcome.diagnostics).toBeUndefined();
  });
});

describe('trapezoid area after trace construction', () => {
  it.each([
    ['supplement1-prism-kb1c1-oblique-base', false, '\\dfrac{35\\sqrt{3}}{2}', 'right'],
    ['supplement1-prism-kb1c1-oblique-base', true, '\\dfrac{20\\sqrt{183}}{9}', 'right'],
    ['supplement1-pyramid-kl-parallel-sc', false, '\\dfrac{7\\sqrt{327}}{12}', 'shares'],
    ['supplement1-pyramid-kl-parallel-sc', true, '\\dfrac{99\\sqrt{111}}{100}', 'shares'],
  ] as const)('%s with a changed division (%s) uses the traced bases and one height', (id, changed, expected, reading) => {
    if (changed) setAppLocale('en');
    const task = findLibraryTask(id)!;
    const source = changed
      ? {
          ...task,
          extras: task.extras?.map((point) =>
            point.def.kind === 'ratio'
              ? { ...point, def: { ...point.def, m: reading === 'right' ? '1' : '2', n: reading === 'right' ? '2' : '3' } }
              : point,
          ),
        }
      : task;
    const input = { ...libraryInput(source).input, method: 'traces' as const };
    const result = solve('section', input);
    if (!result.ok) throw Error(result.error);
    const { solution } = result;
    const area = solution.steps.at(-1)!;
    expect(solution.answerTex.split(' \\approx ')[0]).toBe(`S = ${expected}`);
    expect(area.lines.at(-1)).toContain(expected);
    expect(area.cues.filter(({ kind }) => kind === 'point').length).toBeGreaterThanOrEqual(4);
    for (const line of area.lines) expect(() => renderToString(line, { throwOnError: true })).not.toThrow();
    const pointLabels = (cueStep: typeof area | undefined) =>
      cueStep?.cues.flatMap((cue) => (cue.kind === 'point' ? [cue.label] : [])) ?? [];
    if (reading === 'right') {
      expect(solution.steps.length).toBeLessThanOrEqual(11);
      expect(solution.argument).toBe('school');
      if (result.diagnostics?.kind !== 'semantic-proof') throw Error('Missing checked right trapezoid');
      expect(result.diagnostics.derivation?.gaps).toEqual([]);
      const apps = result.diagnostics.proof.applications;
      const measure = apps.find(({ binding }) => binding.kind === 'section.area-parallel-bases');
      expect(measure?.binding).toMatchObject({ vertex: 'B1' });
      expect(apps.some(({ rule }) => rule === 'metric.pythagoras-converse')).toBe(true);
      expect(solution.steps.flatMap(({ lines }) => lines).some((line) => line.startsWith('AC\\cos\\angle BAC='))).toBe(true);
      if (!changed) {
        expect(result.diagnostics.proof.quality?.cost).toBeLessThanOrEqual(36);
        expect(apps.filter(({ rule }) => rule === 'metric.equal-segment')).toHaveLength(2);
        const leg = solution.steps.find(({ lines }) => lines.includes('BB_{1}=AA_{1}=4'));
        const bases = solution.steps.find(({ lines }) => lines.includes('B_{1}C_{1}=BC=5\\sqrt{3}'));
        expect(leg?.note).toContain('Перенос между основаниями даёт BB₁ = AA₁');
        expect(bases?.note).toContain('Перенос между основаниями даёт B₁C₁ = BC');
        expect(bases?.note).toContain('KP₁ через отношение длин при подобии');
      }
      expect(area.cues.some(({ kind }) => kind === 'angle')).toBe(true);
      expect(area.lines.filter((line) => line.includes('\\times'))).toHaveLength(0);
    } else {
      if (result.diagnostics?.kind !== 'semantic-proof' || !result.diagnostics.snapshot)
        throw Error('The two face traces and their area must belong to the same checked proof');
      const { proof, snapshot, derivation } = result.diagnostics;
      const certificate = sectionTraceProofCertificate(snapshot, proof);
      expect(certificate?.cycle).toHaveLength(4);
      expect(derivation?.gaps).toEqual([]);
      if (changed) expect(solution.steps.map(({ title, note }) => `${title} ${note ?? ''}`).join(' ')).not.toMatch(/[А-Яа-яЁё]/);
      const rules = proof.applications.map(({ rule }) => rule);
      expect(rules).toContain('section.area-parallel-bases');
      expect(rules).toContain('metric.foot-line-lengths');
      const similarities = proof.applications.filter(({ rule }) => rule === 'section.thales' || rule === 'section.thales-converse');
      expect(similarities.length).toBeGreaterThanOrEqual(2);
      if (!changed) expect(proof.quality?.cost).toBeLessThanOrEqual(75);

      const fallback = solveTraces('section', input, measureTraceSection, proveTraceVertices);
      if (!fallback.ok) throw Error(fallback.error);
      const { steps } = fallback.solution;
      const [construction, boundary] = steps;
      const fallbackArea = steps.at(-1)!;
      expect(fallback.solution.answerTex).toBe(solution.answerTex);
      expect(steps.length).toBeLessThanOrEqual(11);
      expect(construction.id).toBe('traces-section-paired-triangles');
      expect(construction.definedPoints).toEqual(expect.arrayContaining(['P₁', 'P₂']));
      expect(construction.lines.filter((line) => line.includes('\\sim'))).toHaveLength(2);
      expect(construction.lines).toContain(
        `\\dfrac{AP_{2}}{AC}=\\dfrac{KP_{2}}{SC}=\\dfrac{AK}{AS}=${changed ? '\\dfrac{3}{5}' : '\\dfrac{2}{3}'}`,
      );
      expect(boundary.id).toBe('traces-close');
      const upper = steps.find(({ lines }) => lines.some((line) => line.startsWith('S=(0;0;h)')));
      expect(pointLabels(upper)).toContain('O');
      expect(fallbackArea.cues.filter((cue) => cue.kind === 'vector').map((cue) => cue.label)).toEqual(
        expect.arrayContaining(['SC', 'P₂P₁']),
      );
      expect(fallbackArea.note).toContain(
        changed ? 'component of vector P₂P₁ perpendicular to the bases' : 'составляющей вектора P₂P₁, перпендикулярной основаниям',
      );
      expect(fallbackArea.lines.filter((line) => line.includes('\\times'))).toHaveLength(1);
      expect(steps.some(({ id }) => id === 'traces-given-divisions')).toBe(false);
    }
  });
});

describe('section shape from parallel traced bases', () => {
  const cube = () => findLibraryTask('supplement1-cube-kind-kl-parallel-bd1')!;

  it.each([
    ['2', '1', '1', '2', false],
    ['3', '2', '2', '3', true],
  ] as const)('classifies the section from the base ratio for division %s to %s', (m, n, numerator, denominator, box) => {
    const task = cube();
    const source = {
      ...task,
      ...(box ? { template: { id: 'box' as const, params: { a: '8', b: '5', c: '10' } } } : {}),
      extras: task.extras?.map((point) => (point.def.kind === 'ratio' ? { ...point, def: { ...point.def, m, n } } : point)),
    };
    const result = solve('section-kind', { ...libraryInput(source).input, method: 'traces' });
    if (!result.ok) throw Error(result.error);
    const { steps, answerTex, argument } = result.solution;
    const conclusion = steps.at(-1);
    expect(conclusion?.id).toBe('traces-section-trapezoid-kind');
    expect(conclusion?.lines).toEqual([`\\dfrac{LP_{2}}{KP_{1}}=\\dfrac{${numerator}}{${denominator}}\\ne 1`, answerTex]);
    expect(conclusion?.note).toContain('В параллелограмме противоположные стороны равны');
    expect(conclusion?.cues?.flatMap((cue) => (cue.kind === 'segment' ? [cue.label] : []))).toEqual(['KP₁', 'LP₂']);
    expect(steps.some(({ id }) => id.startsWith('traces-coordinate-'))).toBe(false);
    expect(argument).toBeUndefined();
    const [midline, symmetry, similar, close] = steps;
    expect(steps).toHaveLength(5);
    expect(midline.id).toBe('traces-section-face-centre');
    expect(midline.cues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'segment', label: 'BD₁' }),
        expect.objectContaining({ kind: 'segment', label: 'B₁D₁' }),
        expect.objectContaining({ kind: 'segment', label: 'KX' }),
      ]),
    );
    expect(symmetry.id).toBe('traces-section-reflected-trace');
    expect(symmetry.lines).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/\\cap\[A_\{1\}B_\{1\}\]=P_\{1\}/),
        expect.stringMatching(/^B_\{1\}P_\{1\}=D_\{1\}L=/),
      ]),
    );
    expect(similar.id).toBe('traces-section-opposite-face-similarity');
    expect(similar.lines.at(-1)).toContain(`C_{1}P_{2}=\\dfrac{${numerator}}{${denominator}}\\cdot B_{1}K`);
    expect(close.id).toBe('traces-close');
    expect(conclusion?.dependsOn).toEqual([close.id]);
  });

  it('retains the stronger classification when the traced sides have equal lengths', () => {
    const task = cube();
    const source = {
      ...task,
      extras: task.extras?.map((point) => (point.def.kind === 'ratio' ? { ...point, def: { ...point.def, m: '1', n: '1' } } : point)),
    };
    const result = solve('section-kind', { ...libraryInput(source).input, method: 'traces' });
    if (!result.ok) throw Error(result.error);
    expect(result.solution.answerText).toContain('прямоугольник');
    expect(result.solution.steps.some(({ id }) => id === 'traces-section-trapezoid-kind')).toBe(false);
  });

  it('explains why unequal parallel sides suffice in the replayed school proof', () => {
    const task = findLibraryTask('supplement1-pyramid-kind-kl-parallel-sc')!;
    const result = solve('section-kind', { ...libraryInput(task).input, method: 'traces' });
    if (!result.ok) throw Error(result.error);
    expect(result.solution.argument).toBe('school');
    expect(result.solution.steps.at(-1)?.note).toContain('его противоположные стороны равны');
    const comparison = result.solution.steps.find(
      ({ cues }) =>
        cues.some((cue) => cue.kind === 'segment' && cue.color === 'a' && cue.label === 'KP₂') &&
        cues.some((cue) => cue.kind === 'segment' && cue.color === 'b' && cue.label === 'LP₁'),
    );
    expect(comparison?.lines.some((line) => line.includes('KP_{2}') && line.includes('LP_{1}') && line.includes('\\ne'))).toBe(true);
  });
});
