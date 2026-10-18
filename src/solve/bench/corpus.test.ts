import { describe, expect, it } from 'vitest';
import { appLocale, setAppLocale } from '../../i18n/locale';
import { LIBRARY } from '../../tasks/library';
import { taskSolveInput } from '../../tasks/taskSolveInput';
import { application, candidate, fixtureAuthority, R, source, world } from '../claim/core.testSupport';
import { replay } from '../claim/replay';
import { collectCorpus, CORPUS_METHODS, corpusDiagnostics, type PrintedStep } from './corpus';

const task = LIBRARY[0];
const options = () => CORPUS_METHODS.map((method) => ({ method, label: method, description: '', available: true }));
const step: PrintedStep = { id: 'length', title: 'A dimension', lines: ['AB=4'], group: { code: 'edge', plural: 'Edges' } };
const answer = () => ({
  ok: true as const,
  solution: { question: 'Find the length', steps: [{ ...step, cues: [] }], answerTex: '4', warnings: [], cues: [] },
});

function expectFailures(overrides: Parameters<typeof collectCorpus>[1], status: string) {
  const snapshot = collectCorpus([task], overrides);
  expect(snapshot.records.map((r) => [r.method, r.status])).toEqual(CORPUS_METHODS.map((method) => [method, status]));
  expect(snapshot.tuples).toHaveLength(4);
  expect(snapshot.records.every((r) => r.reason && r.steps.length === 0 && r.answer === null)).toBe(true);
}

describe('printed corpus collector', () => {
  it('collects every registry method even when not advertised by the entry, with deterministic evidence', () => {
    const overrides = { options, solve: answer };
    const first = collectCorpus([{ ...task, methods: ['coordinate'] }], overrides);
    expect(first).toEqual(collectCorpus([{ ...task, methods: ['coordinate'] }], overrides));
    expect(first.records.map((r) => r.method)).toEqual(CORPUS_METHODS);
    expect(first.records[0]).toMatchObject({ status: 'ok', stepCount: 1, steps: [step], answer: { tex: '4', text: null }, route: null });
    expect(() => JSON.stringify(first)).not.toThrow();
  });

  it('retains plural introductions in printed evidence and excludes their steps from dimension diagnostics', () => {
    const snapshot = collectCorpus([task], {
      options,
      solve: () => {
        const result = answer();
        return { ...result, solution: { ...result.solution, steps: [{ ...result.solution.steps[0], definedPoints: ['P', 'Q'] }] } };
      },
    });
    for (const record of snapshot.records) {
      expect(record.steps[0].definedPoints).toEqual(['P', 'Q']);
      expect(record.diagnostics.oneDimensionSteps.stepIds).toEqual([]);
    }
  });

  it('records returned and thrown load failures for all methods', () => {
    expectFailures({ load: () => ({ ok: false, error: 'Invalid fixture' }) }, 'load-error');
    expectFailures(
      {
        load: () => {
          throw new Error('Broken loader');
        },
      },
      'load-error',
    );
  });

  it('records null or thrown input failures rather than solving partial data', () => {
    expectFailures({ input: () => null }, 'input-error');
    expectFailures(
      {
        input: () => {
          throw new Error('Broken scene');
        },
      },
      'input-error',
    );
  });

  it('records method-option failures and missing options as errors', () => {
    expectFailures(
      {
        options: () => {
          throw new Error('Registry failed');
        },
      },
      'error',
    );
    expectFailures({ options: () => [] }, 'error');
  });

  it('keeps domain refusal distinct from returned or thrown solver errors and continues after each', () => {
    const snapshot = collectCorpus([task], {
      options: () => options().map((o) => ({ ...o, available: o.method !== 'synthetic', reason: 'Outside support' })),
      solve: (_kind, input) => {
        if (input.method === 'traces') return { ok: false, error: 'Unexpected failure' };
        if (input.method === 'volume') throw new Error('Unexpected exception');
        return answer();
      },
    });
    expect(snapshot.tuples.map((r) => [r[3], r[4]])).toEqual([
      ['refused', 0],
      ['error', 0],
      ['error', 0],
      ['ok', 1],
    ]);
  });

  it('retains registry execution failures instead of counting them as ordinary refusals', () => {
    const snapshot = collectCorpus([task], {
      options: () =>
        options().map((option) => ({
          ...option,
          available: false,
          reason: 'Computation failed',
          failure: { reason: 'internal-error' as const, detail: 'A rule raised an exception' },
        })),
    });
    expect(snapshot.records.every((record) => record.status === 'error')).toBe(true);
    expect(snapshot.records.every((record) => record.reason === 'A rule raised an exception')).toBe(true);
  });

  it('fixes the snapshot locale and restores the caller locale on success and failure', () => {
    const previous = appLocale();
    try {
      setAppLocale('en');
      let observed: string | undefined;
      const snapshot = collectCorpus([task], {
        options,
        solve: () => {
          observed = appLocale();
          return answer();
        },
      });
      expect([snapshot.locale, observed, appLocale()]).toEqual(['ru', 'ru', 'en']);
      expectFailures(
        {
          load: () => {
            throw new Error('Failure');
          },
        },
        'load-error',
      );
      expect(appLocale()).toBe('en');
    } finally {
      setAppLocale(previous);
    }
  });

  it('uses the canonical task input and real method registry on a bounded sample', () => {
    const snapshot = collectCorpus([task]);
    expect(snapshot.records).toHaveLength(4);
    expect(snapshot.records.every((r) => ['ok', 'refused'].includes(r.status))).toBe(true);
    expect(snapshot.records.find((r) => r.method === 'coordinate')?.status).toBe('ok');
  });

  it('retains structured library curriculum context through canonical input assembly', () => {
    const volumeTask = LIBRARY.find((entry) => entry.topic === 'volumes');
    expect(volumeTask).toBeDefined();
    const observed: string[] = [];
    const snapshot = collectCorpus([volumeTask!], {
      input: (source) => {
        expect(source.statement).toMatchObject({ generator: { kind: 'library', taskId: volumeTask!.id } });
        return taskSolveInput(source);
      },
      options,
      solve: (_kind, input) => {
        observed.push(input.chapter!);
        return answer();
      },
    });
    expect(snapshot.records.every((record) => record.status === 'ok')).toBe(true);
    expect(observed).toEqual(CORPUS_METHODS.map(() => 'volumes'));
  });

  it('dumps public checked-DAG diagnostics without serializing the raw exact proof', () => {
    const snapshot = world();
    const app = application(snapshot, { kind: 'source.admit', source: 'edge' }, [], [R]);
    const graph = candidate([app]);
    const context = { chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false } as const;
    const checked = replay(snapshot, graph.candidate, graph.store, [source()], undefined, fixtureAuthority, { context });
    if (!checked.ok) throw new Error(checked.error);
    const corpus = collectCorpus([task], {
      options: () => options().map((option) => ({ ...option, available: option.method === 'synthetic' })),
      solve: () => ({
        ...answer(),
        diagnostics: { kind: 'semantic-proof', proof: checked.proof, blocks: { length: [app.id] } },
      }),
    });
    const saved = JSON.parse(JSON.stringify(corpus));
    expect(saved.records[0].diagnostics.semanticProof).toMatchObject({
      cost: checked.proof.cost,
      context,
      usedRuleIds: ['source.admit'],
      blocks: { length: [app.id] },
      structuralIssues: [],
      coreReplay: 'completed',
      generatedProse: 'unreviewed',
      pedagogy: 'unreviewed',
    });
    expect(saved.records[0].diagnostics.semanticProof.applications[0]).not.toHaveProperty('binding');
    expect(saved.records.slice(1).every((record: (typeof corpus.records)[number]) => !record.diagnostics.semanticProof)).toBe(true);
    expect(
      collectCorpus([task], { options, solve: answer }).records.every((record) => !Object.hasOwn(record.diagnostics, 'semanticProof')),
    ).toBe(true);
  });
});

describe('review diagnostics', () => {
  it('detects volume assignments through balanced nested TeX subscripts at every tested depth', () => {
    for (let depth = 0; depth <= 16; depth += 1) {
      const subscript = `${'C_{'.repeat(depth)}1${'}'.repeat(depth)}ABD`;
      for (const prefix of ['', 'x=1,\\quad ']) {
        const lines = [`${prefix}V_{${subscript}} = \\dfrac13 S h`];
        expect(corpusDiagnostics('volume', [{ ...step, lines }], true).volumeMethodHonesty).toEqual({
          status: 'heuristic',
          finding: 'formula-present',
          volumeFormulaStepIds: ['length'],
        });
      }
    }
  });

  it.each(['V=12', 'V_ABCD = 12', 'V_{C_{1}ABD}=12', 'V_{C_{1}AA_{1}B}=12'])('recognizes the assignment %s only as a heuristic', (line) => {
    const diagnostic = corpusDiagnostics('volume', [{ ...step, lines: [line] }], true);
    expect(diagnostic.volumeMethodHonesty.finding).toBe('formula-present');
    expect(diagnostic.volumeMethodHonesty.status).toBe('heuristic');
    expect(diagnostic).not.toHaveProperty('semanticProof');
  });

  it.each(['V_{C_{1}ABD=12', 'V_{C_{1}ABD}}=12', 'V_=12', '3V_{C_{1}ABD}', 'V_{C_{1}ABD}+h=12', 'VOLUME=12'])(
    'does not treat incomplete or non-assignment notation %s as a volume formula',
    (line) => {
      expect(corpusDiagnostics('volume', [{ ...step, lines: [line] }], true).volumeMethodHonesty.finding).toBe('formula-not-detected');
    },
  );

  it('counts grouped dimension steps without declaring them padding', () => {
    const diagnostic = corpusDiagnostics(
      'synthetic',
      [step, { ...step, id: 'construction', defines: 'H' }, { ...step, id: 'corners', definedPoints: ['P', 'Q'] }],
      true,
    );
    expect(diagnostic.oneDimensionSteps).toEqual({ status: 'heuristic', stepIds: ['length'] });
    expect(diagnostic.volumeMethodHonesty.status).toBe('not-applicable');
  });

  it('reports formula detection without claiming method soundness or independence', () => {
    expect(corpusDiagnostics('volume', [{ ...step, lines: ['V_{ABCD}=S h/3'] }], true).volumeMethodHonesty).toEqual({
      status: 'heuristic',
      finding: 'formula-present',
      volumeFormulaStepIds: ['length'],
    });
    expect(corpusDiagnostics('volume', [step], true).volumeMethodHonesty.finding).toBe('formula-not-detected');
    expect(corpusDiagnostics('volume', [], false).volumeMethodHonesty.status).toBe('not-applicable');
  });
});
