/** Source/whole-volume, three-share, and ordered-quotient stages keep actual physical limits. */
import type { Application, ProofSnapshot, RenderBlock, RenderPolicy, ReplayedProof } from '../claim/types';
import { volumePartsNoteProfile } from '../templates/volumeParts';
import { createPartFragments, inlinePartPackaging, partProfileNaming } from './fragments';

export function partBlockProfile(block: RenderBlock, snapshot: ProofSnapshot, proof: ReplayedProof) {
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
        volumePartsNoteProfile(app, snapshot) ?? (app.rule === 'definition.box' ? 114 : app.rule === 'volume.trirectangular' ? 163 : NaN);
    if (!Number.isFinite(size)) throw Error(`Missing part note profile: ${app.rule}`);
    if (size) notes += size + (notes ? 1 : 0);
  }
  return { rows: lines.reduce((n, line) => n + line.split('\\\\').length, 0), notes };
}
const stage = (app: Application) => {
  if (app.rule === 'volume.ratio-identity') return 3;
  if (app.rule === 'volume.tetrahedron-cut' || (app.rule === 'source.admit' && app.outputs.some((claim) => claim.kind === 'division')))
    return 1;
  if (app.rule === 'volume.partition-ratio' || app.rule === 'volume.part-scale') return 2;
  return 0;
};
export function createPartRenderPolicy(snapshots: readonly ProofSnapshot[]): RenderPolicy {
  return Object.freeze<RenderPolicy>({
    id: 'selected-tetrahedron-parts-v1',
    group(blocks, proof) {
      if (proof.applications.some((app) => app.introduces.length)) throw Error('Parts grouping requires zero introductions');
      return [blocks.flatMap((block) => block.applications.map((app) => app.id))];
    },
    split(block, proof) {
      const snapshot = snapshots.find((snapshot) => snapshot.id === proof.snapshot);
      if (!snapshot) throw Error('Missing part policy snapshot');
      const groups: string[][] = [];
      for (const at of [0, 1, 2, 3]) {
        const apps = block.applications.filter((app) => stage(app) === at);
        if (!apps.length) continue;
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
