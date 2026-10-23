import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { factKey, immutable } from '../claim/identity';
import { consumedSlots } from '../claim/replay';
import * as demandCompiler from '../claim/qualifiedDemand';
import * as identity from '../claim/identity';
import { eraseQualifiedDemandWitness, type QualifiedTypedWitness } from '../claim/qualifiedDemandWitness';
import type { QualifiedDemandGrammar, QualifiedDemandTransition } from '../claim/qualifiedDemand';
import type { EvidenceRef } from '../claim/types';
import {
  createNativeBoxProgramSource,
  NATIVE_BOX_PROGRAM_PROFILE,
  nativeBoxProgramSourceDescriptorView,
  type NativeBoxProgramSource,
} from './nativeBoxProgramSource';
import { nativeBoxProgramSourceTask } from './nativeBoxProgramSource.testSupport';
import { checkNativeSectionProgram, nativeSectionProgramStats, nativeSectionProgramView } from './nativeSectionProgram';
import { SECTION_RULES } from './registry';
import { nativeProgramRawKey } from './nativeProgramCatalogue';
import { nativeSectionGoal } from './nativeSectionExplorationVocabulary';
import {
  checkQualifiedNativeSectionTypedWitness,
  checkQualifiedNativeSectionWitness,
  createQualifiedNativeSectionDomain,
  createQualifiedNativeSectionQuery,
  qualifiedNativeSectionCapabilities,
  qualifiedNativeSectionDomainView,
  qualifiedNativeSectionPrefixView,
  qualifiedNativeSectionSourceStatistics,
  qualifiedNativeSectionSourceTracksProgram,
  sealQualifiedNativeSectionCommitment,
  qualifiedNativeSectionCommitmentView,
  qualifiedNativeSectionDomainBinding,
  type QualifiedNativeSectionCommitment,
  qualifiedNativeSectionProgramView,
  sealQualifiedNativeSectionPrefix,
  type NativeSectionQualification,
  type QualifiedNativeSectionDomain,
  type QualifiedNativeSectionOptions,
  type QualifiedNativeSectionPrefix,
} from './qualifiedNativeSection';

/** Tiny independent layer witness, with no optimization or source authority. */
function firstWitness(
  grammar: QualifiedDemandGrammar,
  prefer: (transition: QualifiedDemandTransition) => number = () => 0,
): QualifiedTypedWitness | undefined {
  const reached = new Map<string, QualifiedDemandTransition>();
  for (let depth = 1; depth <= grammar.depth; depth++) {
    const pending = new Map<string, QualifiedDemandTransition>();
    for (const edge of [...grammar.transitions].sort((a, b) => prefer(a) - prefer(b) || a.id.localeCompare(b.id)))
      if (!reached.has(edge.output) && !pending.has(edge.output) && edge.dependencies.every((child) => reached.has(child.atom)))
        pending.set(edge.output, edge);
    for (const [atom, edge] of pending) reached.set(atom, edge);
    if (!pending.size) break;
  }
  if (grammar.roots.some((root) => !reached.has(root))) return undefined;
  const occurrences: {
      id: string;
      transition: string;
      dependencies: string[];
    }[] = [],
    ids = new Map<string, string>();
  function visit(atom: string): string {
    const previous = ids.get(atom);
    if (previous !== undefined) return previous;
    const edge = reached.get(atom)!,
      dependencies = edge.dependencies.map((child) => visit(child.atom)),
      id = `typed:${occurrences.length}`;
    occurrences.push({ id, transition: edge.id, dependencies });
    ids.set(atom, id);
    return id;
  }
  const roots = grammar.roots.map(visit);
  return { identity: grammar.identity, roots, occurrences };
}
let source: NativeBoxProgramSource, extraIncidence: string, extraIncidenceBinding: string;
beforeAll(() => {
  const original = nativeBoxProgramSourceTask(),
    selected = original.plans[0],
    figure = selected.snapshot.figure;
  if (figure?.kind !== 'box') throw Error('Native box fixture required');
  const binding = {
    kind: 'incidence.definition' as const,
    point: figure.bottom[0],
    carrier: { kind: 'plane' as const, plane: original.question.plane },
  };
  const task = immutable({
    ...original,
    plans: [
      {
        ...selected,
        recipe: {
          ...selected.recipe,
          ruleIds: [...new Set([...selected.recipe.ruleIds, 'incidence.definition' as const])],
          demands: [...selected.recipe.demands, { binding, facts: [] }],
        },
      },
    ],
  });
  const made = createNativeBoxProgramSource({
    task,
    profile: NATIVE_BOX_PROGRAM_PROFILE,
  });
  if (made.status !== 'ready') throw Error(made.reason);
  source = made.source;
  const read = nativeBoxProgramSourceDescriptorView(source);
  if (read.status !== 'ready') throw Error(read.reason);
  const descriptor = read.descriptors.find(
    (entry) =>
      entry.binding.kind === 'incidence.definition' &&
      entry.binding.point === binding.point &&
      entry.binding.carrier.kind === 'plane' &&
      entry.binding.carrier.plane === binding.carrier.plane,
  );
  if (!descriptor) throw Error('Redundant exact source producer unavailable');
  extraIncidence = descriptor.instance.id;
  extraIncidenceBinding = descriptor.instance.binding;
});
afterEach(() => vi.restoreAllMocks());
function domain(
  qualification: NativeSectionQualification = 'area-rectangle',
  prefix?: QualifiedNativeSectionPrefix,
  options: QualifiedNativeSectionOptions = {},
) {
  const made = createQualifiedNativeSectionDomain({ source, qualification, ...(prefix ? { prefix } : {}) }, options);
  if (made.status !== 'ready') throw Error(made.reason);
  return made;
}
function checked(use: ReturnType<typeof domain>, prefer?: (transition: QualifiedDemandTransition) => number) {
  const witness = firstWitness(use.view.compilation.grammar, prefer);
  if (!witness) throw Error('Tiny admitted method has no complete typed witness');
  const result = checkQualifiedNativeSectionTypedWitness({
    domain: use.domain,
    witness,
  });
  if (result.status !== 'checked') throw Error(result.reason);
  return {
    ...result,
    witness,
    view: qualifiedNativeSectionProgramView(result.program),
  };
}
function prefixFor(program: ReturnType<typeof checked>, performed?: readonly EvidenceRef[]) {
  const proof = nativeSectionProgramView(program.view.finalProgram).proof;
  const result = sealQualifiedNativeSectionPrefix({
    source,
    program: program.view.finalProgram,
    performed: performed ?? [proof.root],
  });
  if (result.status !== 'sealed') throw Error(result.reason);
  return result.prefix;
}

describe('source-bound qualified native mathematical programs', () => {
  it('checks the actual consumed rectangle producer with raw/shared metric lineage and native replay', () => {
    const use = domain(),
      result = checked(use),
      native = nativeSectionProgramView(result.view.finalProgram),
      root = native.proof.applications.find((app) => app.id === native.proof.root.app)!;
    const areaRef = root.premises.find(
      (ref) => native.proof.applications.find((app) => app.id === ref.app)?.outputs[ref.output].kind === 'polygon-area-sq',
    )!;
    expect(native.proof.applications.find((app) => app.id === areaRef.app)!.rule).toBe('section.area-rectangle');
    expect(use.view).toMatchObject({
      qualification: 'area-rectangle',
      metric: 'captured-ground-rule-count-v1',
      compiledMetric: 'shared-unit-work-v1',
      objectiveScope: 'performed-prefix-union-completion',
      prefixRevision: 0,
    });
    expect(result.analysis.finalProof).toEqual(result.analysis.total);
    expect(result.analysis.performedPrefix.cost).toBe(0);
    expect(() => qualifiedNativeSectionProgramView({} as typeof result.program)).toThrow('Unknown checked qualified');
  });

  it('activates only the explicitly selected full checked cooutput as new performed history', () => {
    const result = checked(domain()),
      proof = nativeSectionProgramView(result.view.finalProgram).proof,
      active = consumedSlots(proof),
      producer = proof.applications.find(
        (app) => app.premises.length > 0 && app.outputs.some((_, output) => !active.get(app.id)?.has(output)),
      );
    if (!producer) throw Error('A full checked cooutput is required for this control');
    const output = producer.outputs.findIndex((_, slot) => !active.get(producer.id)?.has(slot)),
      ref = { app: producer.id, output, fact: factKey(producer.outputs[output]) },
      sealed = sealQualifiedNativeSectionPrefix({ source, program: result.view.finalProgram, performed: [ref] });
    if (sealed.status !== 'sealed') throw Error(sealed.reason);
    const prefix = qualifiedNativeSectionPrefixView(sealed.prefix);
    expect(prefix.known).toEqual([{ ref, claim: producer.outputs[output], port: { occurrence: `native-history:${ref.app}`, output } }]);
    expect(prefix.performed).toHaveLength(1);
    expect(prefix.occurrences.length).toBeGreaterThan(1);
    const continuation = checked(domain('area-rectangle', sealed.prefix));
    expect(continuation.analysis.performedPrefix.cost).toBeGreaterThan(0);
    expect(continuation.analysis.total.resources).toEqual(expect.arrayContaining([...continuation.analysis.performedPrefix.resources]));
    for (const invalid of [-1, 0.5, producer.outputs.length]) {
      expect(
        sealQualifiedNativeSectionPrefix({
          source,
          program: result.view.finalProgram,
          performed: [{ ...ref, output: invalid }],
        }).status,
      ).toBe('unsupported');
    }
  });

  it('reuses only the exact owned descriptor inventory after a fresh source read', () => {
    const acquired = createNativeBoxProgramSource({ task: nativeBoxProgramSourceTask(), profile: NATIVE_BOX_PROGRAM_PROFILE });
    if (acquired.status !== 'ready') throw Error(acquired.reason);
    const initial = qualifiedNativeSectionSourceStatistics(acquired.source),
      first = createQualifiedNativeSectionDomain({ source: acquired.source, qualification: 'area-rectangle' }),
      afterFirst = qualifiedNativeSectionSourceStatistics(acquired.source),
      second = createQualifiedNativeSectionDomain({ source: acquired.source, qualification: 'area-rectangle' }),
      afterSecond = qualifiedNativeSectionSourceStatistics(acquired.source);
    if (first.status !== 'ready' || second.status !== 'ready') throw Error('The identical source must retain both complete domains');
    expect(second.view.compilation.grammar.identity).toBe(first.view.compilation.grammar.identity);
    expect(afterFirst.bridgeBytes - initial.bridgeBytes).toBeGreaterThan(afterSecond.bridgeBytes - afterFirst.bridgeBytes);
    expect(afterFirst.bridgeWork - initial.bridgeWork).toBeGreaterThan(afterSecond.bridgeWork - afterFirst.bridgeWork);
    expect(afterSecond.sourceWork).toBeGreaterThan(afterFirst.sourceWork);
    const rule = SECTION_RULES.find((entry) => entry.id === 'definition.box')!;
    expect(
      createQualifiedNativeSectionDomain(
        { source: acquired.source, qualification: 'area-rectangle' },
        {
          checkpoint: () => {
            vi.spyOn(rule, 'check').mockImplementation(() => null);
            return true;
          },
        },
      ).status,
    ).toBe('unsupported');
  });

  it('reuses successful immutable program comparisons while still calling the genuine native guards', () => {
    const prior = checked(domain()),
      native = nativeSectionProgramView(prior.view.finalProgram),
      fresh = checkNativeSectionProgram({ task: native.task, candidate: native.candidate, store: native.store });
    if (fresh.status !== 'checked') throw Error(fresh.reason);
    const performed = [native.proof.root],
      before = qualifiedNativeSectionSourceStatistics(source),
      nativeBefore = nativeSectionProgramStats(fresh.program),
      first = sealQualifiedNativeSectionPrefix({ source, program: fresh.program, performed }),
      afterFirst = qualifiedNativeSectionSourceStatistics(source),
      nativeFirst = nativeSectionProgramStats(fresh.program),
      second = sealQualifiedNativeSectionPrefix({ source, program: fresh.program, performed }),
      afterSecond = qualifiedNativeSectionSourceStatistics(source),
      nativeSecond = nativeSectionProgramStats(fresh.program);
    expect(first.status).toBe('sealed');
    expect(second.status).toBe('sealed');
    expect(afterFirst.bridgeBytes - before.bridgeBytes).toBeGreaterThan(afterSecond.bridgeBytes - afterFirst.bridgeBytes);
    expect(nativeFirst.sourceRevalidations).toBeGreaterThan(nativeBefore.sourceRevalidations);
    expect(nativeSecond.sourceRevalidations).toBeGreaterThan(nativeFirst.sourceRevalidations);
    expect(sealQualifiedNativeSectionPrefix({ source, program: fresh.program, performed }, { checkpoint: () => false }).status).toBe(
      'inconclusive',
    );
    expect(sealQualifiedNativeSectionPrefix({ source, program: fresh.program, performed }).status).toBe('sealed');
    const rule = SECTION_RULES.find((entry) => entry.id === 'definition.box')!;
    vi.spyOn(rule, 'check').mockImplementation(() => null);
    expect(sealQualifiedNativeSectionPrefix({ source, program: fresh.program, performed }).status).toBe('unsupported');
  });

  it('keeps warmed immutable comparisons separate from foreign sources and mutable request captures', () => {
    const prior = checked(domain()),
      native = nativeSectionProgramView(prior.view.finalProgram);
    expect(sealQualifiedNativeSectionPrefix({ source, program: prior.view.finalProgram, performed: [] }).status).toBe('sealed');
    const foreign = createNativeBoxProgramSource({
      task: nativeBoxProgramSourceTask(['2', '3', '7']),
      profile: NATIVE_BOX_PROGRAM_PROFILE,
    });
    if (foreign.status !== 'ready') throw Error(foreign.reason);
    for (let attempt = 0; attempt < 2; attempt++)
      expect(sealQualifiedNativeSectionPrefix({ source: foreign.source, program: prior.view.finalProgram, performed: [] }).status).toBe(
        'unsupported',
      );
    let invoked = false;
    const performed = [{ ...native.proof.root }];
    Object.defineProperty(performed[0], 'fact', {
      enumerable: true,
      get: () => {
        invoked = true;
        return native.proof.root.fact;
      },
    });
    expect(sealQualifiedNativeSectionPrefix({ source, program: prior.view.finalProgram, performed }).status).toBe('unsupported');
    expect(invoked).toBe(false);
    vi.spyOn(identity, 'isImmutableData').mockImplementation(() => true);
    expect(sealQualifiedNativeSectionPrefix({ source, program: prior.view.finalProgram, performed: [] }).status).toBe('unsupported');
  });

  it('reports cumulative compiler and native counters even when a later query refuses', () => {
    checked(domain());
    const before = qualifiedNativeSectionSourceStatistics(source),
      result = createQualifiedNativeSectionDomain({ source, qualification: 'area-rectangle' }, { compiler: { limits: { work: 0 } } });
    expect(result.status).toBe('inconclusive');
    if (result.status === 'ready') throw Error('Expected bounded refusal');
    expect(result.statistics?.work).toBeGreaterThanOrEqual(before.work);
    expect(result.statistics?.native.replayOperations).toBe(before.native.replayOperations);
    expect(before.native.replayOperations).toBeGreaterThan(0);
    expect(before.captureWork).toBeGreaterThan(0);
    expect(before.bridgeWork).toBeGreaterThan(0);
  });

  it('reports in-flight native replay work before a shared-job cutoff and settles it without a reset', () => {
    const use = domain(),
      witness = firstWitness(use.view.compilation.grammar)!;
    const before = qualifiedNativeSectionSourceStatistics(source);
    let observedWork = 0,
      observedReplay = 0,
      sawPending = false;
    const result = checkQualifiedNativeSectionTypedWitness(
      { domain: use.domain, witness },
      {
        checkpoint: () => {
          const live = qualifiedNativeSectionSourceStatistics(source);
          if (live.native.replayOperations <= before.native.replayOperations) return true;
          observedWork = live.nativeWork;
          observedReplay = live.native.replayOperations;
          sawPending = live.activeNativePrograms > 0;
          return false;
        },
      },
    );
    expect(sawPending).toBe(true);
    expect(result.status).toBe('inconclusive');
    const after = qualifiedNativeSectionSourceStatistics(source);
    expect(after.activeNativePrograms).toBe(0);
    expect(after.nativeWork).toBeGreaterThanOrEqual(observedWork);
    expect(after.native.replayOperations).toBeGreaterThanOrEqual(observedReplay);
    expect(after.native.replayOperations).toBeGreaterThan(before.native.replayOperations);
  });

  it('compiles an issued local producer choice into the actual fresh completion', () => {
    const prior = checked(domain(), (edge) => (edge.raw.instance === extraIncidence ? 0 : 1)),
      native = nativeSectionProgramView(prior.view.finalProgram),
      app = native.proof.applications.find((candidate) => nativeProgramRawKey(candidate.binding) === extraIncidenceBinding)!;
    const selectedOutput = { app: app.id, output: 0, fact: factKey(app.outputs[0]) },
      sealed = sealQualifiedNativeSectionCommitment({ source, program: prior.view.finalProgram, selectedOutput, applications: [app.id] });
    if (sealed.status !== 'sealed') throw Error(sealed.reason);
    const tokens = [sealed.commitment];
    let mutated = false;
    const made = createQualifiedNativeSectionQuery(
      { source, intent: { kind: 'section-area', areaMethod: 'rectangle' }, commitments: tokens },
      {
        checkpoint: () => {
          if (!mutated) {
            mutated = true;
            tokens[0] = {} as QualifiedNativeSectionCommitment;
          }
          return true;
        },
      },
    );
    if (made.status !== 'ready') throw Error(made.reason);
    expect(made.view.commitmentCount).toBe(1);
    expect(qualifiedNativeSectionDomainBinding(made.domain).commitments[0]).toBe(sealed.commitment);
    const typed = firstWitness(made.view.compilation.grammar)!;
    const result = checkQualifiedNativeSectionTypedWitness({ domain: made.domain, witness: typed });
    if (result.status !== 'checked') throw Error(result.reason);
    const fresh = nativeSectionProgramView(qualifiedNativeSectionProgramView(result.program).finalProgram);
    expect(fresh.proof.applications.some((candidate) => nativeProgramRawKey(candidate.binding) === extraIncidenceBinding)).toBe(true);
    const other = checked(domain(), (edge) => (edge.raw.instance === extraIncidence ? 1 : 0));
    expect(
      checkQualifiedNativeSectionWitness({
        domain: made.domain,
        witness: { ...other.view.witness, identity: made.view.compilation.table.identity },
      }).status,
    ).toBe('rejected');
    expect(
      createQualifiedNativeSectionQuery({
        source,
        intent: { kind: 'section-area', areaMethod: 'rectangle' },
        commitments: [{} as QualifiedNativeSectionCommitment],
      }).status,
    ).toBe('unsupported');
  });

  it('preserves a chosen boundary theorem while fresh Known evidence changes its future wiring', () => {
    const prior = checked(domain(), (edge) => (edge.raw.instance === extraIncidence ? 1 : 0)),
      old = nativeSectionProgramView(prior.view.finalProgram),
      root = old.proof.applications.find((app) => app.id === old.proof.root.app)!,
      boundary = root.premises.find(
        (ref) => old.proof.applications.find((app) => app.id === ref.app)!.outputs[ref.output].kind === 'section-boundary',
      )!;
    const chosen = sealQualifiedNativeSectionCommitment({
      source,
      program: prior.view.finalProgram,
      selectedOutput: boundary,
      applications: [boundary.app],
    });
    if (chosen.status !== 'sealed') throw Error(chosen.reason);
    const alternate = checked(domain(), (edge) => (edge.raw.instance === extraIncidence ? 0 : 1)),
      alternateNative = nativeSectionProgramView(alternate.view.finalProgram),
      producer = alternateNative.proof.applications.find((app) => nativeProgramRawKey(app.binding) === extraIncidenceBinding)!,
      prefix = prefixFor(alternate, [{ app: producer.id, output: 0, fact: factKey(producer.outputs[0]) }]);
    const made = createQualifiedNativeSectionQuery({
      source,
      prefix,
      intent: { kind: 'section-area', areaMethod: 'rectangle' },
      commitments: [chosen.commitment],
    });
    if (made.status !== 'ready') throw Error(made.reason);
    const result = checkQualifiedNativeSectionTypedWitness({ domain: made.domain, witness: firstWitness(made.view.compilation.grammar)! });
    if (result.status !== 'checked') throw Error(result.reason);
    const fresh = nativeSectionProgramView(qualifiedNativeSectionProgramView(result.program).finalProgram),
      nextRoot = fresh.proof.applications.find((app) => app.id === fresh.proof.root.app)!,
      nextBoundary = nextRoot.premises.find(
        (ref) => fresh.proof.applications.find((app) => app.id === ref.app)!.outputs[ref.output].kind === 'section-boundary',
      )!,
      nextApp = fresh.proof.applications.find((app) => app.id === nextBoundary.app)!;
    expect(nextBoundary.app).not.toBe(boundary.app);
    expect(nextApp.premises.some((ref) => ref.app === producer.id)).toBe(true);
    expect(result.analysis.performedPrefix.cost).toBe(1);
    const before = qualifiedNativeSectionSourceStatistics(source);
    let observedNative = false;
    const cutoff = createQualifiedNativeSectionQuery(
      { source, prefix, intent: { kind: 'section-area', areaMethod: 'rectangle' }, commitments: [chosen.commitment] },
      {
        checkpoint: () => {
          if (qualifiedNativeSectionSourceStatistics(source).nativeWork > before.nativeWork) {
            observedNative = true;
            return false;
          }
          return true;
        },
      },
    );
    expect(observedNative).toBe(true);
    expect(cutoff.status).toBe('inconclusive');
  });

  it('binds the actual root area macro and a checked inactive cooutput without performing either choice', () => {
    const prior = checked(domain()),
      native = nativeSectionProgramView(prior.view.finalProgram),
      apps = new Map(native.proof.applications.map((app) => [app.id, app])),
      root = apps.get(native.proof.root.app)!,
      area = root.premises.find((ref) => apps.get(ref.app)!.outputs[ref.output].kind === 'polygon-area-sq')!;
    expect(
      sealQualifiedNativeSectionCommitment({
        source,
        program: prior.view.finalProgram,
        selectedOutput: native.proof.root,
        applications: [root.id],
      }).status,
    ).toBe('unsupported');
    const selected = sealQualifiedNativeSectionCommitment({
      source,
      program: prior.view.finalProgram,
      selectedOutput: native.proof.root,
      applications: [area.app, root.id],
    });
    if (selected.status !== 'sealed') throw Error(selected.reason);
    const made = createQualifiedNativeSectionQuery({
      source,
      intent: { kind: 'section-area', areaMethod: 'rectangle' },
      commitments: [selected.commitment],
    });
    if (made.status !== 'ready') throw Error(made.reason);
    const rootAtom = made.view.compilation.grammar.atoms.find((atom) => atom.id === made.view.compilation.grammar.roots[0])!;
    expect(rootAtom.demands.some((demand) => demand.startsWith('native-section:choice-producer:'))).toBe(true);
    const inventory = nativeBoxProgramSourceDescriptorView(source);
    if (inventory.status !== 'ready') throw Error(inventory.reason);
    const consumedFacts = new Set(inventory.descriptors.flatMap((entry) => entry.inputs.map(factKey))),
      active = consumedSlots(native.proof),
      eligible = (claim: Parameters<typeof factKey>[0], app: string, slot: number) =>
        !active.get(app)?.has(slot) && !consumedFacts.has(factKey(claim)) && nativeSectionGoal(native.snapshot, claim),
      producer = native.proof.applications.find((app) => app.outputs.some((claim, slot) => eligible(claim, app.id, slot)));
    if (!producer) throw Error('A supported full-bundle output with no source consumer is required');
    const output = producer.outputs.findIndex((claim, slot) => eligible(claim, producer.id, slot));
    expect(prior.view.requestedOutputs).toEqual([]);
    expect(qualifiedNativeSectionSourceTracksProgram(source, prior.view.finalProgram)).toBe(true);
    const cooutput = sealQualifiedNativeSectionCommitment({
      source,
      program: prior.view.finalProgram,
      selectedOutput: { app: producer.id, output, fact: factKey(producer.outputs[output]) },
      applications: [producer.id],
    });
    if (cooutput.status !== 'sealed') throw Error(cooutput.reason);
    expect(qualifiedNativeSectionCommitmentView(cooutput.commitment).selectedOutput.output).toBe(output);
    const next = createQualifiedNativeSectionQuery({
      source,
      intent: { kind: 'section-area', areaMethod: 'rectangle' },
      commitments: [cooutput.commitment],
    });
    if (next.status !== 'ready') throw Error(next.reason);
    const result = checkQualifiedNativeSectionTypedWitness({ domain: next.domain, witness: firstWitness(next.view.compilation.grammar)! });
    if (result.status !== 'checked') throw Error(result.reason);
    expect(result.analysis.performedPrefix.cost).toBe(0);
    const fresh = qualifiedNativeSectionProgramView(result.program),
      freshNative = nativeSectionProgramView(fresh.finalProgram),
      freshActive = consumedSlots(freshNative.proof);
    expect(fresh.requestedOutputs.length).toBeGreaterThan(0);
    expect(Object.isFrozen(fresh.requestedOutputs)).toBe(true);
    for (const ref of fresh.requestedOutputs) {
      const app = freshNative.proof.applications.find((candidate) => candidate.id === ref.app)!;
      expect(nativeProgramRawKey(app.binding)).toBe(nativeProgramRawKey(producer.binding));
      expect(ref.output).toBe(output);
      expect(ref.fact).toBe(factKey(producer.outputs[output]));
      expect(factKey(app.outputs[ref.output])).toBe(ref.fact);
      expect(freshActive.get(ref.app)?.has(ref.output) ?? false).toBe(false);
      expect(Object.isFrozen(ref)).toBe(true);
    }
    expect(
      createQualifiedNativeSectionQuery(
        { source, intent: { kind: 'section-area', areaMethod: 'rectangle' }, commitments: [cooutput.commitment] },
        { compiler: { limits: { work: 0 } } },
      ).status,
    ).toBe('inconclusive');
  });

  it('rejects a same-value rectangle proof relabelled as an unconsumed fan method', () => {
    const rectangle = checked(domain()),
      fan = domain('area-fan');
    expect(firstWitness(fan.view.compilation.grammar)).toBeUndefined();
    const concrete = {
      ...rectangle.view.witness,
      identity: fan.view.compilation.table.identity,
    };
    expect(
      checkQualifiedNativeSectionWitness({
        domain: fan.domain,
        witness: concrete,
      }).status,
    ).toBe('rejected');
  });

  it('preserves exact ordered consumed roles and rejects a copied domain handle', () => {
    const use = domain(),
      rectangle = checked(use),
      witness = rectangle.view.witness;
    const corrupt = {
      ...witness,
      occurrences: witness.occurrences.map((node) =>
        node.id !== witness.root.occurrence
          ? node
          : {
              ...node,
              dependencies: node.dependencies.map((child, role) => ({
                ...child,
                port: node.dependencies[(role + 1) % node.dependencies.length].port,
              })),
            },
      ),
    };
    expect(
      checkQualifiedNativeSectionWitness({
        domain: use.domain,
        witness: corrupt,
      }).status,
    ).toBe('rejected');
    expect(
      checkQualifiedNativeSectionWitness({
        domain: {} as QualifiedNativeSectionDomain,
        witness,
      }),
    ).toMatchObject({
      status: 'unsupported',
      reason: 'Unknown qualified native domain',
    });
  });

  it('retains unused performed work as mandatory history and projects a smaller final native proof', () => {
    const prior = checked(domain(), (edge) => (edge.raw.instance === extraIncidence ? 0 : 1)),
      prefix = prefixFor(prior),
      continuation = domain('area-rectangle', prefix);
    const result = checked(continuation, (edge) => (edge.raw.instance === extraIncidence ? 1 : 0));
    expect(continuation.view.compilation.grammar.roots.length).toBeGreaterThan(1);
    expect(prior.analysis.finalProof.resources).toContain(`invoke:${extraIncidence}`);
    expect(result.analysis.finalProof.resources).not.toContain(`invoke:${extraIncidence}`);
    expect(result.analysis.performedPrefix.resources).toContain(`invoke:${extraIncidence}`);
    expect(result.analysis.total.cost).toBeGreaterThan(result.analysis.finalProof.cost);
    expect(result.analysis.additionalCost).toBe(result.analysis.total.cost - result.analysis.performedPrefix.cost);
    const final = nativeSectionProgramView(result.view.finalProgram);
    expect(final.proof.applications.some((app) => nativeProgramRawKey(app.binding) === extraIncidenceBinding)).toBe(false);
  });

  it('does not accept prefix copies or a transported checked proof as performed authority', () => {
    const prior = checked(domain()),
      prefix = prefixFor(prior);
    expect(
      createQualifiedNativeSectionDomain({
        source,
        qualification: 'area-rectangle',
        prefix: {} as typeof prefix,
      }),
    ).toMatchObject({
      status: 'unsupported',
      reason: 'Foreign qualified performed prefix',
    });
    expect(
      sealQualifiedNativeSectionPrefix({
        source,
        program: {} as typeof prior.view.finalProgram,
        performed: [],
      }).status,
    ).toBe('unsupported');
    const native = nativeSectionProgramView(prior.view.finalProgram),
      root = native.proof.root;
    expect(
      sealQualifiedNativeSectionPrefix({
        source,
        program: prior.view.finalProgram,
        performed: [{ ...root, fact: 'foreign' }],
      }).status,
    ).toBe('unsupported');
  });

  it('captures method, prefix and options before callbacks inside compilation', () => {
    const prior = checked(domain()),
      oldPrefix = prefixFor(prior),
      emptyPrefix = prefixFor(prior, []),
      expectedRevision = domain('area-rectangle', oldPrefix).view.prefixRevision;
    const request = {
      source,
      qualification: 'area-rectangle' as NativeSectionQualification,
      prefix: oldPrefix,
    };
    let calls = 0;
    const options: QualifiedNativeSectionOptions = {
      checkpoint: () => {
        if (++calls === 7) {
          request.qualification = 'area-fan';
          request.prefix = emptyPrefix;
        }
        return true;
      },
    };
    const result = createQualifiedNativeSectionDomain(request, options);
    expect(calls).toBeGreaterThan(7);
    expect(request.qualification).toBe('area-fan');
    expect(result.status, result.status !== 'ready' ? result.reason : '').toBe('ready');
    if (result.status !== 'ready') return;
    expect(result.view).toMatchObject({
      qualification: 'area-rectangle',
      prefixRevision: expectedRevision,
    });
    expect(result.view.compilation.grammar.roots.length).toBeGreaterThan(1);
    expect(qualifiedNativeSectionDomainView(result.domain).prefixRevision).toBe(expectedRevision);
  });

  it('captures the typed wire before callbacks in erasure and refuses metadata accessors without invoking them', () => {
    const use = domain(),
      wire = firstWitness(use.view.compilation.grammar)!;
    const request = { domain: use.domain, witness: wire };
    let calls = 0;
    const result = checkQualifiedNativeSectionTypedWitness(request, {
      checkpoint: () => {
        if (++calls === 7) {
          request.domain = {} as QualifiedNativeSectionDomain;
          (wire.roots as string[]).length = 0;
        }
        return true;
      },
    });
    expect(calls).toBeGreaterThan(7);
    expect(wire.roots).toHaveLength(0);
    expect(result.status, result.status !== 'checked' ? result.reason : '').toBe('checked');
    let invoked = false;
    const requestWithAccessor = {
      source,
      get qualification() {
        invoked = true;
        return 'area-rectangle' as const;
      },
    };
    expect(createQualifiedNativeSectionDomain(requestWithAccessor).status).toBe('unsupported');
    expect(invoked).toBe(false);
  });

  it('keeps compiler cutoffs operational and verifies every prefix port before issuing a receipt', () => {
    expect(
      createQualifiedNativeSectionDomain({ source, qualification: 'area-rectangle' }, { compiler: { limits: { atoms: 0 } } }),
    ).toMatchObject({ status: 'inconclusive' });
    const prior = checked(domain()),
      continuation = domain('area-rectangle', prefixFor(prior)),
      wire = firstWitness(continuation.view.compilation.grammar)!;
    const erased = eraseQualifiedDemandWitness(continuation.view.compilation, wire);
    expect(erased.status).toBe('accepted');
    if (erased.status !== 'accepted') return;
    const changed = {
      ...erased.witness,
      occurrences: erased.witness.occurrences.map((node) => (node.prefix ? { ...node, prefix: `foreign:${node.prefix}` } : node)),
    };
    expect(
      checkQualifiedNativeSectionWitness({
        domain: continuation.domain,
        witness: changed,
      }).status,
    ).toBe('rejected');
  });
  it('maps only registered area intents and advertises producer presence as pending search', () => {
    const capabilities = qualifiedNativeSectionCapabilities(source);
    expect(capabilities.status).toBe('ready');
    if (capabilities.status !== 'ready') return;
    expect(capabilities.methods).toContainEqual({ areaMethod: 'rectangle', continuation: 'search-required' });
    expect(capabilities.target).not.toHaveProperty('value');
    const mapped = createQualifiedNativeSectionQuery({ source, intent: { kind: 'section-area', areaMethod: 'rectangle' } });
    expect(mapped.status, mapped.status !== 'ready' ? mapped.reason : '').toBe('ready');
    if (mapped.status !== 'ready') return;
    expect(mapped.view).toMatchObject({ qualification: 'area-rectangle', knownCompatibility: 'exact-known-witness-v1' });
    expect(checked(mapped).analysis.finalProof.cost).toBeGreaterThan(0);
    expect(
      createQualifiedNativeSectionQuery({ source, intent: { kind: 'section-area', areaMethod: 'synthetic-route' } as never }).status,
    ).toBe('unsupported');
  });

  it('requires an exact performed witness when a new proof consumes the same Known mathematical fact', () => {
    const prior = checked(domain(), (edge) => (edge.raw.instance === extraIncidence ? 0 : 1)),
      proof = nativeSectionProgramView(prior.view.finalProgram).proof;
    const app = proof.applications.find((app) => nativeProgramRawKey(app.binding) === extraIncidenceBinding)!;
    const active = [proof.root, ...proof.applications.flatMap((app) => app.premises)];
    const known = active.find((ref) => ref.app === app.id)!;
    const prefix = prefixFor(prior, [known]);
    const mapped = createQualifiedNativeSectionQuery({ source, prefix, intent: { kind: 'section-area', areaMethod: 'rectangle' } });
    expect(mapped.status, mapped.status !== 'ready' ? mapped.reason : '').toBe('ready');
    if (mapped.status !== 'ready') return;
    const result = checked(mapped, (edge) => (edge.raw.instance === extraIncidence ? 1 : 0));
    expect(result.analysis.finalProof.resources).toContain(`invoke:${extraIncidence}`);
    expect(result.view.witness.occurrences.some((node) => node.instance === extraIncidence && node.prefix !== undefined)).toBe(true);
  });

  it('stops new Known demands at the fixed historical witness and pins an already Known final goal', () => {
    const prior = checked(domain()),
      prefix = prefixFor(prior);
    const mapped = createQualifiedNativeSectionQuery({ source, prefix, intent: { kind: 'section-area', areaMethod: 'rectangle' } });
    expect(mapped.status, mapped.status !== 'ready' ? mapped.reason : '').toBe('ready');
    if (mapped.status !== 'ready') return;
    const result = checked(mapped),
      root = result.view.witness.occurrences.find((node) => node.id === result.view.witness.root.occurrence)!;
    expect(root.prefix).toBeDefined();
    expect(result.analysis.additionalCost).toBe(0);
    const atom = mapped.view.compilation.grammar.atoms.find((atom) => atom.id === mapped.view.compilation.grammar.roots[0])!;
    expect(atom.pin).toBeDefined();
  });
  it('reuses a historical Known goal without rewiring its interior to a later Known producer', () => {
    const original = checked(domain(), (edge) => (edge.raw.instance === extraIncidence ? 1 : 0)),
      originalPrefix = prefixFor(original);
    expect(original.analysis.finalProof.resources).not.toContain(`invoke:${extraIncidence}`);
    const later = checked(domain(), (edge) => (edge.raw.instance === extraIncidence ? 0 : 1)),
      proof = nativeSectionProgramView(later.view.finalProgram).proof;
    const app = proof.applications.find((app) => nativeProgramRawKey(app.binding) === extraIncidenceBinding)!;
    const ref = [proof.root, ...proof.applications.flatMap((app) => app.premises)].find((ref) => ref.app === app.id)!;
    const sealed = sealQualifiedNativeSectionPrefix({
      source,
      previous: originalPrefix,
      program: later.view.finalProgram,
      performed: [ref],
    });
    expect(sealed.status, sealed.status !== 'sealed' ? sealed.reason : '').toBe('sealed');
    if (sealed.status !== 'sealed') return;
    const query = createQualifiedNativeSectionQuery({
      source,
      prefix: sealed.prefix,
      intent: { kind: 'section-area', areaMethod: 'rectangle' },
    });
    expect(query.status, query.status !== 'ready' ? query.reason : '').toBe('ready');
    if (query.status !== 'ready') return;
    const result = checked(query);
    expect(result.analysis.finalProof.resources).not.toContain(`invoke:${extraIncidence}`);
    expect(result.analysis.performedPrefix.resources).toContain(`invoke:${extraIncidence}`);
    expect(result.analysis.total.cost).toBeGreaterThan(result.analysis.finalProof.cost);
    expect(result.analysis.additionalCost).toBe(0);
  });
  it('does not let observational checkpoints replace the original qualification compiler', () => {
    let calls = 0,
      invoked = false;
    const made = createQualifiedNativeSectionDomain(
      { source, qualification: 'area-rectangle' },
      {
        checkpoint: () => {
          if (++calls === 7)
            vi.spyOn(demandCompiler, 'compileQualifiedDemand').mockImplementation(() => {
              invoked = true;
              throw Error('Replacement must not execute');
            });
          return true;
        },
      },
    );
    expect(calls).toBeGreaterThanOrEqual(7);
    expect(made).toMatchObject({ status: 'unsupported', reason: expect.stringContaining('Original qualified native helper changed') });
    expect(invoked).toBe(false);
  });
});
