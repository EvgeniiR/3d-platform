import { describe, expect, it } from 'vitest';
import { axialSectionPlan } from './axialSection';
import type { SceneBody } from './types';

const cylinder: SceneBody = {
  id: 'cylinder-1', kind: 'cylinder', base: 'O', top: 'O1', radius: { kind: 'expr', value: '2' },
};
const cone: SceneBody = {
  id: 'cone-1', kind: 'cone', base: 'O', apex: 'S', radius: { kind: 'expr', value: '2' },
};
const sphere: SceneBody = {
  id: 'sphere-1', kind: 'sphere', center: 'O', radius: { kind: 'expr', value: '2' },
};

describe('round-solid axial sections', () => {
  it('describes a cylinder by four exact rim points and four sides', () => {
    const plan = axialSectionPlan(cylinder);
    expect(plan?.vertices).toHaveLength(4);
    expect(plan?.sides).toHaveLength(4);
    expect(plan?.vertices.map((vertex) => vertex.def && [vertex.def.kind, vertex.def.kind === 'on-body' && vertex.def.surface, vertex.def.kind === 'on-body' && vertex.def.u]))
      .toEqual([
        ['on-body', 'base', '1'], ['on-body', 'base', '-1'],
        ['on-body', 'top', '1'], ['on-body', 'top', '-1'],
      ]);
  });

  it('uses the cone apex and a base diameter', () => {
    const plan = axialSectionPlan(cone);
    expect(plan?.vertices).toHaveLength(3);
    expect(plan?.vertices.at(-1)).toEqual({ key: 'apex', pointId: 'S' });
    expect(plan?.sides).toHaveLength(3);
  });

  it('refuses to choose an arbitrary axis for a sphere', () => {
    expect(axialSectionPlan(sphere)).toBeNull();
  });
});
