/** Proof rendering through the historical continuation plan is retained for standalone verification. */
import { observePhase } from '../observation';
import { stableKey } from './identity';
import { buildRenderPlan, proofRenderSource, renderProof } from './render';
import { buildGraphRenderPlan, renderGraphProof } from './renderGraph';
import { checkSchoolPresentation, prepareSchoolPresentation, schoolPresentationGraph } from './schoolPresentation';
import { isSchoolContinuationPlan, schoolPlanRootBlock } from './schoolRenderPlan';
import type {
  SchoolContinuationPlan,
  SchoolRenderPlan,
  SchoolRenderPlanOptions,
  SchoolRenderedProof,
  SchoolRenderTemplates,
} from './schoolRenderPlanTypes';
import type { ProofSnapshot, RenderedProof, RenderPlan, RenderPlanOptions, ReplayedProof, RuleRegistry } from './types';

function requireRender(condition: unknown, message: string): asserts condition {
  if (!condition) throw Error(`Proof renderer: ${message}`);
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
    proofRenderSource(snapshot, proof);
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
  const { scene } = proofRenderSource(snapshot, proof);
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
