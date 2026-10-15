import { tr } from '../i18n/messages';
import { displayName, escapeName, radToTex, rootValue } from '../math/format';
import { parseExact } from '../math/parse';
import { type Rad, radFromInt, radIsZero, radMul, radSub } from '../math/rad';
import { vEq, vLenSq, vSub } from '../math/vec3';
import type { BodyGeometry } from '../model/bodies';
import { givenRoundBodyHeight, roundBodyGivens, roundTemplateGivens } from '../model/roundBodyGivens';
import type { Scene, SceneBody } from '../model/types';
import { coordsTex, factorTex } from './helpers';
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
  return body.kind === 'cone' && !!verified?.heightMatches && verified.params.heightMode === 'slant';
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
  const radiusNeeded =
    needs.radius !== false || (heightNeeded && verified?.heightMatches && (verified.params.heightMode ?? 'height') !== 'height');
  const requiredPoints = new Set<string>();
  if (radiusNeeded && body.radius.kind === 'to-point') {
    requiredPoints.add(body.radius.from);
    requiredPoints.add(body.radius.to);
  }
  if (heightNeeded) {
    requiredPoints.add(body.base);
    requiredPoints.add(body.kind === 'cylinder' ? body.top : body.apex);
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
    result.steps.push({
      id: 'solid-r-diameter',
      title: tr('Радиус по диаметру'),
      lines: [`D=${radToTex(parseExact(verified.params.diameter))}`, `r=\\dfrac{D}{2}=${radToTex(verified.dimensions.r)}`],
      note: tr('Радиус равен половине заданного диаметра.'),
      cues: [{ kind: 'body', id: body.id, color: 'aux' }],
    });
  } else if (radiusNeeded && body.radius.kind === 'expr') {
    result.radiusGiven = true;
  }
  if (heightNeeded && geometry.kind !== 'sphere') {
    if (givenRoundBodyHeight(scene, body) !== null) {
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
      result.steps.push({
        id: 'solid-h-template',
        title: tr('Высота по заданным размерам'),
        lines,
        note,
        cues: [
          { kind: 'body', id: body.id, color: 'aux' },
          {
            kind: 'segment',
            from: geometry.base,
            to: geometry.kind === 'cylinder' ? geometry.top : geometry.apex,
            color: 'result',
            label: 'h',
          },
        ],
      });
    } else {
      const from = points.get(body.base),
        to = points.get(body.kind === 'cylinder' ? body.top : body.apex);
      const far = geometry.kind === 'cylinder' ? geometry.top : geometry.apex;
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
        'Вычисление {{0}} из зависимого построения здесь не расписано. Для полного решения задачи обоснуйте эти размеры по условию; ниже приведена их точная подстановка в формулы тела.',
        [dimensions],
      ),
    );
  }
  return result;
}
