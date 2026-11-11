import { tr } from '../i18n/messages';
/** Coordinate evidence for semantic points on round solids in their actual exact frame. */
import { displayName, escapeName, radToTex, valueInContextTex, vecToTex } from '../math/format';
import { cosDeg, ExprError, parseExact, sinDeg } from '../math/parse';
import { RAD_ONE, RAD_ZERO, type Rad, radAdd, radAsRat, radDiv, radEq, radFromInt, radMul, radSqrt, radSub } from '../math/rad';
import { type V3, v3int, vAdd, vCross, vEq, vLenSq, vScale, vSub } from '../math/vec3';
import { bodyRefs, resolveBodyGeometry } from '../model/bodies';
import { bodyFrame, bodySurfacePoint, type BodySurfaceDef } from '../model/bodySurface';
import type { SceneBody } from '../model/types';
import { roundTemplateGivens } from '../model/roundBodyGivens';
import { bodyGenitiveName } from '../tasks/bodyStatement';
import { coordinateSymbols } from './dimensions';
import { equalityChainTex, productSubstitutionTex, quotientSubstitutionTex, vectorTex } from './helpers';

import type { Cue, Pt, SolutionStep, SolveInput } from './types';

export interface RoundPointDerivation {
  refs: Pt[];
  before: SolutionStep[];
  step: SolutionStep;
}
const pointCue = (point: Pt): Cue => ({ kind: 'point', at: point.position, label: displayName(point.name), color: 'aux' });
const squared = (value: Rad): Rad => radMul(value, value);

/** Derive a body radius from its stored premise instead of treating a resolved radius as given. */
function radiusLines(body: SceneBody, radius: Rad, at: (id: string) => Pt | undefined, radiusSymbol: string): string[] | null {
  const definition = body.radius;
  if (definition.kind === 'expr') return [`${radiusSymbol}=${radToTex(parseExact(definition.value))}`];
  if (definition.kind === 'to-point') {
    const a = at(definition.from),
      b = at(definition.to);
    if (!a || !b) return null;
    const direction = vSub(b.position, a.position);
    return [
      `${vectorTex(a, b)}=${vecToTex(direction)}`,
      `${radiusSymbol}^2=|${vectorTex(a, b)}|^2=${radToTex(vLenSq(direction))},\\qquad ${radiusSymbol}=${radToTex(radius)}`,
    ];
  }
  // A distance to a plane (or another body's radius) has no coordinate derivation here: the
  // face-circle formulas below would describe a different quantity.
  if (definition.kind === 'to-plane' || definition.kind === 'body-radius') return null;
  const corners = definition.refs.map(at);
  if (corners.some((point) => !point) || corners.length < 3) return null;
  const points = corners as Pt[];
  if (definition.kind === 'face-circumcircle') {
    const [a, b, c] = points,
      crossSq = vLenSq(vCross(vSub(b.position, a.position), vSub(c.position, a.position)));
    const sideSquares = [vLenSq(vSub(b.position, a.position)), vLenSq(vSub(c.position, b.position)), vLenSq(vSub(a.position, c.position))];
    const numerator = sideSquares.reduce(radMul, RAD_ONE),
      denominator = radMul(radFromInt(4), crossSq);
    const result = radDiv(numerator, denominator);
    if (!result || !radEq(result, squared(radius))) return null;
    return [
      `|${vectorTex(a, b)}\\times${vectorTex(a, c)}|^2=${radToTex(crossSq)}`,
      `${radiusSymbol}^2=\\dfrac{|${vectorTex(a, b)}|^2|${vectorTex(b, c)}|^2|${vectorTex(c, a)}|^2}{4|${vectorTex(a, b)}\\times${vectorTex(a, c)}|^2}`,
      `${radiusSymbol}^2=${quotientSubstitutionTex([{ tex: productSubstitutionTex(sideSquares) }], [radToTex(denominator)])}=${radToTex(result)},\\qquad ${radiusSymbol}=${radToTex(radius)}`,
    ];
  }
  let areaVector = v3int(0, 0, 0),
    perimeter = RAD_ZERO;
  const lengths: Rad[] = [];
  for (let index = 0; index < points.length; index++) {
    const next = points[(index + 1) % points.length];
    const length = radSqrt(vLenSq(vSub(next.position, points[index].position)));
    if (!length) return null;
    lengths.push(length);
    perimeter = radAdd(perimeter, length);
    areaVector = vAdd(areaVector, vCross(vSub(points[index].position, points[0].position), vSub(next.position, points[0].position)));
  }
  const numerator = vLenSq(areaVector),
    result = radDiv(numerator, squared(perimeter));
  if (!result || !radEq(result, squared(radius))) return null;
  const areaTerms = points.slice(1, -1).map((b, index) => {
    const c = points[index + 2];
    return `\\vec w_{${index + 1}}=${vectorTex(points[0], b)}\\times${vectorTex(points[0], c)}=${vecToTex(vCross(vSub(b.position, points[0].position), vSub(c.position, points[0].position)))}`;
  });
  return [
    ...areaTerms,
    `\\vec w=${areaTerms.map((_, index) => `\\vec w_{${index + 1}}`).join('+')}=${vecToTex(areaVector)}`,
    `S^2=\\dfrac{|\\vec w|^2}{4}=\\dfrac{${radToTex(numerator)}}{4}=${radToTex(radDiv(numerator, radFromInt(4))!)}`,
    `p=${points.map((a, index) => `|${vectorTex(a, points[(index + 1) % points.length])}|`).join('+')}`,
    `p=${lengths.map(radToTex).join('+')}=${radToTex(perimeter)}`,
    `${radiusSymbol}^2=\\dfrac{4S^2}{p^2}=${quotientSubstitutionTex([{ tex: radToTex(numerator) }], [radToTex(squared(perimeter))])}=${radToTex(result)},\\qquad ${radiusSymbol}=${radToTex(radius)}`,
  ];
}

/** A failed exact guard leaves the definition unsupported; no numerical frame is substituted. */
export function roundPointCoordinates(
  point: Pt,
  def: BodySurfaceDef,
  input: SolveInput,
  at: (id: string) => Pt | undefined,
): RoundPointDerivation | null {
  try {
    return deriveRoundPoint(point, def, input, at);
  } catch (error) {
    if (error instanceof ExprError) return null;
    throw error;
  }
}

function deriveRoundPoint(
  point: Pt,
  def: BodySurfaceDef,
  input: SolveInput,
  at: (id: string) => Pt | undefined,
): RoundPointDerivation | null {
  const body = input.scene?.bodies.find((candidate) => candidate.id === def.bodyId);
  if (!body) return null;
  const refs = bodyRefs(body).map(at);
  if (refs.some((ref) => !ref)) return null;
  const premises = [...new Map((refs as Pt[]).map((ref) => [ref.id, ref])).values()];
  const geometry = resolveBodyGeometry(body, (id) => at(id)?.position ?? 'missing point');
  if (typeof geometry === 'string') return null;
  // The derivations are written for the cylinder, the cone and the sphere; a frustum's circle radius changes along the axis.
  if (geometry.kind === 'frustum') return null;
  const radius = radSqrt(geometry.radiusSq);
  if (!radius) return null;
  const certified = bodySurfacePoint(geometry, def);
  if (typeof certified === 'string' || !vEq(certified, point.position)) return null;
  const multiple = input.scene!.bodies.length > 1,
    bodyNumber = input.scene!.bodies.indexOf(body) + 1;
  const radiusSymbol = multiple ? `r_{${bodyNumber}}` : 'r',
    heightSymbol = multiple ? `h_{${bodyNumber}}` : 'h';
  const axisSymbol = multiple ? `\\vec a_{${bodyNumber}}` : '\\vec a';
  const e = (index: number) => (multiple ? `\\vec e_{${index},${bodyNumber}}` : `\\vec e_${index}`);
  // With several bodies on the board a title names the body the way the statement does; with one it needs no name.
  const named = bodyGenitiveName(input.scene!, body);
  const radiusTitle = multiple
    ? body.kind === 'sphere'
      ? tr('Радиус {{0}}', [named])
      : tr('Радиус основания {{0}}', [named])
    : body.kind === 'cylinder'
      ? tr('Радиус основания цилиндра')
      : body.kind === 'cone'
        ? tr('Радиус основания конуса')
        : tr('Радиус шара');
  const verified = roundTemplateGivens(input.scene!, body);
  const diameter = verified?.radiusMatches && verified.params.radiusMode === 'diameter' ? verified.params.diameter : null;
  const diameterSymbol = multiple ? `D_{${bodyNumber}}` : 'D';
  const radiusFormula =
    diameter !== null
      ? [`${diameterSymbol}=${radToTex(parseExact(diameter))}`, `${radiusSymbol}=\\dfrac{${diameterSymbol}}{2}=${radToTex(radius)}`]
      : radiusLines(body, radius, at, radiusSymbol);
  if (!radiusFormula) return null;
  const radiusId = `round-radius-${body.id}`,
    frameId = `round-frame-${body.id}`;
  const before: SolutionStep[] = [
    {
      id: radiusId,
      title: radiusTitle,
      lines: radiusFormula,
      note:
        diameter !== null
          ? tr('Радиус равен половине заданного диаметра.')
          : body.radius.kind === 'expr'
            ? tr('Радиус задан в условии.')
            : body.radius.kind === 'to-point'
              ? tr('Радиус равен расстоянию между заданными точками.')
              : body.radius.kind === 'face-circumcircle'
                ? tr(
                    'Радиус описанной окружности треугольника равен произведению его сторон, делённому на учетверённую площадь. Три вершины определяют ту же окружность, что описана около грани.',
                  )
                : tr(
                    'Треугольники из центра вписанной окружности имеют общую высоту r. Поэтому площадь грани равна половине произведения её периметра и радиуса.',
                  ),
      cues: premises.map(pointCue),
    },
  ];
  const name = escapeName(point.name),
    [x, y, z] = coordinateSymbols(input.scale);
  const symbols = [x, y, z];
  const center = at(body.kind === 'sphere' ? body.center : body.base)!;
  let lines: string[] = [],
    note = '',
    position: V3;
  if (geometry.kind === 'sphere') {
    before.push({
      id: frameId,
      title: multiple ? tr('Координатные направления {{0}}', [named]) : tr('Координатные направления шара'),
      lines: [
        `${escapeName(center.name)}=${vecToTex(center.position)}`,
        `\\vec e_${x}=(1;0;0),\\qquad\\vec e_${y}=(0;1;0)`,
        `\\vec e_${z}=(0;0;1)`,
      ],
      note: tr(
        'Широта отсчитывается от экватора, параллельного плоскости {{0}}{{1}}, а долгота — от положительного направления {{0}}. К смещениям прибавляем координаты центра {{2}}.',
        [x, y, displayName(center.name)],
      ),
      cues: [pointCue(center)],
    });
    let offset: V3;
    if (def.kind === 'sphere-angle') {
      const latitude = radAsRat(parseExact(def.latitude)),
        longitude = radAsRat(parseExact(def.longitude));
      if (!latitude || !longitude) return null;
      const cosPhi = cosDeg(latitude),
        sinPhi = sinDeg(latitude),
        cosLambda = cosDeg(longitude),
        sinLambda = sinDeg(longitude);
      const rho = radMul(radius, cosPhi);
      offset = { x: radMul(rho, cosLambda), y: radMul(rho, sinLambda), z: radMul(radius, sinPhi) };
      lines = [
        `\\varphi=${radToTex(parseExact(def.latitude))}^\\circ,\\qquad\\lambda=${radToTex(parseExact(def.longitude))}^\\circ`,
        `\\rho=${radiusSymbol}\\cos\\varphi=${productSubstitutionTex([radius, cosPhi])}=${radToTex(rho)}`,
        ...symbols.map((symbol, index) => {
          const axis = (['x', 'y', 'z'] as const)[index],
            factor = [cosLambda, sinLambda, sinPhi][index],
            length = index === 2 ? radius : rho;
          const formula = index === 2 ? `${radiusSymbol}\\sin\\varphi` : `\\rho\\${index === 0 ? 'cos' : 'sin'}\\lambda`;
          return equalityChainTex([
            `${symbol}_{${name}}`,
            `${symbol}_{${escapeName(center.name)}}+${formula}`,
            `${radToTex(center.position[axis])}+${productSubstitutionTex([length, factor])}`,
            radToTex(radAdd(center.position[axis], offset[axis])),
          ]);
        }),
      ];
      note = tr(
        'Проекция радиуса на экваториальную плоскость имеет длину r cos φ, а вертикальное смещение равно r sin φ. Долгота раскладывает горизонтальную проекцию по двум координатным направлениям.',
      );
    } else if (def.kind === 'on-body' && def.surface === 'sphere' && def.chart !== undefined) {
      const u = parseExact(def.u),
        v = parseExact(def.v),
        sum = radAdd(squared(u), squared(v)),
        denominator = radAdd(RAD_ONE, sum);
      const last = def.chart === 'positive' ? radSub(RAD_ONE, sum) : radSub(sum, RAD_ONE);
      const inverse = radDiv(RAD_ONE, denominator);
      if (!inverse) return null;
      const direction = vScale({ x: radMul(radFromInt(2), u), y: radMul(radFromInt(2), v), z: last }, inverse);
      offset = vScale(direction, radius);
      lines = [
        `u=${radToTex(u)},\\qquad v=${radToTex(v)}`,
        `q=1+u^2+v^2=1+${valueInContextTex(u, 'power-base')}^2+${valueInContextTex(v, 'power-base')}^2=${radToTex(denominator)}`,
        `\\vec s=\\dfrac{(2u;2v;${def.chart === 'positive' ? '1-u^2-v^2' : 'u^2+v^2-1'})}{q}=${vecToTex(direction)}`,
        `${name}=${escapeName(center.name)}+${radiusSymbol}\\vec s=${vecToTex(center.position)}+${valueInContextTex(radius, 'factor')}\\,${vecToTex(direction)}`,
      ];
      note = tr('Рациональное задание даёт единичный вектор от центра сферы. Умножаем его на радиус и прибавляем координаты центра.');
    } else return null;
    position = vAdd(geometry.center, offset);
  } else {
    const end = at(body.kind === 'cylinder' ? body.top : body.kind === 'cone' ? body.apex : '')!;
    const axis = vSub(end.position, center.position),
      frame = bodyFrame(axis),
      height = radSqrt(vLenSq(axis));
    if (typeof frame === 'string' || !height) return null;
    before.push({
      id: frameId,
      title: multiple ? tr('Вектор оси {{0}}', [named]) : body.kind === 'cylinder' ? tr('Вектор оси цилиндра') : tr('Вектор оси конуса'),
      lines: [
        `${axisSymbol}=${vectorTex(center, end)}=${vecToTex(axis)}`,
        `${heightSymbol}^2=|${axisSymbol}|^2=${radToTex(vLenSq(axis))},\\qquad ${heightSymbol}=${radToTex(height)}`,
        `${e(3)}=\\dfrac{${axisSymbol}}{${heightSymbol}}=${vecToTex(frame.axis)}`,
        `${e(1)}=${vecToTex(frame.first)}`,
        `${e(2)}=${e(3)}\\times${e(1)}=${vecToTex(frame.second)}`,
      ],
      note: tr(
        'Первый единичный вектор задаёт нулевой угол в основании. Второй перпендикулярен ему и оси; третий направлен вдоль оси. Этот базис сохраняет заданное направление отсчёта углов, даже когда тело наклонено.',
      ),
      cues: [
        pointCue(center),
        pointCue(end),
        ...[frame.first, frame.second].map((direction) => ({
          kind: 'vector' as const,
          from: center.position,
          to: vAdd(center.position, vScale(direction, radius)),
          color: 'aux' as const,
        })),
      ],
    });
    let share = RAD_ZERO,
      radialScale = radius,
      first: Rad,
      second: Rad;
    if (def.kind === 'rim-angle' || def.kind === 'side-angle') {
      const angle = radAsRat(parseExact(def.angle));
      if (!angle) return null;
      first = cosDeg(angle);
      second = sinDeg(angle);
      share = def.kind === 'rim-angle' ? radFromInt(def.cap === 'top' ? 1 : 0) : parseExact(def.t);
      lines.push(`\\theta=${radToTex(parseExact(def.angle))}^\\circ`);
      note = tr(
        'Угол задаёт направление радиуса в основании. Доля высоты определяет точку на оси; у конуса по подобию радиус умножается на 1 − t. Складываем осевое и радиальное смещения.',
      );
    } else if (def.kind === 'on-body') {
      const u = parseExact(def.u),
        v = parseExact(def.v);
      if (def.surface === 'base' || def.surface === 'top') {
        first = u;
        second = v;
        share = radFromInt(def.surface === 'top' ? 1 : 0);
        lines.push(`u=${radToTex(u)},\\qquad v=${radToTex(v)}`);
        note = tr(
          'Доли двух перпендикулярных радиусов определяют смещение внутри основания. Прибавляем его к координатам центра выбранного основания.',
        );
      } else if (def.surface === 'side' && def.chart !== undefined) {
        const u2 = squared(u),
          denominator = radAdd(RAD_ONE, u2),
          inverse = radDiv(RAD_ONE, denominator);
        if (!inverse) return null;
        first = radMul(def.chart === 'positive' ? radSub(RAD_ONE, u2) : radSub(u2, RAD_ONE), inverse);
        second = radMul(radMul(radFromInt(2), u), inverse);
        share = parseExact(def.t ?? '');
        lines.push(
          `u=${radToTex(u)},\\qquad c_1=\\dfrac{${def.chart === 'positive' ? '1-u^2' : 'u^2-1'}}{1+u^2}=${radToTex(first)},\\qquad c_2=\\dfrac{2u}{1+u^2}=${radToTex(second)}`,
        );
        note = tr(
          'Рациональное задание определяет единичное направление в основании. Доля высоты задаёт точку на образующей; у конуса радиальное смещение умножается на 1 − t.',
        );
      } else return null;
    } else return null;
    const side = def.kind === 'side-angle' || (def.kind === 'on-body' && def.surface === 'side');
    if (side && geometry.kind === 'cone') radialScale = radMul(radSub(RAD_ONE, share), radius);
    const levelLines = [`t=${radToTex(share)}`];
    if (side) levelLines.push(`h_{${name}}=t${heightSymbol}=${productSubstitutionTex([share, height])}=${radToTex(radMul(share, height))}`);
    if (side && geometry.kind === 'cone')
      levelLines.push(
        `r_{${name}}=(1-t)${radiusSymbol}=\\left(1-${valueInContextTex(share, 'subtrahend')}\\right)\\cdot${valueInContextTex(radius, 'factor')}=${radToTex(radialScale)}`,
      );
    const axial = vAdd(center.position, vScale(axis, share)),
      radial = vAdd(vScale(frame.first, radMul(radialScale, first)), vScale(frame.second, radMul(radialScale, second)));
    position = vAdd(axial, radial);
    const coeffFirst = radMul(radialScale, first),
      coeffSecond = radMul(radialScale, second);
    const radialSymbol = side && geometry.kind === 'cone' ? `r_{${name}}` : radiusSymbol;
    const factors =
      def.kind === 'rim-angle' || def.kind === 'side-angle'
        ? ['\\cos\\theta', '\\sin\\theta']
        : def.kind === 'on-body' && (def.surface === 'base' || def.surface === 'top')
          ? ['u', 'v']
          : ['c_1', 'c_2'];
    const displacementId = `round-offset-${point.id}`;
    before.push({
      id: displacementId,
      title: tr('Координаты точки {{0}}', [displayName(point.name)]),
      lines: [
        ...lines,
        ...levelLines,
        `d_1=${radialSymbol}${factors[0]}=${productSubstitutionTex([radialScale, first])}=${radToTex(coeffFirst)}`,
        `d_2=${radialSymbol}${factors[1]}=${productSubstitutionTex([radialScale, second])}=${radToTex(coeffSecond)}`,
        `\\vec w=t${axisSymbol}=${valueInContextTex(share, 'factor')}\\,${vecToTex(axis)}=${vecToTex(vScale(axis, share))}`,
        `\\vec v=d_1${e(1)}+d_2${e(2)}=${vecToTex(radial)}`,
      ],
      note,
      dependsOn: [radiusId, frameId],
      cues: [
        { kind: 'vector', from: center.position, to: axial, color: 'aux' },
        { kind: 'vector', from: axial, to: point.position, color: 'b' },
        pointCue(point),
      ],
    });
    lines = [
      `${name}=${escapeName(center.name)}+\\vec w+\\vec v`,
      ...symbols.map((symbol, index) => {
        const component = (['x', 'y', 'z'] as const)[index],
          axialOffset = vScale(axis, share);
        return `${symbol}_{${name}}=${radToTex(center.position[component])}+${valueInContextTex(axialOffset[component], 'factor')}+${valueInContextTex(radial[component], 'factor')}=${radToTex(position[component])}`;
      }),
    ];
    note = tr('Прибавляем осевое и радиальное смещения к координатам центра нижнего основания.');
  }
  if (!vEq(position, point.position)) return null;
  lines.push(`${name}=${vecToTex(point.position)}`);
  return {
    refs: premises,
    before,
    step: {
      id: `derive-${point.id}`,
      title: tr('Точка {{0}}', [displayName(point.name)]),
      lines,
      note,
      dependsOn: [radiusId, frameId, ...before.filter((step) => step.id.startsWith('round-offset-')).map((step) => step.id)],
      cues: [
        ...premises.map(pointCue),
        { kind: 'segment', from: center.position, to: point.position, color: 'b' },
        { kind: 'point', at: point.position, label: displayName(point.name), color: 'b' },
      ],
    },
  };
}
