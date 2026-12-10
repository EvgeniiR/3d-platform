import type { StatementReference } from '../app/document';
import { polyhedronKindLabel, type GrammaticalCase, type PolyhedronKind } from '../geometry/polyhedronKind';
import { tr, trPattern } from '../i18n/messages';
import { coordinateList, decimalLabel } from '../i18n/numbers';
import { dimensionalPlain, type DimensionPower, type MeasureScale } from '../math/dimension';
import { displayName, radToPlain } from '../math/format';
import { tryParseExact } from '../math/parse';
import { figureHull, figureKind } from '../model/bodyRelations';
import { figureFollowsTemplate } from '../model/sceneTemplate';
import { SECTION_AREA_KEY } from '../model/squarePyramidSectionGiven';
import { polyhedronKindGender } from '../model/sceneWording';
import { templateNativeSlots } from '../model/templateNativeSlots';
import { getTemplate, statedParams, type ParamDef } from '../model/templates';
import type { Scene, ScenePoint } from '../model/types';

export type StatementChunk = string | StatementReference;

/** A translated sentence keeps the live links in the places chosen by the language. */
export function statementSentence(source: string, args: ReadonlyArray<StatementChunk | readonly StatementChunk[]>): StatementChunk[] {
  const pieces = trPattern(source).split(/(\{\{\d+\}\})/u);
  return pieces.flatMap((piece) => {
    if (!piece) return [];
    const index = /^\{\{(\d+)\}\}$/u.exec(piece);
    if (!index) return [piece];
    const chunk = args[Number(index[1])];
    return chunk === undefined ? [] : typeof chunk === 'string' ? [chunk] : 'kind' in chunk ? [chunk] : [...chunk];
  });
}

export function statementList(items: readonly StatementChunk[]): StatementChunk[] {
  return items.flatMap((item, index) => (index === 0 ? [item] : [index === items.length - 1 ? tr(' и ') : ', ', item]));
}

/** Keep terminating decimals as entered, and display exact radicals in mathematical notation. */
export function statedQuantity(value: string, power: DimensionPower, scale: MeasureScale): string {
  const source = value.trim();
  const parsed = tryParseExact(source);
  const decimal = /^[+\-−]?\d+(?:[,.]\d+)?$/u.test(source);
  const text = !parsed.ok ? value : decimal ? decimalLabel(source.replace(',', '.').replace('-', '−')) : radToPlain(parsed.value);
  return dimensionalPlain(text, power, scale);
}

export function statedCoordinates(def: Extract<ScenePoint['def'], { kind: 'coords' }>, scale: MeasureScale): string {
  return coordinateList([def.x, def.y, def.z].map((value) => statedQuantity(value, 1, scale)));
}

type Shape = Pick<PolyhedronKind, 'code' | 'n' | 'vertices' | 'faces'>;

/** Shapes that the verified template asserts, including cases with noncanonical dimensions. */
function templateShape(scene: Scene, n: number): Shape | null {
  const template = scene.template;
  if (!template) return null;
  const isRight = (template.params.foot ?? getTemplate(template.id)?.params.find((param) => param.key === 'foot')?.default) === 'A';
  const code = {
    cube: 'cube',
    box: 'rectangular-parallelepiped',
    prism: 'regular-prism',
    pyramid: 'regular-pyramid',
    tetrahedron: 'regular-tetrahedron',
    octahedron: 'regular-octahedron',
    parallelepiped: isRight ? 'right-parallelepiped' : 'parallelepiped',
    'general-prism': isRight ? 'right-prism' : 'prism',
    'parallelogram-pyramid': 'pyramid',
    'general-triangular-pyramid': 'pyramid',
    'general-tetrahedron': 'tetrahedron',
  } as const;
  const kind = (code as Readonly<Record<string, Shape['code']>>)[template.id];
  return kind ? { code: kind, n, vertices: 0, faces: 0 } : null;
}

function verifiedTemplate(scene: Scene) {
  const template = getTemplate(scene.template?.id ?? '');
  return template && figureFollowsTemplate(scene) ? templateNativeSlots(template, scene) : null;
}

export function statedFigureVertices(scene: Scene, kindIsQuestion: boolean): ScenePoint[] {
  const native = verifiedTemplate(scene);
  const vertices = native
    ? native.points.filter((point): point is ScenePoint => point?.role === 'vertex')
    : scene.points.filter((point) => point.role === 'vertex');
  // The apex first is the textbook label of a pyramid. The ordinary figure reference
  // still retains its board name and its original traversal.
  if (!kindIsQuestion && ['pyramid', 'parallelogram-pyramid', 'general-triangular-pyramid'].includes(scene.template?.id ?? '') && native) {
    return [...vertices.slice(-1), ...vertices.slice(0, -1)];
  }
  if (!kindIsQuestion && !scene.template) {
    const hull = figureHull(scene);
    const shape = figureKind(scene);
    const ids = [...new Set(hull?.faces.flatMap((face) => face.ids) ?? [])];
    const nativeOrder = shape?.apex != null ? [shape.apex, ...shape.base] : [...(shape?.base ?? []), ...(shape?.top ?? [])];
    if (nativeOrder.length === vertices.length && nativeOrder.length === ids.length) {
      const byId = new Map(vertices.map((point) => [point.id, point]));
      return nativeOrder.map((index) => byId.get(ids[index])!);
    }
  }
  return vertices;
}

function figureNoun(scene: Scene, grammaticalCase: GrammaticalCase, kindIsQuestion: boolean) {
  const native = verifiedTemplate(scene);
  const template = scene.template;
  const genitive = grammaticalCase === 'genitive';
  if (native && template?.id === 'parallelepiped' && template.params.baseMode === 'rhombus-diagonals') {
    const right = template.params.foot === 'A';
    return {
      text: right
        ? genitive
          ? tr('прямой призмы')
          : tr('прямая призма')
        : genitive
          ? tr('призмы', [], undefined, 'polyhedron.kind')
          : tr('призма'),
      feminine: true,
    };
  }
  if (native && template?.id === 'trapezoid-prism') {
    return {
      text: genitive ? tr('прямой призмы с равнобедренной трапецией в основании') : tr('прямая призма'),
      feminine: true,
    };
  }
  if (native && template?.id === 'frustum-pyramid') {
    const n = Number(template.params.n ?? '4');
    const base = polyhedronKindLabel({ code: 'pyramid', n, vertices: 2 * n, faces: n + 2 }, grammaticalCase);
    return { text: genitive ? tr('правильной усечённой {{0}}', [base]) : tr('правильная усечённая {{0}}', [base]), feminine: true };
  }
  const sides = template && ['prism', 'pyramid', 'parallelogram-pyramid'].includes(template.id) ? 4 : 3;
  const shape = native
    ? templateShape(scene, Number(template?.params.n ?? sides))
    : !template && !kindIsQuestion
      ? figureKind(scene)
      : null;
  return shape && shape.code !== 'polyhedron'
    ? { text: polyhedronKindLabel(shape, grammaticalCase), feminine: polyhedronKindGender(shape) === 'feminine' }
    : { text: genitive ? tr('многогранника') : tr('многогранник'), feminine: false };
}

export function statedFigureName(
  scene: Scene,
  points: readonly ScenePoint[],
  grammaticalCase: GrammaticalCase,
  kindIsQuestion: boolean,
): string {
  const noun = figureNoun(scene, grammaticalCase, kindIsQuestion);
  const name = `${noun.text} ${points.map((point) => displayName(point.name)).join('')}`;
  if (grammaticalCase !== 'nominative' || !verifiedTemplate(scene)) return name;
  if (scene.template?.params.baseMode === 'rhombus-diagonals') return tr('{{0}} с ромбом в основании', [name]);
  if (scene.template?.id === 'parallelogram-pyramid') return tr('{{0}} с параллелограммом в основании', [name]);
  if (scene.template?.id === 'trapezoid-prism') return tr('{{0}} с равнобедренной трапецией в основании', [name]);
  return name;
}

export function statedFigureNoun(scene: Scene, kindIsQuestion = false): string {
  return figureNoun(scene, 'genitive', kindIsQuestion).text;
}

export function givenFigureHeading(scene: Scene, kindIsQuestion: boolean): StatementChunk[] {
  if (scene.template && !verifiedTemplate(scene)) {
    return statementSentence('Рассмотрим многогранник {{0}}. ', [{ kind: 'figure' }]);
  }
  return statementSentence(figureNoun(scene, 'nominative', kindIsQuestion).feminine ? 'Дана {{0}}. ' : 'Дан {{0}}. ', [
    { kind: 'figure', definition: true },
  ]);
}

// Each verbal given has one mathematical subject. Notation such as AB or ∠ABC is
// assembled by the live parameter reference and therefore follows renamed vertices.
const QUANTITY_SENTENCES: Readonly<Record<string, string>> = {
  apothem: 'Апофема равна {{0}}. ',
  lateralEdge: 'Боковое ребро равно {{0}}. ',
  faceDiagonal: 'Диагональ грани равна {{0}}. ',
  spaceDiagonal: 'Диагональ куба равна {{0}}. ',
  surfaceArea: 'Площадь полной поверхности равна {{0}}. ',
  baseCircumradius: 'Радиус описанной около основания окружности равен {{0}}. ',
  baseInradius: 'Радиус вписанной в основание окружности равен {{0}}. ',
  k: 'Высота трапеции в основании равна {{0}}. ',
  h: 'Высота равна {{0}}. ',
  volume: 'Объём равен {{0}}. ',
};

function quantitySentence(template: string, parameter: ParamDef): string | undefined {
  if (parameter.kind !== 'expr' || parameter.labelKind === 'notation') return undefined;
  if (parameter.key === 'a') {
    return template === 'prism' || template === 'pyramid'
      ? 'Сторона основания равна {{0}}. '
      : template === 'frustum-pyramid'
        ? 'Сторона нижнего основания равна {{0}}. '
        : 'Длина ребра равна {{0}}. ';
  }
  if (parameter.key === 'b' && template === 'frustum-pyramid') return 'Сторона верхнего основания равна {{0}}. ';
  if (parameter.key === 'h' && template === 'prism') return 'Боковое ребро равно {{0}}. ';
  return QUANTITY_SENTENCES[parameter.key];
}

/** The teacher's active givens, each appearing as a live parameter exactly once. */
export function templateGivenSentences(scene: Scene): StatementChunk[] {
  const template = getTemplate(scene.template?.id ?? '');
  const params = scene.template?.params;
  if (!template || !params) return [];
  const selected = statedParams(template, params).filter(({ key }) => params[key] !== undefined);
  const tetrahedronApex =
    template.id === 'general-tetrahedron' && selected.some(({ key }) => key === 'h') && selected.some(({ key }) => key === 'foot')
      ? verifiedTemplate(scene)?.points.at(-1)
      : null;
  const chunks: StatementChunk[] = [];
  if (template.id === 'general-tetrahedron' && params.baseMode === 'orthogonal-edges') {
    const points = verifiedTemplate(scene)?.points;
    if (points?.length === 4 && points.every((point) => point !== null)) {
      const [a, b, c, d] = points;
      chunks.push(
        ...statementSentence('Рёбра {{0}}, {{1}} и {{2}} попарно перпендикулярны. ', [
          { kind: 'line', a: d!.id, b: a!.id },
          { kind: 'line', a: d!.id, b: b!.id },
          { kind: 'line', a: d!.id, b: c!.id },
        ]),
      );
    }
  }
  const rightRhombicPrism = template.id === 'parallelepiped' && params.baseMode === 'rhombus-diagonals' && params.foot === 'A';
  let notation: StatementChunk[] = [];
  const flush = () => {
    if (notation.length) chunks.push(...statementSentence('Известно, что {{0}}. ', [statementList(notation)]));
    notation = [];
  };
  for (const parameter of selected) {
    const key = parameter.key;
    if (rightRhombicPrism && key === 'foot') continue;
    if (tetrahedronApex && key === 'h') continue;
    if (tetrahedronApex && key === 'foot') {
      flush();
      chunks.push(
        ...statementSentence('При этом {{0}}, а высота из вершины {{1}} равна {{2}}. ', [
          { kind: 'parameter', key, clause: true },
          { kind: 'point', pointId: tetrahedronApex.id },
          { kind: 'parameter', key: 'h' },
        ]),
      );
      continue;
    }
    if (key === SECTION_AREA_KEY) {
      const native = verifiedTemplate(scene);
      const at = (name: string) => native?.points[native.built.points.findIndex((point) => point.name === name)];
      const apex = at('S');
      const baseVertex = at('C');
      if (apex && baseVertex) {
        flush();
        chunks.push(
          ...statementSentence(
            'Площадь сечения плоскостью, проходящей через центр основания и перпендикулярной ребру {{0}}, равна {{1}}. ',
            [
              [
                { kind: 'point', pointId: apex.id },
                { kind: 'point', pointId: baseVertex.id },
              ],
              { kind: 'parameter', key },
            ],
          ),
        );
        continue;
      }
    }
    const sentence = rightRhombicPrism && key === 'h' ? 'Боковое ребро равно {{0}}. ' : quantitySentence(template.id, parameter);
    if (sentence) {
      flush();
      chunks.push(...statementSentence(sentence, [{ kind: 'parameter', key }]));
    } else if (parameter.kind === 'choice' && parameter.given === 'phrase') {
      flush();
      chunks.push(...statementSentence('При этом {{0}}. ', [{ kind: 'parameter', key, clause: true }]));
    } else {
      notation.push({ kind: 'parameter', key, clause: true });
    }
  }
  flush();
  return chunks;
}
