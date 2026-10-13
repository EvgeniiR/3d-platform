/** School derivations from selected template givens to the lengths used by solvers. */
import { tr } from '../i18n/messages';
import { displayName, radToTex } from '../math/format';
import { parseExact } from '../math/parse';
import { type Rad, radMul } from '../math/rad';
import { type V3, vCentroid, vMid } from '../math/vec3';
import { getTemplate } from '../model/templates';
import type { Scene } from '../model/types';
import type { Cue, Pt, SolutionStep } from './types';

export function regularTemplateDimensionSteps(
  state: NonNullable<Scene['template']>, vertices: readonly Pt[], dimensions: Record<string, Rad>,
): { sides: SolutionStep[]; height: SolutionStep[] } {
  const template = getTemplate(state.id)!;
  const raw = (key: string) => state.params[key] ?? template.params.find(parameter => parameter.key === key)?.default ?? '';
  const given = (key: string) => radToTex(parseExact(raw(key)));
  const dimension = (key: string) => radToTex(dimensions[key]);
  const square = (key: string) => radToTex(radMul(dimensions[key], dimensions[key]));
  const cues = vertices.map(point => ({ kind: 'point' as const, at: point.position, label: displayName(point.name), color: 'aux' as const }));
  const segment = (from: V3, to: V3, label?: string, color: Cue['color'] = 'a'): Cue => ({ kind: 'segment', from, to, color, ...(label ? { label } : {}) });
  const triangle = (first: V3, second: V3, third: V3): Cue => ({ kind: 'polygon', points: [first, second, third], color: 'aux', filled: true });
  const rightAngle = (at: V3, toward1: V3, toward2: V3): Cue => ({ kind: 'angle', at, toward1, toward2, color: 'aux' });
  const step = (id: string, title: string, lines: string[], note: string, picture: Cue[]): SolutionStep => ({ id, title, lines, note, cues: [...cues, ...picture] });
  const sides: SolutionStep[] = [], height: SolutionStep[] = [];
  if (state.id === 'cube' && ['face-diagonal', 'space-diagonal'].includes(raw('definition'))) {
    const face = raw('definition') === 'face-diagonal', divisor = face ? '2' : '3';
    const diagonal = face ? 'd_{\\mathrm{face}}' : 'd_{\\mathrm{space}}';
    const [a, b, c] = vertices.map(point => point.position), upper = vertices[6].position;
    const picture = [triangle(a, b, c), segment(a, b, 'ℓ'), segment(b, c, 'ℓ'), segment(a, c, face ? undefined : 'ℓ√2', 'b'), rightAngle(b, a, c)];
    if (!face) picture.push(triangle(a, c, upper), segment(c, upper, 'ℓ'), segment(a, upper, undefined, 'result'), rightAngle(c, a, upper));
    sides.push(step('template-given-side', tr('Ребро куба по диагонали'), [
      `${diagonal}=${given(face ? 'faceDiagonal' : 'spaceDiagonal')},\\quad ${diagonal}^2=${divisor}\\ell^2`,
      `\\ell=\\dfrac{${diagonal}}{\\sqrt{${divisor}}}=${dimension('a')}`,
    ], face ? tr('Грань куба — квадрат. По теореме Пифагора её диагональ равна ребру, умноженному на √2; отсюда находим ребро.')
      : tr('По теореме Пифагора квадрат пространственной диагонали куба равен трём квадратам ребра; отсюда находим ребро.'), picture));
  }
  if (state.id === 'box' && raw('definition') === 'space-diagonal') {
    const [a, b, c] = vertices.map(point => point.position), upper = vertices[6].position;
    sides.push(step('template-given-side', tr('Третье ребро по диагонали'), [
      `d_{\\mathrm{space}}=${given('spaceDiagonal')},\\quad\\ell=${dimension('a')},\\quad b=${dimension('b')}`,
      'd_{\\mathrm{space}}^2=\\ell^2+b^2+c^2',
      `c^2=d_{\\mathrm{space}}^2-\\ell^2-b^2=${square('c')},\\quad c=${dimension('c')}`,
    ], tr('Дважды применяем теорему Пифагора к прямоугольному параллелепипеду и выражаем третье ребро через диагональ и два заданных ребра.'),
    [triangle(a, b, c), triangle(a, c, upper), segment(a, b, 'ℓ'), segment(b, c, 'b'), segment(a, c, undefined, 'aux'), segment(c, upper, 'c', 'result'), segment(a, upper, undefined, 'b'), rightAngle(b, a, c), rightAngle(c, a, upper)]));
  }
  if (state.id === 'box' && raw('definition') === 'face-diagonals') {
    const [a, b, c, d, , b1, , d1] = vertices.map(point => point.position);
    sides.push(step('template-given-side', tr('Рёбра по диагоналям граней'), [
      `p=${given('baseDiagonal')},\\quad q=${given('faceDiagonalAB')},\\quad r=${given('faceDiagonalAD')}`,
      'p^2=\\ell^2+b^2,\\quad q^2=\\ell^2+c^2,\\quad r^2=b^2+c^2',
      `\\ell^2=\\dfrac{p^2+q^2-r^2}{2}=${square('a')},\\quad\\ell=${dimension('a')}`,
      `b^2=\\dfrac{p^2+r^2-q^2}{2}=${square('b')},\\quad b=${dimension('b')}`,
      `c^2=\\dfrac{q^2+r^2-p^2}{2}=${square('c')},\\quad c=${dimension('c')}`,
    ], tr('Каждая грань — прямоугольник. Записываем три теоремы Пифагора; складывая два равенства и вычитая третье, находим квадрат каждого ребра.'),
    [triangle(a, b, c), triangle(a, b, b1), triangle(a, d, d1), segment(a, c, 'p'), segment(a, b1, 'q', 'b'), segment(a, d1, 'r', 'result'),
      segment(a, b, 'ℓ', 'aux'), segment(b, c, 'b', 'aux'), segment(a, d, 'b', 'aux'), segment(b, b1, 'c', 'aux'), segment(d, d1, 'c', 'aux'), rightAngle(b, a, c), rightAngle(b, a, b1), rightAngle(d, a, d1)]));
  }
  if (state.id !== 'prism' && state.id !== 'pyramid') return { sides, height };
  const n = Number(raw('n')), halfAngle = 180 / n;
  const base = vertices.slice(0, n).map(point => point.position), center = vCentroid(base), midpoint = vMid(base[0], base[1]);
  const halfAngleCue: Cue = { kind: 'angle', at: center, toward1: midpoint, toward2: base[0], color: 'b', label: `${halfAngle}°` };
  if (raw('baseMeasure') === 'circumradius') sides.push(step('template-given-base-side', tr('Сторона по радиусу описанной окружности'), [
    `R=${given('baseCircumradius')},\\quad\\ell=2R\\sin ${halfAngle}^\\circ=${dimension('a')}`,
  ], tr('Соединяем центр правильного основания с концами стороны. Половина центрального угла равна 180°/n, поэтому половина стороны равна R sin(180°/n).'),
  [triangle(center, base[0], base[1]), segment(center, base[0], 'R'), segment(center, base[1], 'R'), segment(center, midpoint, undefined, 'aux'), segment(base[0], base[1], 'ℓ', 'result'), halfAngleCue, rightAngle(midpoint, center, base[0])]));
  if (raw('baseMeasure') === 'inradius') sides.push(step('template-given-base-side', tr('Сторона по радиусу вписанной окружности'), [
    `r=${given('baseInradius')},\\quad\\ell=2r\\tan ${halfAngle}^\\circ=${dimension('a')}`,
  ], tr('Радиус вписанной окружности перпендикулярен стороне и делит её пополам. В полученном прямоугольном треугольнике половина стороны равна r tan(180°/n).'),
  [triangle(center, midpoint, base[0]), segment(center, midpoint, 'r'), segment(center, base[0], undefined, 'aux'), segment(midpoint, base[0], 'ℓ/2', 'result'), halfAngleCue, rightAngle(midpoint, center, base[0])]));
  if (state.id !== 'pyramid' || !raw('heightMode') || raw('heightMode') === 'height') return { sides, height };
  const radius = `R^2=\\dfrac{\\ell^2}{2(1-\\cos ${360 / n}^\\circ)}`;
  const inradius = 'r^2=R^2-\\dfrac{\\ell^2}{4}';
  const mode = raw('heightMode');
  const radiusLines = [`\\ell=${dimension('a')},\\quad ${radius}`];
  const lines: string[] = [];
  let note: string;
  if (mode === 'lateral-edge') {
    lines.push(`L=${given('lateralEdge')},\\quad h^2=L^2-R^2=${square('h')}`, `h=${dimension('h')}`);
    note = tr('Высота правильной пирамиды проходит через центр основания. Боковое ребро — гипотенуза прямоугольного треугольника с катетами h и R; находим высоту по теореме Пифагора.');
  } else if (mode === 'apothem') {
    radiusLines.push(inradius);
    lines.push(`m=${given('apothem')},\\quad h^2=m^2-r^2=${square('h')}`, `h=${dimension('h')}`);
    note = tr('Апофема соединяет вершину с серединой стороны основания. Её проекция равна радиусу вписанной окружности r; теорема Пифагора даёт высоту.');
  } else {
    const edge = mode === 'edge-inclination', key = edge ? 'edgeInclination' : 'faceInclination';
    if (!edge) radiusLines.push(inradius);
    lines.push(`\\alpha=${raw(key)}^\\circ,\\quad h=${edge ? 'R' : 'r'}\\tan\\alpha=${dimension('h')}`);
    note = edge ? tr('Проекция бокового ребра на основание — радиус описанной окружности R. В прямоугольном треугольнике тангенс заданного угла наклона равен h/R.')
      : tr('Линейный угол двугранного угла образован апофемой и её проекцией r на основание. В прямоугольном треугольнике тангенс этого угла равен h/r.');
  }
  // The square values are retained even when their positive square roots are not
  // representable; only the canonical height needs to be an exact coordinate.
  const edge = mode === 'lateral-edge' || mode === 'edge-inclination';
  const projection = edge ? base[0] : midpoint, apex = vertices[n].position;
  const radiusPicture: Cue[] = [triangle(center, base[0], base[1]), segment(center, base[0], 'R'), segment(center, base[1], 'R'), segment(base[0], base[1], 'ℓ', 'result'),
    { kind: 'angle', at: center, toward1: base[0], toward2: base[1], color: 'b', label: `${360 / n}°` }];
  if (!edge) radiusPicture.push(triangle(center, midpoint, base[0]), segment(center, midpoint, 'r', 'b'), segment(midpoint, base[0], 'ℓ/2', 'aux'), rightAngle(midpoint, center, base[0]));
  const heightPicture = [triangle(center, projection, apex), segment(center, apex, 'h', 'result'), segment(center, projection, edge ? 'R' : 'r', 'b'),
    segment(projection, apex, mode === 'lateral-edge' ? 'L' : mode === 'apothem' ? 'm' : undefined), { kind: 'point' as const, at: center, color: 'aux' as const }, rightAngle(center, projection, apex)];
  if (mode === 'edge-inclination' || mode === 'face-inclination') heightPicture.push({ kind: 'angle', at: projection, toward1: center, toward2: apex, color: 'a', label: 'α' });
  height.push(step('template-given-base-radii', tr('Радиусы правильного основания'), radiusLines,
    edge ? tr('Квадрат радиуса R находим по теореме косинусов в треугольнике с центральным углом 360°/n.')
      : tr('Квадрат радиуса R находим по теореме косинусов в треугольнике с центральным углом 360°/n. Радиус вписанной окружности перпендикулярен стороне и делит её пополам.'), radiusPicture));
  height.push(step('template-given-height', tr('Высота по заданным размерам'), lines, note, heightPicture));
  return { sides, height };
}
