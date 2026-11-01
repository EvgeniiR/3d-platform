import { beforeAll, describe, expect, it } from 'vitest';
import { findLibraryTask } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import type { Application, ReplayedProof, RenderBlock } from '../claim/types';
import { solve } from '../solvers';
import { groupPointPlaneBlocks, pointPlaneParagraph } from './pointPlaneTeaching';

let proof: ReplayedProof, volume: Application;
beforeAll(() => {
  // A regular pyramid whose distance is the volume divided by a base area: the ordinary checked proof of the volume method.
  const input = libraryInput(findLibraryTask('school-pyramid4-far-vertex-face-distance')!).input;
  const result = solve('distance-point-plane', { ...input, method: 'volume' });
  if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Source proof failed');
  proof = result.diagnostics.proof;
  volume = proof.applications.find((app) => app.rule === 'volume.base-height')!;
  if (!volume) throw Error('The source proof has no base-height volume');
});

describe('point-plane teaching dependencies', () => {
  it('does not concatenate an unrelated metric calculation into a base-volume paragraph', () => {
    const baseArea = proof.applications.find((app) => volume.premises.some((ref) => ref.app === app.id) && app.rule.startsWith('area.'))!;
    expect(pointPlaneParagraph([baseArea, volume])).toBe(true);
    const pythagoras = proof.applications.find((app) => app.rule === 'metric.pythagoras')!;
    expect(pointPlaneParagraph([baseArea, volume, pythagoras])).toBe(false);
    // Two areas do not belong to one volume paragraph.
    expect(pointPlaneParagraph([{ ...baseArea, id: 'second-area' }, baseArea, volume])).toBe(false);
  });

  it('keeps a causal interval open when merging its endpoints would create a block cycle', () => {
    const originalArea = proof.applications.find(
      (app) => volume.premises.some((ref) => ref.app === app.id) && app.rule.startsWith('area.'),
    )!;
    const area = { ...originalArea, premises: [] };
    const ref = (app: Application) => ({ app: app.id, output: 0, fact: '' });
    // Scheduling fixture: the intermediate inference depends on the area and is consumed by the volume.
    const middle: Application = { ...area, id: 'middle', rule: 'incidence.definition', premises: [ref(area)] };
    const consumer = { ...volume, premises: [ref(area), ref(middle)] };
    const applications = [area, middle, consumer];
    const mini = { ...proof, applications, root: ref(consumer) };
    const blocks: RenderBlock[] = applications.map((app) => ({ id: app.id, applications: [app], dependsOn: [] }));
    expect(groupPointPlaneBlocks(blocks, mini)).toEqual(applications.map((app) => [app.id]));
  });
});
