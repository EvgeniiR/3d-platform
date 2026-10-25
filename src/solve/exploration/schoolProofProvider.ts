/**
 * The generic guided-exploration provider over any checked ordinary school proof. Witnesses are complete proofs the
 * ordinary solve retains in its competitions. The first is the ordinary solve's own published proof; every other is
 * adopted from data a search transferred, published by the ordinary solve itself: the competition that would have
 * retained it replays it freshly and its family finalizes it and prints it as it prints any proof, so every published
 * solution, answer and explanation is the ordinary one.
 */
import type { SolutionExploration } from './types';
import { displayName } from '../../math/format';
import { formatPlane, type PlaneDef } from '../../model/planeRef';
import { PLAIN_SCALE } from '../../math/dimension';
import type { CompetitionPool } from '../claim/competition';
import { withCompetitionScope } from '../claim/competitionScope';
import { factKey, immutable } from '../claim/identity';
import { valueFreeKey } from '../claim/valueFree';
import { proofSemanticSignature } from '../claim/proofQuality';
import type { Claim, EvidenceRef, ProofSnapshot, ReplayedProof } from '../claim/types';
import { solve } from '../solvers';
import { answerKey, type Solution, type SolveOutcome, type SolveProofDiagnostics } from '../types';
import { ownExplorationRequest } from './admission';
import { admittedLimits } from './limits';
import type {
  ExplorationKnownFacts,
  ExplorationMacro,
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
import type { SchoolProofRetention, SchoolProofSearchJob, SchoolProofTransfer } from './schoolProofSearchTypes';
import {
  claimPoints,
  planeDefinitionPoints,
  planeDefOf,
  planeName,
  schoolActionPresentation,
  schoolFactText,
  schoolGoalPresentation,
  type SchoolChoiceInfo,
  type SchoolProofNaming,
} from './schoolProofText';
import { schoolConstructionTitle } from './schoolProofNames';
import { choiceContentKey, distinguishChoices } from './schoolProofDistinguish';
import type { ExplorationPresentation } from './types';
import { publicationOf } from './schoolProofTransfer';
import { tr } from '../../i18n/messages';
import { EXPLORATION_LIMITS, type ExplorationRequest } from './types';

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
   * perform every unperformed choice made on it. Undefined while the provider has no admitted proof.
   */
  searchJob(path: {
    readonly prefix: ExplorationPrefix;
    readonly commitments: readonly { readonly goal: Language['goal']; readonly choiceKey: string }[];
  }): SchoolProofSearchJob | undefined;
  /**
   * Re-checks proofs transferred as data and installs each one that passes: the competition's verifier replays it
   * against the provider's own source and rules, the family finalizes it and the solve's publication is applied.
   */
  adopt(transfers: readonly SchoolProofTransfer[]): SchoolProofAdoption;
}

interface Frame {
  /** Every performed conclusion by its fact, with each checked producer it came from. */
  readonly known: ReadonlyMap<string, readonly ExplorationPort[]>;
}
interface Published {
  readonly solution: Solution;
  readonly evidence: Evidence;
  readonly competition: string;
  readonly snapshot: ProofSnapshot;
}

const sameRef = (a: EvidenceRef, b: EvidenceRef) => a.app === b.app && a.output === b.output && a.fact === b.fact;
const outputKey = (ref: EvidenceRef) => `${ref.app}:${ref.output}:${ref.fact}`;

export function createSchoolProofProvider(original: ExplorationRequest): SchoolProofProvider {
  const owned = ownExplorationRequest(original),
    request = owned.request,
    { input, kind } = request,
    limits = admittedLimits(request),
    locale = owned.locale,
    scale = input.scale ?? PLAIN_SCALE;
  // The default witness limit is the native profile's bounded sample; only a request that lowers it lowers this capacity.
  const witnessCapacity = limits.witnesses === EXPLORATION_LIMITS.witnesses ? RETENTION_CEILINGS.witnesses : limits.witnesses;
  const stops: string[] = [],
    witnesses: SchoolProofWitness[] = [];
  const frames = new WeakMap<ExplorationPrefix, Frame>();
  const initial: ExplorationPrefix = Object.freeze({});
  frames.set(initial, { known: new Map() });
  let jobs = 0,
    status: ExplorationProvider<Language>['status'] = 'pending',
    primary: string | undefined,
    reference: Solution | undefined,
    givens: readonly Claim[] = [],
    macros = 0,
    bytes = 0;
  const retained = new Set<string>();
  let accounted = new Set<object>();
  /** The solve's heavy preparations, built once for the admission and every re-check of the session. */
  const preparations = new Map<string, unknown>();
  /** The footprint and proof of each retained witness, for the method choices a path already offers. */
  const footprints = new WeakMap<SchoolProofWitness, readonly string[]>();
  const proofs = new WeakMap<SchoolProofWitness, ReplayedProof>();

  // Names are gathered from the scene and from each retained proof; ids are semantic, so entries never conflict.
  const names = new Map<string, string>(input.scene?.points.map((point) => [point.id, point.name]) ?? []);
  const planes = new Map<string, readonly string[]>();
  /** The planes given by parallelism, named as the statement names them. */
  const definitions = new Map<string, PlaneDef>();
  const naming: SchoolProofNaming = {
    point: (id) => displayName(names.get(id) ?? id),
    plane: (id) => planes.get(id),
    defined: (id) => {
      const def = definitions.get(id);
      if (!def) return undefined;
      const point = (at: string) => displayName(names.get(at) ?? at);
      const text = formatPlane(def, { point, line: (a, b) => point(a) + point(b), plane: (refs) => refs.map(point).join('') }, 'field');
      return { text, points: planeDefinitionPoints(def) };
    },
  };
  const learn = (snapshot: ProofSnapshot, printed: Readonly<Record<string, string>> | undefined) => {
    for (const [id, record] of Object.entries(snapshot.points)) if (record.name && !names.has(id)) names.set(id, record.name);
    for (const [id, name] of Object.entries(printed ?? {})) if (!names.has(id)) names.set(id, name);
    for (const [id, plane] of Object.entries(snapshot.planes)) {
      if ('triple' in plane) {
        if (!planes.has(id)) planes.set(id, plane.displayOrder ?? plane.triple);
      } else if (!definitions.has(id)) definitions.set(id, planeDefOf(plane.definition));
    }
  };

  /** What names and draws each choice, from the earliest witness that offers it. */
  const choiceInfos = new Map<string, SchoolChoiceInfo & { readonly introduces: readonly string[] }>();
  /** The action that stands for each choice (by choice key). */
  const choiceActions = new Map<string, SchoolProofAction>();
  /**
   * The choice a theorem-with-binding is: the earliest witness that offers it fixes what the teacher sees of it, and every
   * action that shows the same is the same choice, so ways that differ only in how the triangle or the pair is read are one.
   */
  const choiceKeys = new Map<string, string>();
  const choiceKeyOf = (action: SchoolProofAction): string => choiceKeys.get(schoolChoiceKey(action)) ?? schoolChoiceKey(action);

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
  const boardNaming = (known?: ExplorationKnownFacts, own: readonly string[] = []): SchoolProofNaming =>
    known ? { ...naming, built: (id) => own.includes(id) || !unbuilt(id, known) } : naming;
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
  const goalPresentation = (goal: SchoolProofAction['target'], known?: ExplorationKnownFacts): ExplorationPresentation => {
    const point = announcedGoal.get(schoolGoalKey(goal))?.find((entry) => !known || unbuilt(entry, known));
    if (point === undefined) return schoolGoalPresentation(goal, boardNaming(known), locale);
    const shown = boardNaming(known, [point]);
    const base = schoolGoalPresentation(goal, shown, locale);
    return {
      ...base,
      title: schoolConstructionTitle(goal.claim, point, {
        points: (ids) => ids.map((id) => shown.point(id)).join(''),
        plane: (id) => planeName(shown, id),
      }),
      operation: 'construct',
    };
  };
  const actionPresentation = (action: SchoolProofAction, known?: ExplorationKnownFacts): ExplorationPresentation => {
    const info = choiceInfos.get(schoolChoiceKey(action));
    if (!info)
      return {
        title: schoolActionPresentation({ action, stepTitle: tr('Шаг решения', [], locale), premises: [], theorems: [] }, naming, locale)
          .title,
      };
    const builds = announcedGoal.get(schoolGoalKey(action.target))?.find((point) => info.introduces.includes(point));
    return schoolActionPresentation({ ...info, ...(builds !== undefined ? { builds } : {}) }, boardNaming(known, info.introduces), locale);
  };
  const finish = () => {
    status = witnesses.length ? 'ready' : 'inconclusive';
  };

  /**
   * The ordinary solve of the request, observed through its competitions' pools. With an `inject`ed transfer it searches
   * nothing: the transferred proof is replayed and published by the competition and family that would have retained it.
   */
  const ask = (inject?: SchoolProofTransfer) => {
    const pools: { readonly pool: CompetitionPool; readonly competition: string }[] = [];
    const outcome = withCompetitionScope(
      {
        id: inject ? 'explore:adopt' : 'explore:collect',
        preparations,
        collect: (pool, competition) => void pools.push({ pool, competition }),
        ...(inject ? { inject: (competition: string) => (competition === inject.competition ? inject : undefined) } : {}),
      },
      () => solve(kind, request.input),
    );
    owned.assertCurrent();
    return { outcome, pools };
  };
  /** What the ordinary solve published, with the competition and source frame of its proof, or why it published none. */
  const publishedBy = (
    outcome: SolveOutcome,
    pools: readonly { readonly pool: CompetitionPool; readonly competition: string }[],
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
    if (!home || !snapshot) return 'no-source-frame';
    let names = evidence.names;
    if (!names) {
      // A family that does not retain its printed names still finalizes them in the competition's candidate.
      try {
        names = publicationOf(entry?.finalize?.())?.rendered.names;
      } catch {
        names = undefined;
      }
    }
    return {
      solution: outcome.solution,
      evidence: names && !evidence.names ? { ...evidence, names } : evidence,
      competition: home.competition,
      snapshot,
    };
  };

  /** The witness a published proof makes, or the reason it makes none. */
  const admit = (
    published: Published,
    gapFree: boolean,
  ): { readonly witness: SchoolProofWitness; readonly proof: ReplayedProof } | string => {
    const { solution, evidence, snapshot } = published;
    if (gapFree && evidence.derivation?.gaps.length) return 'publication-gaps';
    const signature = proofSemanticSignature(evidence.proof);
    if (retained.has(signature)) return 'duplicate';
    if (reference && answerKey(reference) !== answerKey(solution)) return 'answer-mismatch';
    const projection = projectSchoolProof({
      proof: evidence.proof,
      snapshot,
      blocks: evidence.blocks,
      stepIds: solution.steps.map((step) => step.id),
      maxMacros: limits.macros,
    });
    if (projection.status !== 'projected') return `unsupported:${projection.reason}`;
    if (witnesses.length && projection.rootGoal !== witnesses[0].projection.rootGoal) return 'root-mismatch';
    if (witnesses.length >= witnessCapacity || macros + projection.macros.length > RETENTION_CEILINGS.macros) return 'capacity';
    const counted = new Set(accounted),
      cost = approximateBytes({ evidence, solution, projection }, counted);
    if (bytes + cost > RETENTION_CEILINGS.bytes) return 'capacity';
    accounted = counted;
    learn(snapshot, evidence.names);
    const stepOf = new Map<string, string>();
    for (const [id, owned] of Object.entries(evidence.blocks)) for (const app of owned) stepOf.set(app, id);
    const steps = new Map(solution.steps.map((step) => [step.id, step]));
    const stepFor = (macro: ExplorationMacro<Language>) => steps.get(stepOf.get(macro.applications[0])!)!;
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
      const key = schoolChoiceKey(macro.action);
      if (!choiceKeys.has(key)) choiceKeys.set(key, choiceContentKey(macro));
      if (!choiceActions.has(choiceKeys.get(key)!)) choiceActions.set(choiceKeys.get(key)!, macro.action);
      if (!choiceInfos.has(key))
        choiceInfos.set(key, {
          action: macro.action,
          stepTitle: stepFor(macro).title,
          premises: [...macro.requires.map((port) => port.claim), ...(macro.sourceRequires ?? []).map((entry) => entry.claim)],
          theorems: (macro.basis ?? []) as SchoolChoiceInfo['theorems'],
          introduces: macro.introduces ?? [],
        });
      for (const port of macro.produces) {
        const claimKey = factKey(port.claim),
          points = macro.introduces ?? [],
          old = builtWith.get(claimKey);
        builtWith.set(claimKey, old === undefined ? points : old.length && points.length ? old : []);
      }
    }
    const witness: SchoolProofWitness = Object.freeze({
      id: signature,
      projection,
      explain(macro: SchoolProofMacro, known: ReadonlySet<string>) {
        owned.assertCurrent();
        const step = stepFor(macro);
        const premises = [...macro.requires.map((port) => port.claim), ...(macro.sourceRequires ?? []).map((entry) => entry.claim)]
          .filter((claim) => known.has(factKey(claim)))
          .map((claim) => factText(claim))
          .filter(Boolean);
        // The points the macro builds are drawn where the printed step draws them, under the name the board gives them.
        const points = (macro.introduces ?? []).flatMap((id) => {
          const name = naming.point(id);
          const cue = step.cues.find((entry) => entry.kind === 'point' && entry.label === name);
          return cue?.kind === 'point' ? [{ id, name, position: cue.at }] : [];
        });
        return immutable({ note: step.note ?? '', premises, lines: step.lines, ...(points.length ? { drawing: { points } } : {}) });
      },
      publish(requirements: ReadonlyMap<string, string>) {
        owned.assertCurrent();
        for (const [target, semantic] of requirements)
          if (!projection.macros.some((macro) => macro.target === target && macro.semanticKey === semantic))
            throw Error('A committed step is not part of this proof');
        return immutable({ solution, evidence });
      },
    });
    witnessOutputs.set(
      witness,
      new Set(
        [
          evidence.proof.root,
          ...evidence.proof.applications.flatMap((app) => app.premises),
          ...projection.macros.flatMap((macro) => macro.produces.map((port) => port.ref)),
        ].map(outputKey),
      ),
    );
    footprints.set(witness, choiceFootprint(evidence.proof));
    proofs.set(witness, evidence.proof);
    retained.add(signature);
    witnesses.push(witness);
    macros += projection.macros.length;
    bytes += cost;
    primary ??= published.competition;
    const merged = new Map(givens.map((claim) => [factKey(claim), claim]));
    for (const claim of projection.givens) merged.set(factKey(claim), claim);
    givens = Object.freeze([...merged.values()]);
    return { witness, proof: evidence.proof };
  };
  const factText = (claim: Claim): string => {
    const text = schoolFactText(claim, naming, scale, locale);
    if (text) return text;
    return `\\text{${schoolGoalPresentation(schoolGoalOf(claim), naming, locale).title}}`;
  };

  /** The conclusions (producer, output index, fact) a witness's proof actually consumes, root included. */
  const witnessOutputs = new WeakMap<SchoolProofWitness, ReadonlySet<string>>();
  const compatible = (prefix: ExplorationPrefix, witness: SchoolProofWitness): boolean => {
    const frame = frames.get(prefix);
    if (!frame) return false;
    // Every performed conclusion keeps its exact checked producer and is consumed by the proof that is published.
    const exact = witnessOutputs.get(witness);
    return Boolean(exact) && [...frame.known.values()].flat().every((port) => exact!.has(outputKey(port.ref)));
  };
  const ready = (prefix: ExplorationPrefix, witness: SchoolProofWitness, macro: SchoolProofMacro): boolean => {
    const frame = frames.get(prefix);
    return Boolean(
      frame &&
      witness.projection.macros.includes(macro) &&
      compatible(prefix, witness) &&
      macro.requires.every((port) => frame.known.get(factKey(port.claim))?.some((known) => sameRef(known.ref, port.ref))),
    );
  };

  const adopt = (transfers: readonly SchoolProofTransfer[]): SchoolProofAdoption => {
    owned.assertCurrent();
    const refused: string[] = [];
    let adopted = 0,
      saturated = false;
    for (const transfer of transfers) {
      if (witnesses.length >= witnessCapacity) {
        saturated = true;
        break;
      }
      if (retained.has(transfer.signature)) continue;
      const { outcome, pools } = ask(transfer);
      const published = publishedBy(outcome, pools);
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
    prefix: {
      initial,
      compatible,
      ready,
      extend(prefix, witness, macro) {
        const frame = frames.get(prefix);
        if (!frame || !ready(prefix, witness, macro)) return undefined;
        const known = new Map(frame.known);
        for (const port of macro.produces) {
          const key = factKey(port.claim),
            old = known.get(key) ?? [];
          if (!old.some((entry) => sameRef(entry.ref, port.ref))) known.set(key, [...old, port]);
        }
        const token = Object.freeze({});
        frames.set(token, { known });
        return token;
      },
    },
    input: request.input,
    locale,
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
    get givens() {
      return givens;
    },
    get retention() {
      return { witnesses: witnesses.length, macros, bytes };
    },
    get constructed() {
      return new Map([...constructions.keys()].map((point) => [point, naming.point(point)]));
    },
    sameChoice: (first, second) => choiceKeyOf(first) === choiceKeyOf(second),
    builds: (action) => choiceInfos.get(schoolChoiceKey(action))?.introduces ?? [],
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
    distinguish: (members, known) =>
      distinguishChoices(
        members.map((member) => ({ ...member, premises: choiceInfos.get(schoolChoiceKey(member.action))?.premises ?? [] })),
        boardNaming(
          known,
          members.flatMap((member) => choiceInfos.get(schoolChoiceKey(member.action))?.introduces ?? []),
        ),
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
      const { outcome, pools } = ask();
      const refuse = (reason: string) => {
        stops.push(`published:${reason}`);
        finish();
      };
      const published = publishedBy(outcome, pools);
      if (typeof published === 'string') return refuse(published);
      const first = admit(published, false);
      if (typeof first === 'string') return refuse(first);
      if (outcome.ok) reference = outcome.solution;
      finish();
    },
    searchJob({ prefix, commitments }) {
      const frame = frames.get(prefix);
      if (!frame || primary === undefined) return undefined;
      const required: SchoolProofAction[] = [];
      for (const commitment of commitments) {
        const action = choiceActions.get(commitment.choiceKey);
        if (!action) return undefined;
        required.push(action);
      }
      const offered = new Set<string>();
      for (const witness of witnesses) {
        const regions = actionRegions(proofs.get(witness)!);
        if (compatible(prefix, witness) && required.every((action) => performsAction(regions, action)))
          for (const key of footprints.get(witness)!) offered.add(key);
      }
      return {
        primary,
        root: witnesses[0].projection.rootGoal,
        performed: [...frame.known.values()].flat().map((port) => port.ref),
        required,
        known: [...retained],
        offered: [...offered],
        retention: { witnesses: witnesses.length, macros, bytes },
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
