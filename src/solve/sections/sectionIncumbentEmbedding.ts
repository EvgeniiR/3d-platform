/** Fresh current section witness evidence. This does not certify F, grammar completeness or score-pruning safety. */
import { appLocale, type AppLocale } from '../../i18n/locale';
import { immutable, factKey, stableKey } from '../claim/identity';
import { decodeFiniteSupportModel, type FiniteSupportModel } from '../claim/finiteSupportArena';
import { enrolledObjective } from '../claim/teachingEnrollment';
import { repeatedFactApplications, UNMEASURED_TIER } from '../claim/teachingObjective';
import { checkedTeachingQuality } from '../claim/teachingQuality';
import { replay, searchLimits } from '../claim/replay';
import { buildSchoolRenderPlan } from '../claim/render';
import { auditPublishedSolution, retainedEvidence, type PresentationRecord } from '../claim/presentationFinalize';
import type { Application, ApplicationStore, Candidate, ObjectiveRating, ReplayedProof, SearchLimits } from '../claim/types';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import type { Solution } from '../types';
import { sectionCompetitionAdmission } from './competitionAdmission';
import { createSectionFinalizer } from './finalize';
import { sectionGoalPolicy } from './goalPolicy';
import { prepareSectionSource, type PreparedSectionTask } from './prepare';
import { validateSectionRecipeInventory } from './recipeAdmission';
import { createSectionRenderPolicy } from './renderPolicy';
import { SECTION_EXTENSIONS } from './presentationContract';
import { DEFAULT_SECTION_AUXILIARIES, type SectionPlanRecipe } from './types';
import { sectionRootValueProfileView, type SectionRootValueProfile, type SectionRootValueProfileView } from './sectionRootValueProfile';

export const SECTION_INCUMBENT_LIMITS = Object.freeze({
  applications: 2048,
  outputsPerApplication: 512,
  premisesPerApplication: 512,
  outputOccurrences: 65_536,
  premiseReferences: 65_536,
  work: 200_000,
  bytes: 8 * 1024 * 1024,
  steps: 64,
  lines: 2048,
  cues: 4096,
  publishedBytes: 4 * 1024 * 1024,
});
export type SectionIncumbentLimits = { readonly [K in keyof typeof SECTION_INCUMBENT_LIMITS]: number };
export interface SectionIncumbentEmbedding {
  readonly profile: 'current-section-incumbent-v1';
}
export interface SectionIncumbentRequest {
  readonly profile: SectionRootValueProfile;
  readonly recipe: SectionPlanRecipe;
  readonly candidate: Candidate;
  /** Exactly the selected candidate Applications; an archive is not donated into the arena. */
  readonly store: ApplicationStore;
  readonly replayLimits?: Partial<SearchLimits>;
}
export interface SectionIncumbentView {
  readonly profile: SectionRootValueProfile;
  readonly rootProfile: SectionRootValueProfileView;
  readonly recipe: SectionPlanRecipe;
  readonly proof: ReplayedProof;
  readonly membership: { readonly status: 'decoded-original-arena'; readonly model: FiniteSupportModel };
  readonly replayDomain: {
    readonly provenance: 'owned-declared-current-section-defaults-v1';
    readonly baseline: SearchLimits;
    readonly limits: SearchLimits;
  };
  readonly rating: Readonly<ObjectiveRating>;
  readonly cost: number;
  readonly features: Readonly<{ ideas: number; transitions: number; arithmetic: number; construction: number }>;
  readonly repeatedFactApplications: number;
  readonly publication: {
    readonly profile: 'current-default-section-v1';
    readonly locale: AppLocale;
    readonly solution: Solution;
    readonly audit: PresentationRecord;
    readonly local: PresentationRecord;
  };
  readonly factUniverseBound: 'not-certified';
  readonly grammarCompleteness: 'not-certified';
  readonly optimization: 'not-authorized-by-incumbent-alone';
}
export type SectionIncumbentResult =
  | { readonly status: 'embedded'; readonly incumbent: SectionIncumbentEmbedding }
  | { readonly status: 'unsupported'; readonly reason: string }
  | { readonly status: 'inconclusive'; readonly reason: string };
class InvalidIncumbent extends Error {}
class IncumbentLimit extends Error {}
const embeddings = new WeakMap<
  SectionIncumbentEmbedding,
  { readonly view: SectionIncumbentView; readonly valid: () => boolean; readonly runtime: unknown }
>();
function requireIncumbent(condition: unknown, reason: string): asserts condition {
  if (!condition) throw new InvalidIncumbent(reason);
}
/** Only evidence issued after fresh private replay/rating/publication can cross this boundary. */
export function sectionIncumbentEmbeddingView(handle: SectionIncumbentEmbedding): SectionIncumbentView {
  const owned = embeddings.get(handle);
  if (!owned || !owned.valid()) throw Error('Unknown or changed current section incumbent');
  return owned.view;
}
function interrupted(error: unknown): boolean {
  if (error instanceof InvalidIncumbent) return false;
  return (
    error instanceof IncumbentLimit ||
    /budget|limit|cancel|abort|interrupt|Circular point definition/i.test(error instanceof Error ? error.message : String(error))
  );
}

export function embedSectionIncumbent(
  request: SectionIncumbentRequest,
  overrides: Partial<SectionIncumbentLimits> = {},
): SectionIncumbentResult {
  try {
    const limits = { ...SECTION_INCUMBENT_LIMITS, ...overrides };
    for (const key of Object.keys(limits) as (keyof SectionIncumbentLimits)[])
      requireIncumbent(
        Object.hasOwn(SECTION_INCUMBENT_LIMITS, key) &&
          Number.isSafeInteger(limits[key]) &&
          limits[key] >= 0 &&
          limits[key] <= SECTION_INCUMBENT_LIMITS[key],
        'Invalid section incumbent limit',
      );
    const stats = { work: 0, bytes: 0 };
    const take = (kind: 'work' | 'bytes', amount = 1) => {
      if (amount > limits[kind] - stats[kind]) throw new IncumbentLimit(kind);
      stats[kind] += amount;
    };
    const cap = (value: number, maximum: number, reason: string) => {
      if (value > maximum) throw new IncumbentLimit(reason);
    };
    const active = new WeakSet<object>();
    const scan = (value: unknown, depth = 0): void => {
      take('work');
      take('bytes', 8);
      requireIncumbent(depth <= 64, 'Incumbent data nesting');
      if (typeof value === 'string') return take('bytes', 2 * value.length);
      if (typeof value === 'bigint') {
        requireIncumbent(value < 1n << 8192n && value > -(1n << 8192n), 'Incumbent integer size');
        return take('bytes', 2 * value.toString().length);
      }
      if (value === undefined || value === null || typeof value === 'boolean') return;
      if (typeof value === 'number') return requireIncumbent(Number.isFinite(value), 'Non-finite incumbent data');
      requireIncumbent(typeof value === 'object', 'Incumbent contains non-data values');
      const object = value as object,
        array = Array.isArray(object),
        prototype = Object.getPrototypeOf(object);
      requireIncumbent(
        !active.has(object) && (prototype === (array ? Array.prototype : Object.prototype) || (!array && prototype === null)),
        'Incumbent is not plain acyclic data',
      );
      if (array) cap(object.length, 65_536, 'data array');
      active.add(object);
      let count = 0;
      for (const key in object) {
        const descriptor = Object.getOwnPropertyDescriptor(object, key);
        requireIncumbent(descriptor && 'value' in descriptor && (!array || key === String(count)), 'Incumbent accessor or array field');
        take('bytes', 2 * key.length);
        scan(descriptor.value, depth + 1);
        count++;
      }
      requireIncumbent(
        (!array || count === object.length) &&
          Object.getOwnPropertyNames(object).length === count + Number(array) &&
          Object.getOwnPropertySymbols(object).length === 0,
        'Sparse or hidden incumbent data',
      );
      active.delete(object);
    };
    const profile = request.profile,
      rootProfile = sectionRootValueProfileView(profile),
      source = rootProfile.source,
      locale = appLocale();
    scan(request.recipe);
    scan(request.candidate);
    scan(request.store);
    scan(request.replayLimits);
    cap(request.candidate.applications.length, limits.applications, 'applications');
    const storeIds = Object.keys(request.store);
    cap(storeIds.length, limits.applications, 'applications');
    requireIncumbent(
      storeIds.length === request.candidate.applications.length &&
        new Set(request.candidate.applications).size === storeIds.length &&
        request.candidate.applications.every((id) => Object.hasOwn(request.store, id)),
      'Store is not exactly the selected candidate',
    );
    let outputs = 0,
      references = 0;
    for (const id of storeIds) {
      const app = request.store[id];
      cap(app.outputs.length, limits.outputsPerApplication, 'outputs per application');
      cap(app.premises.length, limits.premisesPerApplication, 'premises per application');
      outputs += app.outputs.length;
      references += app.premises.length;
      cap(outputs, limits.outputOccurrences, 'output occurrences');
      cap(references, limits.premiseReferences, 'premise references');
    }
    const recipe = immutable(request.recipe),
      candidate = immutable(request.candidate),
      store = immutable(request.store);
    const admitted = prepareSectionSource(rootProfile.input, 'section');
    requireIncumbent(admitted.status === 'ready', 'Current original source admission failed');
    requireIncumbent(
      recipe.id === rootProfile.plan.id &&
        stableKey(recipe.question) === stableKey(admitted.question) &&
        factKey({ kind: 'section-boundary', plane: recipe.question.plane, cycle: recipe.cycle }) ===
          factKey({ kind: 'section-boundary', plane: rootProfile.plane, cycle: rootProfile.cycle }),
      'Recipe does not bind the declared profile',
    );
    validateSectionRecipeInventory(admitted, recipe);
    take('bytes', 32 * (Object.keys(source.snapshot.planes).length + Object.keys(source.snapshot.points).length));
    const sourceAuxiliaries = Object.fromEntries(
      Object.entries(source.snapshot.points).filter(([, point]) => point.origin === 'auxiliary'),
    );
    requireIncumbent(stableKey(recipe.auxiliaries) === stableKey(sourceAuxiliaries), 'Recipe auxiliaries differ from the owned source');
    requireIncumbent(
      stableKey({ ...recipe.planes, ...admitted.base.planes }) === stableKey(source.snapshot.planes),
      'Recipe planes differ from the owned source',
    );
    requireIncumbent(
      recipe.ruleIds.every((id) => source.registry.some((rule) => rule.id === id)),
      'Recipe demands a foreign current rule',
    );
    const task: PreparedSectionTask = Object.freeze({
      status: 'ready',
      input: rootProfile.input,
      context: source.context,
      question: recipe.question,
      capability: admitted.capability,
      plans: Object.freeze([
        {
          recipe,
          snapshot: source.snapshot,
          limits: Object.freeze({ goalCorners: source.snapshot.section!.goalCorners.length, auxiliaries: DEFAULT_SECTION_AUXILIARIES }),
        },
      ]),
    });
    requireIncumbent(sectionCompetitionAdmission(task) === null, 'Current section plan admission failed');
    requireIncumbent(
      !source.context.curriculum ||
        (rootProfile.plan.requiredChapters ?? []).every((chapter) => source.context.curriculum!.chapters.includes(chapter as never)),
      'Declared plan is outside the current explicit curriculum',
    );
    const baseline = Object.freeze(
      searchLimits({
        depth: source.depth,
        goalCorners: source.snapshot.section!.goalCorners.length,
        auxiliaries: DEFAULT_SECTION_AUXILIARIES,
      }),
    );
    const supplied = request.replayLimits ?? {};
    for (const key of Object.keys(supplied) as (keyof SearchLimits)[])
      requireIncumbent(
        Object.hasOwn(baseline, key) && Number.isSafeInteger(supplied[key]) && supplied[key]! >= 0 && supplied[key]! <= baseline[key],
        'Replay limits may only tighten the declared baseline',
      );
    const replayLimits = Object.freeze(searchLimits({ ...baseline, ...supplied }));
    const goalPolicy = sectionGoalPolicy(source.snapshot, source.context),
      plan = Object.freeze({ ...rootProfile.plan, goalPolicy });
    const checked = replay(source.snapshot, candidate, store, source.registry, replayLimits, SECTION_AUTHORITY, {
      context: source.context,
      goalPolicy,
    });
    if (!checked.ok) {
      if (interrupted(checked.error)) throw new IncumbentLimit(`replay: ${checked.error}`);
      throw new InvalidIncumbent(`Current replay rejected: ${checked.error}`);
    }
    const proof = immutable(checked.proof),
      apps = new Map(proof.applications.map((app) => [app.id, app]));
    const root = apps.get(proof.root.app)?.outputs[proof.root.output];
    requireIncumbent(
      root && rootProfile.goal(root) && rootProfile.equalValues(rootProfile.readValue(root)!, rootProfile.value.common),
      'Current replay root differs from the certified value',
    );
    // Index complete original bundles; neither consumed outputs nor base costs identify an edge.
    const edgeKey = (
      rule: string,
      revision: number,
      binding: unknown,
      facts: readonly string[],
      conclusions: unknown,
      introduces: readonly string[],
    ) => stableKey([rule, revision, binding, facts, conclusions, introduces]);
    const index = new Map<string, number>();
    for (const edge of source.sourceEdges) {
      take('work', 1 + edge.outputs.length + edge.premises.length);
      const key = edgeKey(
        edge.rule,
        edge.revision,
        edge.binding,
        edge.premises.map((fact) => factKey(source.facts[fact])),
        edge.conclusions,
        edge.introduces,
      );
      take('bytes', 32 + 2 * key.length);
      if (!index.has(key)) index.set(key, edge.id);
    }
    take('bytes', 64 * proof.applications.length + 16 * references);
    const nodes: { inference: number; premises: { node: number; output: number }[] }[] = [],
      nodeIds = new Map<string, number>(),
      visiting = new Set<string>();
    const visit = (app: Application): number => {
      const previous = nodeIds.get(app.id);
      if (previous !== undefined) return previous;
      take('work', 1 + app.premises.length + app.outputs.length);
      requireIncumbent(!visiting.has(app.id), 'Cyclic replayed certificate');
      visiting.add(app.id);
      const premises = app.premises.map((ref) => {
        const parent = apps.get(ref.app);
        requireIncumbent(parent, 'Missing replayed premise');
        return { node: visit(parent), output: ref.output };
      });
      const inference = index.get(
        edgeKey(
          app.rule,
          app.revision,
          app.binding,
          app.premises.map((ref) => ref.fact),
          app.outputs,
          app.introduces,
        ),
      );
      requireIncumbent(inference !== undefined, 'Current certificate is outside the exact captured arena bundles');
      const id = nodes.length;
      nodes.push({ inference, premises });
      nodeIds.set(app.id, id);
      visiting.delete(app.id);
      return id;
    };
    const rootApp = apps.get(proof.root.app)!;
    const model: FiniteSupportModel = immutable({ nodes, root: { node: visit(rootApp), output: proof.root.output } });
    requireIncumbent(nodes.length === proof.applications.length, 'Unselected replayed application');
    const membership = decodeFiniteSupportModel(rootProfile.arena, model);
    if (membership.status !== 'decoded') {
      if (membership.status === 'inconclusive') throw new IncumbentLimit(`arena membership: ${membership.reason}`);
      throw new InvalidIncumbent(`Arena membership rejected: ${membership.reason}`);
    }
    // Never read numeric evidence from the public profile objective's externally callable cache.
    const objective = enrolledObjective('section', {
      context: source.context,
      registry: source.registry,
      plans: [plan],
      incomplete: 'measured-first',
    });
    requireIncumbent(
      objective && objective.id === rootProfile.objectiveVersion && objective.incomplete === rootProfile.incomplete,
      'Current private objective unavailable',
    );
    const rated = objective.rank(plan, proof, source.registry);
    requireIncumbent(!('rejected' in rated), 'Current objective rejected the incumbent');
    requireIncumbent(
      rated.measured === true && Number.isSafeInteger(rated.cost) && rated.cost >= 0 && rated.cost < UNMEASURED_TIER,
      'Current incumbent is not a gap-free-tier measured finite bound',
    );
    const quality = checkedTeachingQuality(source.snapshot, proof, source.registry);
    requireIncumbent(
      Object.values(quality.features).every((value) => Number.isSafeInteger(value) && value >= 0),
      'Invalid current measured features',
    );
    const policy = createSectionRenderPolicy([source.snapshot]),
      renderPlan = buildSchoolRenderPlan(source.snapshot, proof, source.registry, { policy });
    const finalizer = createSectionFinalizer(task, source.registry, policy),
      finalized = finalizer(plan, proof, renderPlan);
    requireIncumbent(finalized.gaps.length === 0 && finalized.publish, 'Current local publication is unavailable or gapped');
    const published = finalized.publish();
    cap(published.steps.length, limits.steps, 'published steps');
    cap(
      published.steps.reduce((sum, step) => sum + step.lines.length, 0),
      limits.lines,
      'published lines',
    );
    cap(
      published.steps.reduce((sum, step) => sum + step.cues.length, 0),
      limits.cues,
      'published cues',
    );
    const before = stats.bytes;
    scan(published);
    cap(stats.bytes - before, limits.publishedBytes, 'published bytes');
    const audit = auditPublishedSolution(
      published,
      retainedEvidence(proof, finalized.rendered, source.snapshot, finalized.derivation),
      SECTION_EXTENSIONS,
    );
    requireIncumbent(audit.gaps.length === 0, 'Current public publication has displayed-derivation gaps');
    scan(audit);
    scan(finalized.derivation);
    requireIncumbent(
      sectionRootValueProfileView(profile) === rootProfile && appLocale() === locale,
      'Source/profile/locale changed during publication',
    );
    const view: SectionIncumbentView = Object.freeze({
      profile,
      rootProfile,
      recipe,
      proof,
      membership: Object.freeze({ status: 'decoded-original-arena', model }),
      replayDomain: Object.freeze({ provenance: 'owned-declared-current-section-defaults-v1', baseline, limits: replayLimits }),
      rating: immutable(rated),
      cost: rated.cost,
      features: immutable(quality.features),
      repeatedFactApplications: repeatedFactApplications(proof),
      publication: Object.freeze({
        profile: 'current-default-section-v1',
        locale,
        solution: immutable(published),
        audit: immutable(audit),
        local: immutable(finalized.derivation),
      }),
      factUniverseBound: 'not-certified',
      grammarCompleteness: 'not-certified',
      optimization: 'not-authorized-by-incumbent-alone',
    });
    const incumbent: SectionIncumbentEmbedding = Object.freeze({ profile: 'current-section-incumbent-v1' });
    embeddings.set(incumbent, {
      view,
      valid: () => sectionRootValueProfileView(profile) === rootProfile && appLocale() === locale,
      runtime: { objective, finalizer, renderPlan, finalized, membership },
    });
    return { status: 'embedded', incumbent };
  } catch (error) {
    return interrupted(error)
      ? { status: 'inconclusive', reason: error instanceof Error ? error.message : String(error) }
      : { status: 'unsupported', reason: error instanceof Error ? error.message : String(error) };
  }
}
