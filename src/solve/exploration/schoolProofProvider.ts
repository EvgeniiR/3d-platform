import {
  compatibleSchoolNameLedger,
  emptySchoolNameLedger,
  extendSchoolNameLedger,
  schoolNamePins,
  type SchoolNameLedger,
} from './schoolProofNameLedger';
import {
  continuationInventoryLimits,
  createCheckedFragmentScope,
  type CheckedFragment,
  type CheckedFragmentScope,
  type FragmentRebinding,
} from '../claim/checkedFragments';
import { fragmentAncestors, reboundPort, schoolFragmentData, selectedFragmentData } from './schoolProofFragments';
import { explainSchoolMove } from './schoolMoveExplanation';
/**
 * The generic guided-exploration provider over any checked ordinary school proof. Witnesses are complete proofs the
 * ordinary solve retains in its competitions. The first is the ordinary solve's own published proof; every other is
 * adopted from data a search transferred, published by the ordinary solve itself: the competition that would have
 * retained it replays it freshly and its family finalizes it and prints it as it prints any proof, so every published
 * solution, answer and explanation is the ordinary one.
 */
import { ARGUMENT_KINDS, type ArgumentKind, type StoredArgumentIntent } from '../argumentSelection/types';
import { captureArgument, reconstructArgument, createArgumentOperation } from '../argumentSelection';
import type { SolutionExploration } from './types';
import { displayName, plainName } from '../../math/format';
import { formatPlane, type PlaneDef } from '../../model/planeRef';
import { PLAIN_SCALE } from '../../math/dimension';
import type { CompetitionPool } from '../claim/competition';
import { withCompetitionScope } from '../claim/competitionScope';
import { createGenerationSession, type GenerationSession } from '../planning/generationSession';
import { compare, factKey, immutable, stableKey } from '../claim/identity';
import { valueFreeKey } from '../claim/valueFree';
import { proofSemanticSignature } from '../claim/proofQuality';
import type { Claim, EvidenceRef, ProofSnapshot, ReplayedProof, RuleRegistry, SourceAuthority, SearchLimits } from '../claim/types';
import { solve } from '../solvers';
import { answerKey, type Solution, type SolveOutcome, type SolveProofDiagnostics } from '../types';
import { ownExplorationRequest } from './admission';
import { admittedSchoolProofLimits, admittedSchoolRecoveryLimits } from './limits';
import type {
  ExplorationKnownFacts,
  ExplorationPresentationContext,
  ExplorationPort,
  ExplorationPrefix,
  ExplorationProvider,
  ExplorationWitness,
} from './model';
import type { SchoolProofAction, SchoolProofExplorationLanguage } from './schoolProofLanguage';
import { SCHOOL_PROOF_EXPLORATION_ACTIONS, SCHOOL_PROOF_EXPLORATION_PROFILE } from './schoolProofLanguage';
import { approximateBytes, RETENTION_CEILINGS } from './schoolProofAccounting';
import {
  actionRegions,
  choiceFootprint,
  performsAction,
  projectSchoolProof,
  schoolChoiceKey,
  schoolGoalKey,
  schoolGoalOf,
  type SchoolProofMacro,
} from './schoolProofProjection';
import type { SchoolProofRetention, SchoolProofSearchJob, SchoolProofTransfer, SchoolProofWitnessRank } from './schoolProofSearchTypes';
import {
  claimPoints,
  planeDefinitionPoints,
  planeDefOf,
  planeName,
  schoolActionPresentation,
  schoolFactText,
  schoolGoalPresentation,
  type SchoolProofNaming,
} from './schoolProofText';
import { createSchoolProofNarrationIndex } from './schoolProofNarration';
import { schoolConstructionTitle, schoolRuleWeight } from './schoolProofNames';
import { choiceContentKey, distinguishChoices, semanticChoiceActionKey } from './schoolProofDistinguish';
import type { ExplorationPresentation, ExplorationStepExplanation } from './types';
import { publicationOf } from './schoolProofTransfer';
import { pendingSchoolDistance, type PendingSchoolDistance } from './schoolProofPendingDistance';
import { selectImprovedWitness } from './schoolProofWitnessSelection';
import { tr } from '../../i18n/messages';
import type { ExplorationRequest } from './types';

type Language = SchoolProofExplorationLanguage;
type SchoolProofWitness = ExplorationWitness<Language>;
type Evidence = Extract<SolveProofDiagnostics, { kind: 'semantic-proof' }>;
export interface SchoolProofAdoption {
  /** Proofs that joined the provider. */
  readonly adopted: number;
  /** Why each proof that did not join was refused; a proof it already retains is no refusal. */
  readonly refused: readonly string[];
  /** Whether the provider's own accounting reached a ceiling, so that no further proof can join. */
  readonly saturated: boolean;
}
export interface SchoolProofProvider extends ExplorationProvider<Language> {
  readonly witnesses: readonly SchoolProofWitness[];
  /** What the provider retains, by its own accounting. */
  readonly retention: SchoolProofRetention;
  /** The points the retained proofs build, by display name: the board of a path gains them as its steps are performed. */
  readonly constructed: ReadonlyMap<string, string>;
  /** The points that performing a choice puts on the board. */
  builds(action: SchoolProofAction): readonly string[];
  /** Whether two actions are one choice to the teacher: the same theorem, goal and facts, read in another order. */
  sameChoice(first: SchoolProofAction, second: SchoolProofAction): boolean;
  /**
   * What a search must stay compatible with: the proofs it reports consume every conclusion performed on the path and
   * perform every unperformed choice made on it. An unanswered source-admitted distance target can start with no witness.
   */
  searchJob(path: {
    readonly prefix: ExplorationPrefix;
    readonly commitments: readonly { readonly goal: Language['goal']; readonly choiceKey: string }[];
    readonly replaceGoal?: Language['goal'];
  }): SchoolProofSearchJob | undefined;
  /**
   * Re-checks proofs transferred as data and installs each one that passes: the competition's verifier replays it
   * against the provider's own source and rules, the family finalizes it and the solve's publication is applied.
   */
  adopt(transfers: readonly SchoolProofTransfer[]): SchoolProofAdoption;
  adoptArgument(argument: StoredArgumentIntent): SchoolProofAdoption;
}

interface Frame {
  /** Every performed conclusion by its fact, with each checked producer it came from. */
  readonly known: ReadonlyMap<string, readonly ExplorationPort[]>;
  readonly fragment?: CheckedFragment;
  /** Root-relevant ports constrain continuation; checked unused calculations remain worksheet work. */
  readonly active: readonly EvidenceRef[];
  readonly home?: SchoolProofWitness;
  readonly aliases: SchoolNameLedger;
}
interface Published {
  readonly solution: Solution;
  readonly evidence: Evidence;
  readonly competition: string;
  readonly plan: string;
  readonly snapshot: ProofSnapshot;
  readonly rules: RuleRegistry;
  readonly authority: SourceAuthority;
  readonly limits: SearchLimits;
  readonly rank?: SchoolProofWitnessRank;
  readonly aliases?: readonly import('../claim/renderGraphTypes').RenderPointAlias[];
}

const sameRef = (a: EvidenceRef, b: EvidenceRef) => a.app === b.app && a.output === b.output && a.fact === b.fact;
const outputKey = (ref: EvidenceRef) => `${ref.app}:${ref.output}:${ref.fact}`;
const outputSlot = (ref: EvidenceRef) => `${ref.app}:${ref.output}`;

/** Index only the exact mappings issued by the checked fragment operation. */
function indexedRebindings(rebindings: readonly FragmentRebinding[]) {
  const entries = new Map<string, FragmentRebinding>();
  for (const entry of rebindings) {
    if (entry.from.fact !== entry.to.fact) throw Error('Changed authenticated worksheet port fact');
    const key = outputSlot(entry.from),
      prior = entries.get(key);
    if (prior && (!sameRef(prior.from, entry.from) || !sameRef(prior.to, entry.to)))
      throw Error('Conflicting authenticated worksheet port mapping');
    entries.set(key, entry);
  }
  const optional = (ref: EvidenceRef): EvidenceRef | undefined => {
    const entry = entries.get(outputSlot(ref));
    if (entry && entry.from.fact !== ref.fact) throw Error('Mismatched authenticated worksheet port fact');
    return entry?.to;
  };
  return {
    entries,
    optional,
    required(ref: EvidenceRef): EvidenceRef {
      const mapped = optional(ref);
      if (!mapped) throw Error('Missing authenticated worksheet port mapping');
      return mapped;
    },
  };
}

export function createSchoolProofProvider(
  original: ExplorationRequest,
  recovery = false,
  selectedArgument?: StoredArgumentIntent,
): SchoolProofProvider {
  const owned = ownExplorationRequest(original),
    request = owned.request,
    { input, kind } = request,
    limits = recovery ? admittedSchoolRecoveryLimits(request) : admittedSchoolProofLimits(request),
    locale = owned.locale,
    scale = input.scale ?? PLAIN_SCALE;
  const storedKind = ARGUMENT_KINDS.includes(kind as ArgumentKind) ? kind as ArgumentKind : undefined;
  const acyclic = storedKind !== undefined;
  const proofLanguage = acyclic ? ('acyclic-program-v1' as const) : ('full-cooutput-ancestor-v1' as const);
  const retentionCeilings = recovery
    ? Object.freeze({
        witnesses: 2 * RETENTION_CEILINGS.witnesses,
        macros: 2 * RETENTION_CEILINGS.macros,
        bytes: 2 * RETENTION_CEILINGS.bytes,
      })
    : RETENTION_CEILINGS;
  const witnessCapacity = limits.witnesses;
  const stops: string[] = [],
    witnesses: SchoolProofWitness[] = [];
  const frames = new WeakMap<ExplorationPrefix, Frame>();
  const initial: ExplorationPrefix = Object.freeze({});
  frames.set(initial, { known: new Map(), active: [], aliases: emptySchoolNameLedger() });
  let activePrefix = initial,
    replacementReserved = false,
    reservedMacros = 0;
  let jobs = 0,
    status: ExplorationProvider<Language>['status'] = 'pending',
    primary: string | undefined,
    pendingDistance: PendingSchoolDistance | undefined,
    reference: Solution | undefined,
    givens: readonly Claim[] = [],
    macros = 0,
    bytes = 0;
  const retained = new Set<string>();
  const publications = new WeakMap<SchoolProofWitness, Published>();
  // Exact positive publications may recur after a prefix changes or backtracks.
  // The recipient identity binds its original source, registry and family policy.
  const fragmentPublications = new WeakMap<Published, Map<string, { readonly key: string; readonly publication: Published }>>();
  const witnessFragments = new WeakMap<SchoolProofWitness, CheckedFragment>();
  const witnessRebindings = new WeakMap<SchoolProofWitness, readonly FragmentRebinding[]>();
  let fragmentScope: CheckedFragmentScope | undefined;
  let accounted = new Set<object>();
  let speculative = new Set<unknown>(),
    speculativeSeen = new Set(accounted),
    speculativeBytes = 0,
    speculationFull = false;
  /** The solve's heavy preparations, built once for the admission and every re-check of the session. */
  const preparations = new Map<string, unknown>();
  /** The footprint and proof of each retained witness, for the method choices a path already offers. */
  const footprints = new WeakMap<SchoolProofWitness, readonly string[]>();
  const proofs = new WeakMap<SchoolProofWitness, ReplayedProof>();
  const macroPublications = new WeakMap<object, Published>();

  // Authored labels are protected; rival labels remain provisional until an action is performed.
  const sourceNames = new Map<string, string>(input.scene?.points.map((point) => [point.id, point.name]) ?? []);
  const names = new Map(sourceNames),
    namedAliases = new Map<string, import('../claim/renderGraphTypes').RenderPointAlias>();
  const planes = new Map<string, readonly string[]>();
  /** The planes given by parallelism, named as the statement names them. */
  const definitions = new Map<string, PlaneDef>();
  const preferredByPublication = new WeakMap<Published, ReadonlyMap<string, string>>();
  const preferredFor = (published?: Published): ReadonlyMap<string, string> => {
    if (!published) return names;
    let preferred = preferredByPublication.get(published);
    if (!preferred) {
      preferred = new Map(
        Object.entries(published.snapshot.points)
          .filter(([, point]) => point.origin === 'auxiliary')
          .map(([id, point]) => [id, point.preferredName ?? 'P']),
      );
      preferredByPublication.set(published, preferred);
    }
    return preferred;
  };
  const namesFor = (
    presentation?: ExplorationPresentationContext,
    own: readonly string[] = [],
    certificates?: NonNullable<Published['aliases']>,
  ): SchoolProofNaming => {
    const frame = frames.get(presentation?.prefix ?? activePrefix);
    const ledger = frame?.aliases ?? emptySchoolNameLedger();
    const current = presentation?.macro ? macroPublications.get(presentation.macro) : frame?.home && publications.get(frame.home);
    const base = presentation?.names ? { ...ledger, names: presentation.names } : ledger;
    const allocated = extendSchoolNameLedger(
      base,
      own,
      sourceNames,
      preferredFor(current),
      certificates ?? current?.aliases ?? [...namedAliases.values()],
    );
    if (!allocated) throw Error('Conflicting required point names');
    const point = (id: string) => displayName(sourceNames.get(id) ?? allocated.names.get(id) ?? names.get(id) ?? id);
    return {
      point,
      plane: (id) => planes.get(id),
      defined: (id) => {
        const def = definitions.get(id);
        if (!def) return undefined;
        const text = formatPlane(def, { point, line: (a, b) => point(a) + point(b), plane: (refs) => refs.map(point).join('') }, 'field');
        return { text, points: planeDefinitionPoints(def) };
      },
    };
  };
  const naming = namesFor();
  const learn = (snapshot: ProofSnapshot, printed: Readonly<Record<string, string>> | undefined, aliases: Published['aliases']) => {
    for (const [id, record] of Object.entries(snapshot.points))
      if (record.origin === 'given' && record.name) {
        if (!sourceNames.has(id)) sourceNames.set(id, record.name);
        if (!names.has(id)) names.set(id, record.name);
      }
    for (const [id, record] of Object.entries(snapshot.points))
      if (record.origin === 'auxiliary' && !names.has(id)) names.set(id, record.preferredName ?? 'P');
    for (const alias of aliases ?? []) if (!namedAliases.has(alias.point)) namedAliases.set(alias.point, alias);
    for (const [id, name] of Object.entries(printed ?? {})) if (!names.has(id)) names.set(id, name);
    for (const [id, plane] of Object.entries(snapshot.planes)) {
      if ('triple' in plane) {
        if (!planes.has(id)) planes.set(id, plane.displayOrder ?? plane.triple);
      } else if (!definitions.has(id)) definitions.set(id, planeDefOf(plane.definition));
    }
  };

  const choiceInfos = createSchoolProofNarrationIndex();
  const infoFor = (action: SchoolProofAction, presentation?: ExplorationPresentationContext) => {
    const frame = frames.get(presentation?.prefix ?? activePrefix);
    const macro =
      presentation?.macro ?? frame?.home?.projection.macros.find((entry) => schoolChoiceKey(entry.action) === schoolChoiceKey(action));
    return frame?.home && !macro ? undefined : choiceInfos.get(action, macro);
  };
  /** The action that stands for each choice (by choice key). */
  const choiceActions = new Map<string, SchoolProofAction>();
  /**
   * The choice a theorem-with-binding is: the earliest witness that offers it fixes what the teacher sees of it, and every
   * action that shows the same is the same choice, so ways that differ only in how the triangle or the pair is read are one.
   */
  const choiceKeys = new Map<string, string>();
  const choiceKeyOf = (action: SchoolProofAction): string => {
    const raw = schoolChoiceKey(action),
      registered = choiceKeys.get(raw);
    if (registered) return registered;
    const hint = semanticChoiceActionKey(action);
    const matches = hint ? [...choiceActions].filter(([, candidate]) => semanticChoiceActionKey(candidate) === hint) : [];
    return matches.length === 1 ? matches[0][0] : raw;
  };

  // The board: a point the proof builds is on a path's board once the claim that announces it is known.
  const constructions = new Map<string, Claim[]>();
  /** The points each announcing claim builds, by exact fact and by value-free goal. */
  const announced = new Map<string, string[]>(),
    announcedGoal = new Map<string, string[]>();
  /** The points built by every macro that produces a claim; empty when some producer builds none. */
  const builtWith = new Map<string, readonly string[]>();
  /** The points the proof of each macro builds. */
  const builtIn = new WeakMap<object, ReadonlySet<string>>();
  const unbuilt = (point: string, known: ExplorationKnownFacts) => {
    const claims = constructions.get(point);
    return claims !== undefined && !claims.some(known);
  };
  const boardNaming = (
    known?: ExplorationKnownFacts,
    own: readonly string[] = [],
    presentation?: ExplorationPresentationContext,
    certificates?: NonNullable<Published['aliases']>,
  ): SchoolProofNaming =>
    known
      ? { ...namesFor(presentation, own, certificates), built: (id) => own.includes(id) || !unbuilt(id, known) }
      : namesFor(presentation, own, certificates);
  /** The construction claims that must be known before the claim can be stated. */
  const waitsFor = (claim: Claim, known: ExplorationKnownFacts, offered?: (claim: Claim) => boolean): Claim[] => {
    const key = factKey(claim),
      announces = announced.get(key) ?? [];
    const points = claimPoints(claim, naming).filter((point) => !announces.includes(point));
    if (!announced.has(key)) points.push(...(builtWith.get(key) ?? []));
    // The construction a path waits for is one of its own proofs' goals, not another proof's.
    return [...new Set(points)]
      .filter((point) => unbuilt(point, known))
      .flatMap((point) => {
        const claims = constructions.get(point)!;
        return (offered ? claims.find(offered) : claims[0]) ?? [];
      });
  };
  const statedThrough = (
    claim: Claim,
    known: ExplorationKnownFacts,
    offered?: (claim: Claim) => boolean,
    seen = new Set<string>(),
  ): Claim[] => {
    const key = factKey(claim);
    if (seen.has(key)) return [];
    seen.add(key);
    const waiting = waitsFor(claim, known, offered);
    return waiting.length ? waiting.flatMap((entry) => statedThrough(entry, known, offered, seen)) : [claim];
  };
  const goalPresentation = (
    goal: SchoolProofAction['target'],
    known?: ExplorationKnownFacts,
    presentation?: ExplorationPresentationContext,
  ): ExplorationPresentation => {
    const point = announcedGoal.get(schoolGoalKey(goal))?.find((entry) => !known || unbuilt(entry, known));
    if (point === undefined) return schoolGoalPresentation(goal, boardNaming(known, [], presentation), locale);
    const shown = boardNaming(known, [point], presentation);
    const base = schoolGoalPresentation(goal, shown, locale);
    return {
      ...base,
      title: schoolConstructionTitle(
        constructions.get(point)?.find((claim) => valueFreeKey(claim) === schoolGoalKey(goal)) ?? goal.claim,
        point,
        {
          points: (ids) => ids.map((id) => shown.point(id)).join(''),
          plane: (id) => planeName(shown, id),
        },
      ),
      operation: 'construct',
      titleForm: 'action',
    };
  };
  const actionPresentation = (
    action: SchoolProofAction,
    known?: ExplorationKnownFacts,
    presentation?: ExplorationPresentationContext,
  ): ExplorationPresentation => {
    const info = infoFor(action, presentation);
    if (!info)
      return {
        title: schoolActionPresentation(
          { action, stepTitle: tr('Шаг решения', [], locale), premises: [], theorems: [] },
          namesFor(presentation),
          locale,
        ).title,
      };
    const builds = announcedGoal.get(schoolGoalKey(action.target))?.find((point) => info.introduces.includes(point));
    return schoolActionPresentation(
      {
        ...info,
        theorems: info.theorems.some((rule) => schoolRuleWeight(rule) === 2)
          ? info.theorems
          : info.ideas
              .filter((rule) => schoolRuleWeight(rule) === 2)
              .slice(0, 1)
              .concat(info.theorems)
              .slice(0, 1),
        stepTitle: goalPresentation(action.target, known, presentation).title,
        ...(builds !== undefined ? { builds } : {}),
      },
      boardNaming(known, info.introduces, presentation),
      locale,
    );
  };
  const finish = () => {
    status = witnesses.length ? 'ready' : 'inconclusive';
  };

  /**
   * The ordinary solve of the request, observed through its competitions' pools. With an `inject`ed transfer it searches
   * nothing: the transferred proof is replayed and published by the competition and family that would have retained it.
   */
  let reconstruction: GenerationSession | undefined;
  const ask = (inject?: SchoolProofTransfer, aliases = frames.get(activePrefix)!.aliases) => {
    const pools: { readonly pool: CompetitionPool; readonly competition: string }[] = [];
    let printed: ReturnType<typeof publicationOf>;
    let targetDeclared = false;
    const attempt = (generation?: GenerationSession) =>
      withCompetitionScope(
        {
          id: inject ? 'explore:adopt' : 'explore:collect',
          proofLanguage,
          ...(generation ? { generation, reconstructionTarget: inject?.plan } : {}),
          declaredPlans: (competition, ids) => {
            if (inject && competition === inject.competition && ids.includes(inject.plan)) targetDeclared = true;
          },
          preparations,
          renderNames: schoolNamePins(aliases),
          collect: (pool, competition) => void pools.push({ pool, competition }),
          ...(inject ? { inject: (competition: string) => (competition === inject.competition ? inject : undefined) } : {}),
        },
        () => {
          const result = solve(kind, request.input);
          if (result.ok && result.diagnostics?.kind === 'semantic-proof') {
            const proof = result.diagnostics.proof,
              signature = proofSemanticSignature(proof);
            const winner = pools
              .flatMap(({ pool }) => pool.candidates)
              .find((entry) => entry.proof.snapshot === proof.snapshot && proofSemanticSignature(entry.proof) === signature);
            try {
              printed = publicationOf(winner?.finalize?.());
            } catch {
              printed = undefined;
            }
          }
          return result;
        },
      );
    let outcome = attempt();
    // Late declarations are reconstructed independently from the current source, never authenticated by the transfer.
    // Injection still performs no inference search and uses the original family replay/publication boundary.
    if (
      inject &&
      !outcome.ok &&
      !targetDeclared &&
      inject.competition === primary &&
      (kind === 'distance-point-line' || kind === 'distance-point-plane' || kind === 'distance-skew-lines')
    ) {
      const generation = reconstruction ?? (reconstruction = createGenerationSession());
      for (let slice = 0; slice < 4096; slice++) {
        generation.beginSlice();
        outcome = attempt(generation);
        owned.assertCurrent();
        if (outcome.ok || targetDeclared || !generation.pending || generation.capacityReached || !generation.runnable) break;
      }
    }
    owned.assertCurrent();
    return { outcome, pools, printed };
  };
  /** What the ordinary solve published, with the competition and source frame of its proof, or why it published none. */
  const publishedBy = (
    outcome: SolveOutcome,
    pools: readonly { readonly pool: CompetitionPool; readonly competition: string }[],
    printed?: ReturnType<typeof publicationOf>,
  ): Published | string => {
    if (!outcome.ok) return 'refused';
    const evidence = outcome.diagnostics;
    if (evidence?.kind !== 'semantic-proof') return 'not-a-school-proof';
    // The competition that published this very proof: same replay, same source frame.
    const signature = proofSemanticSignature(evidence.proof);
    const publishing = (entry: CompetitionPool['candidates'][number]) =>
      entry.proof.snapshot === evidence.proof.snapshot && proofSemanticSignature(entry.proof) === signature;
    const home = pools.find(({ pool }) => pool.candidates.some(publishing));
    const entry = home?.pool.candidates.find(publishing);
    const snapshot: ProofSnapshot | undefined = evidence.snapshot ?? entry?.plan.snapshot;
    if (!home || !snapshot || !entry) return 'no-source-frame';
    let names = evidence.names;
    if (!names) {
      // A family that does not retain its printed names still finalizes them in the competition's candidate.
      try {
        names = printed?.rendered.names;
      } catch {
        names = undefined;
      }
    }
    return {
      solution: outcome.solution,
      evidence: names && !evidence.names ? { ...evidence, names } : evidence,
      ...(printed?.rendered.pointAliases ? { aliases: printed.rendered.pointAliases } : {}),
      competition: home.competition,
      plan: entry.plan.id,
      snapshot,
      rules: home.pool.registry,
      authority: home.pool.authority,
      limits: entry.limits,
      ...(entry.rank ? { rank: entry.rank } : {}),
    };
  };

  const namesAgree = (published: Published, aliases: SchoolNameLedger): boolean => {
    const introduced = new Set(published.evidence.proof.applications.flatMap((app) => app.introduces));
    for (const id of introduced) {
      const label = published.evidence.names?.[id];
      if (!label) return false;
      const current = aliases.names.get(id);
      if (current !== undefined && plainName(current) !== plainName(label)) return false;
      if ([...aliases.names].some(([other, name]) => other !== id && plainName(name) === plainName(label))) return false;
    }
    return true;
  };

  /** The witness a published proof makes, or the reason it makes none. */
  const admit = (
    published: Published,
    gapFree: boolean,
    replacing = false,
    prepared?: PreparedAdmission,
  ): { readonly witness: SchoolProofWitness; readonly proof: ReplayedProof } | string => {
    const { solution, evidence, snapshot } = published;
    if (prepared && prepared.publication !== published) return 'mismatched-publication-capability';
    if (gapFree && evidence.derivation?.gaps.length) return 'publication-gaps';
    const signature = proofSemanticSignature(evidence.proof);
    if (retained.has(signature)) return 'duplicate';
    if (reference && answerKey(reference) !== answerKey(solution)) return 'answer-mismatch';
    const captured = acyclic && storedKind
      ? captureArgument(storedKind, request.input, { ok: true, solution, diagnostics: evidence }, createArgumentOperation())
      : undefined;
    if (acyclic && captured?.status !== 'ready') return `argument:${captured && 'reason' in captured ? captured.reason : 'missing'}`;
    const argument = captured?.status === 'ready' ? captured.intent : undefined;
    const projection =
      prepared?.projection ??
      projectSchoolProof({
        proof: evidence.proof,
        snapshot,
        rules: published.rules,
        blocks: evidence.blocks,
        stepIds: solution.steps.map((step) => step.id),
        maxMacros: limits.macros,
      });
    if (projection.status !== 'projected') return `unsupported:${projection.reason}`;
    let checkedRoot: import('../claim/checkedFragments').CheckedFragmentResult;
    if (prepared) checkedRoot = prepared.root;
    else {
      const originalIssuer = createCheckedFragmentScope({
        ...(acyclic ? { proofLanguage: 'acyclic-program-v1' as const } : {}),
        snapshot,
        rules: published.rules,
        authority: published.authority,
        context: evidence.proof.context,
        limits: published.limits,
      });
      const originalRoot = originalIssuer.check(schoolFragmentData(snapshot, evidence.proof, [evidence.proof.root]));
      if (!originalRoot.ok) return `fragment:${originalRoot.error}`;
      // Worksheet inventory and each enrolled plan retain separate structural allowances.
      fragmentScope ??= createCheckedFragmentScope({
        ...(acyclic ? { proofLanguage: 'acyclic-program-v1' as const } : {}),
        snapshot,
        rules: published.rules,
        authority: published.authority,
        context: evidence.proof.context,
        limits: continuationInventoryLimits(published.limits, limits.history),
      });
      checkedRoot = fragmentScope.check(originalIssuer.transfer(originalRoot.fragment));
    }
    if (!checkedRoot.ok) return `fragment:${checkedRoot.error}`;
    if (witnesses.length && projection.rootGoal !== witnesses[0].projection.rootGoal) return 'root-mismatch';
    if (pendingDistance && projection.rootGoal !== schoolGoalKey(pendingDistance.goal)) return 'root-mismatch';
    if (primary && primary !== published.competition) return 'competition-mismatch';
    if (
      witnesses.length + (replacementReserved && !replacing ? 1 : 0) >= witnessCapacity ||
      macros + projection.macros.length + (replacementReserved && !replacing ? reservedMacros : 0) > retentionCeilings.macros
    )
      return 'capacity';
    const counted = new Set(accounted),
      cost =
        approximateBytes(
          prepared?.retention ?? {
            evidence,
            solution,
            projection,
            fragment: fragmentScope!.transfer(checkedRoot.fragment),
            aliases: published.aliases,
          },
          counted,
        ) + approximateBytes(argument, counted);
    const remainingSpeculation = measureSpeculation(counted);
    if (bytes + cost + remainingSpeculation.bytes > retentionCeilings.bytes) return 'capacity';
    accounted = counted;
    speculativeSeen = remainingSpeculation.seen;
    speculativeBytes = remainingSpeculation.bytes;
    learn(snapshot, evidence.names, published.aliases);
    for (const [point, claim] of Object.entries(projection.constructions ?? {})) {
      const claims = constructions.get(point) ?? [];
      if (claims.some((entry) => factKey(entry) === factKey(claim))) continue;
      constructions.set(point, [...claims, claim]);
      for (const [map, key] of [
        [announced, factKey(claim)],
        [announcedGoal, valueFreeKey(claim)],
      ] as const)
        map.set(key, [...(map.get(key) ?? []), point]);
    }
    const own = new Set(Object.keys(projection.constructions ?? {}));
    for (const macro of projection.macros) {
      builtIn.set(macro, own);
      macroPublications.set(macro, published);
      const key = schoolChoiceKey(macro.action);
      if (!choiceKeys.has(key)) choiceKeys.set(key, choiceContentKey(macro));
      if (!choiceActions.has(choiceKeys.get(key)!)) choiceActions.set(choiceKeys.get(key)!, macro.action);
      choiceInfos.remember(
        macro,
        evidence.proof,
        schoolGoalPresentation(macro.action.target, naming, locale).title,
        Object.values(projection.constructions ?? {}).find((claim) => valueFreeKey(claim) === macro.target),
      );
      for (const port of macro.produces) {
        const claimKey = factKey(port.claim),
          points = macro.introduces ?? [],
          old = builtWith.get(claimKey);
        builtWith.set(claimKey, old === undefined ? points : old.length && points.length ? old : []);
      }
    }
    const witness: SchoolProofWitness = Object.freeze({
      ...(argument ? { argument } : {}),
      id: signature,
      projection,
      explain(macro: SchoolProofMacro, known: ReadonlySet<string>, presentation?: ExplorationPresentationContext) {
        owned.assertCurrent();
        const premises = [...macro.requires.map((port) => port.claim), ...(macro.sourceRequires ?? []).map((entry) => entry.claim)]
          .filter((claim) => known.has(factKey(claim)))
          .map((claim) => factText(claim, presentation))
          .filter(Boolean);
        return immutable(
          explainSchoolMove(
            snapshot,
            evidence.proof,
            macro,
            namesFor({ ...(presentation ?? { prefix: activePrefix }), macro }, macro.introduces),
            (id) => !unbuilt(id, (claim) => known.has(factKey(claim))),
            premises,
            {
              note: actionPresentation(macro.action, (claim) => known.has(factKey(claim)), {
                ...(presentation ?? { prefix: activePrefix }),
                macro,
              }).title,
              fact: (claim) => factText(claim, presentation),
            },
          ),
        );
      },
      publish(requirements: ReadonlyMap<string, string>, prefix?: ExplorationPrefix) {
        owned.assertCurrent();
        for (const [target, semantic] of requirements)
          if (!projection.macros.some((macro) => macro.target === target && macro.semanticKey === semantic))
            throw Error('A committed move is not part of this proof');
        if (!prefix) return immutable({ solution, evidence, ...(argument ? { argument } : {}) });
        const prepared = compatibleFrame(prefix, witness);
        if (!prepared) throw Error('The worksheet has no compatible root proof');
        if (prepared.publication) return prepared.publication;
        const rootData = selectedFragmentData(fragmentScope!.transfer(prepared.fragment), [prepared.root]);
        if (
          rootData.snapshot.id === snapshot.id &&
          prepared.root.app === evidence.proof.root.app &&
          namesAgree(published, frames.get(prefix)!.aliases)
        )
          return immutable({ solution, evidence, ...(argument ? { argument } : {}) });
        const republished = publishFragment(rootData, published, frames.get(prefix)!.aliases);
        if (typeof republished === 'string') throw Error(republished);
        const captured = acyclic && storedKind
          ? captureArgument(
              storedKind,
              request.input,
              { ok: true, solution: republished.solution, diagnostics: republished.evidence },
              createArgumentOperation(),
            )
          : undefined;
        if (acyclic && captured?.status !== 'ready') throw Error('The selected argument cannot be reconstructed');
        return immutable({
          solution: republished.solution,
          evidence: republished.evidence,
          ...(captured?.status === 'ready' ? { argument: captured.intent } : {}),
        });
      },
    });
    witnessFragments.set(witness, checkedRoot.fragment);
    witnessRebindings.set(witness, checkedRoot.rebindings);
    publications.set(witness, published);
    footprints.set(witness, choiceFootprint(evidence.proof));
    proofs.set(witness, evidence.proof);
    retained.add(signature);
    witnesses.push(witness);
    if (replacing) {
      replacementReserved = false;
      reservedMacros = 0;
    }
    macros += projection.macros.length;
    bytes += cost;
    primary ??= published.competition;
    reference ??= solution;
    pendingDistance = undefined;
    status = 'ready';
    const merged = new Map(givens.map((claim) => [factKey(claim), claim]));
    for (const claim of projection.givens) merged.set(factKey(claim), claim);
    givens = Object.freeze([...merged.values()]);
    return { witness, proof: evidence.proof };
  };
  const factText = (claim: Claim, presentation?: ExplorationPresentationContext): string => {
    const current = namesFor(presentation);
    const text = schoolFactText(claim, current, scale, locale);
    if (text) return text;
    return `\\text{${schoolGoalPresentation(schoolGoalOf(claim), current, locale).title}}`;
  };

  interface CompatibleFrame {
    readonly fragment: CheckedFragment;
    readonly root: EvidenceRef;
    readonly known: ReadonlyMap<string, readonly ExplorationPort[]>;
    readonly rootPorts: ReadonlySet<string>;
    readonly witnessRef: (ref: EvidenceRef) => EvidenceRef;
    readonly retainedWitnessRef: (ref: EvidenceRef) => EvidenceRef | undefined;
    /** A changed root passes its original family policy and publisher before it becomes compatible. */
    readonly publication?: { readonly solution: Solution; readonly evidence: Evidence };
  }
  let worksheetFull = false;
  function measureSpeculation(base: Set<object>) {
    const seen = new Set(base);
    let bytes = 0;
    for (const value of speculative) bytes += approximateBytes(value, seen);
    return { bytes, seen };
  }
  const reserveWorksheet = (value: unknown): boolean => {
    const counted = new Set(accounted),
      cost = approximateBytes(value, counted),
      remaining = measureSpeculation(counted);
    if (bytes + cost + remaining.bytes > retentionCeilings.bytes) {
      worksheetFull = true;
      if (!stops.includes('worksheet-capacity')) stops.push('worksheet-capacity');
      return false;
    }
    bytes += cost;
    accounted = counted;
    speculativeBytes = remaining.bytes;
    speculativeSeen = remaining.seen;
    return true;
  };
  const reserveSpeculation = (value: unknown): boolean => {
    if (speculative.has(value)) return true;
    const counted = new Set(speculativeSeen),
      cost = approximateBytes(value, counted);
    if (bytes + speculativeBytes + cost > retentionCeilings.bytes) {
      speculationFull = true;
      if (!stops.includes('worksheet-capacity')) stops.push('worksheet-capacity');
      return false;
    }
    speculative.add(value);
    speculativeBytes += cost;
    speculativeSeen = counted;
    return true;
  };
  let compatibility = new WeakMap<ExplorationPrefix, WeakMap<SchoolProofWitness, CompatibleFrame | null>>();
  const compatibleFrame = (prefix: ExplorationPrefix, witness: SchoolProofWitness): CompatibleFrame | undefined => {
    const frame = frames.get(prefix),
      root = witnessFragments.get(witness),
      scope = fragmentScope;
    if (!frame || !root || !scope) return undefined;
    let cache = compatibility.get(prefix);
    if (!cache) compatibility.set(prefix, (cache = new WeakMap()));
    const cached = cache.get(witness);
    if (cached !== undefined) return cached ?? undefined;
    if (worksheetFull) return undefined;
    const rootView = scope.inspect(root);
    // This is only a necessary relevance check; accepted ports still need exact authenticated transport below.
    const consumedFacts = new Set(
      [rootView.outputs[0].ref, ...rootView.applications.flatMap((app) => app.premises)].map((ref) => ref.fact),
    );
    if (frame.active.some((ref) => !consumedFacts.has(ref.fact))) {
      cache.set(witness, null);
      return undefined;
    }
    const rootStore = new Map(rootView.applications.map((app) => [app.id, app]));
    const reusesRoot = [...frame.known.values()].flat().every((port) => {
      const app = rootStore.get(port.ref.app);
      return app && factKey(app.outputs[port.ref.output]) === port.ref.fact;
    });
    const combined = reusesRoot
      ? {
          ok: true as const,
          fragment: root,
          rebindings: rootView.applications.flatMap((app) =>
            app.outputs.map((claim, output) => {
              const ref = { app: app.id, output, fact: factKey(claim) };
              return { from: ref, to: ref };
            }),
          ),
        }
      : frame.fragment
        ? scope.compose([frame.fragment, root])
        : scope.compose([root]);
    if (!combined.ok) {
      cache.set(witness, null);
      return undefined;
    }
    const combinedIndex = indexedRebindings(combined.rebindings);
    let rootRef = combinedIndex.required(scope.inspect(root).outputs[0].ref);
    let fragment = combined.fragment;
    const initialData = scope.transfer(fragment),
      initialAncestors = fragmentAncestors(initialData.applications, [rootRef]);
    const initialPorts = [rootRef, ...initialAncestors.flatMap((app) => app.premises)];
    const consumedPorts = new Map(initialPorts.map((ref) => [outputSlot(ref), ref.fact]));
    const replacements = new Map<string, FragmentRebinding>();
    // A retained proof may derive one quantity through several concrete producers.
    // When it already consumes a performed producer, its duplicate roles can
    // share that producer. An unrelated worksheet conclusion does not authorize
    // this root to change its argument; checked continuation or explicit replacement
    // owns that change. Replace replays every affected theorem and full output bundle.
    for (const ref of initialPorts) {
      const ports = frame.known.get(ref.fact);
      if (!ports?.length || ports.some((port) => sameRef(combinedIndex.required(port.ref), ref))) continue;
      const consumed = ports.find((port) => {
        const mapped = combinedIndex.required(port.ref);
        return consumedPorts.get(outputSlot(mapped)) === mapped.fact;
      });
      if (consumed) replacements.set(outputSlot(ref), { from: ref, to: consumed.ref });
    }
    const aligned = replacements.size && frame.fragment ? scope.replace(fragment, frame.fragment, [...replacements.values()]) : undefined;
    if (aligned && !aligned.ok) {
      cache.set(witness, null);
      return undefined;
    }
    const alignedIndex = aligned?.ok ? indexedRebindings(aligned.rebindings) : undefined;
    if (aligned?.ok) {
      fragment = aligned.fragment;
      rootRef = alignedIndex!.required(rootRef);
    }
    const transport = (ref: EvidenceRef) => {
      const combinedRef = combinedIndex.required(ref);
      return alignedIndex ? alignedIndex.required(combinedRef) : combinedRef;
    };
    const retainedTransport = (ref: EvidenceRef) => {
      const combinedRef = combinedIndex.required(ref);
      return alignedIndex ? alignedIndex.optional(combinedRef) : combinedRef;
    };
    const data = scope.transfer(fragment),
      ancestorApps = fragmentAncestors(data.applications, [rootRef]);
    const rootPorts = new Set([rootRef, ...ancestorApps.flatMap((app) => app.premises)].map(outputKey));
    const known = new Map<string, readonly ExplorationPort[]>();
    for (const [fact, ports] of frame.known)
      known.set(
        fact,
        ports.map((port) => ({ ...port, ref: transport(port.ref) })),
      );
    if (!frame.active.every((ref) => rootPorts.has(outputKey(transport(ref))))) {
      cache.set(witness, null);
      return undefined;
    }
    let republished: Published | string | undefined;
    if (aligned?.ok)
      try {
        republished = publishFragment(selectedFragmentData(data, [rootRef]), publications.get(witness)!, frame.aliases);
      } catch {
        owned.assertCurrent();
        cache.set(witness, null);
        return undefined;
      }
    if (typeof republished === 'string') {
      cache.set(witness, null);
      return undefined;
    }
    const publication = republished && immutable({ solution: republished.solution, evidence: republished.evidence });
    // check() normalizes this witness into the scope. Match original refs only
    // through the authenticated check result, retained when the witness is admitted.
    const originalMap = witnessRebindings.get(witness)!;
    const originalIndex = indexedRebindings(originalMap);
    const result: CompatibleFrame = {
      fragment,
      root: rootRef,
      known,
      rootPorts,
      witnessRef: (ref) => transport(originalIndex.required(ref)),
      retainedWitnessRef: (ref) => retainedTransport(originalIndex.required(ref)),
      ...(publication ? { publication } : {}),
    };
    if (
      !reserveSpeculation({
        data,
        known,
        rootPorts,
        rebindings: combined.rebindings,
        alignment: aligned?.ok ? aligned.rebindings : undefined,
        indexes: [combinedIndex.entries, alignedIndex?.entries, originalIndex.entries],
        publication,
      })
    )
      return undefined;
    cache.set(witness, result);
    return result;
  };
  const compatible = (prefix: ExplorationPrefix, witness: SchoolProofWitness): boolean =>
    !!compatibleFrame(prefix, witness) &&
    compatibleSchoolNameLedger(
      frames.get(prefix)!.aliases,
      sourceNames,
      publications.get(witness)!.aliases ?? [],
      new Set(publications.get(witness)!.evidence.proof.applications.flatMap((app) => app.introduces)),
    );
  const ready = (prefix: ExplorationPrefix, witness: SchoolProofWitness, macro: SchoolProofMacro): boolean => {
    const frame = compatibleFrame(prefix, witness);
    return Boolean(
      frame &&
      witness.projection.macros.includes(macro) &&
      macro.requires.every((port) => frame.known.get(factKey(port.claim))?.some((known) => sameRef(known.ref, frame.witnessRef(port.ref)))),
    );
  };
  const publishFragment = (
    data: import('../claim/checkedFragments').CheckedFragmentData,
    home: Published,
    aliases = frames.get(activePrefix)!.aliases,
  ): Published | string => {
    owned.assertCurrent();
    if (data.outputs.length !== 1) return 'The completed fragment needs one root';
    const key = stableKey({
      data,
      names: [...aliases.names].sort(([a], [b]) => compare(a, b)),
      authoredAliases: [...aliases.authoredAliases].sort(([a], [b]) => compare(a, b)),
    });
    const cached = fragmentPublications.get(home)?.get(key);
    if (cached) return cached.publication;
    const candidate = { root: data.outputs[0], applications: data.applications.map((app) => app.id) };
    const transfer: SchoolProofTransfer = {
      snapshot: data.snapshot,
      competition: home.competition,
      plan: home.plan,
      candidate,
      store: Object.fromEntries(data.applications.map((app) => [app.id, app])),
      limits: home.limits,
      signature: proofSemanticSignature({ applications: data.applications, root: candidate.root }),
    };
    const { outcome, pools, printed } = ask(transfer, aliases);
    const published = publishedBy(outcome, pools, printed);
    if (typeof published === 'string') return published;
    const used = new Set(published.evidence.proof.applications.flatMap((app) => app.introduces));
    if ([...aliases.names].some(([id, name]) => used.has(id) && plainName(published.evidence.names?.[id] ?? '') !== plainName(name)))
      return 'conflicting-performed-point-names';
    const publication = Object.freeze({
      ...published,
      ...immutable({
        solution: published.solution,
        evidence: published.evidence,
        limits: published.limits,
        rank: published.rank,
        aliases: published.aliases,
      }),
    });
    const entry = { key, publication };
    const counted = new Set(accounted),
      cost = approximateBytes({ recipient: home, entry }, counted),
      remaining = measureSpeculation(counted);
    // Cache saturation stops retention only; this freshly checked candidate and
    // its independent rivals still use the ordinary publication path.
    if (bytes + cost + remaining.bytes <= retentionCeilings.bytes) {
      bytes += cost;
      accounted = counted;
      speculativeBytes = remaining.bytes;
      speculativeSeen = remaining.seen;
      let cache = fragmentPublications.get(home);
      if (!cache) fragmentPublications.set(home, (cache = new Map()));
      cache.set(key, entry);
    }
    return publication;
  };

  const record = (prefix: ExplorationPrefix, history: readonly import('./types').ExplorationHistoryEvent<Language>[]) => {
    const frame = frames.get(prefix),
      home = frame?.home;
    if (!frame || !home) return { proofOrder: [], worksheet: [], superseded: [] };
    const current = compatibleFrame(prefix, home);
    if (!current) return undefined;
    const data = fragmentScope!.transfer(current.fragment),
      apps = new Map(fragmentAncestors(data.applications, [current.root]).map((app) => [app.id, app]));
    const superseded = new Set(history.flatMap((event) => (event.kind === 'replace' ? [event.replaces] : [])));
    const owner = new Map<string, number>(),
      active: number[] = [],
      worksheet: number[] = [];
    for (const [index, event] of history.entries()) {
      if (event.kind === 'choose-method' || superseded.has(index)) continue;
      const macro = home.projection.macros.find((move) => {
        const selected = current.retainedWitnessRef(move.selectedOutput);
        return (
          move.target === schoolGoalKey(event.target) &&
          choiceKeyOf(move.action) === choiceKeyOf(event.action) &&
          !!selected &&
          current.known.get(move.selectedOutput.fact)?.some((port) => sameRef(port.ref, selected))
        );
      });
      if (!macro) {
        worksheet.push(index);
        continue;
      }
      active.push(index);
      for (const id of macro.applications) {
        const app = publications.get(home)!.evidence.proof.applications.find((entry) => entry.id === id)!;
        const mapped = current.retainedWitnessRef({ app: id, output: 0, fact: factKey(app.outputs[0]) });
        if (mapped && apps.has(mapped.app) && !owner.has(mapped.app)) owner.set(mapped.app, index);
      }
      // A replacement installs a whole checked alternate subproof. Newly required
      // ancestors without an earlier performed owner belong to this replacement event.
      if (event.kind === 'replace') {
        const selected = current.witnessRef(macro.selectedOutput);
        for (const app of fragmentAncestors([...apps.values()], [selected]))
          if ((app.premises.length || app.introduces.length) && !owner.has(app.id)) owner.set(app.id, index);
      }
    }
    const dependencies = new Map(active.map((index) => [index, new Set<number>()]));
    const visit = (id: string, target: number, seen: Set<string>) => {
      if (seen.has(id)) return;
      seen.add(id);
      const from = owner.get(id);
      if (from !== undefined && from !== target) dependencies.get(target)!.add(from);
      for (const premise of apps.get(id)?.premises ?? []) visit(premise.app, target, seen);
    };
    for (const [id, index] of owner) for (const premise of apps.get(id)!.premises) visit(premise.app, index, new Set());
    const proofOrder: number[] = [],
      pending = new Set(active);
    while (pending.size) {
      const next = active.find((index) => pending.has(index) && [...dependencies.get(index)!].every((parent) => !pending.has(parent)));
      if (next === undefined) return undefined;
      pending.delete(next);
      proofOrder.push(next);
    }
    return { proofOrder, worksheet, superseded: [...superseded] };
  };

  const replacementPort = (prefix: ExplorationPrefix, witness: SchoolProofWitness, macro: SchoolProofMacro) => {
    const frame = frames.get(prefix);
    if (!frame?.fragment || !witness.projection.macros.includes(macro)) return undefined;
    const target = macro.produces.find((port) => sameRef(port.ref, macro.selectedOutput));
    if (!target || !frame.known.has(factKey(target.claim))) return undefined;
    const prior = frame.known.get(factKey(target.claim))!;
    return prior.some((port) => !sameRef(port.ref, macro.selectedOutput)) ? { frame, target } : undefined;
  };
  /** Private cache issued after the ordinary family policy/publication and exact root forest both pass. */
  interface PreparedAdmission {
    readonly publication: Published;
    readonly projection: Extract<ReturnType<typeof projectSchoolProof>, { status: 'projected' }>;
    readonly root: Extract<import('../claim/checkedFragments').CheckedFragmentResult, { ok: true }>;
    readonly retention: object;
  }
  interface ReplacementPlan {
    readonly current: CompatibleFrame;
    readonly inventory: Extract<import('../claim/checkedFragments').CheckedFragmentResult, { ok: true }>;
    readonly originalKnown: ReadonlyMap<string, readonly ExplorationPort[]>;
    readonly checked: Extract<import('../claim/checkedFragments').CheckedFragmentResult, { ok: true }>;
    readonly switched: Extract<import('../claim/checkedFragments').CheckedFragmentResult, { ok: true }>;
    readonly alternateData: import('../claim/checkedFragments').CheckedFragmentData;
    readonly home: SchoolProofWitness;
    readonly publication: Published;
    readonly admission: PreparedAdmission;
    readonly frame: Omit<Frame, 'home'>;
    readonly claims: readonly Claim[];
    readonly proofClaims: readonly Claim[];
    readonly explanation: ExplorationStepExplanation;
  }
  let replacements = new WeakMap<SchoolProofMacro, WeakMap<SchoolProofWitness, ReplacementPlan | null>>();
  const prepareReplacement = (
    prefix: ExplorationPrefix,
    alternative: SchoolProofWitness,
    macro: SchoolProofMacro,
    selectedHome?: SchoolProofWitness,
  ): ReplacementPlan | undefined => {
    if (prefix !== activePrefix) return undefined;
    const proposed = replacementPort(prefix, alternative, macro),
      scope = fragmentScope;
    if (!proposed || !scope) return undefined;
    const home = selectedHome ?? proposed.frame.home ?? witnesses.find((entry) => compatible(prefix, entry));
    if (!home || !publications.has(home)) return undefined;
    let cache = replacements.get(macro);
    if (!cache) replacements.set(macro, (cache = new WeakMap()));
    const available = (plan: ReplacementPlan) => {
      if (retained.has(proofSemanticSignature(plan.publication.evidence.proof))) return true;
      if (witnesses.length >= witnessCapacity || macros + plan.admission.projection.macros.length > retentionCeilings.macros) return false;
      replacementReserved = true;
      reservedMacros = Math.max(reservedMacros, plan.admission.projection.macros.length);
      return true;
    };
    const prior = cache.get(home);
    if (prior !== undefined) return prior && available(prior) ? prior : undefined;
    if (worksheetFull || speculationFull) return undefined;
    const refuse = () => {
      if (reserveSpeculation(macro.semanticKey)) cache!.set(home, null);
      return undefined;
    };
    try {
      const current = compatibleFrame(prefix, home);
      if (!current) return refuse();
      const published = publications.get(alternative)!;
      const ownedApplications = published.evidence.proof.applications.filter((app) => macro.applications.includes(app.id));
      const alternatePorts = ownedApplications.flatMap((app) =>
        app.outputs.map((claim, output) => ({ app: app.id, output, fact: factKey(claim) })),
      );
      const alternateData = schoolFragmentData(published.snapshot, published.evidence.proof, alternatePorts);
      const checked = scope.check(alternateData);
      if (!checked.ok) return refuse();
      const inventory = scope.check(
        selectedFragmentData(scope.transfer(current.fragment), [
          current.root,
          ...[...current.known.values()].flat().map((port) => port.ref),
        ]),
      );
      if (!inventory.ok) return refuse();
      const originalKnown = new Map(
        [...current.known].map(([fact, ports]) => [
          fact,
          ports.map((port) => ({ ...port, ref: reboundPort(port.ref, inventory.rebindings) })),
        ]),
      );
      const from = originalKnown.get(factKey(proposed.target.claim))!;
      const replacedOwners = new Set(from.map((port) => port.ref.app));
      const ports = [...originalKnown.values()]
        .flat()
        .filter((port) => replacedOwners.has(port.ref.app))
        .map((port) => {
          const counterpart = alternatePorts.find((ref) => ref.fact === port.ref.fact);
          return counterpart ? { from: port.ref, to: reboundPort(counterpart, checked.rebindings) } : undefined;
        });
      if (ports.some((port) => !port)) return refuse();
      const switched = scope.replace(
        inventory.fragment,
        checked.fragment,
        ports.filter((port) => port !== undefined),
      );
      if (!switched.ok) return refuse();
      const root = reboundPort(reboundPort(current.root, inventory.rebindings), switched.rebindings);
      const data = scope.transfer(switched.fragment),
        rootData = selectedFragmentData(data, [root]),
        currentPublication = publications.get(home)!;
      const recipients = [currentPublication, published].filter(
        (entry, index, list) =>
          entry.competition === currentPublication.competition &&
          stableKey(entry.evidence.proof.context) === stableKey(rootData.context) &&
          list.findIndex((other) => other.plan === entry.plan && other.snapshot.id === entry.snapshot.id) === index,
      );
      let publication: Published | undefined;
      for (const recipient of recipients) {
        const attempt = publishFragment(rootData, recipient);
        if (typeof attempt !== 'string' && !attempt.evidence.derivation?.gaps.length) {
          publication = {
            ...attempt,
            ...immutable({
              evidence: attempt.evidence,
              solution: attempt.solution,
              limits: attempt.limits,
              rank: attempt.rank,
              aliases: attempt.aliases,
            }),
          };
          break;
        }
      }
      if (!publication) return refuse();
      const projection = projectSchoolProof({
        snapshot: publication.snapshot,
        proof: publication.evidence.proof,
        rules: publication.rules,
        maxMacros: limits.macros,
      });
      if (projection.status !== 'projected') return refuse();
      const rootFragment = scope.check(
        schoolFragmentData(publication.snapshot, publication.evidence.proof, [publication.evidence.proof.root]),
      );
      if (!rootFragment.ok) return refuse();
      const admission = {
        publication,
        root: rootFragment,
        projection,
        retention: {
          evidence: publication.evidence,
          solution: publication.solution,
          projection,
          fragment: scope.transfer(rootFragment.fragment),
          aliases: publication.aliases,
        },
      };
      const aliases = extendSchoolNameLedger(
        frames.get(prefix)!.aliases,
        alternateData.applications.flatMap((app) => app.introduces),
        sourceNames,
        new Map(Object.entries(publication.evidence.names ?? {})),
        publication.aliases ?? [],
      );
      if (!aliases) return refuse();
      const known = new Map<string, readonly ExplorationPort[]>();
      for (const [fact, ports] of originalKnown)
        known.set(
          fact,
          ports.map((port) => ({ ...port, ref: reboundPort(port.ref, switched.rebindings) })),
        );
      const closure = new Set(alternateData.applications.map((app) => app.id)),
        seenMoves = new Set<string>();
      const lines: string[] = [],
        notes: string[] = [],
        drawing: { id: string; name: string; position: import('../../math/vec3').V3 }[] = [];
      const visible = new Set([...givens.map(factKey), ...known.keys()]);
      for (const move of alternative.projection.macros) {
        const key = stableKey(move.applications);
        if (seenMoves.has(key) || !move.applications.every((id) => closure.has(id))) continue;
        seenMoves.add(key);
        const explanation = alternative.explain(move, visible, { prefix, names: aliases.names });
        lines.push(...explanation.lines);
        notes.push(explanation.note);
        drawing.push(...(explanation.drawing?.points ?? []));
        for (const port of move.produces) {
          const ref = reboundPort(reboundPort(port.ref, checked.rebindings), switched.rebindings),
            fact = factKey(port.claim);
          const prior = known.get(fact) ?? [];
          if (!prior.some((old) => sameRef(old.ref, ref))) known.set(fact, [...prior, { ...port, ref }]);
          visible.add(fact);
        }
      }
      const forest = scope.check(
        selectedFragmentData(
          data,
          [...known.values()].flat().map((port) => port.ref),
        ),
      );
      if (!forest.ok) return refuse();
      const mapped = new Map(
        [...known].map(([fact, ports]) => [fact, ports.map((port) => ({ ...port, ref: reboundPort(port.ref, forest.rebindings) }))]),
      );
      const rootPorts = new Set([root, ...fragmentAncestors(data.applications, [root]).flatMap((app) => app.premises)].map(outputKey));
      const active = [...mapped.values()]
        .flat()
        .filter((port) => rootPorts.has(outputKey(port.ref)))
        .map((port) => port.ref);
      const frame = { known: mapped, fragment: forest.fragment, active, aliases };
      const claims = [...mapped.values()].flat().map((port) => port.claim);
      const proofClaims = [...mapped.values()]
        .flat()
        .filter((port) => active.some((ref) => sameRef(ref, port.ref)))
        .map((port) => port.claim);
      const explanation = immutable({
        note: [...new Set(notes.filter(Boolean))].join(' '),
        premises: [],
        lines: [...new Set(lines)],
        ...(drawing.length ? { drawing: { points: [...new Map(drawing.map((point) => [point.id, point])).values()] } } : {}),
      });
      const result = {
        current,
        inventory,
        originalKnown,
        checked,
        switched,
        alternateData,
        home,
        publication,
        admission,
        frame,
        claims,
        proofClaims,
        explanation,
      };
      if (
        !reserveSpeculation({
          forest: scope.transfer(switched.fragment),
          rebindings: switched.rebindings,
          inventory: originalKnown,
          publication,
          admission,
          frame,
          worksheet: scope.transfer(forest.fragment),
          claims,
          proofClaims,
          explanation,
        })
      )
        return refuse();
      if (!available(result)) return refuse();
      cache.set(home, result);
      return result;
    } catch {
      owned.assertCurrent();
      return refuse();
    }
  };
  const replace = (prefix: ExplorationPrefix, alternative: SchoolProofWitness, macro: SchoolProofMacro, home?: SchoolProofWitness) => {
    owned.assertCurrent();
    const prepared = prepareReplacement(prefix, alternative, macro, home),
      scope = fragmentScope;
    if (!prepared || !scope) return undefined;
    const { publication: fresh } = prepared;
    const signature = proofSemanticSignature(fresh.evidence.proof);
    let final = witnesses.find((entry) => entry.id === signature);
    if (!final) {
      const admitted = admit(fresh, true, true, prepared.admission);
      if (typeof admitted === 'string') return undefined;
      final = admitted.witness;
    }
    const token = Object.freeze({});
    frames.set(token, { ...prepared.frame, home: final });
    return { prefix: token, witness: final, claims: prepared.claims, proofClaims: prepared.proofClaims, explanation: prepared.explanation };
  };

  const adopt = (transfers: readonly SchoolProofTransfer[]): SchoolProofAdoption => {
    owned.assertCurrent();
    const refused: string[] = [];
    let adopted = 0,
      saturated = false;
    for (const transfer of transfers) {
      if (witnesses.length + (replacementReserved ? 1 : 0) >= witnessCapacity) {
        saturated = true;
        break;
      }
      if (retained.has(transfer.signature)) continue;
      // Reject missing concrete payloads before independent declaration reconstruction; this grants no proof authority.
      let hasPayload = false;
      try {
        const { candidate, store } = transfer;
        const root = Object.hasOwn(store, candidate.root.app) ? store[candidate.root.app] : undefined;
        hasPayload = Boolean(
          root &&
          candidate.applications.includes(candidate.root.app) &&
          candidate.applications.every((id) => Object.hasOwn(store, id)) &&
          root.outputs[candidate.root.output] &&
          factKey(root.outputs[candidate.root.output]) === candidate.root.fact,
        );
      } catch {
        /* The ordinary receiver never sees malformed concrete payloads. */
      }
      if (!hasPayload) {
        refused.push('invalid-transfer');
        continue;
      }
      const { outcome, pools, printed } = ask(transfer);
      const published = publishedBy(outcome, pools, printed);
      const made = typeof published === 'string' ? published : admit(published, true);
      if (typeof made !== 'string') adopted++;
      else if (made === 'capacity') {
        saturated = true;
        break;
      } else if (made !== 'duplicate') refused.push(made);
    }
    stops.push(...refused.map((reason) => `adopt:${reason}`));
    return { adopted, refused, saturated };
  };

  const provider: SchoolProofProvider = {
    language: Object.freeze({ profile: SCHOOL_PROOF_EXPLORATION_PROFILE, actions: SCHOOL_PROOF_EXPLORATION_ACTIONS }),
    acquisition: 'prefix-compatible',
    generativeContinuation: 'checked-ordinary-continuation',
    selectWitness: (compatible) => selectImprovedWitness(compatible, (witness) => publications.get(witness)?.rank),
    prefix: {
      initial,
      activate(prefix) {
        if (!frames.has(prefix)) throw Error('Unknown worksheet prefix');
        activePrefix = prefix;
        replacementReserved = false;
        reservedMacros = 0;
        replacements = new WeakMap();
        compatibility = new WeakMap();
        speculative = new Set();
        speculativeSeen = new Set(accounted);
        speculativeBytes = 0;
        speculationFull = false;
        worksheetFull = bytes >= retentionCeilings.bytes;
      },
      compatible,
      ready,
      announce(prefix, witness, macro) {
        const frame = frames.get(prefix);
        if (!frame || !compatible(prefix, witness) || !witness.projection.macros.includes(macro)) return undefined;
        const aliases = extendSchoolNameLedger(
          frame.aliases,
          macro.introduces ?? [],
          sourceNames,
          names,
          publications.get(witness)!.aliases ?? [],
        );
        if (!aliases || !reserveWorksheet(aliases)) return undefined;
        const token = Object.freeze({});
        frames.set(token, { ...frame, aliases, home: witness });
        return token;
      },
      record,
      canReplace: (prefix, witness, macro, home) => !!prepareReplacement(prefix, witness, macro, home),
      replace,
      extend(prefix, witness, macro) {
        const frame = frames.get(prefix);
        if (!frame || !ready(prefix, witness, macro)) return undefined;
        const prepared = compatibleFrame(prefix, witness)!;
        const known = new Map(prepared.known);
        for (const port of macro.produces) {
          const mapped = { ...port, ref: prepared.witnessRef(port.ref) },
            key = factKey(port.claim),
            old = known.get(key) ?? [];
          if (!old.some((entry) => sameRef(entry.ref, mapped.ref))) known.set(key, [...old, mapped]);
        }
        const outputs = [...known.values()].flat().map((port) => port.ref);
        const checked = fragmentScope!.check(selectedFragmentData(fragmentScope!.transfer(prepared.fragment), outputs));
        if (!checked.ok) return undefined;
        const mapped = new Map(
          [...known].map(([key, ports]) => [key, ports.map((port) => ({ ...port, ref: reboundPort(port.ref, checked.rebindings) }))]),
        );
        const token = Object.freeze({});
        const aliases = extendSchoolNameLedger(
          frame.aliases,
          macro.introduces ?? [],
          sourceNames,
          names,
          publications.get(witness)!.aliases ?? [],
        );
        if (!aliases || !reserveWorksheet({ mapped, aliases, forest: fragmentScope!.transfer(checked.fragment) })) return undefined;
        frames.set(token, {
          known: mapped,
          aliases,
          fragment: checked.fragment,
          active: [...mapped.values()]
            .flat()
            .filter((port) => prepared.rootPorts.has(outputKey(port.ref)))
            .map((port) => port.ref),
          home: witness,
        });
        return token;
      },
    },
    input: request.input,
    locale,
    limits,
    get pendingGoal() {
      return pendingDistance?.goal;
    },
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
    get givens() {
      return givens;
    },
    get retention() {
      return { witnesses: witnesses.length, macros, bytes: bytes + speculativeBytes };
    },
    get constructed() {
      const result = new Map<string, string>();
      let ledger = frames.get(activePrefix)!.aliases;
      for (const point of constructions.keys()) {
        const next = extendSchoolNameLedger(ledger, [point], sourceNames, names, [...namedAliases.values()]);
        if (next) {
          ledger = next;
          result.set(point, displayName(ledger.names.get(point) ?? sourceNames.get(point) ?? names.get(point) ?? point));
        }
      }
      return result;
    },
    adoptArgument(argument) {
      if (!acyclic || !storedKind) return { adopted: 0, refused: ['unsupported-argument-language'], saturated: false };
      const restored = reconstructArgument(storedKind, input, argument, createArgumentOperation());
      if (restored.status !== 'published') return { adopted: 0, refused: [`restore:${restored.status}`], saturated: false };
      return adopt([
        {
          ...restored.transfer,
          competition: stableKey([restored.transfer.plan]),
          signature: proofSemanticSignature(restored.diagnostics.proof),
        },
      ]);
    },
    sameChoice: (first, second) => choiceKeyOf(first) === choiceKeyOf(second),
    builds: (action) => choiceInfos.get(action)?.introduces ?? [],
    goalOf: schoolGoalOf,
    goalKey: schoolGoalKey,
    choiceKey: (macro) => choiceKeyOf(macro.action),
    factText,
    goalPresentation,
    actionPresentation,
    stated(claim, { known, produced, offered }) {
      if (produced) {
        if (announced.has(factKey(claim))) return [claim];
        // What a construction yields is no preview of it: a claim about the points it builds waits until they are built.
        if (claimPoints(claim, naming).some((point) => produced.introduces?.includes(point) && unbuilt(point, known))) return [];
        // A conclusion that names a point only another proof builds belongs to that proof's board, not to this path.
        const own = builtIn.get(produced);
        if (own && claimPoints(claim, naming).some((point) => constructions.has(point) && !own.has(point))) return [];
      }
      return statedThrough(claim, known, offered);
    },
    distinguish: (members, known, presentation) =>
      distinguishChoices(
        members.map((member) => {
          const info = infoFor(member.action, { ...(presentation ?? { prefix: activePrefix }), macro: member.macro });
          return { ...member, premises: info?.premises ?? [], ideas: info?.ideas ?? [] };
        }),
        boardNaming(known, [], presentation),
        locale,
      ),
    assertCurrent: owned.assertCurrent,
    advance() {
      owned.assertCurrent();
      if (status !== 'pending') return;
      if (!limits.jobs || !limits.witnesses) {
        stops.push('provider-budget');
        finish();
        return;
      }
      jobs++;
      let seed: SchoolProofTransfer | undefined;
      if (selectedArgument) {
        if (!storedKind) { stops.push('restore:unsupported-kind'); finish(); return; }
        const restored = reconstructArgument(storedKind, input, selectedArgument, createArgumentOperation());
        if (restored.status !== 'published' || !restored.diagnostics.snapshot) {
          stops.push(`restore:${restored.status}`);
          finish();
          return;
        }
        const proof = restored.diagnostics.proof;
        seed = { ...restored.transfer, competition: stableKey([restored.transfer.plan]), signature: proofSemanticSignature(proof) };
      }
      const { outcome, pools, printed } = ask(seed);
      const refuse = (reason: string) => {
        stops.push(`published:${reason}`);
        pendingDistance = pendingSchoolDistance(request);
        if (pendingDistance) {
          primary = pendingDistance.primary;
          for (const [id, plane] of Object.entries(pendingDistance.snapshot.planes)) {
            if ('triple' in plane) planes.set(id, plane.displayOrder ?? plane.triple);
            else definitions.set(id, planeDefOf(plane.definition));
          }
        }
        finish();
      };
      const published = publishedBy(outcome, pools, printed);
      if (typeof published === 'string') return refuse(published);
      const first = admit(published, false);
      if (typeof first === 'string') return refuse(first);
      if (outcome.ok) reference = outcome.solution;
      finish();
    },
    searchJob({ prefix, commitments, replaceGoal }) {
      const frame = frames.get(prefix);
      if (
        !frame ||
        primary === undefined ||
        (replaceGoal &&
          ![...frame.known.values()].flat().some((port) => schoolGoalKey(schoolGoalOf(port.claim)) === schoolGoalKey(replaceGoal)))
      )
        return undefined;
      const required: SchoolProofAction[] = [];
      for (const commitment of commitments) {
        const action = choiceActions.get(commitment.choiceKey);
        if (!action) return undefined;
        required.push(action);
      }
      const eligible = witnesses.filter(
        (witness) =>
          (replaceGoal || compatible(prefix, witness)) &&
          required.every((action) => performsAction(actionRegions(proofs.get(witness)!), action)),
      );
      const offered = new Set<string>();
      for (const witness of eligible) {
        for (const key of footprints.get(witness)!) offered.add(key);
        for (const macro of witness.projection.macros) offered.add(choiceContentKey(macro));
      }

      return {
        ...(acyclic ? { proofLanguage: 'acyclic-program-v1' as const } : {}),
        primary,
        root: witnesses[0]?.projection.rootGoal ?? schoolGoalKey(pendingDistance!.goal),
        performed: replaceGoal ? [] : frame.active,
        ...(replaceGoal ? { replacement: replaceGoal } : {}),
        ...(frame.fragment
          ? { continuation: [{ ...fragmentScope!.transfer(frame.fragment), required: replaceGoal ? [] : frame.active }] }
          : {}),
        required,
        known: [...retained],
        offered: [...offered],
        incumbents: eligible.flatMap((witness) => publications.get(witness)?.rank ?? []),
        retention: { witnesses: witnesses.length, macros, bytes: bytes + speculativeBytes },
        ...(recovery ? { retentionCeilings } : {}),
      };
    },
    adopt,
  };
  return Object.freeze(provider);
}

const sessions = new WeakMap<object, SchoolProofProvider>();
/** The provider behind a session this module created; sessions of other providers are unknown to it. */
export function schoolProofProviderOf(session: SolutionExploration<any>): SchoolProofProvider | undefined {
  return sessions.get(session);
}
export function registerSchoolProofSession(session: SolutionExploration<Language>, provider: SchoolProofProvider): void {
  sessions.set(session, provider);
}
