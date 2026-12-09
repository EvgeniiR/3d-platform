/** The trace method shows the face-by-face walk of its certified construction, each trace with its reason, before the metric part. */
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { displayName } from '../math/format';
import { vEq } from '../math/vec3';
import { LIBRARY } from '../tasks/library';
import { inSampledBook, libraryInput } from '../tasks/libraryCorpus.testSupport';
import { physicalRows, STEP_ROW_LIMIT } from './claim/stepRows';
import { sectionTraceProofCertificate } from './sections/traceCertificate';
import { solve } from './solvers';
import { legacyTraces } from './traces.testSupport';

afterEach(() => setAppLocale('ru'));
const traced = (id: string, measure = solve) => {
  const task = LIBRARY.find((entry) => entry.id === id)!;
  const outcome = measure(task.kind, { ...libraryInput(task).input, method: 'traces' });
  if (!outcome.ok) throw Error(outcome.error);
  return outcome.solution;
};

describe('the certified trace walk', () => {
  it('builds a point once and prints no title twice', () => {
    const solution = traced('supplement1-cube-nm-parallel-ab1');
    const defined = solution.steps.flatMap((step) => step.definedPoints ?? (step.defines ? [step.defines] : []));
    expect(new Set(defined).size).toBe(defined.length);
    // A face step of the metric part states what the walk has not (a point outside the plane of a face), never a title twice.
    const titles = solution.steps.map((step) => step.title);
    expect(new Set(titles).size).toBe(titles.length);
  });

  it('measures the interior box section by three lengths derived from the traces', () => {
    const task = LIBRARY.find((entry) => entry.id === 'supplement1-cube-parallel-d1cek')!;
    const outcome = solve(task.kind, { ...libraryInput(task).input, method: 'traces' });
    if (!outcome.ok) throw Error(outcome.error);
    const { solution, diagnostics } = outcome;
    expect(solution.argument).toBe('school');
    expect(solution.answerTex).toContain('4\\sqrt{21}');
    expect(solution.route).toEqual({ kind: 'traces', sections: [] });
    expect(solution.steps.length).toBeLessThanOrEqual(9);
    expect(diagnostics?.kind).toBe('semantic-proof');
    if (diagnostics?.kind !== 'semantic-proof') return;
    expect(diagnostics.proof.applications.some(({ rule }) => rule === 'section.area-parallelogram')).toBe(true);
    expect(solution.steps.flatMap(({ definedPoints, defines }) => definedPoints ?? (defines ? [defines] : [])).sort()).toEqual([
      'M',
      'P₁',
      'P₂',
      'P₃',
    ]);
    const final = solution.steps.at(-1);
    expect(final?.lines.some((line) => line.includes('4\\sqrt{21}'))).toBe(true);
    expect(final?.cues.some((cue) => cue.kind === 'polygon')).toBe(true);
  });

  it.each([
    { m: '1', n: '1', distance: '2', thirdShare: '\\dfrac{1}{3}', intercept: '\\dfrac{4}{3}', area: '\\dfrac{4\\sqrt{14}}{3}' },
    {
      m: '2',
      n: '3',
      distance: '\\dfrac{8}{5}',
      thirdShare: '\\dfrac{2}{7}',
      intercept: '\\dfrac{8}{7}',
      area: '\\dfrac{16\\sqrt{78}}{35}',
    },
  ])('reads corner-cut side vectors from the trace shares for CM : MD = $m : $n', ({ m, n, distance, thirdShare, intercept, area }) => {
    const source = LIBRARY.find(({ id }) => id === 'supplement1-cube-mc1-parallel-bd1')!;
    const task = m === n ? source : { ...source, extras: [{ name: 'M', def: { kind: 'ratio' as const, a: 'C', b: 'D', m, n } }] };
    const { input } = libraryInput(task);
    const outcome = solve('section', { ...input, method: 'traces' });
    if (!outcome.ok) throw Error(outcome.error);
    const { solution } = outcome;
    expect(solution.argument).toBe('traces-coordinate');
    expect(solution.answerTex).toContain(area);
    const sides = solution.steps.at(-2)!;
    expect(sides.id).toBe('traces-corner-triangle-vectors');
    expect(sides.lines).toContain('\\overrightarrow{MP_{1}}=\\left(-' + distance + ';\\ ' + intercept + ';\\ 0\\right)');
    expect(sides.lines).toContain('\\overrightarrow{MC_{1}}=\\left(-' + distance + ';\\ 0;\\ 4\\right)');
    expect(solution.steps.flatMap(({ lines }) => lines)).toContain('\\dfrac{CP_{1}}{CB}=\\dfrac{CX}{CD_{1}}=' + thirdShare);
    expect(solution.steps.some(({ id }) => id === 'section-ratio-P1' || id.startsWith('traces-coordinate'))).toBe(false);
    expect(
      solution.steps
        .at(-1)
        ?.cues.filter((cue) => cue.kind === 'point')
        .map(({ label }) => label),
    ).toEqual(['M', 'P₁', 'C₁']);
    expect(
      solution.steps
        .at(-1)
        ?.cues.filter((cue) => cue.kind === 'vector')
        .map(({ label }) => label),
    ).toEqual(['MP₁', 'MC₁']);
  });

  it.each([
    ['supplement1-cube-kl-parallel-bd1', 'traces-trapezoid-vectors', '\\dfrac{9\\sqrt{26}}{2}', 12],
    ['supplement1-parallelogram-pyramid-abk', 'traces-trapezoid-transverse-coordinates', '\\dfrac{32\\sqrt{3}}{3}', 9],
  ] as const)('reuses the constructed trace to measure %s', (id, metricId, exact, stepLimit) => {
    const solution = traced(id, metricId === 'traces-trapezoid-transverse-coordinates' ? legacyTraces : solve);
    expect(solution.argument).toBe('traces-coordinate');
    expect(solution.answerTex?.split(' \\approx')[0]).toBe(`S = ${exact}`);
    expect(solution.steps.length).toBeLessThanOrEqual(stepLimit);
    const metric = solution.steps.findIndex(({ id }) => id === metricId);
    const closing = solution.steps.findIndex(({ id }) => id === 'traces-close');
    expect(closing).toBeGreaterThanOrEqual(0);
    expect(metric).toBeGreaterThan(closing);
    expect(solution.steps.slice(metric).every(({ lines }) => physicalRows(lines) <= STEP_ROW_LIMIT)).toBe(true);
    expect(solution.steps.some(({ id }) => id === 'traces-cutting-plane-normal' || id === 'traces-ratio-corners')).toBe(false);
    if (metricId === 'traces-trapezoid-transverse-coordinates') {
      const trace = solution.steps[closing];
      expect(closing).toBe(0);
      expect(trace.lines).toContain('\\triangle SKP_{1}\\sim\\triangle SCD');
      expect(trace.lines.some((line) => line.includes('\\dfrac{SP_{1}}{SD}=\\dfrac{SK}{SC}'))).toBe(true);
      expect(solution.steps[closing + 1].lines[0]).toMatch(/^A=\(0;0;0\).*\\overrightarrow\{AB\}$/);
      const projection = solution.steps[metric];
      expect(projection.lines.some((line) => line.includes('\\dfrac{AT}{AC}') && line.endsWith('=\\dfrac{2}{3}'))).toBe(true);
      const area = solution.steps.at(-1)!;
      expect(area.definedPoints ?? [area.defines]).toContain('H');
      expect(area.cues.some((cue) => cue.kind === 'segment' && cue.label === 'KH')).toBe(true);
      const projectionPoint = projection.cues.find((cue) => cue.kind === 'point' && cue.label === 'T');
      if (projectionPoint?.kind !== 'point') throw Error('Expected the base projection of K');
      expect(area.cues.some((cue) => cue.kind === 'angle' && vEq(cue.at, projectionPoint.at))).toBe(true);
    }
  });

  it.each([false, true])('replays the perpendicular section diagonals from their source shares (varied share: %s)', (varied) => {
    const source = LIBRARY.find(({ id }) => id === 'supplement1-pyramid-mc-parallel-bd')!;
    const task = varied
      ? {
          ...source,
          template: { ...source.template, params: { ...source.template.params, a: '8', h: '9' } },
          extras: [{ name: 'M', def: { kind: 'ratio' as const, a: 'B', b: 'S', m: '1', n: '2' } }],
          slots: { plane: { refs: ['C', 'M', 'D', 'B'], form: 'parallel-line' as const } },
        }
      : source;
    const { input } = libraryInput(task);
    const outcome = solve('section', { ...input, method: 'traces' });
    if (!outcome.ok) throw Error(outcome.error);
    const { diagnostics, solution } = outcome;
    if (diagnostics?.kind !== 'semantic-proof' || !diagnostics.snapshot) throw Error('Expected independently replayed section area');
    expect(solution.argument).toBe('school');
    expect(solution.answerTex?.split(' \\approx')[0]).toBe(varied ? 'S = 4\\sqrt{82}' : 'S = 6\\sqrt{6}');
    expect(diagnostics.derivation?.gaps).toEqual([]);
    expect(diagnostics.proof.applications.some(({ rule }) => rule === 'section.area-perpendicular-diagonals')).toBe(true);
    const certificate = sectionTraceProofCertificate(diagnostics.snapshot, diagnostics.proof);
    expect(certificate?.events.some(({ event }) => event.kind === 'parallel')).toBe(true);
    expect(certificate?.events.some(({ event }) => event.kind === 'join')).toBe(true);
    if (!varied) expect(diagnostics.proof.quality?.cost).toBeLessThanOrEqual(66);
  });

  it('groups the radical sum in the trace equation for a square pyramid with exact varied dimensions', () => {
    const task = LIBRARY.find(({ id }) => id === 'supplement1-pyramid-mc-parallel-bd')!;
    const { input } = libraryInput({
      ...task,
      template: { ...task.template, params: { ...task.template.params, a: '3+sqrt(2)', h: '2' } },
    });
    const outcome = legacyTraces('section', { ...input, method: 'traces', scale: null });
    if (!outcome.ok) throw Error(outcome.error);
    const equation = outcome.solution.steps.find(({ id }) => id === 'traces-cutting-plane');
    expect(equation?.lines).toContain('f(x;y;z)=x+y+\\left(3+\\sqrt{2}\\right)z-\\left(3+\\sqrt{2}\\right),\\quad \\alpha:\\ f=0');
  });

  it('uses the same section altitude in the area card', () => {
    const task = LIBRARY.find((entry) => entry.id === 'supplement1-cube-nm-parallel-ab1')!;
    const outcome = solve(task.kind, { ...libraryInput(task).input, method: 'traces' });
    if (!outcome.ok || outcome.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a checked section altitude');
    const { steps } = outcome.solution;
    const { proof, blocks, names } = outcome.diagnostics;
    const three = proof.applications.find(({ binding }) => binding.kind === 'perpendicular.three');
    const boundary = proof.applications.find(({ binding }) => binding.kind === 'section.boundary');
    if (three?.binding.kind !== 'perpendicular.three' || !boundary || !names)
      throw Error('Expected the section and its projected altitude');
    const { point, foot, projection, line } = three.binding;
    expect(displayName(names[point])).toBe('N');
    expect(displayName(names[projection])).toBe('A₁');
    expect(line.map((id) => displayName(names[id])).sort()).toEqual(['M', 'P₁']);
    const closes = steps.findIndex(({ id }) => blocks[id].includes(boundary.id));
    const introduction = proof.applications.find(({ introduces }) => introduces.includes(foot));
    expect(closes).toBeGreaterThanOrEqual(0);
    expect(steps.findIndex(({ id }) => introduction && blocks[id].includes(introduction.id))).toBeGreaterThan(closes);
    const altitudeRow = /^A_\{1\}H=\\dfrac\{(MP_\{1\}|P_\{1\}M)\}\{2\}/;
    expect(steps.some(({ lines }) => lines.some((row) => altitudeRow.test(row)))).toBe(true);
    const area = steps.at(-1)!;
    expect(
      area.cues.some(
        (cue) =>
          cue.kind === 'segment' &&
          ((vEq(cue.from, proof.points[point]) && vEq(cue.to, proof.points[foot])) ||
            (vEq(cue.from, proof.points[foot]) && vEq(cue.to, proof.points[point]))),
      ),
    ).toBe(true);
  });
  it('is a sweep over the school sections: a school trace solution never defines a point twice or repeats a title', () => {
    // The default tier takes the sampled school sections (`inSampledBook`); `DEEP=1` takes all of them.
    for (const task of LIBRARY.filter(
      (entry) => (entry.kind === 'section' || entry.kind === 'section-kind') && /^school-/.test(entry.id),
    ).filter(inSampledBook)) {
      const outcome = solve(task.kind, { ...libraryInput(task).input, method: 'traces' });
      if (!outcome.ok || outcome.solution.argument !== 'school') continue;
      const steps = outcome.solution.steps;
      const defined = steps.flatMap((step) => step.definedPoints ?? (step.defines ? [step.defines] : []));
      expect(new Set(defined).size, task.id).toBe(defined.length);
      expect(new Set(steps.map((step) => step.title)).size, task.id).toBe(steps.length);
    }
  }, 120_000);
});
