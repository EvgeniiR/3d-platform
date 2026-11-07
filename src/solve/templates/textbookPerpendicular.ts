/**
 * The textbook perpendicular of a division point: the line through M parallel to a known perpendicular BF meets
 * the plane at H, is perpendicular to it as a parallel of a perpendicular, and the similar triangles give MH.
 * The fold follows consumed evidence — the similarity, the transfer that consumes it and the foot read from it —
 * never a figure or a task label.
 */
import type { AppId, Application, RenderBlock, ReplayedProof } from '../claim/types';

interface TextbookPerpendicular {
  readonly division: Application;
  readonly similarity: Application;
  readonly normal: Application;
  readonly foot: Application;
}

/** Every similarity whose parallel is transferred into a perpendicular whose foot is then read. */
function textbookPerpendiculars(proof: ReplayedProof): TextbookPerpendicular[] {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const found: TextbookPerpendicular[] = [];
  for (const similarity of proof.applications) {
    const b = similarity.binding;
    if (b.kind !== 'similarity.parallel-division') continue;
    const normal = proof.applications.find(
      (app) => app.binding.kind === 'perpendicular.parallel-normal' && app.premises[0]?.app === similarity.id,
    );
    const foot = proof.applications.find(
      (app) =>
        app.binding.kind === 'projection.foot-plane' &&
        app.binding.point === b.point &&
        app.binding.foot === b.image &&
        normal &&
        app.premises.some((ref) => ref.app === normal.id),
    );
    const division = archive.get(similarity.premises[1]?.app);
    if (
      normal &&
      foot &&
      (division?.binding.kind === 'construction.division' || division?.binding.kind === 'construction.midpoint') &&
      division.binding.point === b.image
    )
      found.push({ division, similarity, normal, foot });
  }
  return found;
}

/** The blocks of one textbook perpendicular are a single step (with the reading of its distance); the rest stay as planned. */
export function groupTextbookBlocks(blocks: readonly RenderBlock[], proof: ReplayedProof): AppId[][] {
  const folds = textbookPerpendiculars(proof).map((fold) => [fold.division, fold.similarity, fold.normal, fold.foot]);
  const groups: AppId[][] = [];
  const joined = new Map<(typeof folds)[number], AppId[]>();
  for (const block of blocks) {
    const ids = block.applications.map((app) => app.id);
    const fold = folds.find((members) => members.some((app) => ids.includes(app.id)));
    if (!fold) groups.push(ids);
    else if (joined.has(fold)) joined.get(fold)!.push(...ids);
    else {
      joined.set(fold, [...ids]);
      groups.push(joined.get(fold)!);
    }
  }
  return groups;
}
