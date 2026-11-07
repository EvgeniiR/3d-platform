import { renderTopologicalOrder } from '../claim/renderGraph';
/** Teaching paragraphs follow checked metric dependencies, never task or figure labels. */
import type { Application, AppId, RenderBlock, ReplayedProof } from '../claim/types';
import { consumedSlots, formulaProfile } from './math';
import { fittedRows, givenLengthRows } from './givenLengths';
import { isCubeEdge } from './inverseDimensions';
import { groupTextbookBlocks } from './textbookPerpendicular';

export function groupPointPlaneBlocks(blocks: readonly RenderBlock[], proof: ReplayedProof): AppId[][] {
  const groups = groupTextbookBlocks(blocks, proof);
  const needed = consumedSlots(proof);
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  mergeCubeEdges(groups, proof);
  for (const app of proof.applications) {
    const parent = app.premises
      .map((ref) => archive.get(ref.app)!)
      .find((candidate) =>
        app.rule === 'volume.base-height'
          ? candidate.rule.startsWith('area.')
          : app.rule === 'distance.perpendicular'
            ? candidate.rule === 'metric.right-triangle-altitude'
            : ['regular.side-altitude', 'metric.isosceles-altitude'].includes(app.rule)
              ? candidate.binding.kind === 'construction.midpoint' &&
                (app.binding.kind === 'regular.side-altitude' || app.binding.kind === 'metric.isosceles-altitude') &&
                candidate.binding.point === (app.binding.kind === 'regular.side-altitude' ? app.binding.foot : app.binding.midpoint)
              : false,
      );
    if (!parent) continue;
    const selected = groups.filter((group) => group.includes(app.id) || group.includes(parent.id));
    if (selected.length !== 2) continue;
    const members = selected.flat().map((id) => archive.get(id)!);
    if (!pointPlaneParagraph(members)) continue;
    const rows = members.reduce((sum, member) => sum + formulaProfile(member, needed), 0) + givenLengthRows(members, needed);
    if (fittedRows(members, rows, needed) > 9 || members.flatMap((member) => member.introduces).length > 1) continue;
    const candidate = groups.filter((group) => !selected.includes(group)).concat([selected.flat()]);
    const owner = new Map(candidate.flatMap((group, at) => group.map((id) => [id, at] as const)));
    const dependencies = new Map(
      candidate.map((group, at) => [
        at,
        new Set(
          group.flatMap((id) =>
            archive
              .get(id)!
              .premises.map((ref) => owner.get(ref.app)!)
              .filter((parent) => parent !== at),
          ),
        ),
      ]),
    );
    if (
      !renderTopologicalOrder(
        candidate.map((_, at) => at),
        dependencies,
        String,
      )
    )
      continue;
    const first = groups.indexOf(selected[0]);
    groups[first] = selected.flat();
    groups.splice(groups.indexOf(selected[1]), 1);
  }
  return groups;
}

/** A mathematical grouping schema, rather than a license to concatenate neighboring paragraphs. */
export function pointPlaneParagraph(applications: readonly Application[]): boolean {
  const has = (rule: string) => applications.some((app) => app.rule === rule);
  const volume = has('volume.base-height') && applications.filter((app) => app.rule.startsWith('area.')).length === 1;
  const altitude = has('metric.right-triangle-altitude') && has('distance.perpendicular');
  const median = has('construction.midpoint') && (has('regular.side-altitude') || has('metric.isosceles-altitude'));
  return (
    (volume || altitude || median) &&
    applications.every(
      (app) =>
        [
          'source.admit',
          'definition.box',
          'definition.prism',
          'definition.regular-base',
          'perpendicular.plane-direction',
          'perpendicular.two-directions',
          'pyramid.height-direction',
          'pyramid.stated-height',
          ...(median ? ['construction.midpoint', 'regular.side-altitude', 'metric.isosceles-altitude'] : []),
          ...(volume
            ? ['area.right-triangle', 'area.base-altitude', 'area.equilateral', 'volume.base-height']
            : ['metric.pythagoras', 'metric.right-triangle-altitude', 'distance.perpendicular']),
        ].includes(app.rule) || app.rule.startsWith('incidence.'),
    )
  );
}

/**
 * The edges of a cube are one length: when the proof derives each of them from the same stated diagonal, the several
 * derivations form one step ("all edges of the cube are equal") instead of one step per edge. Only blocks that consist
 * of the source, its definition and these derivations are joined, and only while their rows fit one step.
 */
function mergeCubeEdges(groups: AppId[][], proof: ReplayedProof): AppId[][] {
  const archive = new Map(proof.applications.map((app) => [app.id, app])),
    needed = consumedSlots(proof);
  const plain = (app: Application) => app.rule === 'source.admit' || app.rule === 'definition.box' || app.rule.startsWith('incidence.');
  const edgeBlocks = groups.filter((group) => {
    const members = group.map((id) => archive.get(id)!);
    return members.some(isCubeEdge) && members.every((app) => isCubeEdge(app) || plain(app));
  });
  if (edgeBlocks.length < 2) return groups;
  const members = edgeBlocks.flat().map((id) => archive.get(id)!);
  const rows = members.reduce((sum, member) => sum + formulaProfile(member, needed), 0) + givenLengthRows(members, needed);
  if (fittedRows(members, rows, needed) > 9 || members.flatMap((member) => member.introduces).length > 0) return groups;
  const first = groups.indexOf(edgeBlocks[0]);
  groups[first] = edgeBlocks.flat();
  for (const block of edgeBlocks.slice(1)) groups.splice(groups.indexOf(block), 1);
  return groups;
}
