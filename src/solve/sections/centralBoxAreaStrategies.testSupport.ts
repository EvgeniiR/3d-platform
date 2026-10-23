/** Fresh original-source execution for the declared carrier and vertex-fan regression languages. */
import { templateScene } from '../../test/scenes';
import { addPoint } from '../../model/sceneObjects';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { application, ref } from '../claim/core.testSupport';
import { factShape } from '../claim/factShape';
import { factKey, freezeSnapshot, immutable, stableKey } from '../claim/identity';
import { polygonFans } from '../claim/polygonFans';
import { replay } from '../claim/replay';
import type { Application, EvidenceRef, FactEntry, LineRef, ProofContext, ProofSnapshot } from '../claim/types';
import { freezeConstructorCatalogue } from '../planning/constructorCatalogue';
import { focusRules } from '../planning/focus';
import { lengthDemand, MetricSpine } from '../planning/metricDemands';
import { createFigureSnapshot } from '../rules/figureSources';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { sectionGoalPolicy } from './goalPolicy';
import { midpointSectionCorners } from './midpointSectionStrategies';
import { prepareSectionSource } from './prepare';
import { validateSectionRecipeInventory } from './recipeAdmission';
import { SECTION_RULES } from './registry';
import type { SectionPlanRecipe } from './types';

export function centralBoxInput(
  dimensions = ['3', '4', '12'],
  options: {
    readonly reverse?: boolean;
    readonly anchors?: readonly string[];
    readonly names?: readonly string[];
    readonly share?: string;
    readonly edges?: readonly LineRef[];
  } = {},
) {
  const [a, b, c] = dimensions;
  let scene = templateScene('box', { a, b, c });
  const names = options.names ?? ['M', 'N', 'K'];
  const edges = options.edges ?? [
    ['A', 'B'],
    ['B', 'C'],
    ['C', 'C1'],
  ];
  for (const [at, edge] of edges.entries())
    scene = addPoint(scene, {
      name: names[at],
      role: 'aux',
      def: {
        kind: 'on-line',
        a: edge[options.reverse ? 1 : 0],
        b: edge[options.reverse ? 0 : 1],
        t: options.share && at === 1 ? options.share : '1/2',
      },
    }).scene;
  return {
    ...assembleSolveInput({ scene, taskKind: 'section', slots: { plane: [...(options.anchors ?? names)] } }),
    chapter: 'polyhedra' as const,
  };
}

export function centralBoxDeclaredSnapshot(input: ReturnType<typeof centralBoxInput>, recipe: SectionPlanRecipe) {
  const admitted = prepareSectionSource(input, 'section');
  if (admitted.status !== 'ready') throw Error(`Original section source: ${admitted.status}:${admitted.reason}`);
  validateSectionRecipeInventory(admitted, recipe);
  const constructors = freezeConstructorCatalogue(admitted.base, recipe.auxiliaries, recipe.goalCorners);
  if (!constructors.ok) throw Error(`Constructor inventory: ${constructors.reason}`);
  const source = createFigureSnapshot(admitted.scene, admitted.selected, { ...recipe.planes, ...admitted.base.planes }, recipe.auxiliaries);
  if (!source) throw Error('Original source reconstruction failed');
  const { id: _id, ...data } = source;
  const snapshot = freezeSnapshot({
    ...data,
    admission: admitted.base.admission,
    section: { ...admitted.question, goalCorners: recipe.goalCorners },
    constructors: constructors.catalogue,
  });
  if (!SECTION_AUTHORITY.validate(snapshot)) throw Error('Original section authority refused reconstruction');
  return { snapshot, context: admitted.context };
}

/** Each demand uses only its paid original proposer and original checker; no supplied proof facts. */
export function executeDeclaredSectionRecipe(
  snapshot: ProofSnapshot,
  context: ProofContext,
  recipe: SectionPlanRecipe,
  limits = { work: 200_000, applications: 256, demands: 512 },
) {
  if (recipe.demands.length > limits.demands) throw Error('Declared demand cap');
  const facts = new Map<string, FactEntry>(),
    evidence = new Map<string, EvidenceRef>(),
    apps = new Map<string, Application>();
  const jobs = recipe.demands.map((demand) => ({
    demand,
    rule: focusRules(snapshot, [demand], SECTION_RULES, [demand.binding.kind], { finiteOnly: true, gated: true }).find(
      (rule) => rule.id === demand.binding.kind,
    )!,
  }));
  const pending = new Set(jobs);
  let proposerWork = 0,
    checkerCalls = 0;
  const spend = () => {
    if (++proposerWork + checkerCalls > limits.work) throw Error('Declared original proposer/check cap');
    return true;
  };
  while (pending.size) {
    let progress = false;
    const available = new Set([...facts.values()].map(({ claim }) => factShape(claim)));
    for (const job of pending) {
      if (!job.demand.facts.every((pattern) => available.has(factShape(pattern)))) continue;
      const { rule, demand } = job;
      let applied = false;
      for (const proposal of rule.propose({ snapshot, facts: [...facts.values()], spend })) {
        if (stableKey(proposal.binding) !== stableKey(demand.binding)) throw Error('Undeclared theorem binding');
        if (++checkerCalls + proposerWork > limits.work) throw Error('Declared original proposer/check cap');
        const checked = rule.check(
          snapshot,
          proposal.binding,
          proposal.premises.map((key) => facts.get(key)!.claim),
        );
        if (!checked) throw Error(`Original theorem rejected: ${demand.binding.kind}`);
        const app = application(
          snapshot,
          proposal.binding,
          proposal.premises.map((key) => evidence.get(key)!),
          checked.outputs,
          checked.introduces,
        );
        if (!checked.outputs.every((claim) => facts.has(factKey(claim)))) {
          apps.set(app.id, app);
          for (const [output, claim] of checked.outputs.entries()) {
            const key = factKey(claim);
            if (!facts.has(key)) {
              facts.set(key, { key, claim });
              evidence.set(key, ref(app, output));
            }
          }
        }
        applied = true;
        break;
      }
      if (applied) {
        pending.delete(job);
        progress = true;
      }
    }
    if (!progress) break;
  }
  const rootFact = [...facts.values()].find(
    ({ claim }) =>
      claim.kind === 'section-area-sq' &&
      claim.plane === recipe.question.plane &&
      factKey({ kind: 'convex-polygon', cycle: claim.cycle }) === factKey({ kind: 'convex-polygon', cycle: recipe.cycle }),
  );
  if (!rootFact) throw Error(`Incomplete declared proof: ${[...pending].map(({ demand }) => demand.binding.kind).join(',')}`);
  const root = evidence.get(rootFact.key)!,
    used = new Set<string>();
  const visit = (reference: EvidenceRef) => {
    if (used.has(reference.app)) return;
    used.add(reference.app);
    const app = apps.get(reference.app);
    if (!app) throw Error('Missing original producer');
    app.premises.forEach(visit);
  };
  visit(root);
  if (used.size > limits.applications) throw Error('Reachable application cap');
  const applications = [...apps.values()].filter((app) => used.has(app.id));
  // Fresh replay checks each reachable application once; reserve those original
  // checker calls before entering replay, independently of declared execution.
  const replayCheckerCallsReservation = applications.length;
  const totalCheckerCalls = checkerCalls + replayCheckerCallsReservation;
  const accountedWork = proposerWork + totalCheckerCalls;
  if (accountedWork > limits.work) throw Error('Cumulative original proposer/check cap before replay');
  const result = replay(
    snapshot,
    { root, applications: applications.map((app) => app.id) },
    Object.fromEntries(applications.map((app) => [app.id, app])),
    SECTION_RULES,
    { goalCorners: 3, auxiliaries: 1 },
    SECTION_AUTHORITY,
    { context, goalPolicy: sectionGoalPolicy(snapshot, context) },
  );
  if (!result.ok) throw Error(`Fresh original replay: ${result.error}`);
  return {
    proof: result.proof,
    root: rootFact.claim,
    facts,
    proposerWork,
    checkerCalls,
    replayCheckerCallsReservation,
    totalCheckerCalls,
    accountedWork,
    declaredDemands: recipe.demands.length,
    pending: [...pending].map(({ demand }) => demand.binding.kind),
    executedApplications: apps.size,
  };
}

/** The complete restricted comparator: six boundary-vertex fans, Heron and the same deterministic length compiler. */
export function centralBoxMetricFanRecipes(input: ReturnType<typeof centralBoxInput>): readonly SectionPlanRecipe[] {
  const admitted = prepareSectionSource(input, 'section');
  if (admitted.status !== 'ready') return [];
  const [boundary] = midpointSectionCorners(admitted);
  if (!boundary) return [];
  const recipes: SectionPlanRecipe[] = [];
  for (const [index, triangles] of [...polygonFans(boundary.cycle)].entries()) {
    const s = new MetricSpine(admitted.base);
    Object.assign(s.auxiliaries, boundary.auxiliaries);
    Object.assign(s.planes, boundary.planes);
    for (const demand of boundary.demands) s.add(demand.binding, demand.facts);
    let supported = true;
    for (const triangle of triangles) {
      for (let at = 0; at < 3; at++) if (!s.ensureLength(triangle[at], triangle[(at + 1) % 3])) supported = false;
      s.add(
        { kind: 'area.heron', triangle },
        triangle.map((point, at) => lengthDemand(point, triangle[(at + 1) % 3])),
      );
    }
    if (!supported || Object.keys(s.auxiliaries).length !== Object.keys(boundary.auxiliaries).length) continue;
    s.add({ kind: 'section.area-fan', cycle: boundary.cycle, triangles }, [
      { kind: 'convex-polygon', cycle: boundary.cycle },
      ...triangles.map((triangle) => ({ kind: 'triangle-area-sq' as const, triangle })),
    ]);
    s.add({ kind: 'section.area-goal', plane: admitted.question.plane, cycle: boundary.cycle }, [
      { kind: 'section-boundary', plane: admitted.question.plane, cycle: boundary.cycle },
      { kind: 'polygon-area-sq', cycle: boundary.cycle },
    ]);
    recipes.push(
      immutable({
        ...boundary,
        id: `${boundary.id}.metric-fan-${index}`,
        auxiliaries: s.auxiliaries,
        planes: s.planes,
        demands: s.demands,
        ruleIds: [...new Set(s.demands.map((demand) => demand.binding.kind))],
      }),
    );
  }
  return recipes;
}
