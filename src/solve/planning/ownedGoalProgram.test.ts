import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { SYMBOL_SCALE } from '../../math/dimension';
import { factKey, freezeSnapshot, stableKey } from '../claim/identity';
import { application, candidate, ref } from '../claim/core.testSupport';
import { replay } from '../claim/replay';
import type { Application, Claim, GoalProofPolicy, ProofContext, ProofSnapshot, ReplayedProof } from '../claim/types';
import { prepareSectionSource } from '../sections/prepare';
import { sourceTraceSectionBoundaries } from '../sections/sourceTraceSectionStrategies';
import { SECTION_RULES } from '../sections/registry';
import { sectionGoalPolicy } from '../sections/goalPolicy';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { freezeConstructorCatalogue } from './constructorCatalogue';
import { backwardGoalFactories } from './goalGraphCursor';
import { completedGoalGraphOrigin, createGoalGraphSession } from './goalGraphSession';
import { createOwnedGoalProgramIssuer } from './ownedGoalProgram.testSupport';

const metric = { kind: 'metric.pythagoras', at: 'A', a: 'A1', b: 'B' } as const;
const box = { kind: 'definition.box', source: 'figure' } as const;
const sourceIds = ['figure.edge.["A","A1"]', 'figure.edge.["A","B"]'];
const ortho = { kind: 'orthogonal-directions', first: ['A', 'A1'], second: ['A', 'B'] } as const;
function source() {
  const input = {
    ...assembleSolveInput({
      scene: templateScene('box', { a: '3', b: '4', c: '12' }),
      taskKind: 'section',
      slots: { target: ['figure'], plane: ['B', 'D', 'A1'] },
    }),
    method: 'synthetic' as const,
    scale: SYMBOL_SCALE,
  };
  const prepared = prepareSectionSource(input, 'section');
  if (prepared.status !== 'ready') throw Error('Fixed source unavailable');
  const boundaries = sourceTraceSectionBoundaries(
    { base: prepared.base, context: prepared.context, question: prepared.question },
    { maxPlans: 1 },
  );
  const construction = boundaries.plans[0];
  if (!construction) throw Error('Missing fixed construction');
  const catalogue = freezeConstructorCatalogue(prepared.base, construction.auxiliaries, construction.goalCorners);
  if (!catalogue.ok) throw Error('Missing fixed catalogue');
  const { id: _id, ...base } = prepared.base;
  const snapshot = freezeSnapshot({
    ...base,
    points: { ...base.points, ...construction.auxiliaries },
    planes: { ...construction.planes, ...base.planes },
    section: { ...prepared.question, goalCorners: construction.goalCorners },
    constructors: catalogue.catalogue,
  });
  return { snapshot, context: prepared.context, construction };
}
function diagnostic(snapshot: ProofSnapshot, context: ProofContext): GoalProofPolicy {
  return Object.freeze({
    id: 's2-native-lemma-diagnostic-v1',
    accept(s: ProofSnapshot, proof: ReplayedProof) {
      if (
        s !== snapshot ||
        proof.snapshot !== snapshot.id ||
        stableKey(proof.context) !== stableKey(context) ||
        !SECTION_AUTHORITY.validate(s) ||
        stableKey(s.section) !== stableKey(snapshot.section) ||
        proof.applications.length !== 4
      )
        return false;
      const apps = new Map(proof.applications.map((app) => [app.id, app]));
      const root = apps.get(proof.root.app);
      if (
        !root ||
        proof.root.output !== 0 ||
        stableKey(root.binding) !== stableKey(metric) ||
        root.outputs[0]?.kind !== 'length-sq' ||
        stableKey(root.outputs[0].segment) !== stableKey(['A1', 'B']) ||
        root.premises.length !== 3 ||
        (root.outputs[0] && factKey(root.outputs[0]) !== proof.root.fact)
      )
        return false;
      if (proof.applications.some((app) => app.snapshot !== snapshot.id || app.introduces.length)) return false;
      return root.premises.every((e, i) => {
        const app = apps.get(e.app),
          expected = i === 0 ? box : { kind: 'source.admit', source: sourceIds[i - 1] };
        return (
          !!app &&
          !app.premises.length &&
          stableKey(app.binding) === stableKey(expected) &&
          !!app.outputs[e.output] &&
          factKey(app.outputs[e.output]) === e.fact &&
          (i === 0 ? e.output > 0 && e.fact === factKey(ortho as unknown as Claim) : e.output === 0)
        );
      });
    },
  });
}

describe('typed compiler obligations consumed by the existing inference search', () => {
  it('derives its native root only through owned jobs and exports an immutable checked source after replay', () => {
    const f = source(),
      policy = diagnostic(f.snapshot, f.context);
    expect(f.snapshot.id).toBe('snapshot:36afb11041bcb9ee');
    expect(Object.keys(f.snapshot.points)).toHaveLength(8);
    expect(Object.keys(f.snapshot.sources).length).toBeLessThanOrEqual(32);
    const enabled = SECTION_RULES.filter((rule) => ['source.admit', 'definition.box', 'metric.pythagoras'].includes(rule.id)).sort((a, b) =>
      a.id.localeCompare(b.id),
    );
    const seed = f.construction.demands.find((demand) => stableKey(demand.binding) === stableKey(box));
    if (!seed) throw Error('Missing original definition seed');
    const request = {
      snapshot: f.snapshot,
      context: f.context,
      registry: SECTION_RULES,
      publisher: {
        id: 'typed-native-metric-handoff-v1',
        goalPolicy: policy.id,
        presentation: 'diagnostic-checker-search-no-publication',
        requiredChapters: [],
      },
      domain: {
        id: 'typed-native-length-radius-one-v1',
        points: Object.keys(f.snapshot.points),
        ruleIds: enabled.map((rule) => rule.id),
        expansionDepth: 1,
      },
      roots: [{ kind: 'length-sq' as const, segment: ['A1', 'B'] as const }],
      seeds: [seed],
      factories: backwardGoalFactories(enabled),
    };
    const issuer = createOwnedGoalProgramIssuer(request, {
      registry: SECTION_RULES,
      authority: SECTION_AUTHORITY,
      planId: 'typed-native-metric-handoff-v1',
      goalPolicy: policy,
      goal: (claim) => claim.kind === 'length-sq' && stableKey([...claim.segment].sort()) === stableKey(['A1', 'B']),
    });
    while (issuer.advance().kind === 'advanced') {
      /* Same cumulative compiler, no supply. */
    }
    const grounding = issuer.diagnostics();
    expect(grounding.state).toBe('grounding-closed');
    const program = issuer.complete(),
      handles = program.bindings();
    const bindingValues = handles.map((h) => program.describe(program.obligations(h)[0]).source.binding);
    expect(bindingValues.filter((binding) => binding.kind === 'metric.pythagoras')).toHaveLength(6);
    expect(() => program.obligations({ ...handles[0] })).toThrow('Foreign');
    expect(() => program.obligations({ ...handles[0], owner: Object.freeze({}) })).toThrow('Foreign');
    expect(() => program.validateBindings(handles.slice(1))).toThrow('Incomplete');
    expect(() => program.validateBindings([...handles.slice(1), handles[1]])).toThrow('Incomplete');
    const root = program.roots()[0];
    expect(program.resolveGoals([root, root])[0]).toBe(program.resolveGoals([root, root])[1]);
    const seedRecord = program.describe(program.obligations(handles.find((_h, i) => bindingValues[i].kind === 'definition.box')!)[0]);
    expect(Object.hasOwn(seedRecord.source, 'conditions')).toBe(false);
    const sourceRecord = program.describe(program.obligations(handles.find((_h, i) => bindingValues[i].kind === 'source.admit')!)[0]);
    expect('conditions' in sourceRecord.source && sourceRecord.source.conditions).toEqual([]);
    const lease = program.acquire();
    expect(() => program.acquire()).toThrow('already acquired');
    expect(() => lease.finish()).toThrow('cannot finish');
    while (!lease.run(64)) {
      /* Resume only this private search job. */
    }
    const run = lease.finish();
    expect(() => lease.finish()).toThrow('cannot finish');
    expect(() => lease.run(64)).toThrow('terminal');
    expect(() => lease.stop()).toThrow('terminal');
    expect(Object.isFrozen(run.source)).toBe(true);
    expect('intern' in run.source || 'establish' in run.source || 'fork' in run.source).toBe(false);
    expect(run.source.matches(f.snapshot, f.context, SECTION_RULES, SECTION_AUTHORITY)).toBe(true);
    expect(new Set(run.selectorCalls).size).toBe(handles.length);
    expect(run.selectorCalls.every((index) => index >= 0 && index < handles.length)).toBe(true);
    expect(Object.isFrozen(run.selectorCalls)).toBe(true);
    expect(Object.isFrozen(run.source.facts) && Object.isFrozen(run.source.edges)).toBe(true);
    expect(run.source.facts.every((_fact, id) => Object.isFrozen(run.producers(id)) && run.producers(id).every(Object.isFrozen))).toBe(
      true,
    );
    const retainedProducer = run.producers(0)[0],
      originalInference = retainedProducer.inference;
    expect(() => {
      (retainedProducer as { inference: number }).inference = 99999;
    }).toThrow();
    expect(run.producers(0)[0].inference).toBe(originalInference);
    expect(run.result.status).toBe('proved');
    if (run.result.status !== 'proved') throw Error('No actual search root');
    const actual = run.result,
      apps = actual.proof.applications;
    expect(apps).toHaveLength(4);
    const rootApp = actual.store[actual.candidate.root.app];
    expect(rootApp.binding).toEqual(metric);
    expect(rootApp.premises[0].output).toBeGreaterThan(0);
    expect(
      run.source.edges.every((edge) =>
        run.trace.some(
          (entry) =>
            stableKey([bindingValues[entry.binding], entry.premises]) ===
            stableKey([edge.binding, edge.premises.map((id) => factKey(run.source.facts[id]))]),
        ),
      ),
    ).toBe(true);
    const publicReplay = replay(f.snapshot, actual.candidate, actual.store, SECTION_RULES, {}, SECTION_AUTHORITY, {
      context: f.context,
      goalPolicy: sectionGoalPolicy(f.snapshot, f.context),
    });
    expect(publicReplay.ok).toBe(false);
    const negatives: { name: string; error: string }[] = [];
    const reject = (name: string, values: readonly Application[]) => {
      const modified = candidate(values, values[values.length - 1]);
      const checked = replay(f.snapshot, modified.candidate, modified.store, SECTION_RULES, {}, SECTION_AUTHORITY, {
        context: f.context,
        goalPolicy: policy,
      });
      expect(checked.ok).toBe(false);
      if (!checked.ok) negatives.push({ name, error: checked.error });
    };
    const definition = actual.store[rootApp.premises[0].app],
      first = actual.store[rootApp.premises[1].app],
      second = actual.store[rootApp.premises[2].app];
    reject('promise-only-missing-orthogonal', [first, second, rootApp]);
    reject('swapped-ordered-premises', [
      definition,
      first,
      second,
      application(f.snapshot, rootApp.binding, [rootApp.premises[1], rootApp.premises[0], rootApp.premises[2]], rootApp.outputs),
    ]);
    const foreign = application(f.snapshot, { kind: 'source.admit', source: 'foreign-source' }, [], first.outputs);
    reject('foreign-source', [
      definition,
      foreign,
      second,
      application(f.snapshot, rootApp.binding, [rootApp.premises[0], ref(foreign), rootApp.premises[2]], rootApp.outputs),
    ]);
    const incompatible = application(f.snapshot, definition.binding, [], definition.outputs, ['A']);
    reject('incompatible-introduction-owner', [
      incompatible,
      first,
      second,
      application(
        f.snapshot,
        rootApp.binding,
        [ref(incompatible, rootApp.premises[0].output), rootApp.premises[1], rootApp.premises[2]],
        rootApp.outputs,
      ),
    ]);
    const counterfeit = createGoalGraphSession({
      ...request,
      roots: [],
      seeds: [],
      factories: request.factories.map((factory) => ({ ...factory, open: () => ({ step: () => ({ kind: 'done' as const }) }) })),
    });
    while (counterfeit.advance().kind === 'advanced') {
      /* Fixed empty-origin authenticity control. */
    }
    const negativeGrounding = counterfeit.diagnostics(),
      foreignCompiled = counterfeit.freeze('grounding-terminal');
    expect(completedGoalGraphOrigin(foreignCompiled)).toBeDefined();
    expect(issuer.acceptsOrigin(foreignCompiled)).toBe(false);
    expect(completedGoalGraphOrigin({ ...foreignCompiled })).toBeUndefined();
    const evidence = {
      source: '8f066236e8ce8a0e96d26e90df24c50b777d39ab',
      snapshot: f.snapshot.id,
      grounding,
      negativeGrounding,
      lowering: run.counters,
      agenda: actual.agenda,
      stats: actual.stats,
      proof: actual.proof,
      candidate: actual.candidate,
      store: actual.store,
      trace: run.trace,
      selectorCalls: run.selectorCalls,
      bindings: bindingValues,
      checkedGraph: { namespacePrivate: true, facts: run.source.facts, edges: run.source.edges },
      ordinarySectionPolicyRejected: !publicReplay.ok,
      negatives,
      positiveCompilerRuns: 1,
      positiveSearchRuns: 1,
      negativeCompilerRuns: 1,
      nativeManualCheckEpisodes: 0,
      mutableWorkspaceExported: false,
      producerMutationRejected: true,
      publicAreaResult: false,
    };
    if (process.env.TYPED_HANDOFF_EVIDENCE)
      writeFileSync(
        process.env.TYPED_HANDOFF_EVIDENCE,
        JSON.stringify(evidence, (_key, value) => (typeof value === 'bigint' ? { $bigint: String(value) } : value), 2) + '\n',
      );
  });
});
