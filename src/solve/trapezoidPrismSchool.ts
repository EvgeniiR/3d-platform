/** School measurements of the template's right prism, without regular-polygon premises. */
import { tr } from '../i18n/messages';
import {
  displayName,
  exactValue,
  lengthAnswer,
  radToPlain,
  radToTex,
  rootSumValue,
  rootValue,
  valueInContextTex,
  type DisplayValue,
  type RootSumTerm,
  type RootValue,
} from '../math/format';
import { cosDeg, sinDeg } from '../math/parse';
import { RAD_ZERO, radAdd, radEq, radMul, radMulRat, radSub, radToNumber, type Rad } from '../math/rad';
import { rat, ratAdd, ratCmp } from '../math/rational';
import { v3, vDot, vEq, vLenSq, vSub, type V3 } from '../math/vec3';
import { polygonArea } from '../geometry/section';
import { measuresOfPolyhedron } from '../model/polyhedronMeasures';
import { resolveScene } from '../model/resolveScene';
import { figureFollowsTemplate } from '../model/sceneTemplate';
import { divideOrRefuse } from '../model/templateGeometry';
import { templateNativeSlots } from '../model/templateNativeSlots';
import { getTemplate, resolveTemplateDimensions, templateBuildContext } from '../model/templates';
import { angleFromValue, divideRoots, ratioSubstitutionTex, tangentLines, tangentNote } from './helpers';
import { segmentCue, texPoint, texSegment } from './schoolText';
import { SchoolProofError } from './schoolProofError';
import { FIGURE_TARGET, type Cue, type Pt, type Solution, type SolutionStep, type SolveInput } from './types';

const square = (value: Rad): Rad => radMul(value, value);
const half = rat(1n, 2n);
const polygon = (points: readonly Pt[], color: Cue['color'], filled = false): Cue => ({
  kind: 'polygon',
  points: points.map((point) => point.position),
  color,
  filled,
});
const scalarSegment = (from: V3, to: V3, label: string, color: Cue['color'] = 'aux'): Cue => ({ kind: 'segment', from, to, label, color });
const rightAngle = (at: V3, toward1: V3, toward2: V3): Cue => ({ kind: 'angle', at, toward1, toward2, color: 'aux' });
const texPolygon = (points: readonly Pt[]): string => points.map(texPoint).join('');
const plainPolygon = (points: readonly Pt[]): string => points.map((point) => displayName(point.name)).join('');
const refuse = (): never => {
  throw new SchoolProofError(
    tr(
      'Для школьного вывода нужна исходная прямая призма с равнобедренной трапецией в основании. Восстановите фигуру или выберите координатно-векторный метод.',
    ),
  );
};

function collectTerms(terms: readonly RootSumTerm[]): RootSumTerm[] {
  const result: RootSumTerm[] = [];
  for (const term of terms) {
    const same = result.find((candidate) => radEq(candidate.radicand, term.radicand));
    if (same) same.coefficient = ratAdd(same.coefficient, term.coefficient);
    else result.push({ ...term });
  }
  return result;
}

/**
 * The task must measure this whole verified template figure, never another selected body; or
 * ask for the angle of a diagonal of the prism with its base (`angle-line-plane`), which the
 * right prism answers from the same base measurements.
 */
export function trapezoidPrismSchoolSolution(
  kind: 'solid-volume' | 'solid-surface-area' | 'angle-line-plane',
  input: SolveInput,
): Solution {
  const scene = input.scene;
  if (
    !scene?.template ||
    scene.template.id !== 'trapezoid-prism' ||
    (kind !== 'angle-line-plane' && (input.targets?.[kind] ?? FIGURE_TARGET) !== FIGURE_TARGET) ||
    !figureFollowsTemplate(scene)
  )
    return refuse();
  const template = getTemplate('trapezoid-prism')!;
  const native = templateNativeSlots(template, scene);
  if (!native?.complete || native.points.length !== 8) return refuse();
  const resolved = resolveScene(scene);
  const points: Pt[] = native.points.map((point, index) => {
    const actual = point && resolved.byId.get(point.id)?.position;
    const supplied = point && input.allPoints?.find((candidate) => candidate.id === point.id);
    if (!point || !actual || !vEq(actual, native.built.points[index].position) || (supplied && !vEq(supplied.position, actual)))
      return refuse();
    return { id: point.id, name: point.name, position: actual };
  });
  const [A, B, C, D, A1] = points;
  const base = points.slice(0, 4),
    top = points.slice(4);
  const baseName = texPolygon(base);
  const ab = texSegment(A, B),
    cd = texSegment(C, D),
    ad = texSegment(A, D),
    bc = texSegment(B, C);
  // The feet of the altitudes of the trapezoid get letters the drawing does not use, so that the lengths read AH and DH, not t and k.
  const taken = new Set([...(input.allPoints ?? []).map((point) => point.name), ...points.map((point) => point.name)]);
  const [footLetter, otherFootLetter] = ['H', 'K', 'L', 'N', 'P', 'Q'].filter((letter) => !taken.has(letter));
  const ah = `${texPoint(A)}${footLetter}`,
    dh = `${texPoint(D)}${footLetter}`,
    bk = `${texPoint(B)}${otherFootLetter}`,
    ck = `${texPoint(C)}${otherFootLetter}`;
  const ctx = templateBuildContext(template, scene.template.params);
  const { a, b, k, h } = resolveTemplateDimensions(template.id, scene.template.params);
  const mode = ctx.choice('baseGiven');
  const offset = radMulRat(radSub(a, b), half),
    offsetSq = square(offset),
    legSq = radAdd(offsetSq, square(k));
  const footD = v3(D.position.x, A.position.y, A.position.z);
  const footC = v3(C.position.x, B.position.y, B.position.z);
  const area = radMulRat(radMul(radAdd(a, b), k), half);
  const volume = radMul(area, h);
  const faces = [base, top, [A, B, points[5], A1], [B, C, points[6], points[5]], [C, D, points[7], points[6]], [D, A, A1, points[7]]];
  const hull = input.faces;
  if (
    !hull ||
    hull.length !== 6 ||
    !faces.every((face) =>
      hull.some((actual) => actual.length === 4 && face.every((point) => actual.some((position) => vEq(point.position, position)))),
    )
  )
    return refuse();
  const measures = measuresOfPolyhedron(hull);
  if (
    !measures ||
    !radEq(measures.volume, volume) ||
    !radEq(polygonArea(base.map((point) => point.position)).underRoot, square(area)) ||
    !radEq(vLenSq(vSub(D.position, A.position)), legSq) ||
    !radEq(vLenSq(vSub(C.position, B.position)), legSq) ||
    !radEq(vLenSq(vSub(footD, A.position)), offsetSq) ||
    !radEq(vLenSq(vSub(B.position, footC)), offsetSq) ||
    !radEq(vDot(vSub(D.position, footD), vSub(B.position, A.position)), RAD_ZERO) ||
    !radEq(vLenSq(vSub(A1.position, A.position)), square(h))
  )
    return refuse();

  const steps: SolutionStep[] = [];
  const step = (
    id: string,
    title: string,
    lines: string[],
    note: string,
    cues: Cue[],
    dependsOn: readonly SolutionStep[] = [],
  ): SolutionStep => {
    const result: SolutionStep = {
      id,
      title,
      lines,
      note,
      cues,
      ...(dependsOn.length ? { dependsOn: dependsOn.map((item) => item.id) } : {}),
    };
    steps.push(result);
    return result;
  };
  const heightPicture: Cue[] = [
    polygon(base, 'a'),
    scalarSegment(footD, D.position, dh, 'result'),
    rightAngle(footD, A.position, D.position),
  ];
  let projection: SolutionStep | undefined;
  if (mode !== 'height' || kind !== 'solid-volume')
    projection = step(
      'trapezoid-base-projection',
      tr('Проекции боковых сторон трапеции'),
      [
        `${ab}=${radToTex(a)},\\quad ${cd}=${radToTex(b)}`,
        `${ah}=${bk}=\\dfrac{${ab}-${cd}}2=\\dfrac{${radToTex(a)}-${valueInContextTex(b, 'subtrahend')}}{2}=${radToTex(offset)}`,
      ],
      tr(
        'Проводим высоты {{0}} и {{1}} из концов меньшего основания. В равнобедренной трапеции отрезки {{2}} и {{3}} равны, а {{4}} равен меньшему основанию {{5}}, поэтому 2·{{2}} равно разности оснований.',
        [
          displayName(D.name) + footLetter,
          displayName(C.name) + otherFootLetter,
          displayName(A.name) + footLetter,
          displayName(B.name) + otherFootLetter,
          footLetter + otherFootLetter,
          displayName(C.name) + displayName(D.name),
        ],
      ),
      [
        polygon(base, 'a'),
        scalarSegment(A.position, footD, ah, 'result'),
        scalarSegment(footC, B.position, bk, 'result'),
        scalarSegment(footD, D.position, dh),
        scalarSegment(footC, C.position, ck),
        rightAngle(footD, A.position, D.position),
        rightAngle(footC, B.position, C.position),
      ],
    );
  let heightLines: string[];
  if (mode === 'height') heightLines = [`${dh}=${radToTex(k)}`];
  else if (mode === 'leg') {
    const given = ctx.value('l');
    if (!radEq(square(given), legSq)) return refuse();
    heightLines = [
      `${ad}=${bc}=${radToTex(given)}`,
      `${dh}^2=${ad}^2-${ah}^2=${valueInContextTex(given, 'power-base')}^2-${valueInContextTex(offset, 'power-base')}^2=${radToTex(square(k))}`,
      `${dh}=${radToTex(k)}>0`,
    ];
  } else {
    const degrees = ctx.choice('baseAngle'),
      angle = rat(BigInt(degrees));
    const tangent = divideOrRefuse(sinDeg(angle), cosDeg(angle), tr('Тангенс угла трапеции'));
    if (!radEq(k, radMul(offset, tangent))) return refuse();
    heightLines = [
      `\\alpha=\\angle ${texPolygon([B, A, D])}=${degrees}^\\circ`,
      `${dh}=${ah}\\operatorname{tg}\\alpha=${valueInContextTex(offset, 'factor')}\\cdot ${valueInContextTex(tangent, 'factor')}=${radToTex(k)}`,
    ];
    heightPicture.push({ kind: 'angle', at: A.position, toward1: B.position, toward2: D.position, color: 'result', label: 'α' });
  }
  const baseHeight = step(
    'trapezoid-base-height',
    tr('Высота трапеции'),
    heightLines,
    mode === 'height'
      ? tr('Высота трапеции задана условием; это перпендикуляр между прямыми её оснований.')
      : mode === 'leg'
        ? tr(
            'Боковая сторона, её проекция на большее основание и высота трапеции образуют прямоугольный треугольник. Применяем теорему Пифагора.',
          )
        : tr('В прямоугольном треугольнике тангенс угла при большем основании равен отношению высоты трапеции к проекции боковой стороны.'),
    heightPicture,
    projection ? [projection] : [],
  );
  const baseArea = step(
    'trapezoid-base-area',
    tr('Площадь основания призмы'),
    [
      `S_{${baseName}}=\\dfrac{${ab}+${cd}}2\\,${dh}`,
      `S_{${baseName}}=\\dfrac{${radToTex(a)}+${radToTex(b)}}2\\cdot ${valueInContextTex(k, 'factor')}=${radToTex(area)}`,
    ],
    tr('Площадь трапеции равна произведению полусуммы её оснований на высоту.'),
    heightPicture,
    [baseHeight],
  );
  /**
   * The angle of a segment from a base vertex to the top vertex over another one with the base
   * plane. The prism is right, so the lateral edge is perpendicular to the base and the segment's
   * projection is the segment of the base between the two vertices: the angle is the one of the
   * right triangle on the lateral edge, `sin φ = h / XY₁`. Which base segment `XY` is decides the
   * extra step: a base or a lateral side is a measurement already made, a diagonal needs the
   * altitude from its far end.
   */
  const diagonalAngle = (): Solution => {
    const [line, plane] = [input.slots.line, input.slots.plane];
    const index = (point: Pt | undefined) => (point ? points.findIndex((candidate) => candidate.id === point.id) : -1);
    const ends = line?.length === 2 ? line.map(index) : [];
    const from = ends.find((i) => i >= 0 && i < 4),
      to = ends.find((i) => i >= 4);
    if (
      from === undefined ||
      to === undefined ||
      to - 4 === from ||
      !plane ||
      plane.length !== 3 ||
      plane.some((point) => index(point) < 0 || index(point) > 3)
    )
      return refuse();
    const X = points[from],
      Y = points[to - 4],
      Y1 = points[to];
    const xySq = vLenSq(vSub(X.position, Y.position));
    const pair = [from, to - 4].sort().join('');
    const diagonal = pair === '02' || pair === '13';
    const xy = texSegment(X, Y),
      x1 = texSegment(X, Y1),
      yy = texSegment(Y, Y1);
    const extra: SolutionStep[] = [];
    if (diagonal) {
      // The altitude from the far end of the diagonal falls at the distance a − offset = offset + b from the near end.
      const nearFoot = pair === '02' ? otherFootLetter : footLetter;
      const near = pair === '02' ? A : B,
        far = pair === '02' ? C : D;
      const alongBase = `${texPoint(near)}${nearFoot}`,
        farFoot = `${texPoint(far)}${nearFoot}`;
      const alongSq = square(radAdd(offset, b));
      if (!radEq(radAdd(alongSq, square(k)), xySq)) return refuse();
      extra.push(
        step(
          'trapezoid-base-diagonal',
          tr('Диагональ трапеции {{0}}', [plainPolygon([X, Y])]),
          [
            `${alongBase}=${pair === '02' ? ah : bk}+${footLetter}${otherFootLetter}=${valueInContextTex(offset, 'factor')}+${valueInContextTex(b, 'factor')}=${radToTex(radAdd(offset, b))}`,
            `${xy}^2=${alongBase}^2+${farFoot}^2=${valueInContextTex(radAdd(offset, b), 'power-base')}^2+${valueInContextTex(k, 'power-base')}^2=${radToTex(xySq)}`,
          ],
          tr(
            'Высота из конца диагонали на большее основание образует прямоугольный треугольник с диагональю в роли гипотенузы. Проекция диагонали на основание — сумма проекции боковой стороны и меньшего основания. Применяем теорему Пифагора.',
          ),
          [polygon(base, 'a'), segmentCue(X, Y, 'result'), ...heightPicture],
          projection ? [baseHeight, projection] : [baseHeight],
        ),
      );
    } else if (pair === '03' || pair === '12') {
      if (!radEq(legSq, xySq)) return refuse();
      extra.push(
        step(
          'trapezoid-base-leg-square',
          tr('Боковая сторона {{0}}', [plainPolygon([X, Y])]),
          [
            `${xy}^2=${ah}^2+${dh}^2=${valueInContextTex(offset, 'power-base')}^2+${valueInContextTex(k, 'power-base')}^2=${radToTex(xySq)}`,
          ],
          tr(
            'Боковая сторона, её проекция на большее основание и высота трапеции образуют прямоугольный треугольник. Применяем теорему Пифагора.',
          ),
          [polygon(base, 'a'), segmentCue(X, Y, 'result'), ...heightPicture],
          projection ? [baseHeight, projection] : [baseHeight],
        ),
      );
    }
    const slantSq = radAdd(xySq, square(h));
    if (!radEq(slantSq, vLenSq(vSub(X.position, Y1.position)))) return refuse();
    const slant = step(
      'trapezoid-prism-diagonal',
      tr('Диагональ призмы {{0}}', [plainPolygon([X, Y1])]),
      [
        `${yy}\\perp (${baseName})`,
        `${x1}^2=${xy}^2+${yy}^2=${radToTex(xySq)}+${valueInContextTex(h, 'power-base')}^2=${radToTex(slantSq)}`,
      ],
      tr(
        'Призма прямая: боковое ребро перпендикулярно основанию, поэтому треугольник на отрезке, ребре и диагонали призмы прямоугольный. Применяем теорему Пифагора.',
      ),
      [polygon(base, 'a'), segmentCue(X, Y), segmentCue(Y, Y1), segmentCue(X, Y1, 'result')],
      extra,
    );
    const sine = divideRoots(rootValue(square(h)), rootValue(slantSq));
    const cues: Cue[] = [
      polygon(base, 'a'),
      segmentCue(X, Y1, 'a'),
      segmentCue(X, Y),
      segmentCue(Y, Y1, 'result'),
      { kind: 'angle', at: X.position, toward1: Y1.position, toward2: Y.position, color: 'result', label: 'φ' },
    ];
    const angle = step(
      'trapezoid-prism-angle',
      tr('Угол прямой с её проекцией'),
      [`\\sin\\varphi=\\dfrac{${yy}}{${x1}}=${ratioSubstitutionTex([h], rootValue(slantSq))}=${sine.tex}`, ...tangentLines('arcsin', sine)],
      tr(
        'Отрезок {{0}} — проекция {{1}} на плоскость основания, потому что {{2}} перпендикулярно ей. Угол между прямой и плоскостью — угол прямоугольного треугольника при {{3}}; синус — отношение противолежащего катета к гипотенузе.',
        [plainPolygon([X, Y]), plainPolygon([X, Y1]), plainPolygon([Y, Y1]), displayName(X.name)],
      ) + tangentNote('arcsin', sine),
      cues,
      [slant],
    );
    // Only what the angle rests on: the base area and the measurements it does not read are not part of this argument.
    const used = new Set<string>(),
      visit = (found: SolutionStep): void => {
        if (used.has(found.id)) return;
        used.add(found.id);
        for (const id of found.dependsOn ?? []) visit(steps.find((candidate) => candidate.id === id)!);
      };
    visit(angle);
    return {
      question: tr('Угол между прямой {{0}} и плоскостью {{1}}', [
        plainPolygon([X, Y1]),
        plainPolygon(plane.map((point) => points[index(point)])),
      ]),
      steps: steps.filter((found) => used.has(found.id)),
      answerTex: `\\varphi = ${angleFromValue('arcsin', sine).tex}`,
      cues,
      warnings: [],
    };
  };
  const resultCues: Cue[] = faces.map((face) => polygon(face, 'result'));
  if (kind === 'angle-line-plane') return diagonalAngle();
  if (kind === 'solid-volume') {
    step(
      'trapezoid-prism-volume',
      tr('Объём призмы'),
      [`V=S_{${baseName}}\\,h`, `V=${valueInContextTex(area, 'factor')}\\cdot ${valueInContextTex(h, 'factor')}=${radToTex(volume)}`],
      tr(
        'Призма прямая: её высота h равна боковому ребру и задана условием. Объём прямой призмы равен произведению площади основания на высоту.',
      ),
      [polygon(base, 'a'), segmentCue(A, A1, 'result')],
      [baseArea],
    );
    return {
      question: tr('Объём многогранника {{0}}', [plainPolygon(points)]),
      steps,
      answerTex: `V = ${lengthAnswer(exactValue(volume))}`,
      cues: resultCues,
      warnings: [],
    };
  }

  let leg: RootValue;
  if (mode === 'leg') leg = exactValue(ctx.value('l'));
  else if (mode === 'angle')
    leg = exactValue(divideOrRefuse(offset, cosDeg(rat(BigInt(ctx.choice('baseAngle')))), tr('Боковая сторона трапеции')));
  else {
    // A normalized exact root preserves a wide common scale. Measurement roots that
    // cannot be unnested remain exact displayed roots, as in the shared surface model.
    let flattened: Rad | null = null;
    try {
      flattened = template.deriveInput?.('l', ctx) ?? null;
    } catch {
      /* Keep the certified nested measurement root. */
    }
    leg = flattened ? exactValue(flattened) : rootValue(legSq);
  }
  if (leg.exact && !radEq(square(leg.exact), legSq)) return refuse();
  const legStep = step(
    'trapezoid-base-leg',
    tr('Боковые стороны основания'),
    mode === 'leg'
      ? [`${ad}=${bc}=${leg.tex}`]
      : mode === 'angle'
        ? [
            `${ad}=\\dfrac{${ah}}{\\cos\\alpha}=${ratioSubstitutionTex([offset], exactValue(cosDeg(rat(BigInt(ctx.choice('baseAngle'))))))}=${leg.tex},\\quad ${bc}=${ad}`,
          ]
        : [
            `${ad}^2=${ah}^2+${dh}^2=${valueInContextTex(offset, 'power-base')}^2+${valueInContextTex(k, 'power-base')}^2=${radToTex(legSq)}`,
            `${ad}=${bc}=${leg.tex}`,
          ],
    mode === 'leg'
      ? tr('Боковые стороны равнобедренной трапеции равны; их общая длина задана условием.')
      : mode === 'angle'
        ? tr(
            'Косинус угла при большем основании равен отношению проекции боковой стороны к самой стороне. Боковые стороны равнобедренной трапеции равны.',
          )
        : tr(
            'По теореме Пифагора квадрат боковой стороны равен сумме квадратов её проекции и высоты трапеции. Если корень не упрощается, сохраняем его точную запись.',
          ),
    [polygon(base, 'a'), segmentCue(A, D, 'result'), segmentCue(B, C, 'result'), ...heightPicture],
    projection ? [baseHeight, projection] : [baseHeight],
  );
  const knownPart = radAdd(a, b);
  const perimeter: DisplayValue = leg.exact
    ? exactValue(radAdd(knownPart, radMulRat(leg.exact, rat(2n))))
    : {
        exact: null,
        tex: `${radToTex(knownPart)}+2${leg.tex}`,
        plain: `${radToPlain(knownPart)}+2${leg.plain}`,
        approx: radToNumber(knownPart) + 2 * leg.approx,
        sum: true,
      };
  const perimeterStep = step(
    'trapezoid-base-perimeter',
    tr('Периметр основания'),
    [`P=${ab}+${cd}+2${ad}=${radToTex(a)}+${radToTex(b)}+2\\cdot ${valueInContextTex(leg, 'factor')}=${perimeter.tex}`],
    tr('Периметр трапеции — сумма двух оснований и двух равных боковых сторон.'),
    base.map((point, index) => segmentCue(point, base[(index + 1) % 4], 'result')),
    [legStep],
  );
  const ownTerms = collectTerms([
    { coefficient: rat(2n), radicand: square(area) },
    { coefficient: rat(1n), radicand: square(radMul(a, h)) },
    { coefficient: rat(1n), radicand: square(radMul(b, h)) },
    { coefficient: rat(2n), radicand: radMul(square(h), legSq) },
  ]);
  if (
    ownTerms.length !== measures.surfaceTerms.length ||
    ownTerms.some(
      (term) =>
        !measures.surfaceTerms.some((other) => radEq(other.radicand, term.radicand) && ratCmp(other.coefficient, term.coefficient) === 0),
    )
  )
    return refuse();
  // The hull orders already certified terms for a consistent answer format; it supplies
  // no school premise or area value.
  const total = rootSumValue(measures.surfaceTerms.map((other) => ownTerms.find((term) => radEq(term.radicand, other.radicand))!));
  step(
    'trapezoid-prism-surface',
    tr('Полная поверхность призмы'),
    [
      `S=2S_{${baseName}}+P\\,h`,
      `S=2\\cdot ${valueInContextTex(area, 'factor')}+${valueInContextTex(perimeter, 'factor')}\\cdot ${valueInContextTex(h, 'factor')}=${total.tex}`,
    ],
    tr(
      'Призма прямая, её высота h равна боковому ребру и задана условием. Боковые грани — прямоугольники с общей высотой h; сумма их площадей равна P·h. Добавляем площади двух равных оснований.',
    ),
    [polygon(base, 'a'), polygon(top, 'a'), ...faces.slice(2).map((face) => polygon(face, 'b'))],
    [baseArea, perimeterStep],
  );
  return {
    question: tr('Площадь полной поверхности многогранника {{0}}', [plainPolygon(points)]),
    steps,
    answerTex: `S = ${lengthAnswer(total)}`,
    cues: resultCues,
    warnings: [],
  };
}
