import { tr } from '../i18n/messages';
import { displayName } from '../math/format';
import { circleDefinitionId } from '../model/definitions';
import { auxiliaryCircleOffer } from './circleConstructions';
import { polygonName } from '../model/polygons';
import { lineNameForDisplay } from '../model/sceneNames';
import { TRIANGLE_CENTRES, type ResolvedScene, type ScenePolygon } from '../model/types';
import { planTriangleCentre, triangleCentreLabel } from './exactConstructions';
import type { ObjectAction, ObjectActionContext, ObjectActionEffect } from './objectActions';
import { planTriangleAltitude, planTriangleSide, triangleAltitudeLabel } from './polygonConstructions';
import type { Action } from './store';

const dispatch = (...actions: Action[]): ObjectActionEffect => ({ kind: 'dispatch', actions });

export function triangleActions(context: ObjectActionContext, polygon: ScenePolygon, resolved: ResolvedScene): ObjectAction[] {
  const { id, refs } = polygon;
  const { state, faces } = context;
  const scene = state.scene;
  const name = polygonName(scene, polygon);

  const centres: ObjectAction[] = TRIANGLE_CENTRES.map((centre) => {
    const plan = planTriangleCentre(scene, resolved, centre, refs);
    const chosen = plan.ok && plan.built && !plan.built.hidden ? plan.built : null;
    const twin = plan.ok ? plan.twin : null;
    return {
      id: `polygon-${centre}`,
      group: 'triangle',
      label: triangleCentreLabel(centre, name),
      effect: chosen
        ? { kind: 'select', selection: { kind: 'point', id: chosen.id } }
        : plan.ok
          ? dispatch({ type: 'add-polygon-centre', id, centre })
          : dispatch(),
      disabled: !plan.ok,
      hint: twin
        ? tr('Сейчас центр совпадает с точкой {{0}}', [displayName(twin.name)])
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
  const [a, b, c] = refs;
  const definition = { kind: 'three-point' as const, refs: [a, b, c] as [string, string, string] };
  const circle = scene.circles.find((candidate) => candidate.id === circleDefinitionId(definition));
  const offer = circle ? null : auxiliaryCircleOffer(scene, resolved, definition);
  const circumcircle: ObjectAction = {
    id: 'polygon-circumcircle',
    group: 'triangle',
    label: circle
      ? tr('Выбрать описанную окружность треугольника {{0}}', [name])
      : tr('Построить описанную окружность треугольника {{0}}', [name]),
    effect: circle
      ? { kind: 'select', selection: { kind: 'circle', id: circle.id } }
      : dispatch({ type: 'add-auxiliary-circle', definition, reveal: true }),
    disabled: !circle && !offer?.ok,
    hint: offer?.ok === false ? offer.reason : undefined,
    menu: true,
  };
  return [...sides, ...altitudes, circumcircle, ...centres];
}
