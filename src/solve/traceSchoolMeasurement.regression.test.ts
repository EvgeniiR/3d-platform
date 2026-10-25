/** Real source tasks through public dispatch; frozen complete trace yardsticks stay unchanged. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToString } from 'katex';
import { setAppLocale } from '../i18n/locale';
import { plainName } from '../math/format';
import { vEq } from '../math/vec3';
import { radEq, radFromRat } from '../math/rad';
import { rat, ratAdd, ratMul, ratSub } from '../math/rational';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { LIBRARY } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { sectionInput } from './sections/prepare.testSupport';
import { solve } from './solvers';
import { traceConstruction } from './traces';
import { schoolTraceMeasurement } from './traceSchoolMeasurement';
import * as sections from './sections/solve';
import { routeKey } from './routes';
import { localesFor } from '../test/deep.testSupport';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;

afterEach(() => {
  setAppLocale('ru');
  vi.restoreAllMocks();
});
const sources = [
  { task: 'supplement1-cube-parallel-a1bc1', family: 'cube', ceiling: 14, answer: '26\\sqrt{3}' },
  { task: 'supplement1-pyramid-mc-parallel-bd', family: 'pyramid', ceiling: 6, answer: '6\\sqrt{6}' },
] as const;

describe('complete school trace measurement', () => {
  it.each(sources)(
    '$task preserves a checked full argument in both languages',
    ({ task, ceiling, answer }) => {
      for (const locale of localesFor(localeTurn++)) {
        setAppLocale(locale);
        const input = { ...libraryInput(LIBRARY.find((entry) => entry.id === task)!).input, method: 'traces' as const };
        const legacy = traceConstruction(input);
        if (!legacy.ok) throw Error(legacy.error);
        const result = solve('section', input);
        expect(
          result.ok,
          JSON.stringify(result, (_k, v) => (typeof v === 'bigint' ? String(v) : v)),
        ).toBe(true);
        if (!result.ok) return;
        expect(result.solution.steps.length).toBeLessThanOrEqual(ceiling);
        expect(result.solution.answerTex).toContain(answer);
        expect(
          result.solution.steps
            .slice(0, -1)
            .flatMap((step) => step.lines)
            .join(' '),
        ).not.toContain(answer);
        expect(result.solution.steps.flatMap((s) => s.lines).join(' ')).not.toMatch(/\\times|\\vec|\\begin\{vmatrix\}/);
        expect(result.diagnostics?.kind).toBe('semantic-proof');
        if (result.diagnostics?.kind !== 'semantic-proof') return;
        expect(new Set(Object.values(result.diagnostics.blocks).flat())).toEqual(
          new Set(result.diagnostics.proof.applications.map((app) => app.id)),
        );
        const introduced = new Set(input.allPoints!.map((point) => plainName(point.name)));
        const allDefinitions = result.solution.steps.flatMap((s) => s.definedPoints ?? (s.defines ? [s.defines] : []));
        expect(new Set(allDefinitions).size).toBe(allDefinitions.length);
        for (const step of result.solution.steps) {
          (step.definedPoints ?? (step.defines ? [step.defines] : [])).forEach((name) => introduced.add(plainName(name)));
          expect(step.note?.trim().length).toBeGreaterThan(0);
          expect(step.note!.length).toBeLessThanOrEqual(340);
          expect(step.cues.length).toBeGreaterThan(0);
          expect(step.lines.reduce((n, line) => n + 1 + (line.match(/\\\\/g)?.length ?? 0), 0)).toBeLessThanOrEqual(9);
          for (const line of step.lines) expect(() => renderToString(line, { throwOnError: true })).not.toThrow();
          if (locale === 'en') expect(step.title + step.note).not.toMatch(/[А-Яа-яЁё]/);
          for (const cue of step.cues)
            if (cue.kind === 'point' && cue.label) expect(introduced.has(plainName(cue.label)), cue.label).toBe(true);
        }
        for (const [index, at] of legacy.polygon.entries()) {
          const labels = result.solution.steps.flatMap((s) => s.cues).filter((cue) => cue.kind === 'point' && vEq(cue.at, at));
          expect(labels.some((cue) => cue.kind === 'point' && cue.label === legacy.labels[index].display)).toBe(true);
        }
      }
    },
    120_000,
  );

  it.each([
    { family: 'cube', size: '5/2', n: 5, d: 2, share: '1/5', tn: 1, td: 5 },
    { family: 'cube', size: '1/2', n: 1, d: 2, share: '4/5', tn: 4, td: 5 },
    { family: 'cube', size: '3', n: 3, d: 1, share: '1/2', tn: 1, td: 2 },
    { family: 'pyramid', size: '5/2', n: 5, d: 2, share: '1/3', tn: 1, td: 3 },
  ] as const)(
    'retains exact source provenance and lengths for $family size=$size share=$share',
    (c) => {
      const source = sectionInput(c.family, c.share, c.size);
      const scene = source.scene!;
      scene.points.find((point) => point.id === (c.family === 'cube' ? 'K' : 'M'))!.name = 'Teacher point';
      const input = assembleSolveInput({
        scene,
        taskKind: 'section',
        slots: {
          target: ['figure'],
          plane:
            c.family === 'cube'
              ? { form: 'parallel-plane', refs: ['K', 'A1', 'B', 'C1'] }
              : { form: 'parallel-line', refs: ['M', 'C', 'B', 'D'] },
        },
      });
      const result = solve('section', { ...input, faces: [...input.faces!].reverse(), method: 'traces' });
      if (!result.ok) throw Error(result.error);
      expect(result.solution.steps.length).toBeLessThanOrEqual(c.family === 'cube' ? 14 : 6);
      expect(result.solution.question).toContain('Teacher point');
      if (result.diagnostics?.kind !== 'semantic-proof') throw Error('Missing independently replayed proof');
      const proof = result.diagnostics.proof;
      const root = proof.applications.find((app) => app.id === proof.root.app)!.outputs[proof.root.output];
      if (root.kind !== 'section-area-sq') throw Error('Wrong metric root');
      const a = rat(c.n, c.d),
        t = rat(c.tn, c.td),
        a2 = ratMul(a, a),
        a4 = ratMul(a2, a2);
      const projected = ratSub(ratAdd(rat(1, 2), t), ratMul(t, t));
      const expected = ratMul(a4, c.family === 'cube' ? ratMul(rat(3), ratMul(projected, projected)) : rat(1, 6));
      expect(radEq(root.value, radFromRat(expected))).toBe(true);
    },
    120_000,
  );

  it.each(['supplement1-cube-nm-parallel-ab1', 'supplement1-cube-parallel-a1bc1'])(
    '%s: the trace method competes among certifiable proofs and keeps a school argument',
    (task) => {
      const input = { ...libraryInput(LIBRARY.find((entry) => entry.id === task)!).input, method: 'traces' as const };
      const result = solve('section', input);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.diagnostics?.kind).toBe('semantic-proof');
      expect(JSON.stringify(result.search)).not.toContain('continuation-refused');
    },
  );

  it('keeps an explicitly saved face construction and offers the school diagonal route honestly', () => {
    const input = { ...sectionInput('pyramid'), method: 'traces' as const };
    const result = solve('section', input);
    if (!result.ok) throw Error(result.error);
    expect(result.solution.route?.kind).toBe('traces');
    expect(result.solution.route && 'sections' in result.solution.route && result.solution.route.sections.length).toBe(2);
    const old = { kind: 'traces', sections: [] } as const;
    const saved = solve('section', { ...input, route: { ...old, sections: [] } });
    if (!saved.ok) throw Error(saved.error);
    expect(routeKey(saved.solution.route!)).toBe('traces:');
    expect(saved.solution.steps.some((s) => s.id === 'traces-coordinate-frame')).toBe(true);
    expect(saved.diagnostics).toBeUndefined();
    expect(saved.solution.argument).toBe('traces-coordinate');
    expect(result.solution.argument).toBe('school');
  }, 120_000);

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
