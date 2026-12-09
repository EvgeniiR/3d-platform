/** What the public path offers for the area of a section of a general solid, from the source to the exact answer. */
import { afterEach, describe, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { rootValue } from '../../math/format';
import { parseExact as q } from '../../math/parse';
import { radEq, radFromRat } from '../../math/rad';
import { rat } from '../../math/rational';
import { LIBRARY } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { localesFor } from '../../test/deep.testSupport';
import { getMethodOptions } from '../methods';
import { solve } from '../solvers';
import { boundaryAreaSq, checkedSectionBoundary } from './boundary.testSupport';
import { sectionTraceProofCertificate } from './traceCertificate';

/** The default tier reads the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` reads both everywhere. */
let localeTurn = 0;

afterEach(() => setAppLocale('ru'));
describe('the area of a section of a general solid by the methods the task book gives', () => {
  it.each([
    ['supplement1-parallelogram-pyramid-abk', 1024, 3, ['S', 'D'], '1/3', 63],
    ['supplement1-parallelepiped-a1d1-midpoint', 144, 1, ['B', 'B1'], '1/2', 68],
  ] as const)(
    '%s measures the section from its original checked trace',
    (id, numerator, denominator, edge, share, qualityLimit) => {
      const task = LIBRARY.find((t) => t.id === id)!;
      const areaSq = radFromRat(rat(numerator, denominator));
      const source = { ...libraryInput(task).input, method: 'traces' as const };
      expect(task.methods).toEqual(['traces', 'coordinate']);

      const boundary = checkedSectionBoundary(source);
      expect(boundary.recipe.cycle).toHaveLength(4);
      expect(boundary.recipe.traceEvents.filter((event) => event.kind === 'parallel')).toHaveLength(1);
      expect(radEq(boundaryAreaSq(boundary), areaSq)).toBe(true);
      const [corner] = boundary.recipe.goalCorners;
      expect(boundary.recipe.goalCorners).toHaveLength(1);
      expect([...corner.edge].sort()).toEqual([...edge].sort());
      const division = boundary.proof.applications
        .flatMap((app) => app.outputs)
        .find((claim) => claim.kind === 'division' && claim.point === corner.point && claim.a === edge[0] && claim.b === edge[1]);
      expect(division?.kind === 'division' && radEq(division.t, q(share))).toBe(true);

      for (const locale of localesFor(localeTurn++)) {
        setAppLocale(locale);
        const options = getMethodOptions(task.kind, source);
        expect(options.filter((option) => option.available).map((option) => option.method)).toEqual(['traces', 'coordinate']);
        const traces = solve(task.kind, source);
        const coordinate = solve(task.kind, { ...source, method: 'coordinate' });
        const geometric = solve(task.kind, { ...source, method: 'synthetic' });
        if (!traces.ok || !coordinate.ok) throw Error(`${id}: an advertised method refused`);
        expect(traces.solution.argument).toBe('school');
        if (traces.diagnostics?.kind !== 'semantic-proof' || !traces.diagnostics.snapshot)
          throw Error(`${id}: the published area requires checked trace ancestry`);
        const { proof, snapshot } = traces.diagnostics;
        const trace = sectionTraceProofCertificate(snapshot, proof);
        const root = proof.applications.find(({ id }) => id === proof.root.app);
        expect(trace?.method).toBe('traces');
        expect(root?.premises.some(({ app }) => app === trace?.boundaryApplication)).toBe(true);
        const area = root?.outputs[proof.root.output];
        expect(area?.kind === 'section-area-sq' && radEq(area.value, areaSq)).toBe(true);
        expect(proof.quality?.cost).toBeLessThanOrEqual(qualityLimit);
        for (const { solution } of [traces, coordinate])
          expect(solution.answerTex.split(' \\approx ')[0]).toBe(`S = ${rootValue(areaSq).tex}`);
        expect(geometric.ok).toBe(false);
        if (geometric.ok) continue;
        expect(geometric.error).toBe(options.find((option) => option.method === 'synthetic')!.reason);
        expect(geometric.error).toContain(locale === 'en' ? 'exact school proof' : 'школьное доказательство');
        for (const step of traces.solution.steps) {
          expect(step.cues.length).toBeGreaterThan(0);
          for (const line of step.lines) expect(() => renderToString(line, { throwOnError: true })).not.toThrow();
          if (locale === 'en') expect(step.title + (step.note ?? '')).not.toMatch(/[А-Яа-яЁё]/);
        }
      }
    },
    120_000,
  );
});
