import { tr } from '../i18n/messages';
import { displayName } from '../math/format';
import { polygonName, resolvePolygonBoundary } from '../model/polygons';
import { resolveScene } from '../model/resolveScene';
import { lineNameForDisplay } from '../model/sceneNames';
import { TRIANGLE_CENTRES, type ScenePolygon } from '../model/types';
import { planTriangleCentre, triangleCentreLabel } from './exactConstructions';
import type { ObjectAction, ObjectActionContext, ObjectActionEffect } from './objectActions';
import { planTriangleAltitude, planTriangleSide, triangleAltitudeLabel } from './polygonConstructions';
import type { Action } from './store';

const dispatch = (...actions: Action[]): ObjectActionEffect => ({ kind: 'dispatch', actions });

export function triangleActions(context: ObjectActionContext, polygon: ScenePolygon): ObjectAction[] {
  const { id, refs } = polygon;
  const { state, faces } = context;
  const scene = state.scene;
  const resolved = resolveScene(scene);
  if (!resolvePolygonBoundary(resolved, refs).positions) return [];
  const name = polygonName(scene, polygon);

  const centres: ObjectAction[] = TRIANGLE_CENTRES.map((centre) => {
    const plan = planTriangleCentre(scene, resolved, centre, refs);
    const chosen = plan.ok ? (plan.built ?? (plan.twin && refs.includes(plan.twin.id) ? plan.twin : null)) : null;
    const twin = plan.ok ? plan.twin : null;
    return {
      id: `polygon-${centre}`,
      group: 'triangle',
      label: triangleCentreLabel(centre, name),
      effect: chosen
        ? { kind: 'select', selection: { kind: 'point', id: chosen.id } }
        : plan.ok
          ? dispatch({ type: 'add-derived-point', def: plan.def, reveal: true })
          : dispatch(),
      disabled: !plan.ok || (twin !== null && chosen === null),
      hint: twin
        ? tr('Центр совпадает с уже стоящей точкой {{0}}: новая точка не нужна.', [displayName(twin.name)])
        : chosen
          ? tr('Эта точка уже построена: {{0}}.', [displayName(chosen.name)])
          : plan.ok
            ? undefined
            : plan.reason,
      menu: true,
    };
  });
  const sides: ObjectAction[] = refs.map((a, index) => {
    const b = refs[(index + 1) % refs.length];
    const plan = planTriangleSide(scene, resolved, faces, id, a, b);
    return {
      id: `polygon-side-${index}`,
      group: 'lines',
      label:
        plan.ok && !plan.done
          ? tr('Провести сторону {{0}}', [lineNameForDisplay(scene, a, b)])
          : tr('Выбрать сторону {{0}}', [lineNameForDisplay(scene, a, b)]),
      effect:
        plan.ok && plan.done && plan.select
          ? { kind: 'select', selection: plan.select }
          : dispatch({ type: 'draw-triangle-side', id, a, b }),
      disabled: !plan.ok,
      hint: plan.ok ? undefined : plan.reason,
      menu: true,
    };
  });
  const altitudes: ObjectAction[] = refs.map((vertex, index) => {
    const a = refs[(index + 1) % refs.length];
    const b = refs[(index + 2) % refs.length];
    const plan = planTriangleAltitude(scene, resolved, faces, id, vertex);
    return {
      id: `polygon-altitude-${index}`,
      group: 'lines',
      label: plan.ok ? plan.label : triangleAltitudeLabel(scene, vertex, a, b),
      effect:
        plan.ok && plan.done && plan.select
          ? { kind: 'select', selection: plan.select }
          : dispatch({ type: 'add-triangle-altitude', id, vertex }),
      disabled: !plan.ok,
      hint: plan.ok ? (plan.done ? plan.message : undefined) : plan.reason,
      menu: true,
    };
  });
  return [...sides, ...altitudes, ...centres];
}
