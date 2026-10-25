import type { RenderPolicy } from '../claim/types';
import { techniquePartition } from '../planning/techniques/presentation';
import { perpendicularFragmentProfile } from './fragments';

/** One short criterion with its actual premises; the kernel checks coverage and topology. */
export const PERPENDICULAR_RENDER_POLICY: RenderPolicy = Object.freeze<RenderPolicy>({
  id: 'native-perpendicular-criteria-v1',
  partition: (proof) =>
    techniquePartition(proof, { rows: (apps) => apps.reduce((sum, app) => sum + perpendicularFragmentProfile(app, proof).rows, 0) }),
  group: (blocks) => [blocks.flatMap((block) => block.applications.map((app) => app.id))],
  split(block, proof) {
    const groups: string[][] = [];
    let current: string[] = [],
      rows = 0,
      notes = 0;
    for (const app of block.applications) {
      const profile = perpendicularFragmentProfile(app, proof);
      if (profile.rows > 9 || profile.notes > 340) throw new Error('Perpendicular fragment exceeds its physical envelope');
      if (current.length && (rows + profile.rows > 9 || notes + profile.notes + 1 > 340)) {
        groups.push(current);
        current = [];
        rows = 0;
        notes = 0;
      }
      current.push(app.id);
      rows += profile.rows;
      notes += profile.notes + Number(notes > 0 && profile.notes > 0);
    }
    if (current.length) groups.push(current);
    return groups;
  },
});
