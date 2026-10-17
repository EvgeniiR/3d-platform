import { requireCoordinateC1Proof } from './c1Compatibility';
/** Checked coordinate presentation nodes enter C0 without becoming mathematical applications. */
import type { V3 } from '../../math/vec3';
import { stableKey } from '../claim/identity';
import { buildGraphRenderPlan, renderTopologicalOrder } from '../claim/renderGraph';
import type { GraphRenderPolicy, RenderGraph, RenderPoint, RenderScene } from '../claim/renderGraphTypes';
import { prepareCoordinatePresentation } from './presentationScalars';
import type { CheckedCoordinatePresentation, CoordinatePresentationNode } from './presentationTypes';
import { coordinateBlockRows, coordinateStage } from './templates';
import type { CheckedCoordinateProof } from './types';

export function projectCoordinateProof(proof: CheckedCoordinateProof, presentation = prepareCoordinatePresentation(proof)) {
  requireCoordinateC1Proof(proof);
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
  const key = (id: string) => {
    const node = applications.get(id)!,
      owner = owners.get(node.owner)!;
    const vertex = owner.output.kind === 'position' ? proof.source.vertices.indexOf(owner.output.point) : -1;
    return `${coordinateStage(owner)}:${String(vertex + 1).padStart(3, '0')}:${stableKey(owner.binding)}:${String(ordinal.get(id)).padStart(8, '0')}`;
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
      planes[output.symbol] = { ref: { refs: proof.source.target.displayOrder }, through: proof.source.target.displayOrder };
    if (output.kind === 'edge' && output.meeting.kind === 'crossing') {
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
export function coordinateRenderPolicy(
  proof: CheckedCoordinateProof,
  presentation: CheckedCoordinatePresentation,
): GraphRenderPolicy<CoordinatePresentationNode> {
  const owners = new Map(proof.applications.map((app) => [app.id, app]));
  return {
    id: 'coordinate-native-section-v2',
    group(blocks) {
      const result: string[][] = [];
      let pending: CoordinatePresentationNode[] = [];
      const flush = () => {
        if (pending.length) result.push(pending.map((node) => node.id));
        pending = [];
      };
      for (const block of blocks)
        for (const node of block.applications) {
          if (
            pending.length &&
            (coordinateStage(owners.get(pending[0].owner)!) !== coordinateStage(owners.get(node.owner)!) ||
              coordinateBlockRows(proof, [...pending, node], presentation) > 9)
          )
            flush();
          if (coordinateBlockRows(proof, [node], presentation) > 9)
            throw new Error('Coordinate presentation atom exceeds its physical-row profile');
          pending.push(node);
        }
      flush();
      return result;
    },
    split: (block) => [block.applications.map((node) => node.id)],
  };
}
export function buildCoordinateRenderPlan(proof: CheckedCoordinateProof, presentation = prepareCoordinatePresentation(proof)) {
  const { graph, scene } = projectCoordinateProof(proof, presentation);
  const plan = buildGraphRenderPlan(graph, { anchors: new Set(graph.order), policy: coordinateRenderPolicy(proof, presentation) });
  return { graph, scene, plan, presentation };
}
