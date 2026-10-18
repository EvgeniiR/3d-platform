/** Native whole-volume, authored cut and ordered quotient stages keep actual physical limits. */
import type { Application, ProofSnapshot, RenderBlock, RenderPolicy, ReplayedProof } from '../claim/types';
import { createSolidRenderPolicy, solidBlockProfile } from '../solids/renderPolicy';
import { pyramidPartsNoteProfile } from '../templates/pyramidParts';
import { volumePartsNoteProfile } from '../templates/volumeParts';
import { createPartFragments, inlinePartPackaging, nativePartMetricBlock, partProfileNaming } from './fragments';

export function partBlockProfile(block: RenderBlock, snapshot: ProofSnapshot, proof: ReplayedProof) {
  if (proof.applications.some((app) => app.rule === 'volume.bipyramid-sum')) return solidBlockProfile(block.applications, snapshot, proof);
  if (nativePartMetricBlock(block.applications))
    return solidBlockProfile(
      block.applications.filter((app) => !['volume.pyramid-whole', 'volume.selected-tetrahedron'].includes(app.rule)),
      snapshot,
      proof,
    );

  const fragments = createPartFragments(snapshot, proof)(block, partProfileNaming(snapshot, proof));
  const lines = fragments.flatMap((fragment) => fragment.lines);
  let notes = 0,
    sourceNote = false;
  for (const app of block.applications) {
    if (inlinePartPackaging(app, block.applications)) continue;
    let size: number;
    if (app.rule === 'source.admit') {
      size = sourceNote ? 0 : 47;
      sourceNote = true;
    } else
      size =
        pyramidPartsNoteProfile(app) ??
        volumePartsNoteProfile(app, snapshot) ??
        (app.rule === 'definition.box' ? 114 : app.rule === 'volume.trirectangular' ? 163 : NaN);
    if (!Number.isFinite(size)) throw Error(`Missing part note profile: ${app.rule}`);
    if (size) notes += size + (notes ? 1 : 0);
  }
  return { rows: lines.reduce((n, line) => n + line.split('\\\\').length, 0), notes };
}
const stage = (app: Application) => {
  if (['volume.pyramid-whole', 'volume.selected-tetrahedron'].includes(app.rule)) return 4;
  if (app.rule === 'volume.ratio-identity') return 3;
  if (
    app.rule === 'volume.pyramid-cut' ||
    app.rule === 'volume.tetrahedron-cut' ||
    (app.rule === 'source.admit' && app.outputs.some((claim) => claim.kind === 'division'))
  )
    return 1;
  if (app.rule === 'volume.pyramid-partition-ratio' || app.rule === 'volume.partition-ratio' || app.rule === 'volume.part-scale') return 2;
  return 0;
};
export function createPartRenderPolicy(snapshots: readonly ProofSnapshot[]): RenderPolicy {
  const solid = createSolidRenderPolicy(snapshots);
  return Object.freeze<RenderPolicy>({
    id: 'selected-volume-parts-v2',
    group(blocks, proof) {
      if (proof.applications.some((app) => app.rule === 'volume.bipyramid-sum')) return solid.group!(blocks, proof);
      const groups: string[][] = [],
        current: string[] = [];
      let introductions = 0;
      for (const block of blocks) {
        const count = block.applications.reduce((n, app) => n + app.introduces.length, 0);
        if (current.length && introductions + count > 1) {
          groups.push(current.splice(0));
          introductions = 0;
        }
        current.push(...block.applications.map((app) => app.id));
        introductions += count;
      }
      if (current.length) groups.push(current);
      return groups;
    },
    split(block, proof) {
      if (proof.applications.some((app) => app.rule === 'volume.bipyramid-sum')) return solid.split!(block, proof);
      const snapshot = snapshots.find((snapshot) => snapshot.id === proof.snapshot);
      if (!snapshot) throw Error('Missing part policy snapshot');
      const groups: string[][] = [];
      for (const at of [0, 4, 1, 2, 3]) {
        const apps = block.applications.filter((app) => stage(app) === at);
        if (!apps.length) continue;
        if (at === 4) {
          if (groups.length) groups.at(-1)!.push(...apps.map((app) => app.id));
          else groups.push(apps.map((app) => app.id));
          continue;
        }
        const partitions: (string[][] | undefined)[] = Array(apps.length + 1);
        partitions[apps.length] = [];
        for (let start = apps.length - 1; start >= 0; start--)
          for (let end = start + 1; end <= apps.length; end++) {
            const selected = apps.slice(start, end),
              profile = partBlockProfile({ ...block, applications: selected }, snapshot, proof);
            if (profile.rows > 9 || profile.notes > 340 || !profile.rows || !partitions[end]) continue;
            const candidate = [selected.map((app) => app.id), ...partitions[end]!];
            if (!partitions[start] || candidate.length <= partitions[start]!.length) partitions[start] = candidate;
          }
        if (!partitions[0]) throw Error('Part fragments have no complete bounded partition');
        groups.push(...partitions[0]);
      }
      return groups;
    },
  });
}
