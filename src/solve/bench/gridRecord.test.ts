import { describe, expect, it } from 'vitest';
import { v3int } from '../../math/vec3';
import { collectCorpus } from './corpus';
import { compareExports, validateComparisonExport, type ComparisonExport } from './comparisonExport';
import { GRID_FIGURES, enumerateGrid, gridCaseId, gridTask } from './grid';
import {
  assembleGridExport,
  detourCodes,
  formatHeadline,
  gridGate,
  gridPolicy,
  headline,
  isUnnatural,
  measureGridCase,
  summarizeGrid,
  symmetryFingerprint,
  tierOf,
} from './gridRecord';
import type { SolveOutcome } from '../types';

const revision = { role: 'candidate', commit: null, branch: null, dirty: null, collectedAt: null } as const;
const conditions = {
  process: 'test',
  node: 'test',
  cache: 'cold',
  note: 'test',
  gridRuntime: { platform: 'test', arch: 'test', cpu: 'test', batch: 200 },
};

/** A proof reduced to what the detour test reads. */
const outcomeOf = (applications: object[], points: Record<string, unknown> = {}): SolveOutcome =>
  ({ ok: true, diagnostics: { kind: 'semantic-proof', proof: { applications, points } } }) as unknown as SolveOutcome;
const app = (id: string, rule: string, extra: object = {}) => ({ id, rule, premises: [], outputs: [], introduces: [], ...extra });

describe('grid detours', () => {
  it('finds the five detours of the published proof', () => {
    const converse = app('c', 'metric.pythagoras-converse', { outputs: [{ kind: 'orthogonal-directions' }] });
    const user = app('u', 'perpendicular.plane-direction', { premises: [{ app: 'c', output: 0, fact: 'f' }] });
    const outside = app('x', 'construction.translation', { introduces: ['aux:t'] });
    const inside = app('y', 'construction.midpoint', { introduces: ['aux:m'] });
    expect(detourCodes(outcomeOf([app('a', 'angle.cosine'), app('b', 'area.heron'), app('d', 'metric.translation-length')]), null)).toEqual(
      ['law-of-cosines', 'heron', 'median-formula'],
    );
    expect(detourCodes(outcomeOf([converse]), null)).toEqual([]);
    expect(detourCodes(outcomeOf([converse, user]), null)).toEqual(['converse-pythagoras']);
    // The half-space x <= 1: a point at x = 2 is outside the hull, a point at x = 0 inside.
    const hull = [{ point: [1, 0, 0] as [number, number, number], normal: [1, 0, 0] as [number, number, number] }];
    const points = { 'aux:t': v3int(2, 0, 0), 'aux:m': v3int(0, 0, 0) };
    expect(detourCodes(outcomeOf([outside, inside], points), hull)).toEqual(['exterior-point']);
    expect(detourCodes(outcomeOf([inside], points), hull)).toEqual([]);
    expect(detourCodes(null, hull)).toEqual([]);
  });

  it('calls a detour unnatural only where the class names a structural argument', () => {
    expect(isUnnatural(['law-of-cosines'], 'foot', 'right')).toBe(true);
    expect(isUnnatural(['law-of-cosines'], 'common-foot', 'general')).toBe(false);
    expect(isUnnatural(['law-of-cosines'], 'other', 'right')).toBe(false);
    expect(isUnnatural(['exterior-point'], 'parallel-intersection', 'isosceles')).toBe(false);
    expect(isUnnatural(['exterior-point'], 'foot', 'right')).toBe(true);
    expect(isUnnatural(['converse-pythagoras'], 'perp-plane', null, { edgeLengthsOnly: true })).toBe(false);
    expect(isUnnatural(['heron', 'median-formula'], 'right', 'right')).toBe(true);
    expect(isUnnatural([], 'foot', 'right')).toBe(false);
  });

  it('reads the tier from the winning plan id', () => {
    expect(tierOf('technique.angle.planes.foot#S')).toBe('technique');
    expect(tierOf('goal.skew-common-perpendicular')).toBe('fallback');
    expect(tierOf('volume')).toBe('volume');
    expect(tierOf('dihedral.foot-perpendicular')).toBe('legacy-recipe');
    expect(tierOf(null)).toBeNull();
  });
});

describe('grid measurement', () => {
  const def = GRID_FIGURES.find((d) => d.id === 'pyramid-3')!;
  const { cases } = enumerateGrid(def, 'a6-h4', { constructed: false, kinds: ['lines-position', 'triangle-area'] });
  const measured = cases.slice(0, 4).map((c) => measureGridCase(c));
  const doc: ComparisonExport = assembleGridExport(revision, gridPolicy('core', ['pyramid-3'], null), conditions, measured);

  it('solves the synthetic method alone, without placeholders for the other three', () => {
    const task = gridTask(def, 'a6-h4', cases[0].question, gridCaseId(def, 'a6-h4', cases[0].question));
    const snapshot = collectCorpus([task], undefined, ['synthetic']);
    expect(snapshot.records.map((r) => [r.method, r.status])).toEqual([['synthetic', 'ok']]);
    expect(doc.records).toHaveLength(measured.length);
    expect(() => validateComparisonExport(doc)).not.toThrow();
  });

  it('records the class, the estimate and the verdict of every case, deterministically', () => {
    for (const [at, m] of measured.entries()) {
      const [record] = m.records;
      expect(m.exportInput).toMatchObject({
        source: 'grid',
        group: 'pyramid-3',
        variant: 'a6-h4',
        structure: cases[at].cls,
        orbitSize: cases[at].orbitSize,
      });
      expect(record.verdict).toBe('exact-success');
      expect(record.grid).toMatchObject({ estimate: cases[at].estimate, closing: cases[at].closing });
    }
    const again = cases.slice(0, 4).map((c) => measureGridCase(c));
    const strip = (items: typeof measured) => JSON.stringify(items.map((m) => m.records));
    expect(strip(again)).toBe(strip(measured));
  });

  it('compares checked positions under renaming while retaining the number of steps and rules', () => {
    const [record] = doc.records;
    const position = (value: 'intersecting' | 'skew', rule = 'position.intersection') =>
      ({
        ok: true,
        diagnostics: {
          kind: 'semantic-proof',
          proof: {
            root: { app: 'relation', output: 0 },
            applications: [app('relation', rule, { outputs: [{ kind: 'line-position', value }] })],
          },
        },
      }) as unknown as SolveOutcome;
    const renamed = { ...record, answer: { ...record.answer, tex: 'AC \\cap DB = P', text: 'The lines meet at P.' } };
    const baseline = symmetryFingerprint(record, position('intersecting'));
    expect(symmetryFingerprint(renamed, position('intersecting'))).toEqual(baseline);
    expect(symmetryFingerprint(renamed, position('skew'))).not.toEqual(baseline);
    expect(symmetryFingerprint(renamed, position('intersecting', 'position.explicit'))).not.toEqual(baseline);
    expect(symmetryFingerprint({ ...renamed, stepCount: renamed.stepCount + 1 }, position('intersecting'))).not.toEqual(baseline);
  });

  it('summarizes cells and the headline, and gates a run against itself', () => {
    const cells = summarizeGrid(doc);
    expect([...cells.values()].reduce((sum, c) => sum + c.n, 0)).toBe(measured.length);
    expect(formatHeadline(headline(cells))).toContain('total');
    const gate = gridGate(doc, doc);
    expect(gate.failures).toEqual([]);
    expect(compareExports(doc, doc).counts.unchanged).toBe(measured.length);
  });

  it('fails the gate on a new refusal and on a wrong answer', () => {
    const worse = (patch: object): ComparisonExport => ({
      ...doc,
      records: doc.records.map((r, at) => (at === 0 ? { ...r, ...patch } : r)),
    });
    const refused = worse({
      outcome: 'refused',
      verdict: 'unsupported',
      failure: { stage: 'unclassified', diagnosis: 'unknown', code: 'x', detail: null },
    });
    expect(gridGate(doc, refused).ok).toBe(false);
    expect(gridGate(doc, refused).failures).toContain('1 new refusal(s)');
    expect(gridGate(doc, worse({ verdict: 'wrong-answer' })).failures.join('\n')).toContain('wrong');
    expect(gridGate(doc, doc).ok).toBe(true);
  });

  it('compares a subset against the same inputs and symmetry images', () => {
    const [first, second] = doc.inputs;
    const [record, another] = doc.records;
    const pair = { image: 'one image', consistent: true };
    const badPair = { ...pair, consistent: false };
    const before = {
      ...doc,
      inputs: [first, { ...second, kind: first.kind, structure: first.structure }],
      records: [
        { ...record, grid: { ...record.grid!, symmetry: pair } },
        { ...another, grid: { ...another.grid!, symmetry: { image: 'another image', consistent: false } } },
      ],
    };
    const subset = {
      ...doc,
      policy: gridPolicy('core', ['pyramid-3'], [first.kind], 10),
      inputs: [first],
      records: [{ ...record, grid: { ...record.grid!, symmetry: badPair } }],
    };
    const regression = gridGate(before, subset);
    expect(regression.failures).toEqual(['1 new symmetry mismatch(es)']);
    expect(regression.coverage).toMatchObject({ comparedRecords: 1, baselineOnlyInputs: 1, comparedSymmetryPairs: 1 });

    const changedImage = {
      ...subset,
      records: [{ ...record, grid: { ...record.grid!, symmetry: { ...badPair, image: 'a different image' } } }],
    };
    const incomparable = gridGate(before, changedImage);
    expect(incomparable.ok).toBe(true);
    expect(incomparable.coverage).toMatchObject({
      comparedSymmetryPairs: 0,
      baselineOnlySymmetryPairs: 1,
      candidateOnlySymmetryPairs: 1,
      timingSkipped: [first.kind, 'total'],
    });
  });

  it('finds new refusals, execution errors, detours and symmetry failures even when other inputs improve', () => {
    const [first, second, third, fourth] = doc.inputs;
    const inputs = [first, second, third, fourth].map((input) => ({ ...input, kind: first.kind, structure: first.structure }));
    const [a, b, c, d] = doc.records;
    const refusal = (record: typeof a): typeof a => ({
      ...record,
      outcome: 'refused',
      verdict: 'unsupported',
      failure: { stage: 'unclassified', diagnosis: 'unknown', code: 'refused', detail: null },
    });
    const error = (record: typeof a): typeof a => ({
      ...record,
      outcome: 'error',
      verdict: 'execution-failure',
      failure: { stage: 'runtime', diagnosis: 'isolated', code: 'error', detail: null },
    });
    const annotate = (record: typeof a, unnatural: boolean, consistent: boolean): typeof a => ({
      ...record,
      grid: { ...record.grid!, unnatural, symmetry: { image: `image of ${record.inputId}`, consistent } },
    });
    const before = {
      ...doc,
      inputs,
      records: [annotate(a, false, true), annotate(refusal(b), false, false), refusal(c), error(d)],
    };
    const after = {
      ...before,
      records: [annotate(refusal(a), false, true), annotate(b, false, true), error(c), refusal(d)],
    };
    expect(gridGate(before, after).regressions).toEqual([
      expect.objectContaining({ kind: 'new-refusal', inputId: first.inputId }),
      expect.objectContaining({ kind: 'new-error', inputId: third.inputId }),
    ]);

    const previousProofs = { ...before, records: [annotate(a, false, true), annotate(b, true, false), refusal(c), error(d)] };
    const changedProofs = { ...before, records: [annotate(a, true, false), annotate(b, false, true), refusal(c), error(d)] };
    expect(gridGate(previousProofs, changedProofs).regressions).toEqual([
      expect.objectContaining({ kind: 'unnatural-proof', inputId: first.inputId }),
      expect.objectContaining({ kind: 'symmetry-mismatch', inputId: first.inputId, image: `image of ${first.inputId}` }),
    ]);
    expect(gridGate(before, before).regressions).toHaveLength(0);
  });

  it('omits timing comparisons when runtime conditions are missing or different', () => {
    const withTiming = (elapsedMs: number) => doc.inputs.map((input) => ({ ...input, timing: { ...input.timing, elapsedMs } }));
    const before = { ...doc, inputs: withTiming(10) };
    const after = { ...doc, inputs: withTiming(100) };
    const otherBatch = { ...after, conditions: { ...after.conditions, gridRuntime: { ...conditions.gridRuntime, batch: 1 } } };
    const legacy = { ...before, conditions: { ...before.conditions, gridRuntime: undefined } };
    expect(gridGate(before, otherBatch)).toMatchObject({
      ok: true,
      coverage: { timingConditions: 'different', timingSkipped: expect.arrayContaining(['total']) },
    });
    expect(gridGate(legacy, after)).toMatchObject({
      ok: true,
      coverage: { timingConditions: 'unrecorded', timingSkipped: expect.arrayContaining(['total']) },
    });
  });

  it('uses the measured input identities to gate coverage and timing', () => {
    const [first, second, other] = doc.inputs;
    const [record, another, otherRecord] = doc.records;
    const withTiming = (input: typeof first, elapsedMs: number) => ({ ...input, timing: { ...input.timing, elapsedMs } });
    const before = { ...doc, inputs: [withTiming(first, 10), withTiming(second, 10)], records: [record, another] };
    const timed = { ...before, inputs: [withTiming(first, 100), before.inputs[1]] };
    expect(gridGate(before, timed).failures).toContain('total time 20 -> 110 ms (limit +10%)');

    const different = { ...doc, inputs: [withTiming(first, 100), withTiming(other, 100)], records: [record, otherRecord] };
    const gate = gridGate(before, different);
    expect(gate.failures).toEqual(['The run is missing baseline measurements for the same selection']);
    expect(gate.coverage).toMatchObject({
      comparedRecords: 1,
      baselineOnlyInputs: 1,
      candidateOnlyInputs: 1,
      timingSkipped: expect.arrayContaining(['total']),
    });

    const reversed = { ...timed, records: [...timed.records].reverse() };
    expect(gridGate(before, reversed)).toMatchObject({
      ok: true,
      coverage: { timingSkipped: expect.arrayContaining(['total']) },
    });
  });

  it('fails on a wrong answer in an input added after the baseline', () => {
    const baseline = { ...doc, inputs: doc.inputs.slice(0, 1), records: doc.records.slice(0, 1) };
    const added = {
      ...doc,
      records: doc.records.map((record, index) => (index === 1 ? { ...record, verdict: 'wrong-answer' as const } : record)),
    };
    expect(gridGate(baseline, added).failures).toEqual(['1 wrong/weaker/unsound record(s)']);
  });
});
