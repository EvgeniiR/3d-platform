/** One checked native section provider for the existing Explorer state machine. */
import { appLocale, type AppLocale } from '../../i18n/locale';
import { tr } from '../../i18n/messages';
import { displayName } from '../../math/format';
import { factKey, immutable, stableKey } from '../claim/identity';
import { planeReference } from '../claim/planes';
import type { Application, Claim, EvidenceRef, NamingContext } from '../claim/types';
import { canonicalFaces } from '../solveInputFaces';
import { nativeBoxProgramSourceDescriptorView, type NativeBoxProgramSource } from '../sections/nativeBoxProgramSource';
import {
  createQualifiedNativeSectionQuery,
  qualifiedNativeSectionCommitmentView,
  qualifiedNativeSectionProgramView,
  sealQualifiedNativeSectionPrefix,
  type CheckedQualifiedNativeSectionProgram,
  type QualifiedNativeSectionCommitment,
  type QualifiedNativeSectionPrefix,
} from '../sections/qualifiedNativeSection';
import {
  NATIVE_SECTION_EXPLORATION_ACTIONS,
  NATIVE_SECTION_EXPLORATION_PROFILE,
  nativeSectionActionChoiceKey,
  nativeSectionAreaMethodAction,
  nativeSectionGoal,
  nativeSectionGoalKey,
  nativeSectionTheoremAction,
  type NativeSectionAction,
  type NativeSectionAreaIntent,
  type NativeSectionExplorationLanguage,
  type NativeSectionGoal,
  type NativeSectionSchoolTheorem,
} from '../sections/nativeSectionExplorationVocabulary';
import {
  checkNativeSectionProgram,
  nativeSectionProgramView,
  type CheckedSectionProgram,
  type NativeSectionProgramView,
} from '../sections/nativeSectionProgram';
import { nativeSectionPublicationView, publishNativeSectionProgram } from '../sections/finalize';
import {
  nativeSectionRuleActionRequirements,
  nativeSectionRuleActionView,
  presentNativeSectionRuleAction,
} from '../sections/nativeSectionRuleAction';
import { nativeSectionRuleRelationRows } from '../sections/nativeSectionRuleRender';
import {
  checkResourceOptimizationNativeSectionProgram,
  createResourceOptimizationQualifiedNativeSectionQuery,
  presentResourceOptimizationNativeSectionRuleAction,
  publishResourceOptimizationSectionProgram,
  resourceOptimizationCheckpoint,
  resourceOptimizationNativeBoxProgramSourceDescriptorView,
  resourceOptimizationNativeSectionProgramView,
  resourceOptimizationNativeSectionRuleActionRequirements,
  resourceOptimizationNativeSectionRuleActionView,
  resourceOptimizationQualifiedNativeSectionProgramView,
  resourceOptimizationRunContext,
  resourceOptimizationSectionPublicationView,
  sealResourceOptimizationQualifiedNativeSectionPrefix,
  sealResourceOptimizationQualifiedNativeSectionCommitment,
} from '../runtime/resourceOptimization';
import type { ResourceOptimizationRun } from '../runtime/resourceOptimizationTypes';
import type { ExplorationMacro, ExplorationPort, ExplorationPrefix, ExplorationProvider, ExplorationWitness } from './model';
import type { ExplorationContinuationTarget } from './session';
import { EXPLORATION_LIMITS, type ExplorationLimits, type ExplorationPresentation, type ExplorationRequest } from './types';
import { probeNativeSectionExploration } from './nativeSectionSupport';

type Language = NativeSectionExplorationLanguage;
type Macro = ExplorationMacro<Language>;
type Witness = ExplorationWitness<Language>;
type OpenCommitments = ExplorationContinuationTarget<Language>['commitments'];
const refKey = (reference: EvidenceRef): string => stableKey(reference);
const sameRef = (a: EvidenceRef, b: EvidenceRef): boolean => refKey(a) === refKey(b);
const requireNative: (condition: unknown, reason: string) => asserts condition = (condition, reason) => {
  if (!condition) throw Error(reason);
};
const helperFrame = () => [
  appLocale,
  tr,
  displayName,
  factKey,
  immutable,
  stableKey,
  planeReference,
  canonicalFaces,
  nativeBoxProgramSourceDescriptorView,
  createQualifiedNativeSectionQuery,
  qualifiedNativeSectionCommitmentView,
  qualifiedNativeSectionProgramView,
  sealQualifiedNativeSectionPrefix,
  nativeSectionActionChoiceKey,
  nativeSectionAreaMethodAction,
  nativeSectionGoal,
  nativeSectionGoalKey,
  nativeSectionTheoremAction,
  checkNativeSectionProgram,
  nativeSectionProgramView,
  nativeSectionPublicationView,
  publishNativeSectionProgram,
  nativeSectionRuleActionRequirements,
  nativeSectionRuleActionView,
  presentNativeSectionRuleAction,
  nativeSectionRuleRelationRows,
  checkResourceOptimizationNativeSectionProgram,
  createResourceOptimizationQualifiedNativeSectionQuery,
  presentResourceOptimizationNativeSectionRuleAction,
  publishResourceOptimizationSectionProgram,
  resourceOptimizationCheckpoint,
  resourceOptimizationNativeBoxProgramSourceDescriptorView,
  resourceOptimizationNativeSectionProgramView,
  resourceOptimizationNativeSectionRuleActionRequirements,
  resourceOptimizationNativeSectionRuleActionView,
  resourceOptimizationQualifiedNativeSectionProgramView,
  resourceOptimizationRunContext,
  resourceOptimizationSectionPublicationView,
  sealResourceOptimizationQualifiedNativeSectionPrefix,
  sealResourceOptimizationQualifiedNativeSectionCommitment,
];
const originalHelpers = helperFrame();
function assertOriginalHelpers(): void {
  requireNative(
    helperFrame().every((helper, index) => helper === originalHelpers[index]),
    'Native exploration helper changed',
  );
}

export function ownNativeSectionExplorationRequest(original: ExplorationRequest) {
  assertOriginalHelpers();
  requireNative(probeNativeSectionExploration(original).status === 'candidate', 'Outside the native exploration input shape');
  const locale = appLocale(),
    seals: { object: object; prototype: object | null; descriptors: PropertyDescriptorMap }[] = [],
    seen = new Set<object>();
  const visit = (value: unknown): void => {
    if (!value || typeof value !== 'object' || seen.has(value)) return;
    seen.add(value);
    const descriptors = Object.getOwnPropertyDescriptors(value);
    seals.push({ object: value, prototype: Object.getPrototypeOf(value), descriptors });
    for (const descriptor of Object.values(descriptors)) {
      requireNative('value' in descriptor, 'Native exploration input accessor');
      visit(descriptor.value);
    }
  };
  visit(original);
  const request = immutable(original);
  return {
    request,
    locale,
    assertCurrent() {
      assertOriginalHelpers();
      requireNative(appLocale() === locale, 'Native exploration locale changed');
      for (const seal of seals) {
        const current = Object.getOwnPropertyDescriptors(seal.object),
          keys = Reflect.ownKeys(seal.descriptors);
        requireNative(
          Object.getPrototypeOf(seal.object) === seal.prototype &&
            Reflect.ownKeys(current).length === keys.length &&
            keys.every((key) => {
              const before = Reflect.get(seal.descriptors, key) as PropertyDescriptor,
                after = Reflect.get(current, key) as PropertyDescriptor | undefined;
              return (
                after &&
                ['value', 'get', 'set', 'writable', 'enumerable', 'configurable'].every(
                  (field) => Reflect.get(before, field) === Reflect.get(after, field),
                )
              );
            }),
          'Native exploration source changed',
        );
      }
    },
  };
}
type OwnedRequest = ReturnType<typeof ownNativeSectionExplorationRequest>;

/** Preserve the native issuer's operational refusal separately from unsupported source data. */
export class NativeSectionProviderAdmissionFailure extends Error {
  constructor(
    readonly status: 'unsupported' | 'inconclusive',
    reason: string,
  ) {
    super(reason);
  }
}

/** The native macro budget is its own; the generic school-proof provider's larger default does not widen it. */
const NATIVE_MACRO_LIMIT = 64;

function nativeLimits(request: ExplorationRequest): Readonly<ExplorationLimits> {
  const limits = {
    ...EXPLORATION_LIMITS,
    macros: NATIVE_MACRO_LIMIT,
    // Retained alternatives share a lifetime; backtracking does not reclaim their allocated states.
    states: 1 + 2 * EXPLORATION_LIMITS.witnesses * NATIVE_MACRO_LIMIT,
  };
  for (const [key, value] of Object.entries(request.options?.limits ?? {})) {
    requireNative(
      Object.hasOwn(limits, key) &&
        Number.isSafeInteger(value) &&
        value >= 0 &&
        value <= limits[key as keyof ExplorationLimits] &&
        (key !== 'states' || value >= 1),
      'Invalid native exploration limit',
    );
    limits[key as keyof ExplorationLimits] = value;
  }
  limits.states = Math.min(limits.states, 1 + 2 * limits.witnesses * limits.macros);
  return Object.freeze(limits);
}

interface PrefixFrame {
  readonly known: ReadonlyMap<string, ExplorationPort>;
  readonly sealed?: QualifiedNativeSectionPrefix;
}
interface WitnessFrame {
  readonly qualified: CheckedQualifiedNativeSectionProgram;
  readonly program: CheckedSectionProgram;
  readonly native: NativeSectionProgramView;
  readonly macroByPort: ReadonlyMap<string, Macro>;
}
interface NativeSectionProviderQuery {
  readonly domain: Extract<ReturnType<typeof createQualifiedNativeSectionQuery>, { status: 'ready' }>['domain'];
  readonly view: Extract<ReturnType<typeof createQualifiedNativeSectionQuery>, { status: 'ready' }>['view'];
}
interface QueryFrame {
  readonly prefix: ExplorationPrefix;
  readonly target?: NativeSectionGoal;
  readonly query: NativeSectionProviderQuery;
  readonly commitments: OpenCommitments;
}
export interface NativeSectionProviderControl {
  readonly initial: ExplorationPrefix;
  query(
    prefix: ExplorationPrefix,
    intent: NativeSectionAreaIntent,
    target: NativeSectionGoal | undefined,
    run: ResourceOptimizationRun,
    commitments?: OpenCommitments,
  ): ReturnType<typeof createQualifiedNativeSectionQuery>;
  install(query: NativeSectionProviderQuery, program: CheckedQualifiedNativeSectionProgram, run: ResourceOptimizationRun): void;
  finish(reason?: string): void;
  /** Operational scope only; this callback never supplies source, proof, prefix or publication authority. */
  run<T>(run: ResourceOptimizationRun, operation: () => T): T;
}
const controls = new WeakMap<ExplorationProvider<Language>, NativeSectionProviderControl>();
export function nativeSectionProviderControl(provider: ExplorationProvider<Language>): NativeSectionProviderControl {
  const control = controls.get(provider);
  requireNative(control, 'Unknown native exploration provider');
  return control;
}

/** Only an original issued source can enter this private provider construction. */
export function createNativeSectionProvider(
  owned: OwnedRequest,
  source: NativeBoxProgramSource,
  initialRun: ResourceOptimizationRun,
): ExplorationProvider<Language> {
  owned.assertCurrent();
  const read = resourceOptimizationNativeBoxProgramSourceDescriptorView(initialRun, source);
  if (read.status !== 'ready') throw new NativeSectionProviderAdmissionFailure(read.status, read.reason);
  const sourceView = read.view,
    limits = nativeLimits(owned.request),
    input = sourceView.task.input;
  requireNative(
    input && stableKey(input) === stableKey(canonicalFaces(owned.request.input)),
    'Native provider input differs from the checked source',
  );
  const figure = sourceView.snapshot.figure;
  requireNative(figure?.kind === 'box', 'Native box source required');
  const axes = [
      [figure.bottom[0], figure.bottom[1]],
      [figure.bottom[0], figure.bottom[3]],
      [figure.bottom[0], figure.top[0]],
    ],
    axisKeys = new Set(axes.map((segment) => stableKey([...segment].sort()))),
    sourceGivens = new Map(
      Object.entries(sourceView.snapshot.sources).filter(
        ([, entry]) => entry.claim.kind === 'length-sq' && axisKeys.has(stableKey([...entry.claim.segment].sort())),
      ),
    );
  requireNative(sourceGivens.size === 3, 'Three original native dimensions required');
  const givens = immutable([...sourceGivens.values()].map((entry) => entry.claim)),
    givenKeys = new Set(givens.map(factKey)),
    initial = Object.freeze({}),
    prefixes = new WeakMap<ExplorationPrefix, PrefixFrame>([[initial, { known: new Map() }]]),
    witnesses: Witness[] = [],
    witnessFrames = new WeakMap<Witness, WitnessFrame>(),
    macroCommitments = new WeakMap<Macro, QualifiedNativeSectionCommitment>(),
    queries = new WeakMap<NativeSectionProviderQuery, QueryFrame>(),
    stops: string[] = [];
  let jobs = 0,
    status: ExplorationProvider<Language>['status'] = 'pending',
    activeRun: ResourceOptimizationRun | undefined;
  const checkpoint = (run: ResourceOptimizationRun) => () => resourceOptimizationCheckpoint(resourceOptimizationRunContext(run));
  const withRun = <T>(run: ResourceOptimizationRun, operation: () => T): T => {
    requireNative(activeRun === undefined && checkpoint(run)(), 'Reentrant or expired native exploration operation');
    activeRun = run;
    try {
      const result = operation();
      requireNative(checkpoint(run)(), 'Native exploration operation expired');
      return result;
    } finally {
      activeRun = undefined;
    }
  };
  const assertCurrent = () => {
    owned.assertCurrent();
    const current = activeRun
      ? resourceOptimizationNativeBoxProgramSourceDescriptorView(activeRun, source)
      : nativeBoxProgramSourceDescriptorView(source);
    if (current.status !== 'ready') throw new NativeSectionProviderAdmissionFailure(current.status, current.reason);
    requireNative(current.view === sourceView, 'Native exploration source is no longer current');
    assertOriginalHelpers();
  };
  const output = (native: NativeSectionProgramView, reference: EvidenceRef): Claim => {
    const owner = native.proof.applications.find((application) => application.id === reference.app),
      claim = owner?.outputs[reference.output];
    requireNative(claim && factKey(claim) === reference.fact, 'Unknown original native output');
    return claim;
  };
  const directGiven = (native: NativeSectionProgramView, port: ExplorationPort): boolean => {
    const owner = native.proof.applications.find((application) => application.id === port.ref.app);
    return Boolean(
      givenKeys.has(factKey(port.claim)) &&
      owner?.binding.kind === 'source.admit' &&
      sourceGivens.has(owner.binding.source) &&
      factKey(sourceGivens.get(owner.binding.source)!.claim) === factKey(port.claim) &&
      sameRef({ app: owner.id, output: port.ref.output, fact: factKey(owner.outputs[port.ref.output]) }, port.ref),
    );
  };
  const sourceReady = (requirement: { readonly source: string; readonly claim: Claim }): boolean =>
    sourceGivens.has(requirement.source) && factKey(sourceGivens.get(requirement.source)!.claim) === factKey(requirement.claim);
  const compatible = (prefix: ExplorationPrefix, witness: Witness): boolean => {
    const frame = prefixes.get(prefix),
      original = witnessFrames.get(witness);
    if (!frame || !original) return false;
    const seen = new Set<string>();
    const visit = (reference: EvidenceRef): boolean => {
      const claim = output(original.native, reference),
        known = frame.known.get(factKey(claim));
      // Historical Known evidence keeps its original interior even when a later fact has another producer.
      if (known) return sameRef(known.ref, reference);
      // The public Given quotient cannot suppress a distinct unperformed producer of the same dimension.
      if (givenKeys.has(factKey(claim))) return directGiven(original.native, { ref: reference, claim });
      const identity = refKey(reference);
      if (seen.has(identity)) return true;
      seen.add(identity);
      const macro = original.macroByPort.get(identity);
      return Boolean(macro && macro.requires.every((port) => visit(port.ref)) && (macro.sourceRequires ?? []).every(sourceReady));
    };
    return visit(original.native.proof.root);
  };
  const ready = (prefix: ExplorationPrefix, witness: Witness, macro: Macro): boolean => {
    const frame = prefixes.get(prefix),
      original = witnessFrames.get(witness);
    return Boolean(
      frame &&
      original &&
      witness.projection.macros.includes(macro) &&
      compatible(prefix, witness) &&
      macro.requires.every((port) => {
        const known = frame.known.get(factKey(port.claim));
        return known ? sameRef(known.ref, port.ref) : directGiven(original.native, port);
      }) &&
      (macro.sourceRequires ?? []).every(sourceReady),
    );
  };
  const named = (ids: readonly string[]): string =>
    ids
      .map((id) => {
        const point = sourceView.snapshot.points[id];
        requireNative(point?.name, 'Unknown native mathematical name');
        return displayName(point.name);
      })
      .join('');
  const naming: NamingContext = {
    names: Object.fromEntries(Object.entries(sourceView.snapshot.points).map(([id, point]) => [id, point.name!])),
    point(id) {
      const point = sourceView.snapshot.points[id],
        resolved = sourceView.task.input!.allPoints!.find((candidate) => candidate.id === id);
      requireNative(point?.name && resolved, 'Unknown native mathematical point');
      return { id, name: point.name, position: resolved.position };
    },
    plane(id) {
      const plane = sourceView.snapshot.planes[id];
      requireNative(plane && 'triple' in plane, 'Native source plane triple required');
      return (plane.displayOrder ?? plane.triple).map((point) => naming.point(point));
    },
    planeRef(id) {
      const plane = sourceView.snapshot.planes[id];
      requireNative(plane, 'Unknown native source plane');
      return planeReference(plane);
    },
    forApplication: () => naming,
  };
  const presentation = (goal: NativeSectionGoal): ExplorationPresentation => goalPresentation(goal, named, owned.locale);
  const provider: ExplorationProvider<Language> = {
    language: Object.freeze({ profile: NATIVE_SECTION_EXPLORATION_PROFILE, actions: NATIVE_SECTION_EXPLORATION_ACTIONS }),
    acquisition: 'prefix-compatible',
    input,
    locale: owned.locale,
    limits,
    get status() {
      return status;
    },
    get jobs() {
      return jobs;
    },
    get stops() {
      return stops.slice();
    },
    get witnesses() {
      return witnesses.slice();
    },
    givens,
    goalOf: (claim) => nativeSectionGoal(sourceView.snapshot, claim),
    goalKey: nativeSectionGoalKey,
    choiceKey: (macro) => nativeSectionActionChoiceKey(macro.action),
    factText: (claim) => nativeSectionRuleRelationRows(claim, naming).join('\\quad '),
    goalPresentation: presentation,
    actionPresentation: (action) => actionPresentation(action, presentation, owned.locale),
    assertCurrent,
    advance() {
      assertCurrent();
    },
    prefix: {
      initial,
      compatible,
      ready,
      extend(prefix, witness, macro) {
        if (!activeRun || !ready(prefix, witness, macro)) return undefined;
        const previous = prefixes.get(prefix)!,
          original = witnessFrames.get(witness)!,
          sealed = sealResourceOptimizationQualifiedNativeSectionPrefix(activeRun, {
            source,
            program: original.program,
            performed: macro.produces.map((port) => port.ref),
            previous: previous.sealed,
          });
        if (sealed.status !== 'sealed') return undefined;
        const known = new Map(previous.known);
        for (const port of macro.produces) {
          const key = factKey(port.claim),
            old = known.get(key);
          if (old && !sameRef(old.ref, port.ref)) return undefined;
          known.set(key, port);
        }
        const token = Object.freeze({});
        prefixes.set(token, { known, sealed: sealed.prefix });
        return token;
      },
    },
  };

  const project = (qualified: CheckedQualifiedNativeSectionProgram, run: ResourceOptimizationRun, prefix: PrefixFrame): Witness => {
    const checked = resourceOptimizationQualifiedNativeSectionProgramView(run, qualified),
      program = checked.finalProgram,
      native = resourceOptimizationNativeSectionProgramView(run, program),
      apps = new Map(native.proof.applications.map((app) => [app.id, app])),
      root = apps.get(native.proof.root.app)!;
    requireNative(checked.domain.source === sourceView && root.binding.kind === 'section.area-goal', 'Foreign native area continuation');
    const areaPort = root.premises.filter((ref) => output(native, ref).kind === 'polygon-area-sq');
    requireNative(areaPort.length === 1, 'One actual consumed polygon-area role required');
    const area = apps.get(areaPort[0].app)!;
    requireNative(
      ['section.area-rectangle', 'section.area-fan', 'section.area-partition'].includes(area.rule),
      'Unregistered area producer',
    );
    const macros: Macro[] = [],
      macroByPort = new Map<string, Macro>(),
      valuefreegoals: Record<string, NativeSectionGoal> = {},
      goalPorts = new Map<string, string>(),
      visiting = new Set<string>();
    const describe = (port: ExplorationPort): NativeSectionGoal => {
      const goal = nativeSectionGoal(native.snapshot, port.claim);
      requireNative(goal, 'Native theorem output has no closed mathematical description');
      const key = nativeSectionGoalKey(goal),
        prior = goalPorts.get(key);
      requireNative(!prior || prior === refKey(port.ref) || givenKeys.has(factKey(port.claim)), 'Ambiguous native mathematical goal ports');
      goalPorts.set(key, refKey(port.ref));
      valuefreegoals[key] = goal;
      return goal;
    };
    const port = (ref: EvidenceRef): ExplorationPort => ({ ref, claim: output(native, ref) });
    const visit = (selectedOutput: EvidenceRef): void => {
      const identity = refKey(selectedOutput),
        selected = port(selectedOutput);
      describe(selected);
      const known = prefix.known.get(factKey(selected.claim));
      if (known) {
        requireNative(sameRef(known.ref, selectedOutput), 'Native continuation changed an explicit Known port');
        return;
      }
      if (directGiven(native, selected) || macroByPort.has(identity)) return;
      requireNative(!visiting.has(identity), 'Cyclic native presentation requirements');
      visiting.add(identity);
      const app = apps.get(selectedOutput.app)!;
      const applications = app === root ? [area.id, root.id] : [app.id];
      requireNative(app !== area, 'The area application is internal to its section-goal macro');
      const mathBoundary =
        app === root ? root.premises.flatMap((ref) => (sameRef(ref, areaPort[0]) ? area.premises : [ref])) : app.premises;
      const requirements = resourceOptimizationNativeSectionRuleActionRequirements(run, {
        program,
        applications,
        selectedOutput,
        activeOutputs: [selectedOutput],
      });
      requireNative(
        requirements.status === 'supported',
        requirements.status !== 'supported' ? requirements.reason : 'Unsupported native action',
      );
      const allRefs = [...mathBoundary];
      for (const ref of requirements.requiredRefs) if (!allRefs.some((known) => sameRef(known, ref))) allRefs.push(ref);
      const requires = allRefs.map(port);
      const action =
        app === root
          ? nativeSectionAreaMethodAction(
              native.snapshot,
              root.binding as Extract<Application['binding'], { kind: 'section.area-goal' }>,
              area.binding,
              selected.claim,
              requires.map((entry) => entry.claim),
            )
          : nativeSectionTheoremAction(
              native.snapshot,
              app.binding,
              selected.claim,
              requires.map((entry) => entry.claim),
            );
      requireNative(action, 'Native action has no closed mathematical schema');
      requireNative(requirements.requiredSources.every(sourceReady), 'Native action requires an unauthenticated source dimension');
      const macro: Macro = immutable({
        semanticKey: stableKey({ applications, selectedOutput }),
        target: nativeSectionGoalKey(describe(selected)),
        action,
        requires,
        sourceRequires: requirements.requiredSources,
        produces: [selected],
        applications,
        selectedOutput,
      });
      macroByPort.set(identity, macro);
      for (const requirement of requires) {
        describe(requirement);
        visit(requirement.ref);
      }
      visiting.delete(identity);
      macros.push(macro);
      requireNative(macros.length <= limits.macros, 'Native exploration macro capacity');
    };
    visit(native.proof.root);
    for (const requested of checked.requestedOutputs) visit(requested);
    const witness: Witness = Object.freeze({
      id: stableKey({ source: sourceView.scope, proof: native.proof, macros: macros.map((macro) => macro.semanticKey).sort() }),
      projection: immutable({
        status: 'projected' as const,
        profile: NATIVE_SECTION_EXPLORATION_ACTIONS,
        world: stableKey([sourceView.scope, native.snapshot.id]),
        rootGoal: nativeSectionGoalKey(nativeSectionGoal(native.snapshot, output(native, native.proof.root))!),
        rootOutput: native.proof.root,
        valuefreegoals,
        givens,
        macros,
      }),
      explain(macro: Macro, known: ReadonlySet<string>) {
        assertCurrent();
        requireNative(
          activeRun && macros.includes(macro) && macro.requires.every((entry) => known.has(factKey(entry.claim))),
          'Unready native action explanation',
        );
        const requiredBoundary = requirementsFor(macro);
        const action = presentResourceOptimizationNativeSectionRuleAction(activeRun, {
          program,
          applications: macro.applications,
          selectedOutput: macro.selectedOutput,
          activeOutputs: macro.produces.map((entry) => entry.ref),
          knownBoundary: requiredBoundary,
          knownSources: macro.sourceRequires ?? [],
        });
        requireNative(action.status === 'audited', action.status !== 'audited' ? action.reason : 'Native action audit refused');
        const view = resourceOptimizationNativeSectionRuleActionView(activeRun, action.action);
        requireNative(
          view.program === program && stableKey(view.requiredRefs) === stableKey(requiredBoundary),
          'Native action requirements changed',
        );
        assertCurrent();
        return immutable({
          note: view.explanation.note,
          premises: [...view.premises.flatMap((entry) => entry.formulas), ...view.sourcePremises.flatMap((entry) => entry.formulas)],
          lines: view.explanation.formulas,
        });
      },
      publish(requirements: ReadonlyMap<string, string>) {
        assertCurrent();
        requireNative(
          activeRun &&
            [...requirements].every(([goal, semantic]) => macros.some((macro) => macro.target === goal && macro.semanticKey === semantic)),
          'Foreign native completion commitments',
        );
        const replayed = checkResourceOptimizationNativeSectionProgram(activeRun, {
          task: native.task,
          candidate: native.candidate,
          store: native.store,
        });
        requireNative(replayed.status === 'checked', replayed.status !== 'checked' ? replayed.reason : 'Native completion replay refused');
        const current = resourceOptimizationNativeSectionProgramView(activeRun, replayed.program);
        requireNative(stableKey(current.proof) === stableKey(native.proof), 'Native completion changed the selected witness');
        const published = publishResourceOptimizationSectionProgram(activeRun, replayed.program);
        requireNative(published.status === 'published', published.status !== 'published' ? published.reason : 'Native publication refused');
        const view = resourceOptimizationSectionPublicationView(activeRun, published.publication);
        assertCurrent();
        return immutable({ solution: view.solution, evidence: view.evidence });
      },
    });
    witnessFrames.set(witness, { qualified, program, native, macroByPort });
    return witness;
  };
  const requirementsFor = (macro: Macro): readonly EvidenceRef[] => {
    const frame = witnessFrames.get(witnesses.find((witness) => witness.projection.macros.includes(macro))!);
    requireNative(frame && activeRun, 'Unknown native action witness');
    const required = resourceOptimizationNativeSectionRuleActionRequirements(activeRun, {
      program: frame.program,
      applications: macro.applications,
      selectedOutput: macro.selectedOutput,
      activeOutputs: macro.produces.map((entry) => entry.ref),
    });
    requireNative(
      required.status === 'supported',
      required.status !== 'supported' ? required.reason : 'Native action requirements refused',
    );
    return required.requiredRefs;
  };
  const resolveCommitments = (
    prefix: PrefixFrame,
    requested: OpenCommitments,
    run: ResourceOptimizationRun,
  ):
    | { readonly status: 'resolved'; readonly commitments: readonly QualifiedNativeSectionCommitment[] }
    | { readonly status: 'unsupported' | 'inconclusive'; readonly reason: string } => {
    if (requested.length > limits.macros) return { status: 'inconclusive', reason: 'Native local commitment capacity' };
    const knownGoals = new Set(
      [...givens, ...[...prefix.known.values()].map((port) => port.claim)].flatMap((claim) => {
        const goal = provider.goalOf(claim);
        return goal ? [provider.goalKey(goal)] : [];
      }),
    );
    const result: QualifiedNativeSectionCommitment[] = [],
      seen = new Set<string>();
    for (const choice of requested) {
      const goal = provider.goalKey(choice.goal);
      if (knownGoals.has(goal) || seen.has(goal))
        return { status: 'unsupported', reason: 'A native commitment is not a unique unperformed goal' };
      seen.add(goal);
      const signatures = new Map<string, QualifiedNativeSectionCommitment>();
      // A producer commitment may survive changed future premise witnesses. Retained checked
      // macros remain candidates even when their old whole proof is incompatible with this prefix.
      for (const witness of witnesses) {
        const frame = witnessFrames.get(witness)!;
        for (const macro of witness.projection.macros) {
          if (macro.target !== goal || provider.choiceKey(macro) !== choice.choiceKey) continue;
          let token = macroCommitments.get(macro);
          if (!token) {
            const made = sealResourceOptimizationQualifiedNativeSectionCommitment(run, {
              source,
              program: frame.program,
              selectedOutput: macro.selectedOutput,
              applications: macro.applications,
            });
            if (made.status !== 'sealed')
              return { status: made.status === 'inconclusive' ? 'inconclusive' : 'unsupported', reason: made.reason };
            token = made.commitment;
            macroCommitments.set(macro, token);
          }
          const binding = qualifiedNativeSectionCommitmentView(token);
          requireNative(
            binding.source === source &&
              binding.program === frame.program &&
              sameRef(binding.selectedOutput, macro.selectedOutput) &&
              stableKey(binding.applications) === stableKey(macro.applications) &&
              provider.goalKey(binding.goal) === goal,
            'Native local commitment changed its checked source action',
          );
          signatures.set(binding.signature, token);
        }
      }
      // No public choice silently selects one of several distinct source producers.
      if (signatures.size !== 1) return { status: 'unsupported', reason: 'The native choice has no unique checked source producer' };
      result.push([...signatures.values()][0]);
    }
    return { status: 'resolved', commitments: result };
  };
  controls.set(provider, {
    initial,
    query(prefix, intent, target, run, requested = []) {
      return withRun(run, () => {
        assertCurrent();
        const frame = prefixes.get(prefix);
        requireNative(frame, 'Foreign native exploration prefix');
        if (jobs >= limits.jobs) return { status: 'inconclusive' as const, reason: 'Native exploration query capacity' };
        jobs++;
        const resolved = resolveCommitments(frame, requested, run);
        if (resolved.status !== 'resolved') return resolved;
        const made = createResourceOptimizationQualifiedNativeSectionQuery(run, {
          source,
          intent,
          prefix: frame.sealed,
          commitments: resolved.commitments,
        });
        if (made.status === 'ready') queries.set(made, { prefix, target, query: made, commitments: immutable(requested) });
        return made;
      });
    },
    install(query, program, run) {
      withRun(run, () => {
        assertCurrent();
        const frame = queries.get(query),
          checked = resourceOptimizationQualifiedNativeSectionProgramView(run, program);
        requireNative(
          frame && checked.domain === frame.query.view && checked.domain.source === sourceView,
          'Foreign native continuation delivery',
        );
        const prefix = prefixes.get(frame.prefix);
        requireNative(prefix, 'Foreign native continuation prefix');
        const witness = project(program, run, prefix);
        requireNative(compatible(frame.prefix, witness), 'Native continuation does not preserve its exact Known prefix');
        requireNative(
          !frame.target || witness.projection.macros.some((macro) => macro.target === nativeSectionGoalKey(frame.target!)),
          'Native continuation misses the requested goal',
        );
        requireNative(
          frame.commitments.every((choice) =>
            witness.projection.macros.some(
              (macro) => macro.target === provider.goalKey(choice.goal) && provider.choiceKey(macro) === choice.choiceKey,
            ),
          ),
          'Native continuation changed a committed local method',
        );
        const existing = witnesses.some((previous) => previous.id === witness.id);
        requireNative(existing || witnesses.length < limits.witnesses, 'Native exploration witness capacity');
        witness.publish(new Map(witness.projection.macros.map((macro) => [macro.target, macro.semanticKey])));
        queries.delete(query);
        if (!existing) witnesses.push(witness);
        assertCurrent();
      });
    },
    finish(reason) {
      if (reason) stops.push(reason);
      status = witnesses.length ? 'ready' : 'inconclusive';
    },
    run: withRun,
  });
  return provider;
}

/** A title opens with a lower-case word like the generic provider's, unless it opens with a name («AB», «A ∈ …», «Heron’s formula»). */
const lowered = (title: string) => (/^(?!Pythag|Heron)\p{Lu}\p{Ll}/u.test(title) ? title[0].toLowerCase() + title.slice(1) : title);
const calculatedGoals: readonly NativeSectionGoal['kind'][] = ['segment-length', 'triangle-area', 'polygon-area', 'section-area'];

function goalPresentation(goal: NativeSectionGoal, named: (ids: readonly string[]) => string, locale: AppLocale): ExplorationPresentation {
  const described = describeGoal(goal, named, locale);
  return { ...described, operation: calculatedGoals.includes(goal.kind) ? 'calculate' : 'establish' };
}

function describeGoal(goal: NativeSectionGoal, named: (ids: readonly string[]) => string, locale: AppLocale): ExplorationPresentation {
  const text = (source: string, values: readonly unknown[] = []) => lowered(tr(source, values, locale)),
    name = (ids: readonly string[]) => named(ids);
  switch (goal.kind) {
    case 'segment-length':
      return { title: text('Длина отрезка {{0}}', [name(goal.segment)]), segments: [goal.segment] };
    case 'triangle-area':
      return { title: text('Площадь треугольника {{0}}', [name(goal.triangle)]), polygons: [{ cycle: goal.triangle, role: 'result' }] };
    case 'polygon-area':
      return { title: text('Площадь многоугольника {{0}}', [name(goal.cycle)]), polygons: [{ cycle: goal.cycle, role: 'result' }] };
    case 'section-area':
      return { title: text('Площадь сечения плоскостью {{0}}', [`(${name(goal.plane)})`]), planes: [goal.plane] };
    case 'point-in-plane':
      return { title: `${name([goal.point])} ∈ (${name(goal.plane)})`, points: [goal.point], planes: [goal.plane] };
    case 'point-not-in-plane':
      return { title: `${name([goal.point])} ∉ (${name(goal.plane)})`, points: [goal.point], planes: [goal.plane] };
    case 'line-in-plane':
      return { title: `${name(goal.line)} ⊂ (${name(goal.plane)})`, segments: [goal.line], planes: [goal.plane] };
    case 'direction-in-plane':
      return {
        title: text('Направление {{0}} в плоскости {{1}}', [name(goal.line), `(${name(goal.plane)})`]),
        segments: [goal.line],
        planes: [goal.plane],
      };
    case 'line-perpendicular-plane':
      return { title: `${name(goal.line)} ⟂ (${name(goal.plane)})`, segments: [goal.line], planes: [goal.plane] };
    case 'parallel-directions':
      return { title: `${name(goal.first)} ∥ ${name(goal.second)}`, segments: [goal.first, goal.second] };
    case 'orthogonal-directions':
      return { title: `${name(goal.first)} ⟂ ${name(goal.second)}`, segments: [goal.first, goal.second] };
    case 'equal-length':
      return { title: `${name(goal.first)} = ${name(goal.second)}`, segments: [goal.first, goal.second] };
    case 'equal-directed-segments':
      return {
        title: text('Равенство направленных отрезков {{0}} и {{1}}', [name(goal.first), name(goal.second)]),
        segments: [goal.first, goal.second],
      };
    case 'noncollinear':
      return {
        title: text('Точки {{0}} не лежат на одной прямой', [goal.triangle.map((point) => name([point])).join(', ')]),
        points: goal.triangle,
      };
    case 'convex-polygon':
      return { title: text('Выпуклый многоугольник {{0}}', [name(goal.cycle)]), polygons: [{ cycle: goal.cycle, role: 'result' }] };
    case 'polygon-shape':
      return {
        title: text(goal.property === 'rectangle' ? 'Прямоугольник {{0}}' : 'Параллелограмм {{0}}', [name(goal.cycle)]),
        polygons: [{ cycle: goal.cycle, role: 'result' }],
      };
    case 'section-boundary':
      return {
        title: text('Контур сечения плоскостью {{0}}', [`(${name(goal.plane)})`]),
        planes: [goal.plane],
        polygons: [{ cycle: goal.cycle, role: 'result' }],
      };
    case 'polygon-partition':
      return {
        title: text('Разбиение многоугольника {{0}}', [name(goal.cycle)]),
        polygons: [{ cycle: goal.cycle, role: 'result' }, ...goal.parts.map((cycle) => ({ cycle, role: 'premise' as const }))],
      };
  }
}

/** Public school vocabulary labels only. The original publisher owns every formula and deduction schema. */
const schoolTheoremLabels: Readonly<Record<NativeSectionSchoolTheorem, string>> = {
  'given-edge-length': 'Длины рёбер прямоугольного параллелепипеда',
  'box-relations': 'Свойства заданной фигуры',
  'defining-plane-membership': 'Принадлежность по определению плоскости',
  'line-through-two-points': 'Прямая через две точки плоскости',
  'noncollinear-from-plane': 'Неколлинеарность точек, задающих плоскость',
  pythagoras: 'Теорема Пифагора',
  'pythagoras-leg': 'Катет по теореме Пифагора',
  'congruent-right-triangles': 'Равенство прямоугольных треугольников по двум катетам',
  'equal-segment-length': 'Длина равного отрезка',
  'normal-to-plane-direction': 'Перпендикуляр к плоскости и её направления',
  'native-face-separation': 'Вершина вне плоскости грани',
  'plane-defining-points': 'Точки, задающие плоскость',
  'native-face-membership': 'Принадлежность плоскости грани',
  'contained-direction': 'Направление прямой, лежащей в плоскости',
  'parallel-membership': 'Параллельная прямая в плоскости',
  parallelogram: 'Признак параллелограмма',
  rectangle: 'Признак прямоугольника',
  'section-boundary': 'Построение контура сечения',
  'right-triangle-area': 'Площадь прямоугольного треугольника',
  'heron-area': 'Формула Герона',
  'polygon-partition': 'Разбиение многоугольника',
  'polygon-area-fan': 'Сумма площадей треугольников',
  'polygon-area-partition': 'Сложение площадей частей многоугольника',
  'rectangle-area': 'Формула площади прямоугольника',
  'section-area-transfer': 'Площадь многоугольника сечения',
};

function actionPresentation(
  action: NativeSectionAction,
  present: (goal: NativeSectionGoal) => ExplorationPresentation,
  locale: AppLocale,
): ExplorationPresentation {
  const target = present(action.target),
    operation = target.operation;
  if (action.kind === 'section-area-method') {
    const source =
      action.method === 'rectangle'
        ? 'Площадь сечения по формуле площади прямоугольника'
        : action.method === 'fan'
          ? 'Площадь сечения через площади треугольников'
          : 'Площадь сечения через разбиение многоугольника';
    return { ...target, title: lowered(tr(source, [], locale)), operation, polygons: [{ cycle: action.target.cycle, role: 'result' }] };
  }
  return { ...target, title: lowered(tr(schoolTheoremLabels[action.theorem], [], locale)) + ': ' + target.title, operation };
}
