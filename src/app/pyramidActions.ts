import { tr } from '../i18n/messages';
import type { FigureFace } from '../model/figure';
import { resolvedPolyhedraOf, type ResolvedPolyhedron } from '../model/polyhedra';
import { resolveScene } from '../model/resolveScene';
import { describeSection } from '../model/sceneWording';
import { describePolygon, scenePolygons } from '../model/polygons';
import type { ResolvedScene, Scene, ScenePolyhedron } from '../model/types';
import type { ObjectAction } from './objectActions';
import { altitudeHull, planPyramidAltitude, planPyramidOnBase } from './pyramidConstructions';
import { altitudeBase } from './polyhedronFaces';
import type { SceneObjectSelection } from './selection';

export function pyramidBaseNotice(scene: Scene, body: ScenePolyhedron, found: ResolvedPolyhedron): string | null {
  if (found.pyramidBase === 'stale') {
    return tr('Связь с выбранным основанием утрачена. Многогранник сохраняет прежние точки.');
  }
  if (found.pyramidBase !== 'current' || !body.pyramidBase) return null;
  const { id, kind } = body.pyramidBase;
  if (kind === 'section') {
    const cut = scene.sections.find((section) => section.id === id);
    return cut ? tr('Выбранное основание: {{0}}', [describeSection(scene, cut)]) : null;
  }
  const polygon = scenePolygons(scene).find((item) => item.id === id);
  return polygon ? tr('Выбранное основание: {{0}}', [describePolygon(scene, polygon)]) : null;
}

export function pyramidAltitudeAction(
  scene: Scene,
  faces: readonly FigureFace[],
  face: Extract<SceneObjectSelection, { kind: 'face' | 'polyhedron-face' }>,
  resolved?: ResolvedScene,
): ObjectAction | null {
  const hull = altitudeHull(scene, faces, face);
  if (!hull.some((candidate) => altitudeBase(hull, candidate.ids))) return null;
  const plan = planPyramidAltitude(scene, resolved ?? resolveScene(scene), faces, face);
  return {
    id: 'pyramid-altitude',
    label: plan.ok ? plan.label : tr('Построить высоту к грани'),
    effect: { kind: 'dispatch', actions: plan.ok ? [{ type: 'add-pyramid-altitude', face }] : [] },
    ...(plan.ok ? { hint: plan.done ? plan.message : undefined } : { disabled: true, hint: plan.reason }),
    menu: true,
  };
}

export function pyramidRebuildAction(scene: Scene, faces: readonly FigureFace[], body: ScenePolyhedron): ObjectAction | null {
  const { pyramidBase: base } = body;
  if (!base || resolvedPolyhedraOf(scene).find((found) => found.id === body.id)?.pyramidBase !== 'stale') return null;
  const plan = planPyramidOnBase(scene, resolveScene(scene), faces, base);
  return {
    id: 'pyramid-rebuild',
    label: tr('Построить пирамиду на текущем основании'),
    effect: { kind: 'dispatch', actions: [{ type: 'add-pyramid-on-base', base }] },
    ...(plan.ok ? {} : { disabled: true, hint: plan.reason }),
  };
}
