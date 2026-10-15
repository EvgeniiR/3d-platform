import { describe, expect, it } from 'vitest';
import { vApprox } from '../math/vec3';
import { computeFigure } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { addPoint, withCircle } from '../model/sceneObjects';
import { sceneFromTemplate } from '../model/sceneTemplate';
import { circlePlacement } from './circlePlacement';

function fixture() {
  const built = sceneFromTemplate('cube', { a: '4' });
  if (!built.ok) throw new Error(built.error);
  const face = computeFigure(built.scene, resolveScene(built.scene)).faces[0];
  const scene = withCircle(built.scene, 'face-circumcircle', face.ids);
  return { scene, id: scene.circles[0].id };
}

describe('circle point placement', () => {
  it('reuses a visible legacy chart point when it is nearer than the snapped rung', () => {
    const { scene, id } = fixture();
    const added = addPoint(scene, { name: 'M', role: 'aux', def: { kind: 'on-circle', circleId: id, chart: 'positive', u: '1/8' } });
    const position = resolveScene(added.scene).byId.get(added.id)!.position!;
    const shown = circlePlacement(added.scene, id, vApprox(position), { snap: true }, new Set());
    expect(shown?.spot).toEqual({ kind: 'existing', id: added.id });
    expect(shown?.position).toEqual(position);
    const hidden = circlePlacement(added.scene, id, vApprox(position), { snap: true }, new Set([added.id]));
    expect(hidden?.spot.kind).toBe('new');
  });

  it('reuses an exact visible twin but keeps hidden twins out of the click target', () => {
    const { scene, id } = fixture();
    const added = addPoint(scene, { name: 'M', role: 'aux', def: { kind: 'on-circle', circleId: id, chart: 'positive', u: '1/4' } });
    const position = resolveScene(added.scene).byId.get(added.id)!.position!;
    expect(circlePlacement(added.scene, id, vApprox(position), { snap: true }, new Set())?.spot).toEqual({
      kind: 'existing',
      id: added.id,
    });
    expect(circlePlacement(added.scene, id, vApprox(position), { snap: true }, new Set([added.id]))?.spot.kind).toBe('new');
  });
});
