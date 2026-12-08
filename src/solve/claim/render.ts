import { observePhase } from '../observation';
import { CONSTRUCTOR_DECLARATION_RULES } from '../definitions/declarations';
import { appLocale } from '../../i18n/locale';
import { describeTeachingMotifs } from './teachingMotifs';
import { checkSchoolPresentation, prepareSchoolPresentation, schoolPresentationGraph } from './schoolPresentation';
import { isSchoolContinuationPlan, schoolPlanRootBlock } from './schoolRenderPlan';
import type {
  SchoolContinuationPlan,
  SchoolRenderPlan,
  SchoolRenderPlanOptions,
  SchoolRenderedProof,
  SchoolRenderTemplates,
} from './schoolRenderPlanTypes';
import { planeReference } from './planes';
import { commonCutIntroductions } from './commonCutIntroductions';
import { sharedVolumeComparisonStages } from './sharedVolumeComparison';
import { translatedBaseTrace } from './translatedBaseTrace';
import { regularRadiusIntroductionGroup } from './regularIntroductionGroup';
import { applicationShape, stableKey } from './identity';
import { applicationCost } from './policy';
import { claimPoints, definitionParents } from './truth';
import {
  buildGraphRenderPlan,
  renderGraphProof,
  renderFingerprint as fingerprint,
  renderTopologicalOrder as topological,
} from './renderGraph';
import type { RenderGraph, RenderNamePins, RenderScene } from './renderGraphTypes';
import type {
  AppId,
  Application,
  RenderBlock,
  BlockTemplate,
  PointId,
  ProofSnapshot,
  RenderedProof,
  RenderPlan,
  RenderPlanOptions,
  RenderPolicy,
  ReplayedProof,
  RuleRegistry,
} from './types';

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
/** Ephemeral presentation provenance: copied or serialized partitions acquire no owner. */
const issuedRenderPlans = new WeakMap<
  RenderPlan,
  {
    readonly policy: RenderPolicy;
    readonly snapshot: ProofSnapshot;
    readonly proof: ReplayedProof;
    readonly context: string;
  }
>();

function requireRender(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`Proof renderer: ${message}`);
}

type Graph = ReturnType<typeof proofGraph>;
function proofGraph(snapshot: ProofSnapshot, proof: ReplayedProof) {
  requireRender(proof.snapshot === snapshot.id, 'stale snapshot');
  for (const plane of Object.values(snapshot.planes)) {
    if (!('triple' in plane) || plane.displayOrder === undefined) continue;
    const defining = [...plane.triple].sort(compare);
    const display = [...plane.displayOrder].sort(compare);
    requireRender(
      defining.length === 3 && display.length === 3 && display.every((id, index) => id === defining[index]),
      'plane display order must be a permutation of its defining triple',
    );
  }
  const applications = new Map(proof.applications.map((app) => [app.id, app]));
  requireRender(applications.size === proof.applications.length && applications.size > 0, 'applications must be nonempty and unique');
  requireRender(applications.has(proof.root.app), 'missing root');
  const introductions = new Map<PointId, AppId>();
  for (const app of applications.values()) {
    requireRender(app.snapshot === snapshot.id, 'stale application');
    requireRender(app.introduces.length <= 1, 'one introduction per application');
    for (const point of app.introduces) {
      requireRender(snapshot.points[point]?.origin === 'auxiliary' && !introductions.has(point), 'invalid or repeated introduction');
      introductions.set(point, app.id);
    }
  }
  const dependencies = new Map<AppId, Set<AppId>>();
  const requiredIntroductions = new Map<AppId, Set<AppId>>();
  for (const app of applications.values()) {
    const deps = new Set<AppId>();
    const claims = [...app.outputs];
    for (const premise of app.premises) {
      const producer = applications.get(premise.app);
      requireRender(producer && producer.outputs[premise.output], 'missing premise');
      deps.add(premise.app);
      claims.push(producer.outputs[premise.output]);
    }
    const uses = new Set(claims.flatMap((claim) => claimPoints(snapshot, claim)));
    for (const point of app.introduces) {
      for (const parent of definitionParents(snapshot.points[point].definition)) uses.add(parent);
    }
    const required = new Set<AppId>();
    for (const point of uses) {
      requireRender(snapshot.points[point] && proof.points[point], 'missing replayed point');
      if (snapshot.points[point].origin !== 'auxiliary') continue;
      const owner = introductions.get(point);
      requireRender(owner, 'unintroduced point');
      if (owner !== app.id) required.add(owner);
    }
    dependencies.set(app.id, deps);
    requiredIntroductions.set(app.id, required);
  }
  const signatures = new Map<AppId, string>();
  const active = new Set<AppId>();
  const fingerprints = new Map<string, string>();
  const sign = (id: AppId): string => {
    const known = signatures.get(id);
    if (known) return known;
    requireRender(!active.has(id), 'cyclic application dependencies');
    active.add(id);
    const app = applications.get(id)!;
    const parents = [...dependencies.get(id)!].map(sign).sort(compare);
    const structure = stableKey([applicationShape(app), app.premises.map((ref) => [sign(ref.app), ref.output]), parents]);
    const key = fingerprint(structure);
    requireRender(!fingerprints.has(key) || fingerprints.get(key) === structure, 'semantic fingerprint collision');
    fingerprints.set(key, structure);
    signatures.set(id, key);
    active.delete(id);
    return key;
  };
  for (const id of applications.keys()) sign(id);
  const order = topological([...applications.keys()], dependencies, (id) => signatures.get(id)!);
  requireRender(order, 'cyclic application dependencies');
  // Keys of the mathematical structure alone: a line, a plane or a polygon is keyed by its set of points, however it was
  // written, and the lines hidden in the identity of a constructed point likewise. They order choices that must not follow
  // how a question was spelled; the signatures above keep identifying the applications and ordering the published blocks.
  const canonical = (value: unknown): unknown => {
    if (typeof value === 'string' && value.startsWith('aux:')) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(value.slice(4));
      } catch {
        return value;
      }
      return canonical(parsed);
    }
    if (Array.isArray(value)) return value.map(canonical).sort((a, b) => compare(stableKey(a), stableKey(b)));
    if (value && typeof value === 'object')
      return Object.fromEntries(
        Object.entries(value)
          .sort(([a], [b]) => compare(a, b))
          .map(([key, item]) => [key, canonical(item)]),
      );
    return value;
  };
  const orderKeys = new Map<AppId, string>();
  const orderKey = (id: AppId): string => {
    const known = orderKeys.get(id);
    if (known) return known;
    const app = applications.get(id)!;
    const key = fingerprint(
      stableKey([
        app.rule,
        canonical(JSON.parse(applicationShape(app))),
        app.premises.map((ref) => [orderKey(ref.app), ref.output]).sort(),
      ]),
    );
    orderKeys.set(id, key);
    return key;
  };
  for (const id of order) orderKey(id);
  const ancestry = new Map<AppId, Set<AppId>>();
  for (const id of order) {
    const parents = new Set(dependencies.get(id));
    for (const parent of dependencies.get(id)!) for (const ancestor of ancestry.get(parent)!) parents.add(ancestor);
    requireRender(
      [...requiredIntroductions.get(id)!].every((parent) => parents.has(parent)),
      'introduction is outside premise ancestry',
    );
    ancestry.set(id, parents);
  }
  return { applications, dependencies, signatures, orderKeys, order, introductions, ancestry };
}

/** Structural bounds complement the consumer policy's mathematical grouping schemas. */
function checkedIntroductions(
  snapshot: ProofSnapshot,
  graph: Graph,
  applications: readonly AppId[],
  grouped: boolean,
  relatedIntroductions: (points: readonly string[]) => boolean,
): void {
  const introduced = applications.flatMap((id) => graph.applications.get(id)!.introduces);
  if (!grouped) {
    requireRender(introduced.length <= 1, 'one introduction per ungrouped block');
    return;
  }
  if (introduced.length <= 1 || relatedIntroductions(introduced)) return;
  if (
    !snapshot.section &&
    regularRadiusIntroductionGroup(
      snapshot,
      applications.map((id) => graph.applications.get(id)!),
      graph.ancestry,
    )
  )
    return;
  requireRender(snapshot.section, 'multi-introduction grouping requires a section policy');
  const corners = new Set(snapshot.section.goalCorners.map((role) => role.point));
  if (introduced.every((point) => corners.has(point))) {
    requireRender(introduced.length <= 3, 'corner group exceeds three introductions');
    const owners = introduced.map((point) => graph.introductions.get(point)!);
    requireRender(
      owners.every((owner, i) => i === 0 || graph.ancestry.get(owner)!.has(owners[i - 1])),
      'corner group is not a dependent construction chain',
    );
  } else if (introduced.some((point) => corners.has(point))) {
    const ordinary = introduced.filter((point) => !corners.has(point));
    requireRender(
      introduced.length <= 3 && ordinary.length <= 2 && ordinary.every((point) => snapshot.points[point].definition.kind === 'midpoint'),
      'mixed corner group requires at most three introductions and two ordinary midpoints',
    );
    const owners = introduced.map((point) => graph.introductions.get(point)!);
    requireRender(
      applications.some((id) => owners.every((owner) => owner === id || graph.ancestry.get(id)!.has(owner))),
      'mixed corner group requires a retained application joining every introduction',
    );
  } else {
    requireRender(
      introduced.length <= 2 && introduced.every((point) => !corners.has(point) && snapshot.points[point].definition.kind === 'foot-line'),
      'ordinary group requires at most two projection feet',
    );
  }
}

/** Plan only independently replayed school applications, preserving school cost and grouping policy. */
export function buildRenderPlan(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  rules: RuleRegistry,
  options: RenderPlanOptions = {},
): RenderPlan {
  const graph = proofGraph(snapshot, proof);
  const specs = new Map(rules.map((rule) => [rule.id, rule]));
  requireRender(specs.size === rules.length, 'duplicate rule');
  let cost = 0;
  const anchors = new Set<AppId>();
  for (const app of graph.applications.values()) {
    const spec = specs.get(app.rule);
    requireRender(spec && Number.isSafeInteger(spec.cost) && spec.cost >= 0, 'missing rule or invalid cost');
    cost += applicationCost(spec, app, proof.context);
    // An authored definition is already on the worksheet; only a new construction needs its own anchor.
    const authoredDeclaration = !app.introduces.length && CONSTRUCTOR_DECLARATION_RULES.includes(app.rule);
    if ((spec.print === 'step' && !authoredDeclaration) || app.introduces.length) anchors.add(app.id);
  }
  requireRender(cost === proof.cost, 'replayed cost mismatch');
  const policy = options.policy;
  const plan = buildGraphRenderPlan(presentationGraph(snapshot, proof, graph), {
    anchors,
    inlineToAncestor: (app) => app.rule !== 'metric.pythagoras' && !(snapshot.section && app.rule === 'projection.division'),
    requestedGroups: options.requestedGroups,
    ...(policy
      ? {
          policy: {
            id: policy.id,
            ...(policy.priority ? { priority: (applications: readonly Application[]) => policy.priority!(applications, proof) } : {}),
            ...(policy.partition ? { partition: () => policy.partition!(proof) } : {}),
            ...(policy.group ? { group: (blocks: readonly RenderBlock[]) => policy.group!(blocks, proof) } : {}),
            split: (block: RenderBlock) => policy.split(block, proof),
          },
        }
      : {}),
  });
  describeTeachingMotifs(
    snapshot,
    proof,
    plan.blocks.map((block) => block.applications.map((app) => app.id)),
  );
  if (policy)
    issuedRenderPlans.set(
      plan,
      Object.freeze({
        policy,
        snapshot,
        proof,
        context: stableKey({ locale: appLocale(), pins: currentRenderNamePins() }),
      }),
    );
  return plan;
}

function presentationGraph(snapshot: ProofSnapshot, proof: ReplayedProof, graph: Graph): RenderGraph<Application> {
  const { contains } = commonCutIntroductions(snapshot, graph.applications);
  const translation = translatedBaseTrace(proof);
  const root = graph.applications.get(proof.root.app)!;
  const altitude = root.binding.kind === 'distance.from-volume' ? sharedVolumeComparisonStages(proof)?.[0] : undefined;
  const altitudePoints = altitude?.flatMap((id) => graph.applications.get(id)!.introduces);
  return {
    ...graph,
    cost: proof.cost,
    checkIntroductions: (applications, grouped) =>
      checkedIntroductions(
        snapshot,
        graph,
        applications,
        grouped,
        (points) =>
          contains(points) ||
          (!!translation && points.every((point) => translation.upper.includes(point))) ||
          (points.length === 2 &&
            altitudePoints?.length === 2 &&
            points.every((point) => altitudePoints.includes(point)) &&
            !!altitude?.every((id) => applications.includes(id))),
      ),
  };
}

export function proofRenderSource(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
): { readonly graph: RenderGraph<Application>; readonly scene: RenderScene } {
  const graph = proofGraph(snapshot, proof);
  return { graph: presentationGraph(snapshot, proof, graph), scene: renderScene(snapshot, proof) };
}

/** Templates own all mathematical wording; school validation stays outside the presentation kernel. */
export function renderProof(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  plan: RenderPlan,
  template: BlockTemplate,
  fixedNames: Readonly<Record<string, string>> = {},
): RenderedProof {
  const { graph, scene } = proofRenderSource(snapshot, proof);
  return renderGraphProof(graph, scene, plan, template, fixedNames);
}

let activeRenderNames: RenderNamePins | undefined;

/** Names are presentation context only; they grant no source, theorem or search authority. */
export function withRenderNamePins<T>(pins: RenderNamePins | undefined, run: () => T): T {
  const previous = activeRenderNames;
  activeRenderNames = pins;
  try {
    return run();
  } finally {
    activeRenderNames = previous;
  }
}

function currentRenderNamePins(): RenderNamePins | undefined {
  return activeRenderNames;
}

function renderScene(snapshot: ProofSnapshot, proof: ReplayedProof): RenderScene {
  return {
    namePins: currentRenderNamePins(),
    points: Object.fromEntries(
      Object.entries(snapshot.points).map(([id, point]) => [
        id,
        {
          origin: point.origin,
          name: point.name,
          preferredName: point.preferredName,
          parents: definitionParents(point.definition),
        },
      ]),
    ),
    positions: proof.points,
    planes: Object.fromEntries(
      Object.entries(snapshot.planes).map(([id, plane]) => [
        id,
        {
          ref: planeReference(plane),
          ...('triple' in plane ? { through: plane.displayOrder ?? plane.triple } : {}),
        },
      ]),
    ),
    reservedNames: snapshot.reservedNames,
  };
}

/**
 * The plan a publication prints: the family's teaching policy when it can group this proof, else the common language.
 * Optional teaching groups cannot remove a checked argument from publication; the semantic publisher still checks
 * every assertion. The ordinary solve and the reconstruction of a selected argument share this one rule, so a proof the
 * solve published is printable again from its stored form.
 */
export function buildPublicationRenderPlan(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  rules: RuleRegistry,
  policy: RenderPolicy | undefined,
): RenderPlan {
  try {
    return buildRenderPlan(snapshot, proof, rules, { policy });
  } catch {
    return buildRenderPlan(snapshot, proof, rules);
  }
}

/** Legacy requests retain their application-only return type and byte-for-byte planning path. */
export function buildSchoolRenderPlan(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  rules: RuleRegistry,
  options?: RenderPlanOptions & { readonly schoolPresentation?: undefined },
): RenderPlan;
export function buildSchoolRenderPlan(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  rules: RuleRegistry,
  options: SchoolRenderPlanOptions,
): SchoolRenderPlan;
export function buildSchoolRenderPlan(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  rules: RuleRegistry,
  options: SchoolRenderPlanOptions = {},
): SchoolRenderPlan {
  return observePhase('presentation', () => {
    const policy = options.schoolPresentation;
    const selection = policy?.select(snapshot, proof);
    if (!selection) return buildRenderPlan(snapshot, proof, rules, options);
    requireRender(policy && typeof policy.id === 'string' && policy.id.trim(), 'empty school continuation policy identity');
    requireRender(!options.requestedGroups?.length, 'application requested groups cannot name continuation nodes');
    // The common school structural checks also validate plane display order.
    proofGraph(snapshot, proof);
    const checked = prepareSchoolPresentation(snapshot, proof, rules, selection.mode, selection.expandOwners);
    const graph = schoolPresentationGraph(checked);
    const projected = buildGraphRenderPlan(graph, {
      anchors: new Set(graph.order),
      policy: {
        id: policy.id,
        ...(policy.group ? { group: (blocks) => policy.group!(blocks, checked) } : {}),
        split: (block) => policy.split?.(block, checked) ?? [block.applications.map((node) => node.id)],
      },
    });
    const plan: SchoolContinuationPlan = Object.freeze({
      kind: 'school-continuation',
      ...projected,
      presentation: checked,
      rootCompletion: checked.rootCompletion,
    });
    schoolPlanRootBlock(plan, proof.root);
    return plan;
  });
}

export function renderSchoolProof(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  rules: RuleRegistry,
  plan: RenderPlan,
  templates: SchoolRenderTemplates,
): RenderedProof;
export function renderSchoolProof(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  rules: RuleRegistry,
  plan: SchoolRenderPlan,
  templates: SchoolRenderTemplates,
): SchoolRenderedProof;
export function renderSchoolProof(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  rules: RuleRegistry,
  plan: SchoolRenderPlan,
  templates: SchoolRenderTemplates,
): SchoolRenderedProof {
  if (!isSchoolContinuationPlan(plan)) return renderProof(snapshot, proof, plan, templates.legacy);
  proofGraph(snapshot, proof);
  const checked = checkSchoolPresentation(snapshot, proof, rules, {
    mode: plan.presentation.mode,
    expandOwners: plan.presentation.expandOwners,
    nodes: plan.presentation.nodes,
  });
  const graph = schoolPresentationGraph(checked);
  const submittedNodes = new Map(plan.presentation.nodes.map((node) => [node.id, node]));
  // Rebind only already validated nodes to the reconstructed checker graph. Never reinterpret an Application.
  const blocks = plan.blocks.map((block) => ({
    ...block,
    applications: block.applications.map((node) => {
      const canonical = graph.applications.get(node.id);
      requireRender(
        submittedNodes.get(node.id) === node && canonical && stableKey(node) === stableKey(canonical),
        'foreign continuation block node',
      );
      return canonical;
    }),
  }));
  const rebound: SchoolContinuationPlan = { ...plan, blocks, presentation: checked };
  schoolPlanRootBlock(rebound, proof.root);
  const scene = renderScene(snapshot, proof);
  // Scalar abbreviations and automatically allocated auxiliary labels must remain disjoint.
  const reservedNames = [...scene.reservedNames, ...[...checked.symbols.keys()].map((name) => name.replace(/^q_\{([0-9]+)\}$/, 'q$1'))];
  const rendered = renderGraphProof(graph, { ...scene, reservedNames }, rebound, templates.continuation(checked));
  requireRender(
    rendered.steps.every((step) => step.lines.length <= 9),
    'continuation block exceeds nine formula lines',
  );
  return {
    kind: 'school-continuation',
    steps: rendered.steps,
    names: rendered.names,
    presentation: checked,
    nodeDiagnostics: rendered.diagnostics,
  };
}
