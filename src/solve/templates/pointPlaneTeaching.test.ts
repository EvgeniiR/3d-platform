import { beforeAll, describe, expect, it } from 'vitest';
import { findLibraryTask } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import type { Application, ReplayedProof, RenderBlock } from '../claim/types';
import { solvePointPlane } from '../pointPlane/solve';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { groupPointPlaneBlocks, lateralVolumeTeaching, pointPlaneParagraph } from './pointPlaneTeaching';

let proof: ReplayedProof;
beforeAll(() => {
  const input = libraryInput(findLibraryTask('school-pyramid3-vertex-face-distance')!).input;
  const result = solvePointPlane({ ...input, method: 'volume' }, { rules: POINT_PLANE_RULES });
  if (result.status !== 'proved') throw Error(`Source proof failed: ${result.status}`);
  proof = result.checkedProof;
});

describe('point-plane teaching dependencies', () => {
  it('partitions the entire checked graph into the section, independent volume, lateral base and height', () => {
    const model = lateralVolumeTeaching(proof)!;
    expect(model.stages).toHaveLength(4);
    expect(new Set(model.stages.flat())).toEqual(new Set(proof.applications.map((app) => app.id)));
    expect(model.stages.flat()).toHaveLength(proof.applications.length);
    expect(model.stages[0]).toContain(model.radius.id);
    expect(model.stages[1]).toContain(model.volume.id);
    expect(model.stages[2]).toContain(model.area.id);
    expect(model.stages[3]).toContain(proof.root.app);
    const owner = new Map(model.stages.flatMap((stage, index) => stage.map((id) => [id, index] as const)));
    for (const app of proof.applications)
      for (const premise of app.premises) expect(owner.get(premise.app)).toBeLessThanOrEqual(owner.get(app.id)!);
    expect(lateralVolumeTeaching({ ...proof, applications: [...proof.applications].reverse() })?.stages).toEqual(model.stages);
  });

  it('requires the consumed radius, the actual altitude foot and complete provenance', () => {
    const model = lateralVolumeTeaching(proof)!;
    const replace = (app: Application): ReplayedProof => ({
      ...proof,
      applications: proof.applications.map((candidate) => (candidate.id === app.id ? app : candidate)),
    });
    expect(
      lateralVolumeTeaching(replace({ ...model.radius, binding: { ...model.radius.binding, sideMidpoint: 'another-foot' } })),
    ).toBeNull();
    expect(lateralVolumeTeaching({ ...proof, applications: [...proof.applications, { ...model.area, id: 'unused-area' }] })).toBeNull();
    expect(() => lateralVolumeTeaching(replace({ ...model.radius, premises: [{ app: 'missing-parent', output: 0, fact: '' }] }))).toThrow(
      'outside its replayed proof',
    );
  });

  it('does not concatenate an unrelated metric calculation into a base-volume paragraph', () => {
    const model = lateralVolumeTeaching(proof)!;
    const baseArea = proof.applications.find(
      (app) => model.volume.premises.some((ref) => ref.app === app.id) && app.rule.startsWith('area.'),
    )!;
    expect(pointPlaneParagraph([baseArea, model.volume])).toBe(true);
    const pythagoras = proof.applications.find((app) => app.rule === 'metric.pythagoras')!;
    expect(pointPlaneParagraph([baseArea, model.volume, pythagoras])).toBe(false);
    expect(pointPlaneParagraph([model.area, baseArea, model.volume])).toBe(false);
  });

  it('keeps a causal interval open when merging its endpoints would create a block cycle', () => {
    const model = lateralVolumeTeaching(proof)!;
    const originalArea = proof.applications.find(
      (app) => model.volume.premises.some((ref) => ref.app === app.id) && app.rule.startsWith('area.'),
    )!;
    const area = { ...originalArea, premises: [] };
    const ref = (app: Application) => ({ app: app.id, output: 0, fact: '' });
    // Scheduling fixture: the intermediate inference depends on the area and is consumed by the volume.
    const middle: Application = { ...area, id: 'middle', rule: 'incidence.definition', premises: [ref(area)] };
    const volume = { ...model.volume, premises: [ref(area), ref(middle)] };
    const applications = [area, middle, volume];
    const mini = { ...proof, applications, root: ref(volume) };
    const blocks: RenderBlock[] = applications.map((app) => ({ id: app.id, applications: [app], dependsOn: [] }));
    expect(groupPointPlaneBlocks(blocks, mini)).toEqual(applications.map((app) => [app.id]));
  });
});
