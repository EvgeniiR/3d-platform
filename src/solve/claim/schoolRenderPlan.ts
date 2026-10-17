import { factKey, stableKey } from './identity';
import { schoolEvidenceKey } from './schoolPresentation';
import type { GraphRenderBlock } from './renderGraphTypes';
import type { SchoolContinuationPlan, SchoolRenderPlan } from './schoolRenderPlanTypes';
import type { SchoolPresentationNode } from './schoolPresentationTypes';
import type { EvidenceRef, RenderBlock } from './types';

function requirePlan(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`School render plan: ${message}`);
}
export function isSchoolContinuationPlan(plan: SchoolRenderPlan): plan is SchoolContinuationPlan {
  return 'kind' in plan && plan.kind === 'school-continuation';
}
/** Root-output aware, without changing either caller's legacy signature ordering. */
export function schoolPlanRootBlock(plan: SchoolRenderPlan, root: EvidenceRef): RenderBlock | GraphRenderBlock<SchoolPresentationNode> {
  if (!isSchoolContinuationPlan(plan)) {
    const blocks = plan.blocks.filter((block) => block.applications.some((app) => app.id === root.app));
    requirePlan(blocks.length === 1, 'root application must occur in exactly one block');
    const app = blocks[0].applications.find((app) => app.id === root.app)!;
    requirePlan(
      Number.isSafeInteger(root.output) && root.output >= 0 && app.outputs[root.output] && factKey(app.outputs[root.output]) === root.fact,
      'root evidence does not match the plan',
    );
    return blocks[0];
  }
  const checked = plan.presentation;
  requirePlan(stableKey(root) === stableKey(checked.root), 'root evidence does not match the presentation');
  requirePlan(
    plan.cost === checked.cost &&
      plan.rootCompletion === checked.rootCompletion &&
      plan.rootCompletion === checked.completion.get(root.app),
    'wrong root completion or cost',
  );
  requirePlan(checked.coverage.has(schoolEvidenceKey(root)), 'root output is not covered');
  const blocks = plan.blocks.filter((block) => block.applications.some((node) => node.id === plan.rootCompletion));
  requirePlan(blocks.length === 1, 'root completion must occur in exactly one block');
  const node = blocks[0].applications.find((node) => node.id === plan.rootCompletion)!;
  requirePlan(node.owner === root.app, 'foreign root completion owner');
  return blocks[0];
}
