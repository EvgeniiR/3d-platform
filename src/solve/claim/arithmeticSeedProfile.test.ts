import { describe, expect, it, beforeAll } from 'vitest';
import { newNativeBoxIncumbentFixture } from '../sections/sectionIncumbentEmbedding.testSupport';
import { sectionRootValueProfileView } from '../sections/sectionRootValueProfile';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { SECTION_RULES } from '../sections/registry';
import { createInferenceWorkspace } from './inferenceWorkspace';
import { createFiniteSupportArenaCompiler } from './finiteSupportArena';
import { compileSymbolicArena, type CompiledSymbolicArena, type SymbolicOccurrence } from './symbolicTeachingPrototype.testSupport';
import { compileArithmeticTapeTheory, createLazyArithmeticTapeTheory } from './symbolicTeachingTheory.testSupport';
import { decodeSymbolicAssignment } from './symbolicTeachingPrototype.testSupport';
import { literalValue } from './boundedCnf';
import { completeCircuit } from './symbolicTeachingFixture.testSupport';
import {
  deriveArithmeticSeedProfile,
  arithmeticSeedProfileView,
  arithmeticSeedProfileAdmitsEdge,
  type ArithmeticSeedProfile,
} from './arithmeticSeedProfile.testSupport';
import { replay } from './replay';
import { sectionGoalPolicy } from '../sections/goalPolicy';
import { factKey, stableKey } from './identity';
import type { EvidenceRef, RuleSpec } from './types';

let fixture: ReturnType<typeof newNativeBoxIncumbentFixture>, compiled: CompiledSymbolicArena, assignment: ReadonlySet<number>;
const accounting = { key: stableKey, reserve(_bytes: number) {} };
function seed(program: CompiledSymbolicArena, native = fixture) {
  const fixed = new Map(program.choices.map((literal) => [literal, false]));
  const choose = (site: SymbolicOccurrence, ref: EvidenceRef): void => {
    const app = native.store[ref.app];
    const choice = site.choices.find(
      (candidate) =>
        candidate.production.output === ref.output &&
        candidate.production.edge.rule === app.rule &&
        stableKey(candidate.production.edge.binding) === stableKey(app.binding) &&
        stableKey(candidate.production.edge.premises.map((id) => factKey(program.source.facts[id]))) ===
          stableKey(app.premises.map((input) => input.fact)),
    );
    if (!choice) throw Error('Missing fixed native choice');
    fixed.set(site.active, true);
    fixed.set(choice.literal, true);
    choice.children.forEach((child, role) => choose(child, app.premises[role]));
  };
  const root = program.roots.find(
    (site) => factKey(program.source.facts[program.source.families[site.family].fact]) === native.candidate.root.fact,
  )!;
  choose(root, native.candidate.root);
  const model = completeCircuit(program.cnf, fixed);
  if (!model) throw Error('Invalid fixed native circuit');
  return model;
}
function program() {
  const result = compileSymbolicArena(sectionRootValueProfileView(fixture.profile).arena);
  if (result.status !== 'compiled') throw Error(result.status);
  return result.compiled;
}
function derive(program = compiled, model = assignment, limits = {}) {
  return deriveArithmeticSeedProfile(program, model, accounting, limits);
}
beforeAll(() => {
  fixture = newNativeBoxIncumbentFixture();
  compiled = program();
  assignment = seed(compiled);
});

describe('deterministic stock arithmetic seed cases', () => {
  it('retains actual raw seed cases, fallback results and the complete105-output definition', () => {
    const before = compiled.cnf.statistics(),
      result = derive();
    expect(result.status).toBe('profiled');
    if (result.status !== 'profiled') throw Error(result.reason);
    const view = arithmeticSeedProfileView(result.profile),
      after = compiled.cnf.statistics();
    expect([after.variables, after.clauses, after.literals]).toEqual([before.variables, before.clauses, before.literals]);
    expect(view.rootRaw).toEqual(fixture.store[fixture.candidate.root.app].outputs[fixture.candidate.root.output]);
    expect(view.stats.fallbackChecks).toBeGreaterThan(0);
    expect(view.stats.maxFullOutputs).toBe(105);
    expect(Object.isFrozen(view.cases)).toBe(true);
    expect(
      view.cases.every((value) => Object.isFrozen(value) && Object.isFrozen(value.rawInputs) && Object.isFrozen(value.rawOutputs)),
    ).toBe(true);
    for (const value of view.cases) {
      const matching = Object.values(fixture.store).find(
        (app) =>
          app.rule === value.choice.production.edge.rule && stableKey(app.binding) === stableKey(value.choice.production.edge.binding),
      );
      expect(matching).toBeDefined();
      expect(value.rawOutputs).toEqual(matching!.outputs);
      expect(value.introduces).toEqual(matching!.introduces);
      expect(arithmeticSeedProfileAdmitsEdge(result.profile, value.choice.production.edge)).toBe(true);
      expect(arithmeticSeedProfileAdmitsEdge(result.profile, { ...value.choice.production.edge })).toBe(false);
    }
  });
  it('keeps raw cases valid when the same circuit appends gates without claiming the old seed satisfies them', () => {
    const p = program(),
      model = seed(p),
      result = derive(p, model);
    if (result.status !== 'profiled') throw Error(result.reason);
    const view = arithmeticSeedProfileView(result.profile);
    p.cnf.and([view.root.choice.literal, -p.cnf.truth]);
    p.cnf.clause([-view.root.choice.literal]);
    expect(p.cnf.acceptsAssignment(model)).toBe(false);
    expect(arithmeticSeedProfileView(result.profile)).toBe(view);
  });
  it('rejects forged owners/handles and incomplete or invalid assignments', () => {
    expect(derive({ ...compiled }).status).toBe('unsupported');
    expect(() => arithmeticSeedProfileView({ kind: 'arithmetic-seed-profile-v1' } as ArithmeticSeedProfile)).toThrow('Unknown');
    expect(derive(compiled, new Set()).status).toBe('unsupported');
    expect(derive(compiled, new Set([...assignment, compiled.cnf.statistics().variables + 1])).status).toBe('unsupported');
  });
  it('returns explicit capacity outcomes before retaining partial cases', () => {
    for (const limits of [{ states: 0 }, { transitions: 0 }, { bytes: 0 }])
      expect(derive(compiled, assignment, limits).status).toBe('inconclusive');
    expect(derive(compiled, assignment, { states: 4097 }).status).toBe('unsupported');
  });
  it('refuses a same-ID deterministic checker wrapper in a new admitted fixture namespace', () => {
    const wrapped: RuleSpec[] = SECTION_RULES.map((rule) =>
      rule.id === 'source.admit' ? { ...rule, check: (...args) => rule.check(...args) } : rule,
    );
    const workspace = createInferenceWorkspace(fixture.snapshot, fixture.workspace.context, wrapped, SECTION_AUTHORITY);
    for (const edge of fixture.workspace.edges) {
      const ids = edge.premises.map((id) => workspace.fact(factKey(fixture.workspace.facts[id]))!);
      expect(workspace.intern(edge.binding, ids)).not.toBeNull();
    }
    const cursor = createFiniteSupportArenaCompiler({
      workspace,
      authority: SECTION_AUTHORITY,
      goal: (claim) => factKey(claim) === fixture.candidate.root.fact,
      depth: 16,
      coverage: { archive: 'captured-complete', discovery: 'unknown', generation: 'unknown' },
      discoveryRuleIds: [],
      stop: { reason: 'wrapped-checker-fixture', pendingRules: 0, caps: [] },
    });
    let result = cursor.advance();
    while (result.status === 'running') result = cursor.advance();
    if (result.status !== 'compiled') throw Error(result.status);
    const p = compileSymbolicArena(result.arena);
    if (p.status !== 'compiled') throw Error(p.status);
    expect(derive(p.compiled, seed(p.compiled))).toMatchObject({ status: 'unsupported', reason: 'Unsupported arithmetic seed production' });
  });
  it('does not issue a profile if trusted accounting mutates the circuit during derivation', () => {
    const p = program(),
      model = seed(p);
    let changed = false;
    const result = deriveArithmeticSeedProfile(p, model, {
      ...accounting,
      reserve() {
        if (!changed) {
          changed = true;
          p.cnf.variable();
        }
      },
    });
    expect(result).toMatchObject({ status: 'unsupported', reason: 'Changed arithmetic seed circuit' });
  });
  it('invalidates source cases after the original checked workspace appends a fact/template', () => {
    const result = derive();
    if (result.status !== 'profiled') throw Error(result.reason);
    expect(fixture.workspace.intern({ kind: 'source.admit', source: 'figure.edge.["A","A1"]' }, [])?.added).toBe(true);
    expect(() => arithmeticSeedProfileView(result.profile)).toThrow('changed finite support arena');
  });
});

/** Fixed NEW native source, with one stock alternative for a qualitative premise. No solve/SAT run. */
function lazyFixture(branching = false) {
  const native = newNativeBoxIncumbentFixture();
  const alternate = native.workspace.intern(
    { kind: 'incidence.definition', point: 'C', carrier: { kind: 'plane', plane: 'plane:["A","A1","C"]' } },
    [],
  );
  if (!alternate?.added) throw Error('Missing new neutral alternative');
  const rectangle = native.workspace.edges.find((edge) => edge.rule === 'section.area-rectangle')!;
  if (
    !native.workspace.intern({ kind: 'section.area-rectangle', cycle: ['C1', 'C', 'A', 'A1'] }, [
      rectangle.premises[0],
      rectangle.premises[2],
      rectangle.premises[1],
    ])?.added
  )
    throw Error('Missing unselected raw/effectful alternative');
  if (branching) {
    const first = ['A', 'A1'] as const,
      second = ['C', 'C1'] as const;
    const given = native.workspace.intern({ kind: 'source.admit', source: 'figure.edge.["A","A1"]' }, [])!;
    const equality =
      native.workspace.fact(factKey({ kind: 'equal-length', first, second })) ??
      native.workspace.fact(factKey({ kind: 'equal-directed-segments', first, second }));
    if (
      equality === undefined ||
      !native.workspace.intern({ kind: 'metric.equal-segment', first, second }, [equality, given.edge.outputs[0]])?.added
    )
      throw Error('Missing scalar branch fixture');
  }
  const compiler = createFiniteSupportArenaCompiler({
    workspace: native.workspace,
    authority: SECTION_AUTHORITY,
    goal: (claim) => factKey(claim) === native.candidate.root.fact,
    depth: 16,
    coverage: { archive: 'captured-complete', discovery: 'unknown', generation: 'unknown' },
    discoveryRuleIds: [],
    stop: { reason: 'fixed-lazy-neutral-alternative', pendingRules: 0, caps: [] },
  });
  let result = compiler.advance();
  while (result.status === 'running') result = compiler.advance();
  if (result.status !== 'compiled') throw Error(result.status);
  const compiled = compileSymbolicArena(result.arena);
  if (compiled.status !== 'compiled') throw Error(compiled.status);
  return { native, compiled: compiled.compiled, alternate: alternate.edge };
}
function complete(program: CompiledSymbolicArena, model: ReadonlySet<number>) {
  return completeCircuit(program.cnf, new Map(program.choices.map((literal) => [literal, model.has(literal)])));
}

describe('lazy raw arithmetic transcript classes', () => {
  it('excludes multiple semantic certificates after one measurement while preserving the equality boundary', () => {
    const { native, compiled: p, alternate } = lazyFixture(true),
      initial = seed(p, native);
    expect(compileArithmeticTapeTheory(p).status).toBe('unsupported');
    const validInitial = complete(p, initial)!;
    const lazy = createLazyArithmeticTapeTheory(p),
      result = lazy.certify(validInitial);
    if (result.status !== 'certified') throw Error(result.reason);
    const first = complete(p, initial)!;
    expect(literalValue(first, result.member.guard)).toBe(true);
    const raw = deriveArithmeticSeedProfile(p, first, accounting);
    if (raw.status !== 'profiled') throw Error(raw.reason);
    const site = arithmeticSeedProfileView(raw.profile).cases.find((item) =>
      item.occurrence.choices.some((choice) => choice.production.edge === alternate),
    )!.occurrence;
    const secondFixed = new Map(p.choices.map((literal) => [literal, first.has(literal)]));
    const erase = (site: SymbolicOccurrence): void => {
      for (const choice of site.choices) {
        secondFixed.set(choice.literal, false);
        choice.children.forEach(erase);
      }
    };
    erase(site);
    secondFixed.set(site.choices.find((choice) => choice.production.edge === alternate)!.literal, true);
    const second = completeCircuit(p.cnf, secondFixed)!;
    expect(second).toBeDefined();
    expect(literalValue(second, result.member.guard)).toBe(true);
    const decodedFirst = decodeSymbolicAssignment(p, first).decoded,
      decodedSecond = decodeSymbolicAssignment(p, second).decoded;
    if (decodedFirst.status !== 'decoded' || decodedSecond.status !== 'decoded') throw Error('Invalid native class member');
    expect(stableKey(decodedFirst.support)).not.toBe(stableKey(decodedSecond.support));
    const measured = lazy.measure(result.member, first, native.workspace, SECTION_AUTHORITY);
    expect(measured.arithmetic.unknown).toEqual([]);
    expect(measured.arithmetic.work).toBeGreaterThan(0);
    expect(lazy.measure(result.member, second, native.workspace, SECTION_AUTHORITY)).toBe(measured);
    expect(lazy.statistics()).toMatchObject({ measurements: 1, materializations: 1, replays: 1 });
    const again = lazy.certify(second);
    if (again.status !== 'certified') throw Error(again.reason);
    expect(again.member.key).toBe(result.member.key);
    expect(lazy.classes).toHaveLength(1);
    expect(lazy.measuredCurrentLowerBounds()).toHaveLength(1);
    const terms = lazy.measuredCurrentLowerBounds(),
      price = terms[0].weight;
    // Equality with this arithmetic bound remains eligible; full C/U policy evidence is separate.
    p.cnf.atMost(terms, price);
    expect(complete(p, first)).toBeDefined();
    expect(complete(p, second)).toBeDefined();
    p.cnf.atMost(terms, price - 1);
    expect(complete(p, first)).toBeUndefined();
    expect(complete(p, second)).toBeUndefined();
    expect(lazy.statistics()).toMatchObject({ measurements: 1, materializations: 1, replays: 1 });
    // Verify the other actual semantic certificate only AFTER the whole-class exclusion. No second
    // arithmetic evaluation is needed; these post-exclusion checks are outside theory measurement.
    const other = native.workspace.materialize(decodedSecond.support);
    const checked = replay(native.snapshot, other.candidate, other.store, native.workspace.registry, {}, SECTION_AUTHORITY, {
      context: native.workspace.context,
      goalPolicy: sectionGoalPolicy(native.snapshot, native.workspace.context),
    });
    if (!checked.ok) throw Error(checked.error);
    expect(stableKey(checked.proof)).not.toBe(stableKey(measured.representativeProof));
    expect(lazy.statistics().measurements).toBe(1);
  });
  it('keeps different literal scalar orientations in disjoint classes even when their arithmetic prices agree', () => {
    const { native, compiled: p } = lazyFixture(),
      initial = seed(p, native),
      lazy = createLazyArithmeticTapeTheory(p);
    const firstClass = lazy.certify(initial);
    if (firstClass.status !== 'certified') throw Error(firstClass.reason);
    const first = complete(p, initial)!;
    const raw = deriveArithmeticSeedProfile(p, first, accounting);
    if (raw.status !== 'profiled') throw Error(raw.reason);
    const selected = arithmeticSeedProfileView(raw.profile).cases.find(
      (item) => item.choice.production.edge.rule === 'section.area-rectangle',
    )!;
    const other = selected.occurrence.choices.find((choice) => choice !== selected.choice)!;
    const fixed = new Map(p.choices.map((literal) => [literal, first.has(literal)]));
    const clear = (site: SymbolicOccurrence): void => {
      for (const choice of site.choices) {
        fixed.set(choice.literal, false);
        choice.children.forEach(clear);
      }
    };
    const choose = (site: SymbolicOccurrence, edgeId?: number): void => {
      clear(site);
      const choice = edgeId === undefined ? site.choices[0] : site.choices.find((choice) => choice.production.edge.id === edgeId)!;
      fixed.set(choice.literal, true);
      choice.children.forEach((child) => choose(child));
    };
    choose(selected.occurrence, other.production.edge.id);
    const second = completeCircuit(p.cnf, fixed)!;
    expect(second).toBeDefined();
    expect(literalValue(second, firstClass.member.guard)).toBe(false);
    const secondClass = lazy.certify(second);
    if (secondClass.status !== 'certified') throw Error(secondClass.reason);
    const firstNow = complete(p, first)!,
      secondNow = complete(p, second)!;
    expect(secondClass.member.key).not.toBe(firstClass.member.key);
    expect(literalValue(firstNow, secondClass.member.guard)).toBe(false);
    expect(literalValue(secondNow, firstClass.member.guard)).toBe(false);
    const one = lazy.measure(firstClass.member, firstNow, native.workspace, SECTION_AUTHORITY);
    const two = lazy.measure(secondClass.member, secondNow, native.workspace, SECTION_AUTHORITY);
    expect(one.arithmetic.work).toBe(two.arithmetic.work);
    expect(lazy.measuredCurrentLowerBounds()).toHaveLength(2);
    expect(lazy.statistics().measurements).toBe(2);
  });
  it('leaves a true effect branch open instead of erasing a zero-cost scalar alias', () => {
    const { native, compiled: p } = lazyFixture(true),
      initial = seed(p, native);
    const raw = deriveArithmeticSeedProfile(p, initial, accounting);
    if (raw.status !== 'profiled') throw Error(raw.reason);
    const site = arithmeticSeedProfileView(raw.profile).cases.find((item) =>
      item.occurrence.choices.some((choice) => choice.production.edge.rule === 'metric.equal-segment'),
    )!.occurrence;
    const fixed = new Map(p.choices.map((literal) => [literal, initial.has(literal)]));
    const clear = (site: SymbolicOccurrence): void => {
      for (const choice of site.choices) {
        fixed.set(choice.literal, false);
        choice.children.forEach(clear);
      }
    };
    const choose = (site: SymbolicOccurrence, rule?: string): void => {
      const choice = rule ? site.choices.find((choice) => choice.production.edge.rule === rule)! : site.choices[0];
      fixed.set(choice.literal, true);
      choice.children.forEach((child) => choose(child));
    };
    clear(site);
    choose(site, 'metric.equal-segment');
    const branched = completeCircuit(p.cnf, fixed)!;
    const lazy = createLazyArithmeticTapeTheory(p);
    expect(lazy.certify(branched)).toMatchObject({
      status: 'unsupported',
      reason: expect.stringContaining('Selected arithmetic branches'),
    });
    expect(lazy.measuredCurrentLowerBounds()).toEqual([]);
    expect(complete(p, branched)).toBeDefined();
    expect(lazy.statistics().measurements).toBe(0);
  });
  it('reauthenticates after exposed accounting and authority callbacks before returning numeric evidence', () => {
    for (const action of ['bounds', 'cached'] as const) {
      const { native, compiled: p } = lazyFixture(),
        initial = seed(p, native),
        lazy = createLazyArithmeticTapeTheory(p);
      const result = lazy.certify(initial);
      if (result.status !== 'certified') throw Error(result.reason);
      const model = complete(p, initial)!;
      lazy.measure(result.member, model, native.workspace, SECTION_AUTHORITY);
      if (action === 'bounds') {
        const reserve = p.cnf.reserve.bind(p.cnf);
        p.cnf.reserve = (bytes) => {
          reserve(bytes);
          Object.defineProperty(p.cnf, 'truth', { value: -p.cnf.truth });
        };
        expect(() => lazy.measuredCurrentLowerBounds()).toThrow('Foreign');
      } else {
        const matches = native.workspace.matches.bind(native.workspace);
        const matchingWorkspace = {
          ...native.workspace,
          matches: (...args: Parameters<typeof matches>) => {
            const answer = matches(...args);
            Object.defineProperty(p.cnf, 'truth', { value: -p.cnf.truth });
            return answer;
          },
        };
        expect(() => lazy.measure(result.member, model, matchingWorkspace, SECTION_AUTHORITY)).toThrow('Foreign');
      }
    }
  });
  it('leaves all semantic choices open after a capacity cutoff or invalid seed', () => {
    for (const limits of [{ states: 0 }, { transitions: 0 }]) {
      const { native, compiled: p } = lazyFixture(),
        initial = seed(p, native);
      const lazy = createLazyArithmeticTapeTheory(p, limits);
      expect(lazy.certify(initial).status).toBe('inconclusive');
      expect(lazy.classes).toEqual([]);
      expect(lazy.measuredCurrentLowerBounds()).toEqual([]);
      expect(complete(p, initial)).toBeDefined();
      expect(lazy.statistics()).toMatchObject({ measurements: 0, materializations: 0, replays: 0 });
    }
    const { compiled: p } = lazyFixture(),
      lazy = createLazyArithmeticTapeTheory(p);
    expect(lazy.certify(new Set()).status).toBe('unsupported');
    expect(lazy.classes).toEqual([]);
  });
  it('rejects a forged compiler and mutation of the original truth unit', () => {
    const { native, compiled: p } = lazyFixture(),
      initial = seed(p, native);
    expect(() => createLazyArithmeticTapeTheory({ ...p })).toThrow('Foreign');
    const lazy = createLazyArithmeticTapeTheory(p);
    Object.defineProperty(p.cnf, 'truth', { value: -p.cnf.truth });
    expect(lazy.certify(initial).status).toBe('unsupported');
    expect(() => lazy.measuredCurrentLowerBounds()).toThrow('Foreign');
  });
});
