import { planeFromPoints, polygonAreaVector } from '../geometry/section';
import { tr } from '../i18n/messages';
import { type MeasureScale } from '../math/dimension';
import { capitalize, exactValue, piValue, rootValue, type PiValue } from '../math/format';
import { RAD_ZERO, radAbs, radMulRat, radSign } from '../math/rad';
import { rat } from '../math/rational';
import { vDot, vSub } from '../math/vec3';
import { resolveBodies } from '../model/bodies';
import { resolveCircles } from '../model/circles';
import type { FigureFace } from '../model/figure';
import {
  diskAreaQuantity,
  exactQuantityText,
  polygonAreaQuantity,
  polyhedronQuantities,
  roundSolidQuantities,
  sectionAreaQuantity,
  type Measurement,
} from '../model/measures';
import { measurementRatio } from '../model/measurementRatio';
import { resolvePolygons, scenePolygons } from '../model/polygons';
import { polyhedronCornerIds, resolvedPolyhedraOf } from '../model/polyhedra';
import { pointPlaneSq } from '../model/relations';
import { pointName } from '../model/sceneNames';
import { canonicalFaceKey } from '../model/sceneObjects';
import { describeBody } from '../model/sceneWording';
import { resolveSections } from '../model/sections';
import { SPACE_TARGET, type ResolvedScene, type Scene } from '../model/types';
import type { ObjectAction, ObjectActionContext } from './objectActions';
import { altitudeBase } from './polyhedronFaces';
import { operandKind, sameSelection, type OperandKind, type SceneObjectSelection, type SceneObjectSelections } from './selection';
import { appearsAtStep, hideableRef } from './visibility';

const VOLUME_KINDS = ['figure', 'polyhedron', 'body'] as const;
const AREA_KINDS = [...VOLUME_KINDS, 'face', 'polyhedron-face', 'circle', 'section', 'polygon'] as const;
type VolumeObject = Extract<SceneObjectSelection, { kind: (typeof VOLUME_KINDS)[number] }>;
type AreaObject = Extract<SceneObjectSelection, { kind: (typeof AREA_KINDS)[number] }>;
type BaseFace = Extract<AreaObject, { kind: 'face' | 'polyhedron-face' }>;

export const MAIN_FIGURE_SELECTION = { kind: 'figure' } as const;

const VOLUME = {
  id: 'compare-volumes',
  title: tr('Сравнить объёмы'),
  prompt: tr('Выберите второе тело. Объём первого делится на объём второго.'),
  refusal: tr('Выберите другое тело из списка или на чертеже.'),
  showLabel: tr('Показать отношение объёмов'),
  hideLabel: tr('Скрыть отношение объёмов'),
  ratioLabel: tr('Отношение объёмов'),
};

const AREA = {
  id: 'compare-areas',
  title: tr('Сравнить площади'),
  prompt: tr('Выберите второй объект. Площадь первого делится на площадь второго.'),
  refusal: tr('Выберите другой объект, у которого есть площадь.'),
  showLabel: tr('Показать отношение площадей'),
  hideLabel: tr('Скрыть отношение площадей'),
  ratioLabel: tr('Отношение площадей'),
};

const BASES = {
  id: 'compare-base-altitudes',
  title: tr('Сравнить произведения площадей оснований на высоты'),
  prompt: tr('Выберите другую грань этого тетраэдра.'),
  refusal: tr('Нужна другая грань того же тетраэдра.'),
  showLabel: tr('Показать площади оснований и высоты'),
  hideLabel: tr('Скрыть площади оснований и высоты'),
  ratioLabel: tr('Отношение S₁·h₁ / S₂·h₂'),
};

function isVolumeObject(selection: SceneObjectSelection): selection is VolumeObject {
  return VOLUME_KINDS.some((kind) => kind === selection.kind);
}

function isAreaObject(scene: Scene, selection: SceneObjectSelection): selection is AreaObject {
  return (
    AREA_KINDS.some((kind) => kind === selection.kind) &&
    (selection.kind !== 'section' || scene.sections.some((section) => section.id === selection.id && section.target !== SPACE_TARGET))
  );
}

function isBaseFace(selection: SceneObjectSelection): selection is BaseFace {
  return selection.kind === 'face' || selection.kind === 'polyhedron-face';
}

function volumeChoices(scene: Scene, faces: readonly FigureFace[]): VolumeObject[] {
  return [
    ...(faces.length > 0 ? [MAIN_FIGURE_SELECTION] : []),
    ...scene.polyhedra.map((body) => ({ kind: 'polyhedron' as const, id: body.id })),
    ...scene.bodies.map((body) => ({ kind: 'body' as const, id: body.id })),
  ];
}

function areaChoices(scene: Scene, faces: readonly FigureFace[]): AreaObject[] {
  return [
    ...volumeChoices(scene, faces),
    ...faces.map((face) => ({ kind: 'face' as const, ids: face.ids })),
    ...resolvedPolyhedraOf(scene).flatMap((body) =>
      body.faces.map((face) => ({ kind: 'polyhedron-face' as const, polyhedronId: body.id, ids: face.ids })),
    ),
    ...scene.circles.map((circle) => ({ kind: 'circle' as const, id: circle.id })),
    ...scene.sections.filter((section) => section.target !== SPACE_TARGET).map((section) => ({ kind: 'section' as const, id: section.id })),
    ...scenePolygons(scene).map((polygon) => ({ kind: 'polygon' as const, id: polygon.id })),
  ];
}

function tetrahedronFaces(scene: Scene, faces: readonly FigureFace[], anchor: BaseFace): readonly FigureFace[] {
  const hull =
    anchor.kind === 'face' ? faces : (resolvedPolyhedraOf(scene).find((polyhedron) => polyhedron.id === anchor.polyhedronId)?.faces ?? []);
  return hull.length === 4 && polyhedronCornerIds(hull).size === 4 ? hull : [];
}

/** Round bodies share a noun, so their definitions distinguish them in an ordered comparison. */
export function comparisonBodyName(scene: Scene, selection: SceneObjectSelection): string | null {
  const body = selection.kind === 'body' ? scene.bodies.find((candidate) => candidate.id === selection.id) : undefined;
  return body ? capitalize(describeBody(scene, body)) : null;
}

function solidQuantities(scene: Scene, resolved: ResolvedScene, faces: readonly FigureFace[], selection: VolumeObject) {
  if (selection.kind === 'body') {
    const geometry = resolveBodies(scene, resolved).find((candidate) => candidate.id === selection.id)?.geometry;
    return geometry ? roundSolidQuantities(geometry) : null;
  }
  const hull = selection.kind === 'figure' ? faces : resolvedPolyhedraOf(scene).find((candidate) => candidate.id === selection.id)?.faces;
  return hull ? polyhedronQuantities(hull.map((face) => face.positions)) : null;
}

function areaQuantity(scene: Scene, resolved: ResolvedScene, faces: readonly FigureFace[], selection: AreaObject): PiValue | null {
  if (isVolumeObject(selection)) return solidQuantities(scene, resolved, faces, selection)?.surface ?? null;
  switch (selection.kind) {
    case 'face':
    case 'polyhedron-face': {
      const hull = selection.kind === 'face' ? faces : resolvedPolyhedraOf(scene).find((body) => body.id === selection.polyhedronId)?.faces;
      const face = hull?.find((candidate) => canonicalFaceKey(candidate.ids) === canonicalFaceKey(selection.ids));
      return face ? polygonAreaQuantity(face.positions) : null;
    }
    case 'polygon': {
      const positions = resolvePolygons(scene, resolved).find((candidate) => candidate.id === selection.id)?.positions;
      return positions ? polygonAreaQuantity(positions) : null;
    }
    case 'circle': {
      const circle = resolveCircles(scene, resolved).find((candidate) => candidate.id === selection.id)?.geometry;
      return circle ? diskAreaQuantity(circle.radiusSq) : null;
    }
    case 'section': {
      const section = resolveSections(scene, resolved, faces).find((candidate) => candidate.id === selection.id);
      if (section?.contact) return piValue(exactValue(RAD_ZERO), false);
      return section?.geometry ? sectionAreaQuantity(section.geometry) : null;
    }
  }
}

function ratioRow(label: string, first: PiValue | null, second: PiValue | null): Measurement {
  if (!first || !second) return { label, value: tr('Для выбранных объектов точное отношение недоступно.') };
  return { label, value: measurementRatio(first, second) ?? tr('Отношение не определено, так как вторая величина равна нулю.') };
}

function measureRows(
  labels: readonly [string, string],
  quantities: readonly [PiValue | null, PiValue | null],
  power: 2 | 3,
  scale: MeasureScale,
): Measurement[] {
  return labels.map((label, index) => {
    const value = quantities[index];
    return { label, value: value ? exactQuantityText(value, power, scale) : tr('Точное значение недоступно.') };
  });
}

function areaLabel(selection: AreaObject, first: boolean): string {
  return isVolumeObject(selection)
    ? first
      ? tr('Первая площадь полной поверхности')
      : tr('Вторая площадь полной поверхности')
    : first
      ? tr('Первая площадь')
      : tr('Вторая площадь');
}

function baseMeasurements(
  scene: Scene,
  resolved: ResolvedScene,
  hull: readonly FigureFace[],
  selection: BaseFace,
  first: boolean,
  scale: MeasureScale,
): { rows: Measurement[]; product: PiValue } | null {
  const base = altitudeBase(hull, selection.ids);
  if (!base) return null;
  const [a, b, c] = base.refs.map((id) => resolved.byId.get(id)?.position);
  const apex = resolved.byId.get(base.apex)?.position;
  if (!a || !b || !c || !apex) return null;
  const plane = planeFromPoints(a, b, c);
  const heightSq = plane ? pointPlaneSq(apex, plane) : null;
  if (!heightSq || radSign(heightSq) <= 0) return null;
  const area = polygonAreaQuantity(base.face.positions);
  const height = piValue(rootValue(heightSq), false);
  // The area-vector norm is 2S. Dotting with the displacement to the apex gives ±2S·h.
  const heightProduct = radMulRat(radAbs(vDot(polygonAreaVector(base.face.positions), vSub(apex, a))), rat(1n, 2n));
  const product = piValue(exactValue(heightProduct), false);
  const apexName = pointName(scene, base.apex);
  return {
    rows: [
      { label: first ? tr('Первая площадь основания') : tr('Вторая площадь основания'), value: exactQuantityText(area, 2, scale) },
      {
        label: first ? tr('Первая высота из вершины {{0}}', [apexName]) : tr('Вторая высота из вершины {{0}}', [apexName]),
        value: exactQuantityText(height, 1, scale),
      },
      { label: first ? 'S₁·h₁' : 'S₂·h₂', value: exactQuantityText(product, 3, scale) },
    ],
    product,
  };
}

type Comparison = typeof VOLUME;

function startComparison(spec: Comparison, choices: readonly SceneObjectSelection[], anchor: SceneObjectSelection): ObjectAction[] {
  const others = choices.filter((selection) => !sameSelection(selection, anchor));
  if (others.length === 0 || !choices.some((selection) => sameSelection(selection, anchor))) return [];
  return [
    {
      id: spec.id,
      label: `${spec.title}…`,
      group: 'compare',
      several: true,
      effect: {
        kind: 'collect',
        request: {
          title: spec.title,
          total: 2,
          prompt: spec.prompt,
          refusal: spec.refusal,
          accepts: [...new Set(others.map((selection) => operandKind(selection)).filter((kind): kind is OperandKind => kind !== null))],
          choices: others,
        },
      },
    },
  ];
}

function readout(spec: Comparison, measurements: Measurement[]): ObjectAction {
  return {
    id: spec.id,
    label: spec.showLabel,
    group: 'compare',
    several: true,
    effect: { kind: 'measure', measurements, hideLabel: spec.hideLabel },
  };
}

/** Both the contextual starter and the completed pair use the same ordered comparison. */
export function sceneComparisonActions(
  { state, faces }: ObjectActionContext,
  selections: SceneObjectSelections,
  resolve: () => ResolvedScene,
): ObjectAction[] {
  if (selections.length === 0 || selections.length > 2) return [];
  const { scene, scale } = state;
  const [first, second] = selections;
  if (!isAreaObject(scene, first) || (second && !isAreaObject(scene, second))) return [];
  const available = (selection: SceneObjectSelection): boolean => {
    const owner = selection.kind === 'polyhedron-face' ? { kind: 'polyhedron' as const, id: selection.polyhedronId } : selection;
    const ref = hideableRef(scene, owner);
    return ref === null || appearsAtStep(state, ref) === null;
  };
  if (!available(first) || (second && !available(second))) return [];
  const hull = isBaseFace(first) ? tetrahedronFaces(scene, faces, first) : [];
  const baseChoices: BaseFace[] = isBaseFace(first) ? hull.map((face) => ({ ...first, ids: face.ids })) : [];
  if (!second) {
    return [
      ...(isVolumeObject(first) ? startComparison(VOLUME, volumeChoices(scene, faces).filter(available), first) : []),
      ...startComparison(AREA, areaChoices(scene, faces).filter(available), first),
      ...startComparison(BASES, baseChoices, first),
    ];
  }

  if (sameSelection(first, second)) return [];
  const actions: ObjectAction[] = [];
  if (isVolumeObject(first) && isVolumeObject(second)) {
    const quantities = [
      solidQuantities(scene, resolve(), faces, first)?.volume ?? null,
      solidQuantities(scene, resolve(), faces, second)?.volume ?? null,
    ] as const;
    actions.push(
      readout(VOLUME, [
        ...measureRows([tr('Первый объём'), tr('Второй объём')], quantities, 3, scale),
        ratioRow(VOLUME.ratioLabel, ...quantities),
      ]),
    );
  }
  const areas = [areaQuantity(scene, resolve(), faces, first), areaQuantity(scene, resolve(), faces, second)] as const;
  actions.push(
    readout(AREA, [
      ...measureRows([areaLabel(first, true), areaLabel(second, false)], areas, 2, scale),
      ratioRow(AREA.ratioLabel, ...areas),
    ]),
  );
  if (isBaseFace(first) && isBaseFace(second) && baseChoices.some((choice) => sameSelection(choice, second))) {
    const before = baseMeasurements(scene, resolve(), hull, first, true, scale);
    const after = baseMeasurements(scene, resolve(), hull, second, false, scale);
    actions.push(
      readout(BASES, [
        ...(before?.rows ?? []),
        ...(after?.rows ?? []),
        ratioRow(BASES.ratioLabel, before?.product ?? null, after?.product ?? null),
      ]),
    );
  }
  return actions;
}
