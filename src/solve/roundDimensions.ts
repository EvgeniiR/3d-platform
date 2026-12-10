import { tr } from '../i18n/messages';
import { displayName, escapeName, exactValue, piValue, piValueTex, radToTex, rootValue } from '../math/format';
import { parseExact } from '../math/parse';
import { rat } from '../math/rational';
import { type Rad, radFromInt, radIsZero, radMul, radSub } from '../math/rad';
import { vEq, vLenSq, vSub } from '../math/vec3';
import type { BodyGeometry } from '../model/bodies';
import { pointOnRim, pointOnSphereAngle } from '../model/bodySurface';
import { givenRoundBodyHeight, roundBodyGivens, roundTemplateGivens } from '../model/roundBodyGivens';
import { coneRadiusFromSlant } from '../model/templatesRound';
import type { Scene, SceneBody } from '../model/types';
import { coordsTex, factorTex } from './helpers';
import { axialSectionDrawing } from './roundAxialDrawing';
import type { Cue, Pt, SolutionStep } from './types';

export interface RoundDimensionEvidence {
  steps: SolutionStep[];
  radiusGiven: boolean;
  heightGiven: boolean;
  radiusDerived: boolean;
  heightDerived: boolean;
  warnings: string[];
  error?: string;
}

export interface RoundDimensionNeeds {
  radius?: boolean;
  height?: boolean;
}

/**
 * Whether the cone's slant height is a given of the statement: the template was built from it
 * and the axis is still the template's own. A total surface `πr(r+l)` then needs no height.
 */
export function givenConeSlant(scene: Scene, body: SceneBody): boolean {
  const verified = roundTemplateGivens(scene, body);
  return (
    body.kind === 'cone' &&
    !!verified?.heightMatches &&
    (verified.params.heightMode === 'slant' || coneRadiusFromSlant(verified.params.heightMode))
  );
}

/** Authored coordinates justify only the dimensions consumed by the selected formula. */
export function roundDimensionEvidence(
  scene: Scene,
  body: SceneBody,
  geometry: BodyGeometry,
  needs: RoundDimensionNeeds = {},
): RoundDimensionEvidence {
  const heightNeeded = needs.height !== false && body.kind !== 'sphere';
  const verified = roundTemplateGivens(scene, body);
  const nativeHeight = givenRoundBodyHeight(scene, body);
  const radiusNeeded = needs.radius !== false || (heightNeeded && !!verified?.heightMatches && nativeHeight === null);
  const axial =
    geometry.kind === 'cylinder' &&
    ((radiusNeeded && verified?.radiusMatches && verified.params.radiusMode === 'diameter') ||
      (heightNeeded && verified?.heightMatches && verified.params.heightMode === 'axial-diagonal'))
      ? axialSectionDrawing(geometry)
      : null;
  const requiredPoints = new Set<string>();
  if (radiusNeeded && body.radius.kind === 'to-point') {
    requiredPoints.add(body.radius.from);
    requiredPoints.add(body.radius.to);
  }
  if (heightNeeded) {
    requiredPoints.add(body.base);
    requiredPoints.add(body.kind === 'cone' ? body.apex : body.top);
  }
  const givens = roundBodyGivens(scene, body);
  const points = new Map<string, Pt>();
  for (const point of givens.coordinatePoints) {
    if (!requiredPoints.has(point.id) || point.def.kind !== 'coords') continue;
    try {
      points.set(point.id, {
        id: point.id,
        name: point.name,
        position: {
          x: parseExact(point.def.x),
          y: parseExact(point.def.y),
          z: parseExact(point.def.z),
        },
      });
    } catch {
      return {
        steps: [],
        radiusGiven: false,
        heightGiven: false,
        radiusDerived: false,
        heightDerived: false,
        warnings: [],
        error: tr('Допишите заданные координаты точек, определяющих размеры тела.'),
      };
    }
  }
  const pointCues = (items: Pt[]): Cue[] =>
    items.map((point) => ({ kind: 'point', at: point.position, label: displayName(point.name), color: 'aux' }));
  const result: RoundDimensionEvidence = {
    steps: [],
    radiusGiven: false,
    heightGiven: false,
    radiusDerived: false,
    heightDerived: false,
    warnings: [],
  };
  if (points.size > 0) {
    result.steps.push({
      id: 'solid-coordinate-givens',
      title: tr('Заданные координаты'),
      lines: [...points.values()].map(coordsTex),
      note: tr('Координаты этих точек заданы в прямоугольной системе координат.'),
      cues: pointCues([...points.values()]),
    });
  }
  const distance = (symbol: 'r' | 'h', from: Pt, to: Pt, note: string): SolutionStep => {
    const square = vLenSq(vSub(to.position, from.position));
    const substitution = (['x', 'y', 'z'] as const)
      .map((axis) => `\\left(${factorTex(to.position[axis])}-${factorTex(from.position[axis])}\\right)^2`)
      .join('+');
    return {
      id: `solid-${symbol}-coordinate-distance`,
      title: symbol === 'h' ? tr('Высота по координатам') : tr('Радиус по координатам'),
      lines: [
        `${symbol}=${escapeName(from.name)}${escapeName(to.name)}`,
        `${symbol}^2=${substitution}`,
        `${symbol}^2=${radToTex(square)},\\qquad ${symbol}=${rootValue(square).tex}`,
      ],
      note: tr('{{0}} Квадрат расстояния между двумя точками равен сумме квадратов разностей их одноимённых координат.', [note]),
      cues: [...pointCues([from, to]), { kind: 'segment', from: from.position, to: to.position, color: 'aux', label: symbol }],
    };
  };
  if (radiusNeeded && body.radius.kind === 'to-point') {
    const from = points.get(body.radius.from),
      to = points.get(body.radius.to);
    if (from && to) {
      if (!radIsZero(radSub(vLenSq(vSub(to.position, from.position)), geometry.radiusSq)))
        result.error = tr('Заданные концы радиуса не соответствуют выбранному телу.');
      else {
        result.radiusDerived = true;
        result.steps.push(distance('r', from, to, tr('Радиус задан длиной указанного отрезка.')));
      }
    }
  } else if (radiusNeeded && verified?.radiusMatches && verified.params.radiusMode === 'diameter') {
    result.radiusDerived = true;
    const dial = (degrees: number) =>
      geometry.kind === 'sphere' ? pointOnSphereAngle(geometry, rat(0), rat(degrees)) : pointOnRim(geometry, 'base', rat(degrees));
    const [start, end] = axial ? axial.polygon : [dial(180), dial(0)];
    const centre = geometry.kind === 'sphere' ? geometry.center : geometry.base;
    const diameterCues: Cue[] =
      typeof start === 'string' || typeof end === 'string'
        ? []
        : [
            { kind: 'segment', from: start, to: end, color: 'a', label: 'D' },
            { kind: 'segment', from: centre, to: end, color: 'result', label: 'r' },
          ];
    result.steps.push({
      id: 'solid-r-diameter',
      title: tr('Радиус по диаметру'),
      lines: [`D=${radToTex(parseExact(verified.params.diameter))}`, `r=\\dfrac{D}{2}=${radToTex(verified.dimensions.r)}`],
      note: tr('Радиус равен половине заданного диаметра.'),
      cues: [{ kind: 'body', id: body.id, color: 'aux' }, ...diameterCues],
      ...(axial ? { view: axial.view } : {}),
    });
  } else if (radiusNeeded && verified?.radiusMatches && verified.params.radiusMode === 'volume' && geometry.kind === 'sphere') {
    const { params, dimensions } = verified;
    const volume = piValueTex(piValue(exactValue(parseExact(params.volumeFactor))));
    const rim = pointOnSphereAngle(geometry, rat(90), rat(0));
    result.radiusDerived = true;
    result.steps.push({
      id: 'solid-r-volume',
      title: tr('Радиус шара по объёму'),
      lines: [`V=${volume},\\quad V=\\dfrac{4}{3}\\pi r^3`, `r=\\sqrt[3]{\\dfrac{3V}{4\\pi}}=${radToTex(dimensions.r)}`],
      note: tr('Из формулы объёма шара выражаем куб радиуса и извлекаем кубический корень.'),
      cues: [
        { kind: 'body', id: body.id, color: 'aux' },
        ...(typeof rim === 'string'
          ? []
          : [{ kind: 'segment' as const, from: geometry.center, to: rim, color: 'result' as const, label: 'r' }]),
      ],
    });
  } else if (radiusNeeded && verified?.heightMatches && coneRadiusFromSlant(verified.params.heightMode) && geometry.kind === 'cone') {
    const { params, dimensions } = verified;
    const slant = radToTex(parseExact(params.slantHeight));
    const r = radToTex(dimensions.r);
    const byAngle = params.heightMode === 'slant-angle';
    const rim = pointOnRim(geometry, 'base', rat(0));
    result.radiusDerived = true;
    result.steps.push({
      id: 'solid-r-slant',
      title: tr('Радиус основания по образующей'),
      lines: byAngle
        ? [
            `l=${slant},\\quad\\alpha=${params.slantInclination}^\\circ`,
            `r=l\\cos\\alpha=${slant}\\cos ${params.slantInclination}^\\circ=${r}`,
          ]
        : [`l=${slant},\\quad h=${radToTex(dimensions.h)}`, `r=\\sqrt{l^2-h^2}=${r}`],
      note: byAngle
        ? tr('Радиус — прилежащий катет прямоугольного треугольника при угле наклона образующей к основанию.')
        : tr('Образующая — гипотенуза, а высота и радиус — катеты. Находим радиус по теореме Пифагора.'),
      cues: [
        { kind: 'body', id: body.id, color: 'aux' },
        { kind: 'segment', from: geometry.base, to: geometry.apex, color: 'a', label: 'h' },
        ...(typeof rim === 'string'
          ? []
          : [
              { kind: 'segment' as const, from: geometry.apex, to: rim, color: 'a' as const, label: 'l' },
              { kind: 'segment' as const, from: geometry.base, to: rim, color: 'result' as const, label: 'r' },
              { kind: 'angle' as const, at: geometry.base, toward1: rim, toward2: geometry.apex, color: 'b' as const },
            ]),
      ],
    });
  } else if (radiusNeeded && body.radius.kind === 'expr') {
    result.radiusGiven = true;
  }
  if (heightNeeded && geometry.kind !== 'sphere') {
    if (nativeHeight !== null) {
      result.heightGiven = true;
    } else if (verified?.heightMatches) {
      result.heightDerived = true;
      const { params, dimensions } = verified;
      const h = radToTex(dimensions.h),
        r = radToTex(dimensions.r);
      const heightSq = radToTex(radMul(dimensions.h, dimensions.h));
      // The radius is already known (given, or the step above); the lines substitute it.
      const squareTex = (value: Rad) => radToTex(radMul(value, value));
      const lines: string[] = [];
      let note: string;
      if (params.heightMode === 'slant') {
        const slant = parseExact(params.slantHeight);
        lines.push(`l=${radToTex(slant)},\\quad h^2=l^2-r^2=${squareTex(slant)}-${squareTex(dimensions.r)}=${heightSq}`, `h=${h}`);
        note = tr(
          'Образующая конуса задана. Она является гипотенузой прямоугольного треугольника с катетами r и h; высоту находим по теореме Пифагора.',
        );
      } else if (params.heightMode === 'slant-angle') {
        lines.push(`l=${radToTex(parseExact(params.slantHeight))},\\quad\\alpha=${params.slantInclination}^\\circ`, `h=l\\sin\\alpha=${h}`);
        note = tr('Высота — противолежащий катет прямоугольного треугольника при угле наклона образующей к основанию.');
      } else if (params.heightMode === 'inclination') {
        lines.push(
          `\\alpha=${params.slantInclination}^\\circ,\\quad\\operatorname{tg}\\alpha=\\dfrac{h}{r}`,
          `h=r\\operatorname{tg}\\alpha=${r}\\operatorname{tg} ${params.slantInclination}^\\circ=${h}`,
        );
        note = tr(
          'Проекция образующей конуса на основание — радиус. В прямоугольном треугольнике тангенс заданного угла наклона равен h/r; отсюда находим высоту.',
        );
      } else {
        const diagonal = parseExact(params.axialDiagonal),
          diameter = radMul(radFromInt(2n), dimensions.r);
        lines.push(
          `d=${radToTex(diagonal)}`,
          `d^2=(2r)^2+h^2`,
          `h^2=d^2-(2r)^2=${squareTex(diagonal)}-${squareTex(diameter)}=${heightSq}`,
          `h=${h}`,
        );
        note = tr('Осевое сечение цилиндра — прямоугольник со сторонами 2r и h. Его диагональ задана; высоту находим по теореме Пифагора.');
      }
      const rectangle = params.heightMode === 'axial-diagonal' ? axial : null;
      const coneRim = geometry.kind === 'cone' ? pointOnRim(geometry, 'base', rat(0)) : null;
      const heightCues: Cue[] = rectangle
        ? [
            { kind: 'polygon', points: rectangle.polygon, color: 'aux', filled: false },
            { kind: 'segment', from: rectangle.polygon[0], to: rectangle.polygon[1], color: 'a', label: '2r' },
            { kind: 'segment', from: rectangle.polygon[0], to: rectangle.polygon[2], color: 'a', label: 'd' },
            { kind: 'segment', from: rectangle.polygon[1], to: rectangle.polygon[2], color: 'result', label: 'h' },
            { kind: 'angle', at: rectangle.polygon[1], toward1: rectangle.polygon[0], toward2: rectangle.polygon[2], color: 'aux' },
          ]
        : [
            {
              kind: 'segment',
              from: geometry.base,
              to: geometry.kind === 'cone' ? geometry.apex : geometry.top,
              color: 'result',
              label: 'h',
            },
            ...(geometry.kind === 'cone' && coneRim && typeof coneRim !== 'string'
              ? [
                  { kind: 'segment' as const, from: geometry.base, to: coneRim, color: 'a' as const, label: 'r' },
                  { kind: 'segment' as const, from: coneRim, to: geometry.apex, color: 'a' as const, label: 'l' },
                  { kind: 'angle' as const, at: geometry.base, toward1: coneRim, toward2: geometry.apex, color: 'b' as const },
                  ...(['inclination', 'slant-angle'].includes(params.heightMode)
                    ? [
                        {
                          kind: 'angle' as const,
                          at: coneRim,
                          toward1: geometry.apex,
                          toward2: geometry.base,
                          color: 'b' as const,
                          label: `${params.slantInclination}°`,
                        },
                      ]
                    : []),
                ]
              : []),
          ];
      result.steps.push({
        id: 'solid-h-template',
        title: tr('Высота по заданным размерам'),
        lines,
        note,
        cues: [{ kind: 'body', id: body.id, color: 'aux' }, ...heightCues],
        ...(rectangle ? { view: rectangle.view } : {}),
      });
    } else {
      const from = points.get(body.base),
        to = points.get(body.kind === 'cone' ? body.apex : body.top);
      const far = geometry.kind === 'cone' ? geometry.apex : geometry.top;
      if (from && to) {
        if (!vEq(from.position, geometry.base) || !vEq(to.position, far))
          result.error = tr('Заданные точки оси не соответствуют выбранному телу.');
        else {
          result.heightDerived = true;
          result.steps.push(
            distance(
              'h',
              from,
              to,
              body.kind === 'cylinder'
                ? tr('Высота прямого кругового цилиндра равна расстоянию между центрами оснований.')
                : tr('Высота прямого кругового конуса равна расстоянию от вершины до центра основания.'),
            ),
          );
        }
      }
    }
  }
  const missing = givens.missing.filter((kind) => (kind === 'axis' ? heightNeeded : radiusNeeded));
  if (missing.length > 0) {
    const dimensions = missing.map((kind) => (kind === 'axis' ? tr('высоты') : tr('радиуса'))).join(tr(' и '));
    result.warnings.push(
      tr(
        'Вычисление {{0}} по построенным точкам здесь не расписано. Для полного решения задачи обоснуйте его по условию; ниже приведена точная подстановка размеров в формулы тела.',
        [dimensions],
      ),
    );
  }
  return result;
}
