import { describe, expect, it } from 'vitest';
import { fixed, q } from './core.testSupport';
import { factKey, freezeSnapshot, stableKey } from './identity';
import { createInferenceWorkspace } from './inferenceWorkspace';
import { createFiniteSupportArenaCompiler, type FiniteSupportArena } from './finiteSupportArena';
import { createSupportInterner, supportInterningStats } from './inferenceSupportInterner';
import { PILOT_PROOF_CONTEXT as context } from './policy';
import { replay } from './replay';
import { compileSymbolicArena } from './symbolicTeachingPrototype.testSupport';
import { compileArithmeticTapeTheory } from './symbolicTeachingTheory.testSupport';
import { liftOracle } from './symbolicTeachingFixture.testSupport';
import { collectInferenceOracle } from './inferenceOracle.testSupport';
import { checkedTeachingArithmeticWork } from './arithmeticWork';
import { createQualitativeArithmeticProjection } from './qualitativeArithmeticProjection.testSupport';
import { sectionParallelogram } from '../rules/sectionShapes';
import { sectionAreaFan } from '../rules/sectionAreas';
import { sourceAdmit } from '../rules/pilotSources';
import type { Claim, RuleSpec, SourceAuthority } from './types';

const cycle = ['A', 'B', 'C', 'D'] as const;
const canonical: Claim = { kind: 'convex-polygon', cycle };
function fixture(options: { foreignProducer?: boolean; foreignConsumer?: boolean; rootQualitative?: boolean } = {}) {
  const claims: readonly Claim[] = [
    canonical,
    { kind: 'equal-directed-segments', first: ['A', 'B'], second: ['D', 'C'] },
    { kind: 'triangle-area-sq', triangle: ['A', 'B', 'C'], value: q('9') },
    { kind: 'triangle-area-sq', triangle: ['A', 'C', 'D'], value: q('9') },
  ];
  const snapshot = freezeSnapshot({
    points: { A: fixed(0, 0, 0), B: fixed(2, 0, 0), C: fixed(2, 3, 0), D: fixed(0, 3, 0) },
    planes: {},
    sources: Object.fromEntries(
      claims.map((claim, i) => [`s${i}`, { claim, origin: { kind: 'template' as const, clause: 'stated-edge' as const } }]),
    ),
    reservedNames: [],
  });
  const authority: SourceAuthority = { validate: (actual) => stableKey(actual) === stableKey(snapshot) };
  // Fixture-only source injection; all normalization producer/consumer checks are the real rules.
  const seed: RuleSpec = {
    ...sourceAdmit,
    check(actual, binding, inputs) {
      return binding.kind === 'source.admit' && !inputs.length && Object.hasOwn(actual.sources, binding.source)
        ? { outputs: [actual.sources[binding.source].claim], introduces: [] }
        : null;
    },
  };
  const para = options.foreignProducer
    ? { ...sectionParallelogram, check: (...args: Parameters<RuleSpec['check']>) => sectionParallelogram.check(...args) }
    : sectionParallelogram;
  const fan = options.foreignConsumer
    ? { ...sectionAreaFan, check: (...args: Parameters<RuleSpec['check']>) => sectionAreaFan.check(...args) }
    : sectionAreaFan;
  const workspace = createInferenceWorkspace(snapshot, context, [seed, para, fan], authority);
  const seeds = claims.map((_, i) => workspace.intern({ kind: 'source.admit', source: `s${i}` }, [])!.edge);
  const parallelogram = workspace.intern({ kind: 'section.parallelogram', cycle: ['B', 'A', 'D', 'C'] }, [seeds[1].outputs[0]])!.edge;
  const area = workspace.intern(
    {
      kind: 'section.area-fan',
      cycle,
      triangles: [
        ['A', 'B', 'C'],
        ['A', 'C', 'D'],
      ],
    },
    [seeds[0].outputs[0], seeds[2].outputs[0], seeds[3].outputs[0]],
  )!.edge;
  const wanted = options.rootQualitative ? factKey(canonical) : factKey(area.conclusions[0]);
  const compiler = createFiniteSupportArenaCompiler({
    workspace,
    authority,
    goal: (claim) => factKey(claim) === wanted,
    depth: 4,
    coverage: { archive: 'captured-complete', discovery: 'prefix', generation: 'unknown' },
    discoveryRuleIds: [],
    stop: { reason: 'fixture', pendingRules: 0, caps: [] },
  });
  let completion = compiler.advance();
  while (completion.status === 'running') completion = compiler.advance();
  expect(completion.status).toBe('compiled');
  const arena = (completion as { status: 'compiled'; arena: FiniteSupportArena }).arena;
  const accounting = {
    key: stableKey,
    reserve(bytes: number) {
      expect(Number.isSafeInteger(bytes) && bytes >= 0).toBe(true);
    },
  };
  const materialize = () => {
    const interner = createSupportInterner(workspace.namespace, supportInterningStats());
    const leaves = seeds.map((edge) => interner.intern(edge, []));
    const p = interner.intern(parallelogram, [{ node: leaves[1], output: 0 }]);
    const root = interner.intern(area, [
      { node: p, output: 0 },
      { node: leaves[2], output: 0 },
      { node: leaves[3], output: 0 },
    ]);
    const value = workspace.materialize({ node: root, output: 0 });
    const checked = replay(snapshot, value.candidate, value.store, workspace.registry, undefined, authority, { context });
    expect(checked.ok).toBe(true);
    if (!checked.ok) throw Error(checked.error);
    const app = checked.proof.applications.find((item) => item.rule === 'section.area-fan')!;
    const byId = new Map(checked.proof.applications.map((item) => [item.id, item]));
    const producers = app.premises.map((ref) => ({ producer: byId.get(ref.app)!, output: ref.output }));
    return { value, app, producers, inputs: producers.map((ref) => ref.producer.outputs[ref.output]), checked };
  };
  return { snapshot, authority, workspace, arena, accounting, seeds, parallelogram, area, materialize };
}

describe('qualitative arithmetic premise projection', () => {
  it('projects the real checked fallback only in observation keys and retains every raw cooutput', () => {
    const f = fixture(),
      profile = createQualitativeArithmeticProjection(f.arena, f.accounting),
      actual = f.materialize();
    const compilation = compileSymbolicArena(f.arena);
    if (compilation.status !== 'compiled') throw Error(compilation.status);
    const tape = compileArithmeticTapeTheory(compilation.compiled);
    if (tape.status !== 'compiled') throw Error(tape.reason);
    expect(tape.theory.classes).toHaveLength(1);
    const rootFact = f.workspace.fact(actual.checked.proof.root.fact)!;
    const old = collectInferenceOracle(f.workspace, rootFact);
    expect(old.status).toBe('complete');
    expect(old.proofs).toHaveLength(2);
    // Exercise the real B observed-key path on the noncanonical fallback first.
    const alias = old.proofs.find((ref) => ref.node.premises[0].node.edge === f.parallelogram)!;
    const ordered = [alias, ...old.proofs.filter((ref) => ref !== alias)];
    const expected = checkedTeachingArithmeticWork(f.snapshot, actual.checked.proof.applications, actual.checked.proof.root);
    for (const ref of ordered) {
      const assignment = liftOracle(compilation.compiled, ref);
      const result = tape.theory.measure(tape.theory.classes[0], assignment, f.workspace, f.authority);
      expect(result.arithmetic).toEqual(expected);
    }
    expect(tape.theory.statistics()).toMatchObject({ measurements: 1, materializations: 1, replays: 1 });
    const before = stableKey(actual.value);
    expect(() => profile.projectPremises({ ...actual.app, snapshot: 'snapshot:foreign' }, actual.inputs, actual.producers)).toThrow(
      'Foreign qualitative',
    );
    expect(profile.acceptsSelectedOutput(f.parallelogram, 0)).toBe(true);
    expect(actual.producers[0].producer.outputs).toHaveLength(4);
    expect(actual.inputs[0]).not.toEqual(canonical);
    const predicted = profile.projectPremises(
      { ...f.area, snapshot: f.snapshot.id, outputs: f.area.conclusions },
      f.area.premises.map((id) => f.workspace.facts[id]),
    );
    expect(profile.projectPremises(actual.app, actual.inputs, actual.producers)).toEqual(predicted);
    expect(stableKey(actual.value)).toBe(before);
    expect(actual.checked.proof.root.fact).toBe(factKey(f.area.conclusions[0]));
  });
  it('rejects copied edges, invalid slots and a foreign checker with the same metadata', () => {
    const f = fixture(),
      profile = createQualitativeArithmeticProjection(f.arena, f.accounting);
    expect(profile.acceptsSelectedOutput({ ...f.parallelogram }, 0)).toBe(false);
    expect(profile.acceptsSelectedOutput(f.parallelogram, -1)).toBe(false);
    expect(profile.acceptsSelectedOutput(f.parallelogram, 2)).toBe(false);
    const foreign = fixture({ foreignProducer: true });
    expect(createQualitativeArithmeticProjection(foreign.arena, foreign.accounting).acceptsSelectedOutput(foreign.parallelogram, 0)).toBe(
      false,
    );
  });
  it('requires actual qualified producer descriptors for noncanonical premises', () => {
    const f = fixture(),
      profile = createQualitativeArithmeticProjection(f.arena, f.accounting),
      actual = f.materialize();
    expect(() => profile.projectPremises(actual.app, actual.inputs)).toThrow('Unproved qualitative');
    expect(() => profile.projectPremises(actual.app, actual.inputs, [])).toThrow('producer vector dimension');
    expect(() =>
      profile.projectPremises(
        actual.app,
        actual.inputs,
        actual.producers.map((ref, i) => (i ? ref : { ...ref, producer: { ...ref.producer, snapshot: 'snapshot:foreign' } })),
      ),
    ).toThrow('Foreign qualitative');
    expect(() =>
      profile.projectPremises(
        actual.app,
        actual.inputs,
        actual.producers.map((ref, i) => (i ? ref : { ...ref, output: 1 })),
      ),
    ).toThrow('Unproved qualitative');
  });
  it('refuses changed full bundles, introductions, bindings and ordered premise roles', () => {
    const f = fixture(),
      profile = createQualitativeArithmeticProjection(f.arena, f.accounting),
      actual = f.materialize();
    for (const app of [
      { ...actual.app, outputs: [...actual.app.outputs, canonical] },
      { ...actual.app, introduces: ['A'] },
      { ...actual.app, binding: { ...f.area.binding, cycle: ['A', 'C', 'B', 'D'] } },
    ])
      expect(() => profile.projectPremises(app as typeof actual.app, actual.inputs, actual.producers)).toThrow(
        'Unknown qualitative application',
      );
    expect(() => profile.projectPremises(actual.app, [...actual.inputs].reverse(), [...actual.producers].reverse())).toThrow(
      'Unknown qualitative application',
    );
  });
  it('refuses unknown consumer checks and qualitative root replacement', () => {
    const foreign = fixture({ foreignConsumer: true });
    expect(() => createQualitativeArithmeticProjection(foreign.arena, foreign.accounting)).toThrow('Unproved qualitative consumer');
    const root = fixture({ rootQualitative: true });
    expect(() => createQualitativeArithmeticProjection(root.arena, root.accounting)).toThrow('cannot replace a root');
  });
  it('rejects changed owned source views and propagates accounting exhaustion', () => {
    const f = fixture(),
      profile = createQualitativeArithmeticProjection(f.arena, f.accounting);
    expect(() =>
      createQualitativeArithmeticProjection(f.arena, {
        ...f.accounting,
        reserve() {
          throw Error('capacity');
        },
      }),
    ).toThrow('capacity');
    f.workspace.intern({ kind: 'section.parallelogram', cycle }, [f.seeds[1].outputs[0]]);
    expect(() => profile.acceptsSelectedOutput(f.parallelogram, 0)).toThrow('changed finite support arena');
  });
});
