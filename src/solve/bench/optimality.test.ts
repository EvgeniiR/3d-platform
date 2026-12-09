import { describe, expect, it } from 'vitest';
import { LIBRARY } from '../../tasks/library';
import { measureTask } from './optimality';
import { auditAgreement, bestAudit, compareRows, optimalityRow, proofTools, runVerdict, summarize, type OptimalityRun } from './optimality';
import {
  assertProductionOptimalityBaseline,
  createOptimalityBaseline,
  historicalOptimalityLosses,
  optimalityRegressions,
  parseOptimalityBaseline,
} from './optimalityBaseline';
import { TEXTBOOK_PROVENANCE, TEXTBOOK_ROUTES, textbookEntry, type TextbookEntry } from './textbookRoutes';

const entry = (tools: string[][], boardSteps = 3): TextbookEntry => ({
  task: 'x',
  inScope: true,
  answer: '1',
  routes: tools.map((route) => ({ idea: 'idea', tools: route, boardSteps })),
});
const run = (over: Partial<OptimalityRun> = {}): OptimalityRun => ({
  method: 'synthetic',
  solved: true,
  reason: null,
  ms: 1,
  tools: [],
  toolsMeasured: true,
  toolRules: [],
  toolCounts: {},
  rules: [],
  repeated: 0,
  ideas: 3,
  presentationGaps: [],
  printedSteps: 3,
  applications: 5,
  cost: 10,
  ...over,
});

describe('textbook routes', () => {
  it('cover exactly the task book and are marked unreviewed', () => {
    expect(TEXTBOOK_PROVENANCE.status).toBe('agent-drafted/unreviewed');
    expect(TEXTBOOK_ROUTES.map((row) => row.task).sort()).toEqual(LIBRARY.map((task) => task.id).sort());
    for (const row of TEXTBOOK_ROUTES) {
      expect(row.inScope, row.task).toBe(row.routes.length > 0);
      for (const route of row.routes) expect(route.boardSteps).toBeGreaterThan(0);
    }
  });
});

describe('the search puts structure first', () => {
  const task = (id: string) => LIBRARY.find((entry) => entry.id === id)!;
  it('proves an angle through the structure of the cube before the law of cosines or Stewart lengths', () => {
    const row = measureTask(task('cube-midpoint-angle'));
    expect(row.runs[0].solved).toBe(true);
    expect(row.tools).toEqual([]);
  });
  it('keeps a general-purpose tool when the structure has nothing, and the entry stays solved', { timeout: 120_000 }, () => {
    const row = measureTask(task('cube-line-plane'));
    expect(row.runs[0].solved).toBe(true);
  });
});

describe('optimality verdicts', () => {
  it('reads the tools from rule ids', () => {
    expect(proofTools(['metric.pythagoras', 'angle.cosine', 'length.cosine'])).toMatchObject({
      tools: ['law-of-cosines'],
      toolRules: ['angle.cosine', 'length.cosine'],
      counts: { 'law-of-cosines': 2 },
    });
  });
  it('flags a general tool that no route names, whichever route allows it', () => {
    const two = entry([['Pythagoras'], ['law-of-cosines']]);
    expect(runVerdict(two, run({ tools: ['law-of-cosines'] }))).toBe('optimal');
    expect(runVerdict(entry([['Pythagoras']]), run({ tools: ['law-of-cosines'] }))).toBe('extra-tool');
    expect(runVerdict(entry([['Pythagoras']]), run({ tools: ['converse-pythagoras'] }))).toBe('extra-tool');
  });
  it('flags a proof of many ideas per board step and a refusal', () => {
    expect(runVerdict(entry([['Pythagoras']], 2), run({ ideas: 12 }))).toBe('too-long');
    expect(runVerdict(entry([['Pythagoras']], 2), run({ ideas: 9 }))).toBe('optimal');
    expect(runVerdict(entry([['Pythagoras']]), run({ solved: false }))).toBe('refused');
  });
  it('keeps absent measurements and gaps in a published explanation outside the optimal verdict', () => {
    const routes = entry([['Pythagoras']]);
    expect(runVerdict(routes, run({ ideas: null }))).toBe('unmeasured');
    expect(runVerdict(routes, run({ toolsMeasured: false }))).toBe('unmeasured');
    expect(runVerdict(routes, run({ presentationGaps: null }))).toBe('unmeasured');
    expect(runVerdict(routes, run({ presentationGaps: ['Missing reason'], ideas: null }))).toBe('published-gaps');
  });
  it('takes the best method and ignores entries outside the scope', () => {
    const task = { id: 'x', kind: 'angle-lines' } as never;
    const row = optimalityRow(task, [run({ method: 'volume', tools: ['heron'] }), run()], entry([['Pythagoras']]));
    expect(row).toMatchObject({ verdict: 'optimal', method: 'synthetic' });
    expect(optimalityRow(task, [run()], { ...entry([]), inScope: false }).verdict).toBe('out-of-scope');
    expect(textbookEntry('cube-line-plane')?.routes.length).toBeGreaterThan(0);
  });
  it('summarizes, compares with a baseline and calibrates against an audit', () => {
    const task = (id: string) => ({ id, kind: 'angle-lines' }) as never;
    const routes = entry([['Pythagoras']]);
    const before = [
      optimalityRow(task('a'), [run({ tools: ['heron'] })], routes),
      optimalityRow(task('b'), [run({ solved: false })], routes),
    ];
    const after = [optimalityRow(task('a'), [run()], routes), optimalityRow(task('b'), [run({ solved: false })], routes)];
    expect(summarize(before)).toMatchObject({ entries: 2, solved: 1, extraToolEntries: 1, extraToolsByClass: { heron: 1 } });
    expect(compareRows(before, after)).toEqual([{ task: 'a', from: 'extra-tool', to: 'optimal', fromTools: ['heron'], toTools: [] }]);
    const audit = bestAudit([
      { task: 'a', verdict: 'non-optimal' },
      { task: 'a', verdict: 'same-idea-bookkeeping' },
      { task: 'b', verdict: 'refused' },
    ]);
    expect(auditAgreement(before, audit)).toMatchObject({ compared: 2, agree: 2 });
    expect(auditAgreement(after, audit)).toMatchObject({
      compared: 2,
      agree: 1,
      disagreements: [{ task: 'a', audit: 'not-optimal', proxy: 'optimal' }],
    });
  });
});

describe('optimality baseline', () => {
  const row = (id: string, runs: OptimalityRun[]) => optimalityRow({ id, kind: 'angle-lines' }, runs, entry([['Pythagoras']]));
  const measurement = { ranking: 'production', scope: 'task-book', observer: 'a'.repeat(64), node: 'v24.19.0', worktree: null } as const;
  const capture = (rows: ReturnType<typeof row>[]) => createOptimalityBaseline(rows, 'b'.repeat(40), measurement);
  const legacy = (rows: ReturnType<typeof row>[]) => ({
    schemaVersion: 1 as const,
    rows: capture(rows).rows.map(({ runs: _runs, ...entry }) => entry),
  });

  it('detects a method loss hidden by an unchanged best verdict and respects the selected tasks', () => {
    const volume = run({ method: 'volume' });
    const before = [row('a', [run(), volume]), row('b', [run()])];
    const after = [row('a', [run({ solved: false }), volume])];
    const baseline = parseOptimalityBaseline(JSON.parse(JSON.stringify(capture(before))));
    expect(compareRows(before.slice(0, 1), after)).toEqual([]);
    expect(optimalityRegressions(baseline, after)).toEqual([
      'a/synthetic: lost solved method (refused)',
      'b/synthetic: lost solved method (absent)',
    ]);
    expect(optimalityRegressions(baseline, after, new Set(['a']))).toEqual(['a/synthetic: lost solved method (refused)']);
  });

  it('fails a lost complete explanation or tool-free argument on the same method', () => {
    const baseline = capture([row('a', [run()]), row('b', [run({ ideas: 20 })])]);
    const after = [row('a', [run({ presentationGaps: ['Missing reason'] })]), row('b', [run({ tools: ['heron'] })])];
    expect(optimalityRegressions(baseline, after)).toEqual([
      'a/synthetic: lost optimal verdict (published-gaps)',
      'a/synthetic: lost checked complete explanation (published gaps)',
      'b/synthetic: lost verified tool-free argument (heron)',
    ]);
  });

  it('compares legacy baselines at task level and does not promote missing old evidence', () => {
    const volume = run({ method: 'volume' });
    const previous = legacy([row('a', [run()]), row('b', [run()]), row('c', [run()])]);
    const baseline = parseOptimalityBaseline({
      ...previous,
      rows: previous.rows.map((entry) => ({ ...entry, ideas: entry.task === 'c' ? null : entry.ideas })),
    });
    expect(
      optimalityRegressions(baseline, [
        row('a', [run({ solved: false }), volume]),
        row('b', [run({ presentationGaps: null, ideas: null, toolsMeasured: false })]),
        row('c', [run({ tools: ['heron'] })]),
      ]),
    ).toEqual([]);
    expect(optimalityRegressions(baseline, [row('a', [run({ solved: false })])], new Set(['a']))).toEqual(['a: lost solved task']);
  });

  it('keeps measured historical losses distinct from new losses of legacy promises', () => {
    const baseline = legacy([row('a', [run()]), row('b', [run()])]);
    const reference = capture([row('a', [run({ solved: false })]), row('b', [run()])]);
    const carried = historicalOptimalityLosses(baseline, reference);
    const current = [row('a', [run({ solved: false })]), row('b', [run({ solved: false })])];
    expect([...carried]).toEqual(['a: lost solved task']);
    expect(optimalityRegressions(baseline, current).filter((loss) => !carried.has(loss))).toEqual(['b: lost solved task']);
  });

  it('requires clean production provenance for the committed method baseline', () => {
    const baseline = capture([row('a', [run()])]);
    expect(() => assertProductionOptimalityBaseline(parseOptimalityBaseline(baseline))).not.toThrow();
    expect(() => parseOptimalityBaseline({ ...baseline, measurement: { ...measurement, observer: 'missing' } })).toThrow(
      'Invalid optimality baseline measurement',
    );
    for (const changed of [{ scope: 'selected' }, { ranking: 'enroll-all' }, { worktree: 'c'.repeat(64) }]) {
      const experimental = parseOptimalityBaseline({ ...baseline, measurement: { ...measurement, ...changed } });
      expect(() => assertProductionOptimalityBaseline(experimental)).toThrow('requires a production measurement');
    }
  });
});
