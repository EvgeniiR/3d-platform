import { describe, expect, it } from 'vitest';
import { vApprox } from '../math/vec3';
import { resolveBodies } from '../model/bodies';
import { bodyClickToPointDef, bodySurfacePoint } from '../model/bodySurface';
import { resolveScene } from '../model/resolveScene';
import { addPoint } from '../model/sceneObjects';
import { sceneFromTemplate } from '../model/sceneTemplate';
import { bodySurfacePlacement } from './bodySurfacePlacement';

describe('round-surface pointer placement', () => {
  it('previews the legacy point that the click will reuse instead of the adjacent rung', () => {
    const built = sceneFromTemplate('sphere', { r: '3' });
    if (!built.ok) throw new Error(built.error);
    const bodyId = built.scene.bodies[0].id;
    const added = addPoint(built.scene, {
      name: 'M',
      role: 'aux',
      def: {
        kind: 'on-body',
        bodyId,
        surface: 'sphere',
        chart: 'positive',
        u: '1/4',
        v: '1/4',
      },
    });
    const resolved = resolveScene(added.scene);
    const legacy = resolved.byId.get(added.id)?.position;
    const geometry = resolveBodies(added.scene, resolved)[0]?.geometry;
    if (!legacy || !geometry) throw new Error('The legacy surface point did not resolve');
    const hit = vApprox(legacy);
    const snappedDef = bodyClickToPointDef(bodyId, geometry, hit);
    if (!snappedDef) throw new Error('The surface hit did not snap');
    const snapped = bodySurfacePoint(geometry, snappedDef);
    if (typeof snapped === 'string') throw new Error(snapped);
    expect(vApprox(snapped)).not.toEqual(hit);

    const placement = bodySurfacePlacement(added.scene, snappedDef, hit, new Set());
    expect(placement?.spot).toEqual({ kind: 'existing', id: added.id });
    expect(placement ? vApprox(placement.position) : null).toEqual(hit);
    expect(placement?.surface).toBe('sphere');
  });
});
