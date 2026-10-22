import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { fixtureAuthority as authority, GOAL, q, R, SHARED, X, world } from './core.testSupport';
import { factKey, freezeSnapshot, stableKey } from './identity';
import { createInferenceWorkspace } from './inferenceWorkspace';
import { PILOT_PROOF_CONTEXT as context } from './policy';
import { sourceAdmit } from '../rules/pilotSources';
import { perpendicularTwoDirections } from '../rules/pilotIncidence';
import { sectionAreaFan } from '../rules/sectionAreas';
import { metricEqualSegment } from '../rules/parallelTransport';
import { distancePerpendicular, metricPythagoras } from '../rules/pilotMetric';
import { collectInferenceOracle } from './inferenceOracle.testSupport';
import { replay } from './replay';
import { teachingObjective } from './teachingObjective';
import * as qualityModule from './teachingQuality';
import type { TeachingQuality } from './teachingQuality';
import type { InferenceSupportRef } from './inferenceExtraction';
import { createFiniteSupportArenaCompiler, type FiniteSupportArena } from './finiteSupportArena';
import {
  BoundedCnf,
  compileSymbolicArena,
  compileTeachingFeatureLowerBounds,
  teachingPresenceBin,
  compileSectionSymbolicProfile,
  decodeSymbolicAssignment,
  literalValue,
  parseDimacsResult,
  SYMBOLIC_LIMITS,
  SymbolicLimit,
  type CompiledSymbolicArena,
  type SymbolicOccurrence,
} from './symbolicTeachingPrototype.testSupport';
import { compileArithmeticTapeTheory, rootIdeaLowerBounds } from './symbolicTeachingTheory.testSupport';
import type { Claim, RuleSpec, SourceFact } from './types';

const backend = process.env.SYMBOLIC_BACKEND;
const backendSha = '860cb0ce6522f63431d40567ae40c4aeccd7908cb60fed8d7d3eeb5140111150';
const evidence = process.env.SYMBOLIC_EVIDENCE ?? '/tmp/solver-symbolic-b0-fixtures-20261022';
const execution = { calls: 0, backendMs: 0, semanticModels: 0, oracleCalls: 0, cuts: 0 };
function budget(kind: 'semanticModels' | 'oracleCalls' | 'cuts') {
  if (execution.calls + execution.semanticModels + execution.oracleCalls + execution.cuts >= 256) throw Error('Aggregate semantic execution capacity');
  execution[kind]++;
}
const observed = new WeakMap<object, TeachingQuality>();
const originalQuality = qualityModule.checkedTeachingQuality;
const qualitySpy = vi.spyOn(qualityModule, 'checkedTeachingQuality').mockImplementation((snapshot, proof, registry) => {
  const value = originalQuality(snapshot, proof, registry); observed.set(proof, value); return value;
});
afterAll(() => qualitySpy.mockRestore());
function solve(cnf: BoundedCnf) {
  if (!backend || createHash('sha256').update(readFileSync(backend)).digest('hex') !== backendSha) throw Error('Unpinned/missing backend');
  if (execution.calls + execution.semanticModels + execution.oracleCalls + execution.cuts >= 256 || execution.backendMs >= 60_000) throw Error('Fixture backend budget');
  mkdirSync(evidence, { recursive: true });
  const prefix = `${evidence}/${String(++execution.calls).padStart(3, '0')}`;
  writeFileSync(`${prefix}.cnf`, cnf.dimacs());
  const start = performance.now();
  const result = spawnSync('/usr/bin/prlimit', ['--as=536870912', '--cpu=30', '--', backend, '-q', `${prefix}.cnf`, `${prefix}.proof`], {
    encoding: 'utf8', timeout: Math.min(30_000, Math.floor(60_000 - execution.backendMs)), maxBuffer: 8 * 1024 * 1024,
  });
  execution.backendMs += performance.now() - start;
  writeFileSync(`${prefix}.stdout`, result.stdout ?? '');
  writeFileSync(`${prefix}.stderr`, result.stderr ?? '');
  writeFileSync(`${prefix}.json`, JSON.stringify({ status: result.status, signal: result.signal, error: result.error?.message, aggregate: execution }, null, 2));
  return parseDimacsResult(result.stdout ?? '', result.status ?? -1, cnf);
}

/**
 * Explicit fixture authority admits fixed true qualitative givens. The source checker is injected
 * only for bookkeeping, as in core.testSupport; the two-direction/distance rules are unchanged.
 * This is not an original figure-source/archive admission claim.
 */
export function symbolicFixture(duplicateQualitative = true, aliasHeight = false, reverseInitialization = false, mergedCooutput = false, rawAlias = false) {
  const normal = ['A', 'D'] as const, first = ['A', 'B'] as const, second = ['A', 'C'] as const;
  const qualitative: readonly Claim[] = [
    { kind: 'orthogonal-directions', first: normal, second: first },
    { kind: 'orthogonal-directions', first: normal, second: second },
    { kind: 'line-in-plane', line: first, plane: 'base' },
    { kind: 'line-in-plane', line: second, plane: 'base' },
    { kind: 'on-line', point: 'A', line: first },
    { kind: 'on-line', point: 'A', line: second },
  ];
  const sources: Record<string, SourceFact> = {};
  const add = (id: string, claim: Claim) => sources[id] = { claim, origin: { kind: 'template', clause: 'stated-edge' } };
  qualitative.forEach((claim, i) => { add(`q${i}a`, claim); add(`q${i}b`, rawAlias && i === 0 && claim.kind === 'orthogonal-directions' ? { ...claim, first: claim.second, second: claim.first } : claim); });
  add('foot', { kind: 'in-plane', point: 'A', plane: 'base' });
  add('height', { kind: 'length-sq', segment: normal, value: q('1') });
  add('height-alias', { kind: 'length-sq', segment: normal, value: q('1') });
  const snapshot = freezeSnapshot({ ...world(), sources: reverseInitialization ? Object.fromEntries(Object.entries(sources).reverse()) : sources });
  const fixtureSource: RuleSpec = {
    ...sourceAdmit,
    check(actual, binding, inputs) {
      if (binding.kind !== 'source.admit' || inputs.length || !Object.hasOwn(actual.sources, binding.source)) return null;
      return { outputs: mergedCooutput && binding.source === 'q0a' ? [actual.sources[binding.source].claim, actual.sources.height.claim] : [actual.sources[binding.source].claim], introduces: [] };
    },
  };
  const workspace = createInferenceWorkspace(snapshot, context, [fixtureSource, perpendicularTwoDirections, distancePerpendicular], authority);
  for (let i = 0; i < qualitative.length; i++) for (const suffix of duplicateQualitative || (rawAlias && i === 0) ? ['a', 'b'] : ['a'])
    expect(workspace.intern({ kind: 'source.admit', source: `q${i}${suffix}` }, [])).not.toBeNull();
  workspace.intern({ kind: 'source.admit', source: 'foot' }, []);
  if (!mergedCooutput) workspace.intern({ kind: 'source.admit', source: aliasHeight ? 'height-alias' : 'height' }, []);
  workspace.intern({ kind: 'perpendicular.two-directions', line: normal, first, second, plane: 'base', intersection: 'A' }, qualitative.map((claim) => workspace.fact(factKey(claim))!));
  const foot = workspace.fact(factKey(sources.foot.claim))!, height = workspace.fact(factKey(sources.height.claim))!;
  const perpendicular = workspace.facts.findIndex((claim) => claim.kind === 'line-perp-plane');
  expect(workspace.intern({ kind: 'distance.perpendicular', point: 'D', foot: 'A', plane: 'base' }, [foot, perpendicular, height])).not.toBeNull();
  return { workspace, snapshot: workspace.snapshot, authority, goal: (claim: Claim) => factKey(claim) === factKey(GOAL) };
}
function scalarFixture(missingOperand: boolean, withTransfer = false) {
  const orthogonal: Claim = { kind: 'orthogonal-directions', first: ['A', 'B'], second: ['A', 'C'] };
  const sources: Record<string, SourceFact> = Object.fromEntries([R, X, orthogonal].map((claim, i) => [`s${i}`, { claim, origin: { kind: 'template' as const, clause: 'stated-edge' as const } }]));
  if (withTransfer) sources.transfer = { claim: { kind: 'equal-length', first: ['B', 'C'], second: ['B', 'D'] }, origin: { kind: 'template', clause: 'stated-edge' } };
  const snapshot = freezeSnapshot({ ...world(), sources });
  const seed: RuleSpec = { ...sourceAdmit, check(actual, binding, inputs) {
    return binding.kind === 'source.admit' && !inputs.length && Object.hasOwn(actual.sources, binding.source)
      ? { outputs: [actual.sources[binding.source].claim], introduces: [] } : null;
  } };
  const metric: RuleSpec = missingOperand ? { ...metricPythagoras, check(_actual, binding, inputs) {
    return binding.kind === 'metric.pythagoras' && inputs.length === 1 && factKey(inputs[0]) === factKey(R)
      ? { outputs: [SHARED], introduces: [] } : null;
  } } : metricPythagoras;
  const workspace = createInferenceWorkspace(snapshot, context, withTransfer ? [seed, metric, metricEqualSegment] : [seed, metric], authority);
  for (const id of missingOperand ? ['s0'] : ['s0', 's1', 's2']) workspace.intern({ kind: 'source.admit', source: id }, []);
  const inputs = (missingOperand ? [R] : [orthogonal, R, X]).map((claim) => workspace.fact(factKey(claim))!);
  expect(workspace.intern({ kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' }, inputs)).not.toBeNull();
  const goal: Claim = withTransfer ? { kind: 'length-sq', segment: ['B', 'D'], value: q('2') } : SHARED;
  if (withTransfer) {
    workspace.intern({ kind: 'source.admit', source: 'transfer' }, []);
    const equality = workspace.fact(factKey(sources.transfer.claim))!, length = workspace.fact(factKey(SHARED))!;
    expect(workspace.intern({ kind: 'metric.equal-segment', first: ['B', 'C'], second: ['B', 'D'] }, [equality, length])).not.toBeNull();
  }
  return { workspace, snapshot: workspace.snapshot, authority, goal: (claim: Claim) => factKey(claim) === factKey(goal) };
}
function arena(fixture: ReturnType<typeof symbolicFixture>, depth = 3) {
  const compiler = createFiniteSupportArenaCompiler({ workspace: fixture.workspace, authority, goal: fixture.goal, depth,
    coverage: { archive: 'captured-complete', discovery: 'prefix', generation: 'prefix' },
    discoveryRuleIds: fixture.workspace.registry.map((rule) => rule.id), stop: { reason: 'fixed-fixture-archive', pendingRules: 0, caps: [] } });
  let result = compiler.advance();
  while (result.status === 'running') result = compiler.advance();
  if (result.status !== 'compiled') throw Error(`Fixture arena ${result.status}`);
  return result.arena;
}
function compiled(handle: FiniteSupportArena): CompiledSymbolicArena {
  const result = compileSymbolicArena(handle);
  if (result.status !== 'compiled') throw Error(`Fixture Boolean compilation ${result.status}`);
  return result.compiled;
}
function theory(program: CompiledSymbolicArena) {
  const result = compileArithmeticTapeTheory(program);
  if (result.status !== 'compiled') throw Error(`Fixture theory ${result.status}: ${result.reason}`);
  return result.theory;
}
function compiledWithBytes(handle: FiniteSupportArena, bytes: number): CompiledSymbolicArena {
  const result = compileSymbolicArena(handle, { bytes });
  if (result.status !== 'compiled') throw Error(`Fixture compile ${result.status}`);
  return result.compiled;
}
function normalized(store: unknown, candidate: unknown) { return stableKey([candidate, store]); }

/** Independent unit propagation, not a search backend: fixed circuit inputs determine all gates. */
function completeCircuit(cnf: BoundedCnf, fixed: ReadonlyMap<number, boolean>): ReadonlySet<number> | undefined {
  const assignments = new Map(fixed), rows = cnf.snapshot().clauses;
  for (;;) {
    let change = false;
    for (const row of rows) {
      if (row.some((literal) => assignments.get(Math.abs(literal)) === (literal > 0))) continue;
      const open = row.filter((literal) => !assignments.has(Math.abs(literal)));
      if (!open.length) return undefined;
      if (open.length === 1) { assignments.set(Math.abs(open[0]), open[0] > 0); change = true; }
    }
    if (!change) {
      if (rows.some((row) => !row.some((literal) => assignments.get(Math.abs(literal)) === (literal > 0)))) throw Error('Underdetermined circuit fixture');
      if (assignments.size !== cnf.statistics().variables) throw Error('Incomplete circuit assignment');
      return new Set([...assignments].filter(([, value]) => value).map(([variable]) => variable));
    }
  }
}
function circuitConsistent(cnf: BoundedCnf, fixed: ReadonlyMap<number, boolean>): boolean { return completeCircuit(cnf, fixed) !== undefined; }

function liftOracle(program: CompiledSymbolicArena, ref: InferenceSupportRef): ReadonlySet<number> {
  const fixed = new Map(program.choices.map((literal) => [literal, false]));
  const lift = (site: SymbolicOccurrence, value: InferenceSupportRef): void => {
    const choice = site.choices.find((item) => item.production.edge === value.node.edge && item.production.output === value.output);
    if (!choice) throw Error('Old oracle support missing from symbolic language');
    fixed.set(site.active, true); fixed.set(choice.literal, true);
    if (choice.children.length !== value.node.premises.length) throw Error('Changed ordered role arity');
    choice.children.forEach((child, i) => lift(child, value.node.premises[i]));
  };
  const root = program.roots.find((site) => site.choices.some((choice) => choice.production.edge === ref.node.edge && choice.production.output === ref.output));
  if (!root) throw Error('Old oracle root missing');
  lift(root, ref);
  const model = completeCircuit(program.cnf, fixed);
  if (!model) throw Error('Old oracle support rejected by Boolean compiler');
  return model;
}
function choiceCount(site: SymbolicOccurrence): bigint {
  return site.choices.reduce((sum, choice) => sum + choice.children.reduce((product, child) => product * choiceCount(child), 1n), 0n);
}

describe('bounded symbolic teaching mechanism', () => {
  it('requires an authentic section root profile and exposes no numeric incumbent parameter', () => {
    expect(compileSectionSymbolicProfile({ profile: 'section-area-root-value-v1' })).toMatchObject({ status: 'unsupported' });
  });
  it('exhausts tiny PB truth tables independently, including zero weights and negative bounds', () => {
    for (const a of [0, 1, 2]) for (const b of [0, 1, 2]) for (let maximum = -1; maximum <= 4; maximum++) {
      const cnf = new BoundedCnf(), x = cnf.variable(), y = cnf.variable();
      cnf.atMost([{ literal: x, weight: a }, { literal: y, weight: b }], maximum);
      for (const bx of [false, true]) for (const by of [false, true])
        expect(circuitConsistent(cnf, new Map([[x, bx], [y, by]]))).toBe(a * Number(bx) + b * Number(by) <= maximum);
    }
  });
  it('requires exact SAT status, valid tokens, a complete assignment and all CNF clauses', () => {
    const cnf = new BoundedCnf(), x = cnf.variable(); cnf.clause([x]);
    expect(parseDimacsResult('s SATISFIABLE\nv 1 2 0\n', 10, cnf).status).toBe('sat');
    for (const text of ['s SATISFIABLE\nv 1 -2 0\n', 's SATISFIABLE\nv 1 2 NaN 0\n', 's SATISFIABLE\nv 1 2 0 3\n', 's SATISFIABLE\nv 1 2\n', 's SATISFIABLE\nv 1 0\n', 's SATISFIABLE\nv 1 2 -2 0\n'])
      expect(parseDimacsResult(text, 10, cnf).status).toBe('inconclusive');
    expect(parseDimacsResult('s UNSATISFIABLE\n', 20, cnf).status).toBe('unsat');
    expect(parseDimacsResult('s UNSATISFIABLE\n', 0, cnf).status).toBe('inconclusive');
  });
  it('keeps all physical compile/theory caps inconclusive and checks reservations before retention', () => {
    const input = symbolicFixture(false), handle = arena(input);
    for (const dimension of Object.keys(SYMBOLIC_LIMITS) as (keyof typeof SYMBOLIC_LIMITS)[]) {
      const result = compileSymbolicArena(handle, { [dimension]: 0 });
      expect(result).toMatchObject({ status: 'inconclusive', reason: dimension });
    }
    for (const dimension of ['states', 'transitions'] as const)
      expect(compileArithmeticTapeTheory(compiled(handle), { [dimension]: 0 }).status).toBe('inconclusive');
    const exact = compiled(handle).cnf.statistics();
    for (const dimension of Object.keys(exact) as (keyof typeof exact)[]) {
      expect(compileSymbolicArena(handle, { [dimension]: exact[dimension] }).status).toBe('compiled');
      expect(compileSymbolicArena(handle, { [dimension]: exact[dimension] - 1 }).status).toBe('inconclusive');
    }
    const base = compiled(handle), amount = 32 + 32 * base.roots.reduce((sum, root) => sum + root.choices.length, 0);
    const bounded = compileSymbolicArena(handle, { bytes: base.cnf.statistics().bytes + amount - 1 });
    if (bounded.status !== 'compiled') throw Error('Root-term reservation fixture failed compilation');
    const beforeReservation = bounded.compiled.cnf.statistics();
    expect(() => rootIdeaLowerBounds(bounded.compiled)).toThrow(SymbolicLimit);
    expect(bounded.compiled.cnf.statistics()).toEqual(beforeReservation);
    const limited = new BoundedCnf({ variables: 1 });
    expect(() => limited.variable()).toThrow(SymbolicLimit);
    expect(limited.statistics().variables).toBe(1);
  });
  it('encodes an empty depth-boundary child as impossible rather than rejecting the grammar', () => {
    const input = symbolicFixture(false);
    const result = compileSymbolicArena(arena(input, 1));
    expect(result.status).toBe('compiled');
    if (result.status !== 'compiled') return;
    expect(result.compiled.cnf.snapshot().clauses.some((row) => row.length === 1 && row[0] < 0)).toBe(true);
  });
  it('distinguishes source initialization order and changed scalar source descriptors', () => {
    const ordinary = theory(compiled(arena(symbolicFixture(false)))),
      alias = theory(compiled(arena(symbolicFixture(false, true)))),
      reversed = theory(compiled(arena(symbolicFixture(false, false, true))));
    expect(ordinary.classes).toHaveLength(1);
    expect(alias.classes[0].key).toBe(ordinary.classes[0].key);
    expect(reversed.classes[0].key).not.toBe(ordinary.classes[0].key);
  });
  it('fails closed on raw alias variants and cooutput-normalized effectful/no-op sharing', () => {
    expect(compileArithmeticTapeTheory(compiled(arena(symbolicFixture(false, false, false, false, true)))).status).toBe('unsupported');
    const merged = compiled(arena(symbolicFixture(false, false, false, true)));
    const result = compileArithmeticTapeTheory(merged);
    expect(result).toMatchObject({ status: 'unsupported' });
    if (result.status !== 'compiled') expect(result.reason).toContain('Shared/branching effectful');
  });
  it('erases genuine scalar sources before Pythagoras and retains failed arithmetic instructions as unknown', () => {
    const genuine = scalarFixture(false), positive = compiled(arena(genuine, 2)), positiveTape = theory(positive);
    const original = collectInferenceOracle(genuine.workspace, genuine.workspace.fact(factKey(SHARED))!);
    expect(original.status).toBe('complete'); expect(original.proofs).toHaveLength(1);
    const positiveModel = liftOracle(positive, original.proofs[0]);
    const actual = positiveTape.measure(positiveTape.classes[0], positiveModel, genuine.workspace, authority);
    expect(positiveTape.classes[0].instructions.map((item) => item.rule)).toEqual(['metric.pythagoras']);
    expect(actual.arithmetic).toEqual(qualityModule.checkedTeachingQuality(genuine.snapshot, actual.representativeProof, genuine.workspace.registry).arithmetic);
    expect(actual.arithmetic.unknown).toEqual([]);
    const input = scalarFixture(true), program = compiled(arena(input, 2)), tape = theory(program);
    budget('oracleCalls');
    const reference = collectInferenceOracle(input.workspace, input.workspace.fact(factKey(SHARED))!);
    expect(reference.status).toBe('complete'); expect(reference.proofs).toHaveLength(1);
    const assignment = liftOracle(program, reference.proofs[0]);
    budget('semanticModels'); budget('oracleCalls');
    const result = tape.measure(tape.classes[0], assignment, input.workspace, authority);
    expect(tape.classes[0].instructions.map((item) => item.rule)).toContain('metric.pythagoras');
    expect(result.arithmetic.unknown).toContain('metric.pythagoras');
    expect(tape.measuredCurrentLowerBounds()).toEqual([]);
    expect(() => tape.measure(tape.classes[0], assignment, input.workspace, { ...authority })).toThrow('Foreign');
  });
  it('does not erase forged source-labelled scalar transitions', () => {
    const qualitative: Claim = { kind: 'on-line', point: 'A', line: ['A', 'B'] };
    for (const mode of ['absent', 'other-quantity', 'raw-alias', 'multiple', 'premise'] as const) {
      const snapshot = freezeSnapshot({ ...world(), sources: {
        original: { claim: R, origin: { kind: 'template', clause: 'stated-edge' } },
        qualitative: { claim: qualitative, origin: { kind: 'template', clause: 'stated-edge' } },
      } });
      const output: Claim = mode === 'other-quantity' ? X : mode === 'raw-alias' && R.kind === 'length-sq'
        ? { ...R, segment: [R.segment[1], R.segment[0]] } : R;
      const seed: RuleSpec = { ...sourceAdmit, check(_snapshot, binding) {
        if (binding.kind !== 'source.admit') return null;
        return { outputs: binding.source === 'qualitative' ? [qualitative] : mode === 'multiple' ? [output, qualitative] : [output], introduces: [] };
      } };
      const workspace = createInferenceWorkspace(snapshot, context, [seed], authority);
      const premises: number[] = [];
      if (mode === 'premise') {
        workspace.intern({ kind: 'source.admit', source: 'qualitative' }, []);
        premises.push(workspace.fact(factKey(qualitative))!);
      }
      const admitted = workspace.intern({ kind: 'source.admit', source: mode === 'absent' ? 'absent' : 'original' }, premises);
      if (mode === 'absent') { expect(admitted).toBeNull(); continue; }
      expect(admitted, mode).not.toBeNull();
      const program = compiled(arena({ workspace, snapshot: workspace.snapshot, authority, goal: (claim) => factKey(claim) === factKey(output) }));
      const result = compileArithmeticTapeTheory(program);
      // A raw alias may independently fail canonical admission; no negative mints an empty tape.
      if (result.status === 'compiled') expect(result.theory.classes.every((member) => member.instructions.some((item) => item.rule === 'source.admit'))).toBe(true);
      else expect(result.status).toBe('unsupported');
    }
  });
  it('keeps changed root needness/reading distinct and measures the genuine singleton separately', () => {
    const input = symbolicFixture(false), ordinary = theory(compiled(arena(input)));
    const heightClaim: Claim = { kind: 'length-sq', segment: ['A', 'D'], value: q('1') };
    const heightInput = { ...input, goal: (claim: Claim) => factKey(claim) === factKey(heightClaim) };
    const heightProgram = compiled(arena(heightInput)), heightTape = theory(heightProgram);
    expect(heightTape.classes[0].key).not.toBe(ordinary.classes[0].key);
    expect(heightTape.classes[0].instructions).toEqual([]);
    expect(heightTape.classes[0].root).toEqual(heightClaim);
    expect(ordinary.classes[0].instructions.map((item) => item.rule)).toEqual(['distance.perpendicular']);
    budget('oracleCalls');
    const old = collectInferenceOracle(input.workspace, input.workspace.fact(factKey(heightClaim))!);
    expect(old.status).toBe('complete'); expect(old.proofs).toHaveLength(1);
    const assignment = liftOracle(heightProgram, old.proofs[0]);
    budget('semanticModels'); budget('oracleCalls');
    const measured = heightTape.measure(heightTape.classes[0], assignment, input.workspace, authority);
    expect(measured.arithmetic).toMatchObject({ work: 0, unknown: [] });
  });
  it('compiles source-certified I/T bounds and preserves one genuine positive transition', () => {
    for (const transfer of [false, true]) {
      const input = scalarFixture(false, transfer), program = compiled(arena(input, transfer ? 3 : 2));
      const feature = compileTeachingFeatureLowerBounds(program);
      expect(feature.status).toBe('compiled');
      if (feature.status !== 'compiled') throw Error(feature.reason);
      expect(feature.features.arena).toBe(program.arena); expect(feature.features.source).toBe(program.source);
      expect(feature.features).toMatchObject({ scope: 'measured-current-lower-bound', drawing: 0, repetition: 0 });
      const fact = input.workspace.facts.findIndex(input.goal);
      const original = collectInferenceOracle(input.workspace, fact);
      expect(original.status).toBe('complete'); expect(original.proofs).toHaveLength(1);
      const assignment = liftOracle(program, original.proofs[0]);
      const decoded = decodeSymbolicAssignment(program, assignment).decoded;
      if (decoded.status !== 'decoded') throw Error(decoded.status);
      const materialized = input.workspace.materialize(decoded.support);
      const checked = replay(input.snapshot, materialized.candidate, materialized.store, input.workspace.registry, {}, authority, { context });
      if (!checked.ok) throw Error(checked.error);
      const quality = qualityModule.checkedTeachingQuality(input.snapshot, checked.proof, input.workspace.registry);
      const bins = feature.features.ideas.filter((item) => literalValue(assignment, item.literal));
      const pairs = feature.features.transitions.filter((item) => literalValue(assignment, item.literal));
      const owners = new Map<string, Set<string>>();
      for (const event of quality.events) owners.set(event.owner, (owners.get(event.owner) ?? new Set()).add(event.idea));
      const frontier = new Map<string, ReadonlySet<string>>(), actualPairs = new Set<string>();
      for (const app of checked.proof.applications) {
        const before = new Set(app.premises.flatMap((ref) => [...(frontier.get(ref.app) ?? [])]));
        const own = owners.get(app.id) ?? new Set<string>();
        for (const from of before) for (const to of own) if (from !== to) actualPairs.add(`${from}/${to}`);
        frontier.set(app.id, own.size ? own : before);
      }
      expect(new Set(pairs.map(({ from, to }) => `${from}/${to}`))).toEqual(actualPairs);
      expect(bins.length).toBeLessThanOrEqual(quality.features.ideas);
      expect(pairs.length).toBeLessThanOrEqual(quality.features.transitions);
      expect(bins.length).toBe(transfer ? 2 : 1); expect(pairs.length).toBe(transfer ? 1 : 0);
      const bound = feature.features.terms.reduce((sum, item) => sum + Number(literalValue(assignment, item.literal)) * item.weight, 0);
      expect(bound).toBe(transfer ? 10 : 4);
      expect(bound).toBeLessThanOrEqual(4 * quality.features.ideas + 2 * quality.features.transitions);
      // Strictly smaller than the proved feature floor is impossible without a backend call.
      const fixed = new Map(program.choices.map((literal) => [literal, assignment.has(literal)]));
      program.cnf.atMost(feature.features.terms, bound - 1);
      expect(circuitConsistent(program.cnf, fixed)).toBe(false);
    }
  });
  it('preserves the exact singleton-fan no-event exception', () => {
    const polygon: Claim = { kind: 'convex-polygon', cycle: ['A', 'B', 'C'] },
      area: Claim = { kind: 'triangle-area-sq', triangle: ['A', 'B', 'C'], value: q('1/4') };
    const snapshot = freezeSnapshot({ ...world(), sources: {
      polygon: { claim: polygon, origin: { kind: 'template', clause: 'stated-edge' } },
      area: { claim: area, origin: { kind: 'template', clause: 'stated-edge' } },
    } });
    const seed: RuleSpec = { ...sourceAdmit, check(actual, binding, inputs) {
      return binding.kind === 'source.admit' && !inputs.length && Object.hasOwn(actual.sources, binding.source)
        ? { outputs: [actual.sources[binding.source].claim], introduces: [] } : null;
    } };
    const workspace = createInferenceWorkspace(snapshot, context, [seed, sectionAreaFan], authority);
    workspace.intern({ kind: 'source.admit', source: 'polygon' }, []);
    workspace.intern({ kind: 'source.admit', source: 'area' }, []);
    expect(workspace.intern({ kind: 'section.area-fan', cycle: ['A', 'B', 'C'], triangles: [['A', 'B', 'C']] },
      [workspace.fact(factKey(polygon))!, workspace.fact(factKey(area))!])).not.toBeNull();
    const program = compiled(arena({ workspace, snapshot: workspace.snapshot, authority, goal: (claim) => claim.kind === 'polygon-area-sq' }, 2));
    const feature = compileTeachingFeatureLowerBounds(program);
    expect(feature.status).toBe('compiled');
    if (feature.status !== 'compiled') throw Error(feature.reason);
    expect(feature.features.ideas).toEqual([]); expect(feature.features.transitions).toEqual([]);
    const old = collectInferenceOracle(workspace, workspace.facts.findIndex((claim) => claim.kind === 'polygon-area-sq'));
    expect(old.proofs).toHaveLength(1);
    const value = workspace.materialize(old.proofs[0]), checked = replay(workspace.snapshot, value.candidate, value.store, workspace.registry, {}, authority, { context });
    if (!checked.ok) throw Error(checked.error);
    expect(qualityModule.checkedTeachingQuality(workspace.snapshot, checked.proof, workspace.registry).events).toEqual([]);
  });
  it('guards transport bridges, annotation profiles, ownership and physical feature retention', () => {
    const transports = new Set(['congruence-similarity'] as const);
    expect(teachingPresenceBin('congruence-similarity', 'metric.congruent-right-triangles', transports))
      .toBe(teachingPresenceBin('congruence-similarity', 'metric.equal-segment', transports));
    expect(teachingPresenceBin('congruence-similarity', 'metric.congruent-right-triangles', new Set()))
      .not.toBe(teachingPresenceBin('congruence-similarity', 'metric.equal-segment', new Set()));
    const input = scalarFixture(false), handle = arena(input, 2), program = compiled(handle);
    expect(compileTeachingFeatureLowerBounds({ ...program }).status).toBe('unsupported');
    expect(compileTeachingFeatureLowerBounds(compiled(arena(symbolicFixture(false)))).status).toBe('unsupported');
    const limited = compiledWithBytes(handle, program.cnf.statistics().bytes);
    expect(compileTeachingFeatureLowerBounds(limited)).toMatchObject({ status: 'inconclusive', reason: 'bytes' });
    const feature = compileTeachingFeatureLowerBounds(program);
    if (feature.status !== 'compiled') throw Error(feature.reason);
    const exact = program.cnf.statistics().bytes;
    expect(compileTeachingFeatureLowerBounds(compiledWithBytes(handle, exact)).status).toBe('compiled');
    expect(compileTeachingFeatureLowerBounds(compiledWithBytes(handle, exact - 1)).status).toBe('inconclusive');
  });
  it.skipIf(!backend)('learns a proved 64-certificate tape class then excludes the whole family before full materialization', () => {
    const input = symbolicFixture(), program = compiled(arena(input)), tape = theory(program);
    expect(tape.classes).toHaveLength(1);
    const first = solve(program.cnf); expect(first.status).toBe('sat');
    if (first.status !== 'sat') throw Error('No compression representative');
    const member = tape.classes[0];
    expect(literalValue(first.assignment, member.guard)).toBe(true);
    budget('semanticModels'); budget('oracleCalls');
    const measured = tape.measure(member, first.assignment, input.workspace, authority);
    expect(measured.arithmetic.unknown).toEqual([]);
    expect(measured.arithmetic.work).toBeGreaterThan(0);
    const before = tape.statistics();
    // Guarded arithmetic contribution plus root idea: both are lower bounds on measured C.
    const terms = [...tape.measuredCurrentLowerBounds(), ...rootIdeaLowerBounds(program)];
    expect(terms.reduce((sum, term) => sum + term.weight, 0)).toBeGreaterThan(0);
    budget('cuts');
    program.cnf.atMost(terms, terms.reduce((sum, term) => sum + term.weight, 0) - 1);
    expect(solve(program.cnf).status).toBe('unsat');
    expect(tape.statistics()).toEqual(before);
    expect(before).toMatchObject({ measurements: 1, materializations: 1, replays: 1 });
    writeFileSync(`${evidence}/mechanism.json`, JSON.stringify({ phase: 'before-independent-full-set-materialization', possibleCertificates: 64, theory: before, learnedArithmetic: measured.arithmetic, terms, conclusion: 'measured-current-C lower-bound exclusion only; no full-policy winner' }, null, 2));
  });
  it.skipIf(!backend)('matches the full independent old certificate set, features and ranks; reuses arithmetic across distinct models', () => {
    const input = symbolicFixture(), handle = arena(input), program = compiled(handle), tape = theory(program);
    budget('oracleCalls');
    const old = collectInferenceOracle(input.workspace, input.workspace.fact(factKey(GOAL))!);
    expect(old.status).toBe('complete'); expect(old.proofs).toHaveLength(64);
    const objective = teachingObjective({ context, registry: input.workspace.registry, plans: [{ id: 'fixture', snapshot: input.snapshot }], incomplete: 'measured-first' });
    const oracle = new Map<string, unknown>();
    for (const ref of old.proofs) {
      const value = input.workspace.materialize(ref), checked = replay(input.snapshot, value.candidate, value.store, input.workspace.registry, {}, authority, { context });
      if (!checked.ok) throw Error(checked.error);
      budget('oracleCalls');
      const rank = objective.rank({ id: 'fixture', snapshot: input.snapshot }, checked.proof, input.workspace.registry);
      oracle.set(normalized(value.store, value.candidate), { quality: observed.get(checked.proof), rank });
    }
    const candidate = new Map<string, unknown>();
    let models = 0;
    expect(program.roots.reduce((sum, root) => sum + choiceCount(root), 0n)).toBe(64n);
    const candidateObjective = teachingObjective({ context, registry: input.workspace.registry, plans: [{ id: 'fixture', snapshot: input.snapshot }], incomplete: 'measured-first' });
    for (const oldRef of old.proofs) {
      budget('semanticModels');
      const assignment = liftOracle(program, oldRef);
      models++;
      const decoded = decodeSymbolicAssignment(program, assignment).decoded;
      if (decoded.status !== 'decoded') throw Error(`Decode ${decoded.status}`);
      const value = input.workspace.materialize(decoded.support), checked = replay(input.snapshot, value.candidate, value.store, input.workspace.registry, {}, authority, { context });
      if (!checked.ok) throw Error(checked.error);
      if (models === 1) budget('oracleCalls');
      const arithmetic = tape.measure(tape.classes[0], assignment, input.workspace, authority).arithmetic;
      budget('oracleCalls');
      const rank = candidateObjective.rank({ id: 'fixture', snapshot: input.snapshot }, checked.proof, input.workspace.registry);
      const quality = observed.get(checked.proof)!;
      expect(arithmetic).toEqual(quality.arithmetic);
      candidate.set(normalized(value.store, value.candidate), { quality, rank });
    }
    expect(models).toBe(64); expect(candidate).toEqual(oracle);
    expect(tape.statistics()).toMatchObject({ measurements: 1, materializations: 1, replays: 1 });
    const alias = symbolicFixture(false, true), other = compiled(arena(alias)), otherTape = theory(other), one = solve(other.cnf);
    if (one.status !== 'sat') throw Error('No changed-tape singleton');
    budget('semanticModels');
    expect(otherTape.classes[0].key).toBe(tape.classes[0].key);
    expect(() => tape.measure(tape.classes[0], one.assignment, alias.workspace, authority)).toThrow();
    writeFileSync(`${evidence}/parity.json`, JSON.stringify({ normalizedCertificates: models, oldComplete: old.status, theory: tape.statistics(), companion: otherTape.classes[0].key, backend: execution }, null, 2));
  });
});
