/** School derivations from selected template givens to the lengths used by solvers. */
import type { MeasureScale } from '../math/dimension';
import { inverseVolumeDimensionStep } from './inverseVolumeDimensions';
import { tr } from '../i18n/messages';
import { displayName, escapeName, radToTex, rootValue } from '../math/format';
import { parseExact } from '../math/parse';
import { type Rad, radMul, radSquare } from '../math/rad';
import { type V3, vAdd, vCentroid, vLenSq, vMid, vScale, vSub } from '../math/vec3';
import { SECTION_AREA_KEY, SECTION_AREA_MODE, sectionAreaRatio } from '../model/squarePyramidSectionGiven';
import { getTemplate } from '../model/templates';
import type { Scene } from '../model/types';
import type { Cue, Pt, SolutionStep } from './types';

export interface TemplateDimensionSteps {
  sides: SolutionStep[];
  height: SolutionStep[];
  /**
   * The step `template-given-base-radii` in `height` derives the circumradius and nothing else.
   * The geometric argument names that radius in a step of its own (`Радиус основания`), so it
   * leaves this one out instead of deriving the same length twice.
   */
  circumradiusOnly: boolean;
}

export function regularTemplateDimensionSteps(
  state: NonNullable<Scene['template']>,
  vertices: readonly Pt[],
  dimensions: Record<string, Rad>,
  scale?: MeasureScale | null,
): TemplateDimensionSteps {
  const template = getTemplate(state.id)!;
  const raw = (key: string) => state.params[key] ?? template.params.find((parameter) => parameter.key === key)?.default ?? '';
  const given = (key: string) => radToTex(parseExact(raw(key)));
  const dimension = (key: string) => radToTex(dimensions[key]);
  const square = (key: string) => radToTex(radMul(dimensions[key], dimensions[key]));
  const cues = vertices.map((point) => ({
    kind: 'point' as const,
    at: point.position,
    label: displayName(point.name),
    color: 'aux' as const,
  }));
  const segment = (from: V3, to: V3, label?: string, color: Cue['color'] = 'a'): Cue => ({
    kind: 'segment',
    from,
    to,
    color,
    ...(label ? { label } : {}),
  });
  const triangle = (first: V3, second: V3, third: V3): Cue => ({
    kind: 'polygon',
    points: [first, second, third],
    color: 'aux',
    filled: true,
  });
  const rightAngle = (at: V3, toward1: V3, toward2: V3): Cue => ({ kind: 'angle', at, toward1, toward2, color: 'aux' });
  const step = (id: string, title: string, lines: string[], note: string, picture: Cue[]): SolutionStep => ({
    id,
    title,
    lines,
    note,
    cues: [...cues, ...picture],
  });
  const sides: SolutionStep[] = [],
    height: SolutionStep[] = [];
  const pairs: Record<string, readonly [number, number]> = {};
  if (state.params.volumeUnknown && state.params.volumeUnknown !== 'none') {
    pairs.a = [0, 1];
    if (state.id === 'box') {
      pairs.b = [0, 3];
      pairs.c = [0, 4];
    } else if (state.id === 'prism') pairs.h = [0, Number(raw('n'))];
    else if (state.id === 'trapezoid-prism') {
      pairs.b = [2, 3];
      pairs.h = [0, 4];
    } else if (
      ['parallelepiped', 'parallelogram-pyramid', 'general-prism', 'general-triangular-pyramid', 'general-tetrahedron'].includes(state.id)
    ) {
      const parallelogram = state.id === 'parallelepiped' || state.id === 'parallelogram-pyramid';
      pairs.b = [0, parallelogram ? 3 : 2];
      if (raw('foot') === 'A') pairs.h = [0, parallelogram ? 4 : 3];
    }
  }
  const lengthNames = Object.fromEntries(
    Object.entries(pairs).map(([key, [a, b]]) => [key, escapeName(vertices[a].name) + escapeName(vertices[b].name)]),
  );
  const inverseCues: Cue[] = [
    ...cues,
    ...Object.values(pairs).map(([a, b]) => ({
      kind: 'segment' as const,
      from: vertices[a].position,
      to: vertices[b].position,
      label: displayName(vertices[a].name) + displayName(vertices[b].name),
      color: 'a' as const,
    })),
  ];
  const inverse = inverseVolumeDimensionStep(state, dimensions, inverseCues, scale, { lengthNames });
  if (inverse) return { sides: [inverse], height: [], circumradiusOnly: false };
  if (state.id === 'cube' && ['face-diagonal', 'space-diagonal'].includes(raw('definition'))) {
    const face = raw('definition') === 'face-diagonal',
      divisor = face ? '2' : '3';
    const diagonal = face ? 'd_{\\mathrm{face}}' : 'd_{\\mathrm{space}}';
    const [a, b, c] = vertices.map((point) => point.position),
      upper = vertices[6].position;
    const picture = [
      triangle(a, b, c),
      segment(a, b, 'ℓ'),
      segment(b, c, 'ℓ'),
      segment(a, c, face ? undefined : 'ℓ√2', 'b'),
      rightAngle(b, a, c),
    ];
    if (!face) picture.push(triangle(a, c, upper), segment(c, upper, 'ℓ'), segment(a, upper, undefined, 'result'), rightAngle(c, a, upper));
    sides.push(
      step(
        'template-given-side',
        tr('Ребро куба по диагонали'),
        [
          `${diagonal}=${given(face ? 'faceDiagonal' : 'spaceDiagonal')},\\quad ${diagonal}^2=${divisor}\\ell^2`,
          `\\ell=\\dfrac{${diagonal}}{\\sqrt{${divisor}}}=${dimension('a')}`,
        ],
        face
          ? tr('Грань куба — квадрат. По теореме Пифагора её диагональ равна ребру, умноженному на √2; отсюда находим ребро.')
          : tr('По теореме Пифагора квадрат пространственной диагонали куба равен утроенному квадрату ребра; отсюда находим ребро.'),
        picture,
      ),
    );
  }
  if (state.id === 'box' && raw('definition') === 'space-diagonal') {
    const [a, b, c] = vertices.map((point) => point.position),
      upper = vertices[6].position;
    sides.push(
      step(
        'template-given-side',
        tr('Третье ребро по диагонали'),
        [
          `d_{\\mathrm{space}}=${given('spaceDiagonal')},\\quad\\ell=${dimension('a')},\\quad b=${dimension('b')}`,
          'd_{\\mathrm{space}}^2=\\ell^2+b^2+c^2',
          `c^2=d_{\\mathrm{space}}^2-\\ell^2-b^2=${square('c')},\\quad c=${dimension('c')}`,
        ],
        tr(
          'Дважды применяем теорему Пифагора к прямоугольному параллелепипеду и выражаем третье ребро через диагональ и два заданных ребра.',
        ),
        [
          triangle(a, b, c),
          triangle(a, c, upper),
          segment(a, b, 'ℓ'),
          segment(b, c, 'b'),
          segment(a, c, undefined, 'aux'),
          segment(c, upper, 'c', 'result'),
          segment(a, upper, undefined, 'b'),
          rightAngle(b, a, c),
          rightAngle(c, a, upper),
        ],
      ),
    );
  }
  if (state.id === 'box' && raw('definition') === 'face-diagonals') {
    const [a, b, c, d, , b1, , d1] = vertices.map((point) => point.position);
    sides.push(
      step(
        'template-given-side',
        tr('Рёбра по диагоналям граней'),
        [
          `p=${given('baseDiagonal')},\\quad q=${given('faceDiagonalAB')},\\quad r=${given('faceDiagonalAD')}`,
          'p^2=\\ell^2+b^2,\\quad q^2=\\ell^2+c^2,\\quad r^2=b^2+c^2',
          `\\ell^2=\\dfrac{p^2+q^2-r^2}{2}=${square('a')},\\quad\\ell=${dimension('a')}`,
          `b^2=\\dfrac{p^2+r^2-q^2}{2}=${square('b')},\\quad b=${dimension('b')}`,
          `c^2=\\dfrac{q^2+r^2-p^2}{2}=${square('c')},\\quad c=${dimension('c')}`,
        ],
        tr(
          'Каждая грань — прямоугольник. Записываем теорему Пифагора для трёх граней; складывая два равенства и вычитая третье, находим квадрат каждого ребра.',
        ),
        [
          triangle(a, b, c),
          triangle(a, b, b1),
          triangle(a, d, d1),
          segment(a, c, 'p'),
          segment(a, b1, 'q', 'b'),
          segment(a, d1, 'r', 'result'),
          segment(a, b, 'ℓ', 'aux'),
          segment(b, c, 'b', 'aux'),
          segment(a, d, 'b', 'aux'),
          segment(b, b1, 'c', 'aux'),
          segment(d, d1, 'c', 'aux'),
          rightAngle(b, a, c),
          rightAngle(b, a, b1),
          rightAngle(d, a, d1),
        ],
      ),
    );
  }
  if ((state.id === 'cube' || state.id === 'box') && raw('definition') === 'surface-area') {
    const cube = state.id === 'cube';
    const [a, b, , d, a1] = vertices.map((vertex) => vertex.position);
    const edge = (end: number) => escapeName(vertices[0].name) + escapeName(vertices[end].name);
    const [ab, ad, aa1] = [edge(1), edge(3), edge(4)];
    sides.push(
      step(
        'template-given-surface-area',
        cube ? tr('Ребро куба по площади поверхности') : tr('Третье ребро по площади поверхности'),
        cube
          ? [`S=${given('surfaceArea')},\\quad S=6${ab}^2`, `${ab}=\\sqrt{\\dfrac{S}{6}}=${dimension('a')}`]
          : [
              `S=${given('surfaceArea')},\\quad ${ab}=${dimension('a')},\\quad ${ad}=${dimension('b')}`,
              `S=2\\bigl(${ab}\\cdot ${ad}+(${ab}+${ad})\\cdot ${aa1}\\bigr)`,
              `${aa1}=\\dfrac{S/2-${ab}\\cdot ${ad}}{${ab}+${ad}}=${dimension('c')}`,
            ],
        cube
          ? tr('Поверхность куба состоит из шести равных квадратов. Находим ребро по площади одного квадрата.')
          : tr('Грани прямоугольного параллелепипеда попарно равны. Из формулы площади поверхности выражаем третье ребро.'),
        cube ? [segment(a, b)] : [segment(a, b), segment(a, d, undefined, 'b'), segment(a, a1, undefined, 'result')],
      ),
    );
  }
  if (raw('baseMode') === 'rhombus-diagonals') {
    const [a, b, c, d] = vertices;
    const names = [a, b, c, d].map((point) => escapeName(point.name));
    const [first, second, edge] = [names[0] + names[2], names[1] + names[3], names[0] + names[1]];
    const centre = vMid(a.position, c.position);
    sides.push(
      step(
        'template-given-rhombus-edge',
        tr('Сторона ромба по диагоналям'),
        [
          `${first}=${given('baseDiagonal')},\\quad ${second}=${given('baseOtherDiagonal')}`,
          `${edge}=\\dfrac{\\sqrt{${first}^2+${second}^2}}{2}=${dimension('a')}`,
        ],
        tr('Диагонали ромба перпендикулярны и делятся пополам. Сторона ромба — гипотенуза треугольника с этими полудиагоналями.'),
        [
          segment(a.position, c.position, undefined, 'a'),
          segment(b.position, d.position, undefined, 'b'),
          segment(a.position, b.position, undefined, 'result'),
          rightAngle(centre, a.position, b.position),
        ],
      ),
    );
  }
  if (state.id !== 'prism' && state.id !== 'pyramid') return { sides, height, circumradiusOnly: false };
  const n = Number(raw('n')),
    halfAngle = 180 / n;
  const base = vertices.slice(0, n).map((point) => point.position),
    center = vCentroid(base),
    midpoint = vMid(base[0], base[1]);
  const halfAngleCue: Cue = { kind: 'angle', at: center, toward1: midpoint, toward2: base[0], color: 'b', label: `${halfAngle}°` };
  if (raw('baseMeasure') === 'diagonal') {
    const [a, b, , d] = base;
    const diagonal = escapeName(vertices[1].name) + escapeName(vertices[3].name);
    const side = escapeName(vertices[0].name) + escapeName(vertices[1].name);
    sides.push(
      step(
        'template-given-base-side',
        tr('Сторона квадрата по диагонали'),
        [`${diagonal}=${given('squareDiagonal')},\\quad ${side}=\\dfrac{${diagonal}}{\\sqrt{2}}=${dimension('a')}`],
        tr('Диагональ квадрата в √2 раза длиннее его стороны по теореме Пифагора.'),
        [triangle(a, b, d), segment(b, d, undefined, 'b'), segment(a, b, undefined, 'result'), rightAngle(a, b, d)],
      ),
    );
  }
  if (raw('baseMeasure') === 'circumradius')
    sides.push(
      step(
        'template-given-base-side',
        tr('Сторона по радиусу описанной окружности'),
        [`R=${given('baseCircumradius')},\\quad\\ell=2R\\sin ${halfAngle}^\\circ=${dimension('a')}`],
        tr(
          'Соединяем центр правильного основания с концами стороны. Половина центрального угла равна 180°/n, поэтому половина стороны равна R sin(180°/n).',
        ),
        [
          triangle(center, base[0], base[1]),
          segment(center, base[0], 'R'),
          segment(center, base[1], 'R'),
          segment(center, midpoint, undefined, 'aux'),
          segment(base[0], base[1], 'ℓ', 'result'),
          halfAngleCue,
          rightAngle(midpoint, center, base[0]),
        ],
      ),
    );
  if (raw('baseMeasure') === 'inradius')
    sides.push(
      step(
        'template-given-base-side',
        tr('Сторона по радиусу вписанной окружности'),
        [`r=${given('baseInradius')},\\quad\\ell=2r\\operatorname{tg} ${halfAngle}^\\circ=${dimension('a')}`],
        tr(
          'Радиус вписанной окружности, проведённый в точку касания, перпендикулярен стороне, а у правильного многоугольника точка касания — середина стороны. В полученном прямоугольном треугольнике половина стороны равна r tg(180°/n).',
        ),
        [
          triangle(center, midpoint, base[0]),
          segment(center, midpoint, 'r'),
          segment(center, base[0], undefined, 'aux'),
          segment(midpoint, base[0], 'ℓ/2', 'result'),
          halfAngleCue,
          rightAngle(midpoint, center, base[0]),
        ],
      ),
    );
  if (state.id !== 'pyramid' || !raw('heightMode') || raw('heightMode') === 'height') return { sides, height, circumradiusOnly: false };
  const mode = raw('heightMode');
  if (mode === SECTION_AREA_MODE) {
    const [, b, c, d] = base;
    const apex = vertices[4].position;
    const baseDiagonal = displayName(vertices[1].name) + displayName(vertices[3].name);
    const lateralEdge = displayName(vertices[4].name) + displayName(vertices[2].name);
    const area = parseExact(raw(SECTION_AREA_KEY));
    const share = sectionAreaRatio(dimensions.a, area);
    // The altitude to the hypotenuse of the axial right triangle cuts off a
    // share h²/(h²+R²) from the apex. This positions the proof cue exactly.
    const foot = vAdd(apex, vScale(vSub(c, apex), radSquare(share)));
    const areaSymbol = scale?.kind === 'symbol' ? 'T_0' : 'T';
    const givenArea = scale?.kind === 'symbol' ? `T_0=\\dfrac{T}{${scale.symbol}^2}` : 'T';
    height.push(
      step(
        'template-perpendicular-section-area',
        tr('Высота треугольного сечения'),
        [
          `${givenArea}=${radToTex(area)}`,
          'R=\\dfrac{\\ell}{\\sqrt{2}}',
          `${areaSymbol}=Rd,\\quad u=\\dfrac{d}{R}=\\dfrac{2${areaSymbol}}{\\ell^2}=${radToTex(share)}`,
        ],
        tr(
          'Диагональ основания {{0}} перпендикулярна другой диагонали и высоте пирамиды, а значит, и ребру {{1}}. Поэтому она лежит в секущей плоскости. Из центра основания опускаем перпендикуляр на {{1}}. Его основание — третья вершина сечения, а его длина d — высота сечения к основанию 2R.',
          [baseDiagonal, lateralEdge],
        ),
        [triangle(b, d, foot), segment(b, d, '2R'), segment(center, foot, 'd', 'result'), rightAngle(foot, center, c)],
      ),
      step(
        'template-given-height',
        tr('Высота пирамиды по площади сечения'),
        ['d\\sqrt{R^2+h^2}=Rh,\\quad u=\\dfrac{h}{\\sqrt{R^2+h^2}}', 'h^2(1-u^2)=R^2u^2', `h=\\dfrac{Ru}{\\sqrt{1-u^2}}=${dimension('h')}`],
        tr(
          'В прямоугольном треугольнике с катетами R и h отрезок d — высота к гипотенузе. Сравниваем два выражения его площади. Так как 0 < u < 1 и h > 0, получаем единственную положительную высоту.',
        ),
        [
          triangle(center, c, apex),
          segment(center, c, 'R'),
          segment(center, apex, 'h', 'result'),
          segment(center, foot, 'd', 'b'),
          rightAngle(center, c, apex),
          rightAngle(foot, center, c),
        ],
      ),
    );
    return { sides, height, circumradiusOnly: false };
  }
  // The base radii the height needs. A radius the statement gives is not derived again from the
  // side that was itself derived from it; only the missing one is computed, with its value.
  const needsCircumradius = mode === 'lateral-edge' || mode === 'edge-inclination';
  const circumradiusSq = vLenSq(vSub(base[0], center)),
    inradiusSq = vLenSq(vSub(midpoint, center));
  const radiusLines: string[] = [];
  let derivesCircumradius = false,
    derivesInradius = false;
  /*
   * A triangle, a square and a hexagon have school formulas for both radii (the centre divides
   * a median 2 : 1, half the diagonal of a square, six equilateral triangles); the cosine rule
   * over the central angle is the argument only for the other bases. Each radius is written
   * with its square only where the height step below uses the square.
   */
  const schoolRadii = (
    {
      3: { R: '\\dfrac{\\ell}{\\sqrt{3}}', r: '\\dfrac{\\ell\\sqrt{3}}{6}' },
      4: { R: '\\dfrac{\\ell\\sqrt{2}}{2}', r: '\\dfrac{\\ell}{2}' },
      6: { R: '\\ell', r: '\\dfrac{\\ell\\sqrt{3}}{2}' },
    } as Record<number, { R: string; r: string }>
  )[n];
  // With a school formula for r nothing else needs R: the general argument takes r² from R², the school one from the side.
  if (raw('baseMeasure') !== 'circumradius' && (needsCircumradius || (raw('baseMeasure') === 'side' && !schoolRadii))) {
    derivesCircumradius = true;
    if (schoolRadii)
      radiusLines.push(
        `\\ell=${dimension('a')}`,
        `R=${schoolRadii.R}=${rootValue(circumradiusSq).tex}${mode === 'lateral-edge' ? `,\\quad R^2=${radToTex(circumradiusSq)}` : ''}`,
      );
    else radiusLines.push(`\\ell=${dimension('a')},\\quad R^2=\\dfrac{\\ell^2}{2(1-\\cos ${360 / n}^\\circ)}=${radToTex(circumradiusSq)}`);
  }
  if (!needsCircumradius && raw('baseMeasure') !== 'inradius') {
    derivesInradius = true;
    if (schoolRadii)
      radiusLines.push(
        ...(derivesCircumradius ? [] : [`\\ell=${dimension('a')}`]),
        `r=${schoolRadii.r}=${rootValue(inradiusSq).tex}${mode === 'apothem' ? `,\\quad r^2=${radToTex(inradiusSq)}` : ''}`,
      );
    else radiusLines.push(`r^2=R^2-\\dfrac{\\ell^2}{4}=${radToTex(inradiusSq)}`);
  }
  const lines: string[] = [];
  let note: string;
  if (mode === 'lateral-edge') {
    const lateral = parseExact(raw('lateralEdge'));
    lines.push(
      `L=${given('lateralEdge')},\\quad h^2=L^2-R^2=${radToTex(radMul(lateral, lateral))}-${radToTex(circumradiusSq)}=${square('h')}`,
      `h=${dimension('h')}`,
    );
    note = tr(
      'Высота правильной пирамиды проходит через центр основания. Боковое ребро — гипотенуза прямоугольного треугольника с катетами h и R; находим высоту по теореме Пифагора.',
    );
  } else if (mode === 'apothem') {
    const apothem = parseExact(raw('apothem'));
    lines.push(
      `m=${given('apothem')},\\quad h^2=m^2-r^2=${radToTex(radMul(apothem, apothem))}-${radToTex(inradiusSq)}=${square('h')}`,
      `h=${dimension('h')}`,
    );
    note = tr(
      'Апофема соединяет вершину с серединой стороны основания. Её проекция равна радиусу вписанной окружности r; теорема Пифагора даёт высоту.',
    );
  } else {
    const edge = mode === 'edge-inclination',
      key = edge ? 'edgeInclination' : 'faceInclination';
    lines.push(`\\alpha=${raw(key)}^\\circ,\\quad h=${edge ? 'R' : 'r'}\\operatorname{tg}\\alpha=${dimension('h')}`);
    note = edge
      ? tr(
          'Проекция бокового ребра на основание — радиус описанной окружности R. В прямоугольном треугольнике тангенс заданного угла наклона равен h/R.',
        )
      : tr(
          'Линейный угол двугранного угла образован апофемой и её проекцией r на основание. В прямоугольном треугольнике тангенс этого угла равен h/r.',
        );
  }
  // The square values are retained even when their positive square roots are not
  // representable; only the canonical height needs to be an exact coordinate.
  const edge = mode === 'lateral-edge' || mode === 'edge-inclination';
  const projection = edge ? base[0] : midpoint,
    apex = vertices[n].position;
  const radiusPicture: Cue[] = [
    triangle(center, base[0], base[1]),
    segment(center, base[0], 'R'),
    segment(center, base[1], 'R'),
    segment(base[0], base[1], 'ℓ', 'result'),
    { kind: 'angle', at: center, toward1: base[0], toward2: base[1], color: 'b', label: `${360 / n}°` },
  ];
  if (!edge)
    radiusPicture.push(
      triangle(center, midpoint, base[0]),
      segment(center, midpoint, 'r', 'b'),
      segment(midpoint, base[0], 'ℓ/2', 'aux'),
      rightAngle(midpoint, center, base[0]),
    );
  const heightPicture = [
    triangle(center, projection, apex),
    segment(center, apex, 'h', 'result'),
    segment(center, projection, edge ? 'R' : 'r', 'b'),
    segment(projection, apex, mode === 'lateral-edge' ? 'L' : mode === 'apothem' ? 'm' : undefined),
    { kind: 'point' as const, at: center, color: 'aux' as const },
    rightAngle(center, projection, apex),
  ];
  if (mode === 'edge-inclination' || mode === 'face-inclination')
    heightPicture.push({ kind: 'angle', at: projection, toward1: center, toward2: apex, color: 'a', label: 'α' });
  // The reason each school formula stands on, one sentence per radius; the other bases keep the general argument.
  const circumradiusReason =
    n === 3
      ? tr(
          'Центр правильного треугольника делит каждую медиану в отношении 2 : 1, считая от вершины, а медиана равна ℓ√3/2. Поэтому R = ⅔ · ℓ√3/2 = ℓ/√3.',
        )
      : n === 4
        ? tr('Радиус описанной окружности квадрата — половина его диагонали ℓ√2: R = ℓ√2/2.')
        : n === 6
          ? tr('Правильный шестиугольник состоит из шести правильных треугольников со стороной ℓ и общей вершиной в центре, поэтому R = ℓ.')
          : tr('Квадрат радиуса R находим по теореме косинусов в треугольнике с центральным углом 360°/n.');
  const inradiusReason =
    n === 3
      ? tr('Радиус вписанной окружности правильного треугольника — третья часть его медианы ℓ√3/2: r = ℓ√3/6.')
      : n === 4
        ? tr('Радиус вписанной окружности квадрата — половина его стороны: r = ℓ/2.')
        : n === 6
          ? tr('Радиус вписанной окружности правильного шестиугольника — высота правильного треугольника со стороной ℓ: r = ℓ√3/2.')
          : tr(
              'Радиус вписанной окружности, проведённый в точку касания, перпендикулярен стороне, а у правильного многоугольника точка касания — середина стороны; из прямоугольного треугольника с гипотенузой R и катетами r и ℓ/2 находим r.',
            );
  if (radiusLines.length > 0)
    height.push(
      step(
        'template-given-base-radii',
        tr('Радиусы правильного основания'),
        radiusLines,
        [derivesCircumradius ? circumradiusReason : '', derivesInradius ? inradiusReason : ''].filter(Boolean).join(' '),
        radiusPicture,
      ),
    );
  height.push(step('template-given-height', tr('Высота по заданным размерам'), lines, note, heightPicture));
  return { sides, height, circumradiusOnly: derivesCircumradius && !derivesInradius };
}
