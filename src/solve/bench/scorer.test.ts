import { describe, expect, it } from 'vitest';
import { application, candidate, fixtureAuthority, R, source, world } from '../claim/core.testSupport';
import { replay } from '../claim/replay';
import { serializeProofDiagnostics } from './proofDiagnostics';
import { caseKey, createBaseline, formatScore, parseBaseline, scoreCorpus, type ReferenceYardstick, type ScorerRecord } from './scorer';

function solved(task: string, count = 4, dimensions = 0): ScorerRecord {
  return {
    task,
    method: 'synthetic',
    kind: 'distance-point-plane',
    status: 'ok',
    stepCount: count,
    steps: Array.from({ length: count }, (_, i) => ({ id: `step-${i}`, title: `Claim ${i}`, lines: ['d = 1'], note: 'Reason' })),
    answer: { tex: 'd = 1', text: null },
    diagnostics: {
      oneDimensionSteps: { status: 'heuristic', stepIds: Array.from({ length: dimensions }, (_, i) => `step-${i}`) },
      volumeMethodHonesty: { status: 'not-applicable', volumeFormulaStepIds: [], finding: null },
    },
  };
}

function refused(task: string): ScorerRecord {
  return { ...solved(task, 0), status: 'refused', answer: null };
}

function reference(task: string, count = 2): ReferenceYardstick {
  return { task, method: 'synthetic', teacherSteps: Array.from({ length: count }, () => 'Teacher claim'), keyRules: ['pythagoras'] };
}

function measured(
  task: string,
  cost = 3,
  count = 4,
  method: 'synthetic' | 'volume' = 'synthetic',
  chapter: 'perpendicularity' | 'volumes' = 'perpendicularity',
): ScorerRecord {
  const record = { ...solved(task, count), method };
  const snapshot = world();
  const app = application(snapshot, { kind: 'source.admit', source: 'edge' }, [], [R]);
  const graph = candidate([app]);
  const context = { chapter, method, allowBeyondSyllabus: false } as const;
  const checked = replay(snapshot, graph.candidate, graph.store, [{ ...source(), cost, chapter: 'volumes' }], undefined, fixtureAuthority, {
    context,
    ...(method === 'volume' ? { goalPolicy: { id: 'fixture-volume-policy', accept: () => true } } : {}),
  });
  if (!checked.ok) throw new Error(checked.error);
  record.diagnostics.semanticProof = serializeProofDiagnostics(
    {
      kind: 'semantic-proof',
      proof: checked.proof,
      blocks: { 'step-0': [app.id] },
    },
    record.steps,
    record.method,
  );
  return record;
}

describe('per-case benchmark ratchet', () => {
  it('reports current absolute targets without failing unchanged cases', () => {
    const records = [solved('long', 8, 3), refused('unsupported')];
    const score = scoreCorpus(records, createBaseline(records, records), [reference('long')]);
    expect(score.regressions).toEqual([]);
    expect(score.total).toMatchObject({
      n: 1,
      cases: 2,
      medianSteps: 8,
      p90Steps: 8,
      overReference: 1,
      oneDimensionSteps: 3,
      expectedRefusals: 1,
      newRefusals: 0,
      unjustified: 'unmeasured',
      forwardReferences: 'unmeasured',
    });
    expect(formatScore(score)).toContain('unmeasured');
    expect(score.keyRuleDiagnostics).toEqual([
      {
        task: 'long',
        method: 'synthetic',
        expectedRules: ['pythagoras'],
        observedTitles: records[0].steps.map((step) => step.title),
        status: 'unmeasured',
      },
    ]);
  });

  it('cannot hide a worse case behind an improved median or ordering', () => {
    const old = [solved('first', 10), solved('second', 10), solved('third', 10)];
    const baseline = createBaseline(old, old);
    for (const records of [
      [solved('first', 11), solved('second', 1), solved('third', 1)],
      [solved('third', 1), solved('second', 1), solved('first', 11)],
    ]) {
      const score = scoreCorpus(records, baseline, []);
      expect(score.total.medianSteps).toBe(1);
      expect(score.regressions).toEqual([`${caseKey(old[0])}: steps worsened 10 → 11`]);
    }
  });

  it('blocks worsening dimension diagnostics at every count in the sweep', () => {
    for (let count = 0; count < 12; count += 1) {
      const old = [solved('dimensions', 12, count), solved('other', 12, 12)];
      const records = [solved('dimensions', 12, count + 1), solved('other', 12, 0)];
      expect(scoreCorpus(records, createBaseline(old, old), []).regressions).toEqual([
        `${caseKey(old[0])}: one-dimension steps worsened ${count} → ${count + 1}`,
      ]);
    }
  });

  it.each(['tex', 'text'] as const)('blocks changes to the printed answer %s', (field) => {
    const old = [solved('answer')];
    const next = solved('answer');
    next.answer = { ...next.answer!, [field]: 'Changed' };
    expect(scoreCorpus([next], createBaseline(old, old), []).regressions).toEqual([`${caseKey(next)}: answer changed`]);
  });

  it('counts only previously refused cases as expected refusals', () => {
    const old = [solved('supported'), refused('unsupported')];
    const score = scoreCorpus([refused('supported'), refused('unsupported')], createBaseline(old, old), []);
    expect(score.total).toMatchObject({ expectedRefusals: 1, newRefusals: 1 });
    expect(score.regressions).toEqual([`${caseKey(old[0])}: new refused (was ok)`]);
  });

  it('accepts a new refusal only for a case declared honest, and never a declared case that errors', () => {
    const old = [solved('honest'), solved('silent')];
    const declared = [{ task: 'honest', method: 'synthetic' }];
    const score = scoreCorpus([refused('honest'), refused('silent')], createBaseline(old, old), [], 'full', declared);
    expect(score.total).toMatchObject({ expectedRefusals: 1, newRefusals: 1 });
    expect(score.regressions).toEqual([`${caseKey(old[1])}: new refused (was ok)`]);
    const broken = { ...refused('honest'), status: 'error' as const };
    expect(scoreCorpus([broken, solved('silent')], createBaseline(old, old), [], 'full', declared).regressions).toContain(
      `${caseKey(broken)}: error`,
    );
  });

  it.each(['error', 'load-error', 'input-error'] as const)('always fails a current %s', (status) => {
    const old = [refused('failure')];
    const next = { ...old[0], status };
    expect(scoreCorpus([next], createBaseline(old, old), []).regressions).toContain(`${caseKey(next)}: ${status}`);
    expect(() => createBaseline([next], [next])).toThrow('Cannot baseline an error');
    expect(() => parseBaseline({ schemaVersion: 1, records: [{ ...createBaseline(old, old).records[0], status }] })).toThrow(
      'Invalid benchmark baseline record',
    );
  });

  it('allows newly supported cases without comparing their answer to an absent answer', () => {
    const old = [refused('now-supported')];
    expect(scoreCorpus([solved('now-supported')], createBaseline(old, old), []).regressions).toEqual([]);
  });

  it('blocks removal, addition and family reassignment even with better statistics', () => {
    const old = [solved('one'), solved('two')];
    const baseline = createBaseline(old, old);
    expect(scoreCorpus([old[0]], baseline, []).regressions).toEqual([`Missing case ${caseKey(old[1])}`]);
    expect(scoreCorpus([...old, solved('unknown')], baseline, []).regressions).toEqual([`Unknown case ${caseKey(solved('unknown'))}`]);
    expect(scoreCorpus([{ ...old[0], kind: 'triangle-area' }, old[1]], baseline, []).regressions).toEqual([
      `${caseKey(old[0])}: kind changed from distance-point-plane to triangle-area`,
    ]);
  });

  it('rejects duplicate corpus, baseline, inventory and reference pairs', () => {
    const record = solved('duplicate');
    const baseline = createBaseline([record], [record]);
    expect(() => scoreCorpus([record, record], baseline, [])).toThrow('Corpus: duplicate');
    expect(() => scoreCorpus([record], { ...baseline, records: [...baseline.records, ...baseline.records] }, [])).toThrow(
      'Baseline: duplicate',
    );
    expect(() => createBaseline([record], [record, record])).toThrow('Inventory: duplicate');
    expect(() => scoreCorpus([record], baseline, [reference('duplicate'), reference('duplicate')])).toThrow('References: duplicate');
  });

  it('requires independent complete inventory when creating a baseline', () => {
    expect(() => createBaseline([], [])).toThrow('Empty benchmark inventory');
    expect(() => createBaseline([], [solved('missing')])).toThrow('Corpus: missing');
    expect(() => createBaseline([solved('one'), solved('extra')], [solved('one')])).toThrow('Corpus: unknown');
  });

  it('validates stored baseline coverage against the independently enumerated book', () => {
    const records = [solved('one'), solved('two')];
    const baseline = createBaseline(records, records);
    expect(() => parseBaseline({ ...baseline, records: baseline.records.slice(1) }, records)).toThrow('Baseline: missing');
    expect(() => parseBaseline(baseline, records.slice(1))).toThrow('Baseline: unknown');
    expect(() => parseBaseline(baseline, [])).toThrow('Empty benchmark inventory');
    expect(() => parseBaseline(baseline, [records[0], records[0]])).toThrow('Inventory: duplicate');
  });

  it('rejects unknown reference tasks or methods and empty references', () => {
    const records = [solved('known')];
    const baseline = createBaseline(records, records);
    expect(() => scoreCorpus(records, baseline, [reference('unknown')])).toThrow('Reference names unknown');
    expect(() => scoreCorpus(records, baseline, [{ ...reference('known'), method: 'volume' }])).toThrow('Reference names unknown');
    expect(() => scoreCorpus(records, baseline, [reference('known', 0)])).toThrow('Reference has no teacher steps');
  });

  it('keeps the reference-only tier complete without requiring unselected cases', () => {
    const old = [solved('selected'), solved('other')];
    const baseline = createBaseline(old, old);
    const refs = [reference('selected')];
    expect(scoreCorpus([old[0]], baseline, refs, 'references').regressions).toEqual([]);
    expect(scoreCorpus([], baseline, refs, 'references').regressions).toEqual([`Missing case ${caseKey(old[0])}`]);
    expect(scoreCorpus(old, baseline, refs, 'references').regressions).toEqual([`Unexpected case outside selection ${caseKey(old[1])}`]);
    expect(() => scoreCorpus([], baseline, [], 'references')).toThrow('Empty benchmark selection');
  });

  it('uses historical upper-median and floor(n*p) p90 conventions', () => {
    const records = Array.from({ length: 10 }, (_, i) => solved(`case-${i}`, i + 1));
    expect(scoreCorpus(records, createBaseline(records, records), []).total).toMatchObject({ n: 10, medianSteps: 6, p90Steps: 10 });
    const none = [refused('none')];
    expect(scoreCorpus(none, createBaseline(none, none), []).total).toMatchObject({ medianSteps: null, p90Steps: null });
  });

  it('applies the larger of one extra step and a 25 percent allowance', () => {
    for (let teacher = 1; teacher <= 12; teacher += 1) {
      const limit = Math.floor(Math.max(teacher + 1, teacher * 1.25));
      for (const count of [limit, limit + 1]) {
        const records = [solved('tolerance', count)];
        const score = scoreCorpus(records, createBaseline(records, records), [reference('tolerance', teacher)]);
        expect(score.total.overReference).toBe(count > limit ? 1 : 0);
        expect(score.regressions).toEqual([]);
      }
    }
  });

  it('ratchets volume-formula detection per case', () => {
    const old = { ...solved('volume'), method: 'volume' as const };
    old.diagnostics.volumeMethodHonesty = { status: 'heuristic', volumeFormulaStepIds: ['step-0'], finding: 'formula-present' };
    const next = {
      ...old,
      diagnostics: {
        ...old.diagnostics,
        volumeMethodHonesty: { status: 'heuristic' as const, volumeFormulaStepIds: [], finding: 'formula-not-detected' as const },
      },
    };
    const baseline = createBaseline([old], [old]);
    expect(scoreCorpus([next], baseline, []).regressions).toEqual([`${caseKey(old)}: volume formula no longer detected`]);
    expect(scoreCorpus([next], createBaseline([next], [next]), []).regressions).toEqual([]);
  });

  it('stores stable counts and answers without printed prose or routes', () => {
    const records = [solved('stable')];
    const baseline = createBaseline(records, records);
    expect(Object.keys(baseline.records[0]).sort()).toEqual(
      ['answer', 'kind', 'method', 'oneDimensionSteps', 'status', 'stepCount', 'task', 'volumeFormulaMissing'].sort(),
    );
    expect(parseBaseline(JSON.parse(JSON.stringify(baseline)))).toEqual(baseline);
  });

  it.each([null, {}, { schemaVersion: 2, records: [] }, { schemaVersion: 1, records: [] }])('rejects malformed baseline %j', (value) => {
    expect(() => parseBaseline(value)).toThrow();
  });

  it.each(['stepCount', 'oneDimensionSteps'] as const)('rejects invalid baseline %s', (field) => {
    const baseline = createBaseline([solved('invalid')], [solved('invalid')]);
    for (const value of [-1, 0.5, Number.NaN, '4']) {
      expect(() => parseBaseline({ ...baseline, records: [{ ...baseline.records[0], [field]: value }] })).toThrow(
        'Invalid benchmark baseline record',
      );
    }
  });

  it('does not score inconsistent printed counts as a valid improvement', () => {
    const records = [solved('count')];
    const baseline = createBaseline(records, records);
    expect(() => scoreCorpus([{ ...records[0], stepCount: 0 }], baseline, [])).toThrow('Inconsistent printed step count');
    expect(() => scoreCorpus([{ ...records[0], answer: null }], baseline, [])).toThrow('Solved case lacks');
  });

  it('scores actual provenance and cost separately from legacy measurements and reference prose', () => {
    const records = [measured('checked'), solved('legacy')];
    const score = scoreCorpus(records, createBaseline(records, records), [reference('checked')]);
    expect(score.regressions).toEqual([]);
    expect(score.total.proofProvenance).toEqual({
      measured: 1,
      unmeasured: 1,
      invalid: 0,
      coreReplayCompleted: 1,
      totalCost: 4,
      applications: 1,
      blocks: 1,
      structuralIssues: 0,
      forwardReferences: 0,
    });
    expect(score.proofDiagnostics[0]).toMatchObject({
      status: 'measured',
      cost: 4,
      context: { chapter: 'perpendicularity', method: 'synthetic' },
      coreReplay: 'completed',
      generatedProse: 'unreviewed',
      pedagogy: 'unreviewed',
      verification: 'structural-only',
    });
    expect(score.proofDiagnostics[1]).toMatchObject({ status: 'unmeasured', cost: null, context: null });
    expect(score.keyRuleDiagnostics[0]).toMatchObject({
      expectedRules: ['pythagoras'],
      observedRuleIds: ['source.admit'],
      status: 'measured',
      keyRuleCoverage: 'unreviewed',
    });
    expect(formatScore(score)).toContain('observed ["source.admit"]');
    expect(formatScore(score)).toContain('cost 4; context {"chapter":"perpendicularity","method":"synthetic","allowBeyondSyllabus":false}');
    expect(formatScore(score)).toContain('scoring rechecks retained DAG/block structure only');
  });

  it('never infers provenance from matching titles or imposes new fields on schema-1 legacy records', () => {
    const old = solved('cached');
    old.steps[0].title = 'metric.pythagoras';
    const baseline = createBaseline([old], [old]);
    const score = scoreCorpus(JSON.parse(JSON.stringify([old])), JSON.parse(JSON.stringify(baseline)), [reference('cached')]);
    expect(score.regressions).toEqual([]);
    expect(score.total.proofProvenance).toMatchObject({ measured: 0, unmeasured: 1, invalid: 0, totalCost: null });
    expect(score.keyRuleDiagnostics[0].status).toBe('unmeasured');
    expect(score.keyRuleDiagnostics[0]).not.toHaveProperty('observedRuleIds');
    expect(baseline.records[0]).not.toHaveProperty('proofProvenance');
  });

  it('fails malformed injected diagnostics even if cached structural issues claim success', () => {
    const old = solved('injected');
    const record = measured('injected');
    record.diagnostics.semanticProof!.blocks = { 'step-0': ['invented-application'] };
    record.diagnostics.semanticProof!.structuralIssues = [];
    const score = scoreCorpus([record], createBaseline([old], [old]), []);
    expect(score.regressions.some((message) => message.includes('unknown-block-application'))).toBe(true);
    expect(score.regressions.some((message) => message.includes('unassigned-application'))).toBe(true);
    expect(score.total.proofProvenance).toMatchObject({ measured: 0, invalid: 1, totalCost: null, coreReplayCompleted: 0 });
    expect(score.proofDiagnostics[0].coreReplay).toBe('invalid-evidence');
    expect(() => createBaseline([record], [record])).toThrow('Cannot baseline invalid semantic proof');
    for (const semanticProof of [null, {}, { kind: 'semantic-proof', cost: 1 }]) {
      const injected = JSON.parse(JSON.stringify(old));
      injected.diagnostics.semanticProof = semanticProof;
      expect(scoreCorpus([injected], createBaseline([old], [old]), []).regressions).toContain(
        `${caseKey(old)}: semantic proof invalid-schema at semanticProof`,
      );
    }
  });

  it('reports structural forward references as regressions without weakening answer and coverage checks', () => {
    const old = [solved('forward'), solved('missing')];
    const record = measured('forward');
    record.steps[0].dependsOn = ['step-1'];
    record.answer = { tex: 'changed', text: null };
    const score = scoreCorpus([record], createBaseline(old, old), []);
    expect(score.total.proofProvenance.forwardReferences).toBe(1);
    expect(score.total.proofProvenance.structuralIssues).toBeGreaterThan(0);
    expect(score.regressions).toContain(`Missing case ${caseKey(old[1])}`);
    expect(score.regressions).toContain(`${caseKey(record)}: answer changed`);
    expect(score.regressions).toContain(`${caseKey(record)}: semantic proof step-forward-reference at step-0`);
  });

  it('reports provenance for cases without references and rejects evidence on unsolved cases', () => {
    const record = measured('no-reference');
    const baseline = createBaseline([record], [record]);
    expect(scoreCorpus([record], baseline, []).proofDiagnostics[0].status).toBe('measured');
    const unsolved = { ...record, status: 'refused' as const, steps: [], stepCount: 0, answer: null };
    expect(scoreCorpus([unsolved], baseline, []).regressions).toContain(`${caseKey(record)}: semantic proof evidence on an unsolved case`);
  });

  it('stores optional actual measured cost in schema 1 without fabricating a legacy cost', () => {
    const records = [measured('checked'), solved('legacy'), refused('unsupported')];
    const baseline = createBaseline(records, records);
    expect(baseline.schemaVersion).toBe(1);
    expect(baseline.records.find((record) => record.task === 'checked')?.pedagogicalCost).toBe(4);
    expect(
      baseline.records.filter((record) => record.task !== 'checked').every((record) => !Object.hasOwn(record, 'pedagogicalCost')),
    ).toBe(true);
    expect(parseBaseline(JSON.parse(JSON.stringify(baseline)))).toEqual(baseline);
    for (const pedagogicalCost of [0, 0.5, 1, 1e20]) {
      expect(parseBaseline({ ...baseline, records: [{ ...baseline.records[0], pedagogicalCost }] }).records[0].pedagogicalCost).toBe(
        pedagogicalCost,
      );
    }
  });

  it('rejects non-finite, negative, non-numeric and inapplicable baseline costs', () => {
    const records = [measured('checked')];
    const baseline = createBaseline(records, records);
    for (const pedagogicalCost of [-1, NaN, Infinity, -Infinity, '4', null]) {
      expect(() => parseBaseline({ ...baseline, records: [{ ...baseline.records[0], pedagogicalCost }] })).toThrow(
        'Invalid benchmark baseline record',
      );
    }
    for (const record of [refused('unsupported'), { ...solved('coordinate'), method: 'coordinate' }]) {
      const legacy = createBaseline([record as ScorerRecord], [record]);
      expect(() => parseBaseline({ ...legacy, records: [{ ...legacy.records[0], pedagogicalCost: 0 }] })).toThrow(
        'Invalid benchmark baseline record',
      );
    }
  });

  it('ranks pedagogical cost before step count across lower, equal and higher costs and shorter or longer proofs', () => {
    for (let baseCost = 0; baseCost <= 4; baseCost += 1) {
      const old = measured('priority', baseCost);
      const baseline = createBaseline([old], [old]);
      for (let nextCost = 0; nextCost <= 4; nextCost += 1) {
        for (const count of [2, 4, 8]) {
          const record = measured('priority', nextCost, count);
          const score = scoreCorpus([record], baseline, []);
          expect(score.regressions).toEqual(
            nextCost > baseCost
              ? [`${caseKey(old)}: pedagogical cost worsened ${baseCost + 1} → ${nextCost + 1}`]
              : nextCost === baseCost && count > 4
                ? [`${caseKey(old)}: steps worsened 4 → ${count}`]
                : [],
          );
        }
      }
    }
  });

  it('requires measured provenance once a baseline has cost, even when the printed proof gets shorter', () => {
    const old = measured('required');
    const baseline = createBaseline([old], [old]);
    const invalid = measured('required', 0, 2);
    invalid.diagnostics.semanticProof!.blocks = {};
    const claimedCostWithoutProof = { ...solved('required', 2), pedagogicalCost: 0 };
    for (const record of [solved('required', 2), claimedCostWithoutProof, invalid, refused('required')]) {
      const score = scoreCorpus([record], baseline, []);
      expect(score.regressions).toContain(`${caseKey(old)}: measured semantic proof missing or invalid for pedagogical cost baseline`);
    }
    expect(scoreCorpus([invalid], baseline, []).regressions.some((message) => message.includes('unassigned-application'))).toBe(true);
    for (const cost of [-1, NaN, Infinity, 0.5]) {
      const malformed = measured('required', 0, 2);
      malformed.diagnostics.semanticProof!.cost = cost;
      expect(scoreCorpus([malformed], baseline, []).regressions).toContain(
        `${caseKey(old)}: measured semantic proof missing or invalid for pedagogical cost baseline`,
      );
    }
  });

  it('treats an actual zero-cost proof as measured and still requires its provenance', () => {
    const record = measured('zero-cost', 0, 4, 'synthetic', 'volumes');
    const baseline = createBaseline([record], [record]);
    expect(baseline.records[0].pedagogicalCost).toBe(0);
    const score = scoreCorpus([record], baseline, []);
    expect(score.regressions).toEqual([]);
    expect(score.total.proofProvenance.totalCost).toBe(0);
    expect(scoreCorpus([solved('zero-cost', 1)], baseline, []).regressions).toEqual([
      `${caseKey(record)}: measured semantic proof missing or invalid for pedagogical cost baseline`,
    ]);
  });

  it('preserves answer, dimension, volume, refusal and coverage guards when measured cost improves', () => {
    const old = measured('quality', 3, 4, 'volume');
    old.diagnostics.volumeMethodHonesty = { status: 'heuristic', volumeFormulaStepIds: ['step-0'], finding: 'formula-present' };
    const other = solved('missing');
    const baseline = createBaseline([old, other], [old, other]);
    const record = measured('quality', 0, 8, 'volume');
    record.answer = { tex: 'changed', text: null };
    record.diagnostics.oneDimensionSteps.stepIds = ['step-0'];
    record.diagnostics.volumeMethodHonesty = { status: 'heuristic', volumeFormulaStepIds: [], finding: 'formula-not-detected' };
    const score = scoreCorpus([record], baseline, []);
    expect(score.regressions).toEqual([
      `Missing case ${caseKey(other)}`,
      `${caseKey(old)}: answer changed`,
      `${caseKey(old)}: one-dimension steps worsened 0 → 1`,
      `${caseKey(old)}: volume formula no longer detected`,
    ]);
    expect(scoreCorpus([{ ...refused('quality'), method: 'volume' }, other], baseline, []).regressions).toContain(
      `${caseKey(old)}: new refused (was ok)`,
    );
  });

  it('keeps the old step guard until the two-step height shortcut receives an explicit independent-volume baseline transition', () => {
    // The reviewed volume-method transition replaces a geometric height shortcut with a
    // complete independent-volume argument; it is a baseline decision, never a task-ID exemption.
    const task = 'school-pyramid4-edge-height-ratio';
    const old = { ...solved(task, 2), method: 'volume' as const };
    const record = measured(task, 26, 12, 'volume');
    expect(scoreCorpus([record], createBaseline([old], [old]), []).regressions).toEqual([`${caseKey(old)}: steps worsened 2 → 12`]);
    const reviewed = createBaseline([record], [record]);
    expect(reviewed.records[0]).toMatchObject({ stepCount: 12, pedagogicalCost: 27 });
    expect(scoreCorpus([record], reviewed, []).regressions).toEqual([]);
    const cheaper = measured(task, 25, 13, 'volume');
    expect(scoreCorpus([cheaper], reviewed, []).regressions).toEqual([]);
    const worse = measured(task, 27, 2, 'volume');
    expect(scoreCorpus([worse], reviewed, []).regressions).toEqual([`${caseKey(old)}: pedagogical cost worsened 27 → 28`]);
  });
});
