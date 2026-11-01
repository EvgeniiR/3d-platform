import { sceneFromTemplate } from '../model/sceneTemplate';
import { resolveScene } from '../model/resolveScene';
import { resolvePolyhedra } from '../model/polyhedra';
import { computeFigure } from '../model/figure';
import { planBox } from './polyhedronConstructions';

/** The visible authoring path's small cube, with shared supporting planes and distinct owners. */
export function smallCubeFaces() {
  const built = sceneFromTemplate('cube', { a: '6' });
  if (!built.ok) throw Error(built.error);
  const scene = built.scene;
  ['B', 'C', 'D'].forEach((b, at) => {
    const id = ['M', 'N', 'K'][at];
    scene.points.push({ id, name: id, role: 'aux', def: { kind: 'ratio', a: 'A', b, m: '1', n: '2' } });
  });
  const planned = planBox(scene, resolveScene(scene), {
    shape: 'cube',
    base: ['A', 'M', 'N', 'K'],
    side: { point: 'A1', opposite: false },
  });
  if (!planned.ok) throw Error(planned.reason);
  const resolved = resolveScene(planned.scene);
  return {
    scene: planned.scene,
    id: planned.id,
    resolved,
    body: resolvePolyhedra(planned.scene, resolved)[0],
    faces: computeFigure(planned.scene, resolved).faces,
  };
}
