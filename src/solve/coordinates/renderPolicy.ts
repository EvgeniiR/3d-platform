import { requireCoordinateC1Proof } from './c1Compatibility';
/** Checked coordinate presentation nodes enter C0 without becoming mathematical applications. */
import type { V3 } from '../../math/vec3';
import { stableKey } from '../claim/identity';
import { buildGraphRenderPlan, renderTopologicalOrder } from '../claim/renderGraph';
import type { GraphRenderPolicy, RenderGraph, RenderPoint, RenderScene } from '../claim/renderGraphTypes';
import { coordinatePlaneRoles, coordinateDefinition } from './semanticPlanes';
import { checkCoordinatePresentation, prepareCoordinatePresentation } from './presentationScalars';
import type { CheckedCoordinatePresentation, CoordinatePresentationNode } from './presentationTypes';
import { coordinateBlockRows, coordinateStage } from './templates';
import type { CheckedCoordinateProof } from './types';

function cornerPriorities(presentation: CheckedCoordinatePresentation, cornerOrder: readonly string[]): ReadonlyMap<string, number> {
  const priority = new Map<string, number>();
  if (new Set(cornerOrder).size !== cornerOrder.length || cornerOrder.some((point) => !presentation.introductions.has(point)))
    throw new Error('Unknown or duplicate coordinate corner order');
  // A corner's scalar operands must be ready before its introduction. Rank its complete
  // presentation ancestry rather than inspecting formulas or adding mathematical premises.
  const prioritize = (id: string, index: number): void => {
    if ((priority.get(id) ?? Infinity) <= index) return;
    priority.set(id, index);
    for (const parent of presentation.metadata.get(id)!.dependencies) prioritize(parent, index);
  };
  cornerOrder.forEach((point, index) => prioritize(presentation.introductions.get(point)!, index));
  return priority;
}
const priorityKey = (value: number | undefined): string => (value === undefined ? 'z' : String(value).padStart(8, '0'));

export function projectCoordinateProof(
  proof: CheckedCoordinateProof,
  presentation = prepareCoordinatePresentation(proof),
  cornerOrder: readonly string[] = [],
) {
  if (presentation.layout !== 'c2a') requireCoordinateC1Proof(proof);
  const owners = new Map(proof.applications.map((app) => [app.id, app]));
  const applications = new Map(presentation.nodes.map((node) => [node.id, node]));
  const dependencies = new Map(presentation.nodes.map((node) => [node.id, new Set(presentation.metadata.get(node.id)!.dependencies)]));
  const signatures = new Map(
    presentation.nodes.map((node) => [
      node.id,
      stableKey(
        node.payload.kind === 'operation' && node.payload.phase === 'whole'
          ? owners.get(node.owner)!.binding
          : { owner: owners.get(node.owner)!.binding, payload: node.payload },
      ),
    ]),
  );
  const ordinal = new Map(presentation.nodes.map((node, at) => [node.id, at]));
  const priority = cornerPriorities(presentation, cornerOrder);
  const key = (id: string) => {
    const node = applications.get(id)!,
      owner = owners.get(node.owner)!;
    const vertex = owner.output.kind === 'position' ? proof.source.vertices.indexOf(owner.output.point) : -1;
    return `${coordinateStage(owner, presentation.layout === 'c2a')}:${coordinateStage(owner, presentation.layout === 'c2a') === 3 ? priorityKey(priority.get(id)) : '0'}:${String(vertex + 1).padStart(3, '0')}:${stableKey(owner.binding)}:${String(ordinal.get(id)).padStart(8, '0')}`;
  };
  const order = renderTopologicalOrder([...applications.keys()], dependencies, key);
  if (!order) throw new Error('Coordinate presentation has cyclic fragment dependencies');
  const ancestry = new Map<string, Set<string>>();
  for (const id of order) {
    const reached = new Set<string>();
    for (const parent of dependencies.get(id)!) {
      reached.add(parent);
      for (const earlier of ancestry.get(parent)!) reached.add(earlier);
    }
    ancestry.set(id, reached);
  }
  const root = presentation.completion.get(proof.candidate.root.app);
  if (!root || ancestry.get(root)!.size + 1 !== applications.size)
    throw new Error('Coordinate presentation contains disconnected fragments');
  const points: Record<string, RenderPoint> = {},
    positions: Record<string, V3> = {};
  for (const [id, point] of Object.entries(proof.source.points)) {
    points[id] = { origin: 'given', name: point.name, parents: [] };
    positions[id] = point.position;
  }
  const planes: Record<string, { ref: { refs: readonly string[] }; through: readonly string[] }> = {};
  for (const owner of proof.applications) {
    const output = owner.output;
    if (output.kind === 'plane')
      planes[output.symbol] = {
        ref: { refs: coordinatePlaneRoles(coordinateDefinition(proof.source.target)) },
        through: coordinatePlaneRoles(coordinateDefinition(proof.source.target)),
      };
    if (output.kind === 'edge' && output.meeting.kind === 'crossing' && owner.introduces.length) {
      const corner = output.meeting.corner;
      points[corner.point] = { origin: 'auxiliary', preferredName: 'P', parents: output.edge };
      positions[corner.point] = corner.position;
    }
  }
  const graph: RenderGraph<CoordinatePresentationNode> = {
    applications,
    dependencies,
    signatures,
    order,
    introductions: presentation.introductions,
    ancestry,
    cost: proof.cost,
    checkIntroductions(ids, grouped) {
      if (new Set(ids).size !== ids.length || ids.some((id) => !applications.has(id))) throw new Error('Unknown coordinate render group');
      const count = ids.flatMap((id) => applications.get(id)!.introduces).length;
      if (count > (grouped ? Math.min(proof.usage.sectionCorners, proof.candidate.limits.sectionCorners) : 1))
        throw new Error('Coordinate introduction group exceeds its allocation');
    },
  };
  const scene: RenderScene = { points, positions, planes, reservedNames: proof.source.reservedNames };
  return { graph, scene, presentation };
}

/** The same final C0 partition ranks and emits every zero-cost spelling fragment. */
function coordinateRenderPolicy(
  proof: CheckedCoordinateProof,
  presentation: CheckedCoordinatePresentation,
  cornerOrder: readonly string[] = [],
): GraphRenderPolicy<CoordinatePresentationNode> {
  const owners = new Map(proof.applications.map((app) => [app.id, app]));
  const priority = cornerPriorities(presentation, cornerOrder);
  const rank = new Map(cornerOrder.map((point, index) => [point, index]));
  return {
    id: 'coordinate-native-section-v2',
    group(blocks) {
      const result: string[][] = [];
      let pending: CoordinatePresentationNode[] = [];
      const flush = () => {
        if (pending.length) result.push(pending.map((node) => node.id));
        pending = [];
      };
      const ordinal = new Map(presentation.nodes.map((node, i) => [node.id, i]));
      const ordered = blocks.flatMap((block) => [...block.applications]);
      if (presentation.layout === 'c2a')
        ordered.sort((a, b) => {
          const stage = coordinateStage(owners.get(a.owner)!, true),
            other = coordinateStage(owners.get(b.owner)!, true);
          if (stage !== other) return stage - other;
          return (
            (stage === 3 ? (priority.get(a.id) ?? Infinity) - (priority.get(b.id) ?? Infinity) : 0) ||
            ordinal.get(a.id)! - ordinal.get(b.id)!
          );
        });
      const emitted = new Set<string>();
      while (ordered.length) {
        const stage = coordinateStage(owners.get(ordered[0].owner)!, presentation.layout === 'c2a');
        if (pending.length && coordinateStage(owners.get(pending[0].owner)!, presentation.layout === 'c2a') !== stage) flush();
        const available = new Set([...emitted, ...pending.map((node) => node.id)]);
        const nextCorner = cornerOrder.find((point) => !available.has(presentation.introductions.get(point)!));
        const at =
          presentation.layout === 'c2a'
            ? ordered.findIndex(
                (node) =>
                  coordinateStage(owners.get(node.owner)!, true) === stage &&
                  node.introduces.every((point) => !rank.has(point) || point === nextCorner) &&
                  presentation.metadata.get(node.id)!.dependencies.every((id) => available.has(id)) &&
                  coordinateBlockRows(proof, [...pending, node], presentation) <= 9,
              )
            : 0;
        if (at < 0 || (pending.length && coordinateBlockRows(proof, [...pending, ordered[at]], presentation) > 9)) {
          if (!pending.length) throw new Error('Coordinate presentation atom exceeds its physical-row profile');
          pending.forEach((node) => emitted.add(node.id));
          flush();
          continue;
        }
        const [node] = ordered.splice(at, 1);
        if (coordinateBlockRows(proof, [node], presentation) > 9)
          throw new Error('Coordinate presentation atom exceeds its physical-row profile');
        pending.push(node);
        emitted.add(node.id);
      }
      flush();
      return result;
    },
    split: (block) => [block.applications.map((node) => node.id)],
  };
}
export function buildCoordinateRenderPlan(
  proof: CheckedCoordinateProof,
  presentation = prepareCoordinatePresentation(proof),
  cornerOrder: readonly string[] = [],
) {
  presentation = checkCoordinatePresentation(proof, presentation, { layout: presentation.layout ?? 'c1' });
  const { graph, scene } = projectCoordinateProof(proof, presentation, cornerOrder);
  const grouped = buildGraphRenderPlan(graph, {
    anchors: new Set(graph.order),
    policy: coordinateRenderPolicy(proof, presentation, cornerOrder),
  });
  if (presentation.layout !== 'c2a' || !cornerOrder.length) return { graph, scene, plan: grouped, presentation };
  const blocks = new Map(grouped.blocks.map((block) => [block.id, block]));
  const owners = new Map(proof.applications.map((app) => [app.id, app]));
  const priority = cornerPriorities(presentation, cornerOrder);
  const ordinal = new Map(graph.order.map((id, index) => [id, index]));
  // C0 may choose either topological order for independent blocks. The coordinate
  // teaching order follows the common polygon cycle, without inventing proof premises.
  const order = renderTopologicalOrder(
    [...blocks.keys()],
    new Map(grouped.blocks.map((block) => [block.id, new Set(block.dependsOn)])),
    (id) => {
      const block = blocks.get(id)!;
      const first = block.applications[0];
      const ranks = block.applications.flatMap((node) => (priority.has(node.id) ? [priority.get(node.id)!] : []));
      return `${coordinateStage(
        owners.get(first.owner)!,
        presentation.layout === 'c2a',
      )}:${priorityKey(ranks.length ? Math.min(...ranks) : undefined)}:${String(Math.min(...block.applications.map((node) => ordinal.get(node.id)!))).padStart(8, '0')}`;
    },
  );
  if (!order) throw new Error('Coordinate blocks have cyclic presentation dependencies');
  const plan = Object.freeze({ ...grouped, blocks: Object.freeze(order.map((id) => blocks.get(id)!)) });
  return { graph, scene, plan, presentation };
}
