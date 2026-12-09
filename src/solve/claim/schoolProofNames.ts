/** Shared localized mathematical goals and theorem names; display only, never saved. */
import { tr } from '../../i18n/messages';
import { polygonName } from '../../geometry/polygonKind';
import { RAD_ONE, RAD_ZERO, radAsRat, radCmp, radEq, radFromRat } from '../../math/rad';
import { radToPlain } from '../../math/format';
import { rat } from '../../math/rational';
import type { Claim, Cycle, LineRef, PointDefinition, RuleId, SectionShapeProperty, SectionKindValue } from './types';

/** «AO₁ : O₁O = 2 : 1» for a point strictly between the ends, «→AH = −1/2·→AB» for any other share. */
function divisionShare(claim: Extract<Claim, { kind: 'division' }>, names: PointNames): string {
  const share = radAsRat(claim.t);
  if (share && share.n > 0n && share.n < share.d)
    return `${names([claim.a, claim.point])} : ${names([claim.point, claim.b])} = ${share.n} : ${share.d - share.n}`;
  return `→${names([claim.a, claim.point])} = ${radToPlain(claim.t)}·→${names([claim.a, claim.b])}`;
}

const divisionOnSegment = (claim: Extract<Claim, { kind: 'division' }>): boolean =>
  radCmp(claim.t, RAD_ZERO) >= 0 && radCmp(claim.t, RAD_ONE) <= 0;

const SECTION_KIND_LABELS: Readonly<Record<SectionKindValue, string>> = {
  parallelogram: 'параллелограмм',
  rectangle: 'прямоугольник',
  rhombus: 'ромб',
  square: 'квадрат',
  'equilateral-triangle': 'равносторонний треугольник',
  'isosceles-triangle': 'равнобедренный треугольник',
  'isosceles-right-triangle': 'равнобедренный прямоугольный треугольник',
  trapezoid: 'трапеция',
  'right-trapezoid': 'прямоугольная трапеция',
  'isosceles-trapezoid': 'равнобедренная трапеция',
  'regular-polygon': 'правильный многоугольник',
  polygon: 'многоугольник',
};
/** Localized display name; proof snapshots retain the enum code. */
export const sectionKindLabel = (value: SectionKindValue, corners?: number): string =>
  value === 'polygon' && corners !== undefined ? polygonName(corners) : tr(SECTION_KIND_LABELS[value]);

/** Display names of the scene points, by point id. */
type PointNames = (ids: readonly string[]) => string;

/** The two distinct intersecting lines are the witnesses in the line–plane perpendicularity test. */
export function perpendicularPlaneReason(normal: string, first: string, second: string, intersection: string, plane: string): string {
  return tr(
    'В плоскости ({{4}}) прямые {{1}} и {{2}} пересекаются в точке {{3}}. Поскольку {{0}} перпендикулярна обеим, {{0}} ⟂ ({{4}}).',
    [normal, first, second, intersection, plane],
  );
}

/** How a goal names its points and planes; `plane` is undefined for a plane the walkthrough cannot name. */
export interface GoalNames {
  readonly points: PointNames;
  /** The display name of a plane, such as «(ABC)», exactly as the walkthrough prints it. */
  plane(id: string): string | undefined;
  /** Whether every one of these points is on the board; a figure with a point still to be built is named by its plane. */
  board?(ids: readonly string[]): boolean;
}

/** The school name of a regular polygon by its corner count: «правильный треугольник», «квадрат», «правильный шестиугольник». */
export const regularPolygonLabel = (corners: number): string =>
  corners === 4 ? tr('квадрат') : tr('правильный {{0}}', [polygonName(corners)]);

function shapeTitle(property: SectionShapeProperty, cycle: string): string {
  switch (property) {
    case 'parallelogram':
      return tr('{{0}} — параллелограмм', [cycle]);
    case 'rectangle':
      return tr('{{0}} — прямоугольник', [cycle]);
    case 'rhombus':
      return tr('{{0}} — ромб', [cycle]);
    case 'equilateral-triangle':
      return tr('{{0}} — равносторонний треугольник', [cycle]);
    case 'isosceles-triangle':
      return tr('{{0}} — равнобедренный треугольник', [cycle]);
    case 'trapezoid':
      return tr('{{0}} — трапеция', [cycle]);
    case 'right-trapezoid':
      return tr('{{0}} — прямоугольная трапеция', [cycle]);
    case 'isosceles-trapezoid':
      return tr('{{0}} — равнобедренная трапеция', [cycle]);
    default:
      return property satisfies never;
  }
}

/**
 * A short value-free phrase for an open goal, such as «длина AB» or «AB ∥ CD»; undefined when no phrase is known.
 * A plane is named when `names` can name it; otherwise the phrase says «данная плоскость» instead.
 */
export function schoolGoalTitle(claim: Claim, goalNames: GoalNames): string | undefined {
  const names = goalNames.points;
  const line = (l: LineRef): string => names(l);
  const poly = (c: Cycle): string => names(c);
  /** The phrase naming `planes`, or the plane-less `fallback` when any of them has no name. */
  const named = (planes: readonly string[], phrase: (planeNames: readonly string[]) => string, fallback: () => string): string => {
    const planeNames = planes.map((id) => goalNames.plane(id));
    return planeNames.every((name): name is string => name !== undefined) ? phrase(planeNames) : fallback();
  };
  /** A section is named by its vertices, so a plane through those same points needs no second name: the plane of BDA₁ is BDA₁. */
  const planeOfCycle = (cycle: Cycle, plane: string): boolean => {
    const tokens = (text: string) => (text.match(/\p{Lu}[₀-₉]*/gu) ?? []).sort().join();
    return tokens(poly(cycle)) === tokens(plane);
  };
  switch (claim.kind) {
    case 'regular-tetrahedron':
      return tr('тетраэдр {{0}} правильный', [poly(claim.vertices)]);
    case 'bipyramid-partition':
      return named(
        [claim.plane],
        ([plane]) => tr('разбиение бипирамиды с экватором {{0}} в плоскости {{1}} на пирамиды', [poly(claim.equator), plane]),
        () => tr('разбиение бипирамиды с экватором {{0}} на пирамиды', [poly(claim.equator)]),
      );
    case 'prism-body':
      return tr('прямая призма с основаниями {{0}} и {{1}}', [poly(claim.base), poly(claim.top)]);
    case 'pyramid-body':
      return tr('пирамида с вершиной {{0}} и основанием {{1}}', [names([claim.apex]), poly(claim.base)]);
    case 'bipyramid-poles':
      return tr('бипирамида с экватором {{0}} и полюсами {{1}}', [poly(claim.equator), line(claim.poles)]);
    case 'square-bipyramid-boundary':
      return tr('граница бипирамиды с экватором {{0}}', [poly(claim.equator)]);
    case 'polyhedron-kind':
      return tr('вид многогранника {{0}}', [poly(claim.vertices)]);
    case 'segments-concurrent':
      return tr('отрезки {{0}}, {{1}} и {{2}} пересекаются в одной точке', claim.segments.map(line));
    case 'polyhedron-volume-sq':
    case 'solid-volume-sq':
      return tr('объём многогранника {{0}}', [poly(claim.vertices)]);
    case 'volume-ratio':
      return tr('отношение объёмов {{0}} и {{1}}', [poly(claim.numerator), poly(claim.denominator)]);
    case 'pyramid-partition':
      return tr('разбиение пирамиды с вершиной {{0}} и основанием {{1}} сечением {{2}}', [
        names([claim.apex]),
        poly(claim.base),
        poly(claim.cut),
      ]);
    case 'tetrahedron-partition':
      return tr('разбиение тетраэдра {{0}} сечением {{1}}', [poly(claim.tetra), poly(claim.cut)]);
    case 'not-in-plane':
      return named(
        [claim.plane],
        ([plane]) => tr('точка {{0}} не лежит в плоскости {{1}}', [names([claim.point]), plane]),
        () => tr('точка {{0}} не лежит в данной плоскости', [names([claim.point])]),
      );
    case 'line-position':
      return tr('взаимное расположение прямых {{0}} и {{1}}', [line(claim.first), line(claim.second)]);
    case 'line-plane-parallel':
      return named(
        [claim.plane],
        ([plane]) => tr('прямая {{0}} параллельна плоскости {{1}}', [line(claim.line), plane]),
        () => tr('прямая {{0}} параллельна данной плоскости', [line(claim.line)]),
      );
    case 'planes-parallel':
      return named(
        [claim.first, claim.second],
        ([first, second]) => tr('плоскости {{0}} и {{1}} параллельны', [first, second]),
        () => tr('две плоскости параллельны'),
      );
    case 'noncollinear':
      return tr('точки {{0}} не лежат на одной прямой', [poly(claim.triangle)]);
    case 'not-parallel-directions':
      return tr('прямые {{0}} и {{1}} не параллельны', [line(claim.first), line(claim.second)]);
    case 'direction-in-plane':
      return named(
        [claim.plane],
        ([plane]) => tr('прямая {{0}} параллельна плоскости {{1}} или лежит в ней', [line(claim.line), plane]),
        () => tr('прямая {{0}} параллельна данной плоскости или лежит в ней', [line(claim.line)]),
      );
    case 'parallel-plane-directions':
      return named(
        [claim.first, claim.second],
        ([first, second]) => tr('плоскости {{0}} и {{1}} параллельны или совпадают', [first, second]),
        () => tr('две плоскости параллельны или совпадают'),
      );
    case 'directed-scale':
      return tr('коэффициент пропорциональности векторов {{0}} и {{1}}', [line(claim.first), line(claim.second)]);
    case 'parallel-triangles':
      return tr('треугольники {{0}} и {{1}} гомотетичны', [poly(claim.first), poly(claim.second)]);
    case 'length-less':
      return tr('{{0}} < {{1}}', [line(claim.first), line(claim.second)]);
    case 'unequal-length':
      return tr('{{0}} ≠ {{1}}', [line(claim.first), line(claim.second)]);
    case 'not-orthogonal-directions':
      return tr('прямая {{0}} не перпендикулярна {{1}}', [line(claim.first), line(claim.second)]);
    case 'equal-length':
      return tr('{{0}} = {{1}}', [line(claim.first), line(claim.second)]);
    case 'convex-polygon':
      return tr('многоугольник {{0}} выпуклый', [poly(claim.cycle)]);
    case 'polygon-partition':
      return tr('разбиение многоугольника {{0}} на части', [poly(claim.cycle)]);
    case 'shape':
      return shapeTitle(claim.property, poly(claim.cycle));
    case 'polygon-area-sq':
      return tr('площадь многоугольника {{0}}', [poly(claim.cycle)]);
    case 'section-boundary':
      if (goalNames.board?.(claim.cycle) === false)
        return named(
          [claim.plane],
          ([plane]) => tr('граница сечения плоскостью {{0}}', [plane]),
          () => tr('граница сечения'),
        );
      return named(
        [claim.plane],
        ([plane]) =>
          planeOfCycle(claim.cycle, plane)
            ? tr('граница сечения {{0}}', [poly(claim.cycle)])
            : tr('граница сечения {{0}} плоскостью {{1}}', [poly(claim.cycle), plane]),
        () => tr('граница сечения {{0}}', [poly(claim.cycle)]),
      );
    case 'section-area-sq':
      if (goalNames.board?.(claim.cycle) === false)
        return named(
          [claim.plane],
          ([plane]) => tr('площадь сечения плоскостью {{0}}', [plane]),
          () => tr('площадь сечения'),
        );
      return named(
        [claim.plane],
        ([plane]) =>
          planeOfCycle(claim.cycle, plane)
            ? tr('площадь сечения {{0}}', [poly(claim.cycle)])
            : tr('площадь сечения {{0}} плоскостью {{1}}', [poly(claim.cycle), plane]),
        () => tr('площадь сечения {{0}}', [poly(claim.cycle)]),
      );
    case 'section-kind':
      if (goalNames.board?.(claim.cycle) === false)
        return named(
          [claim.plane],
          ([plane]) => tr('вид сечения плоскостью {{0}}', [plane]),
          () => tr('вид сечения'),
        );
      return named(
        [claim.plane],
        ([plane]) =>
          planeOfCycle(claim.cycle, plane)
            ? tr('вид сечения {{0}}', [poly(claim.cycle)])
            : tr('вид сечения {{0}} плоскостью {{1}}', [poly(claim.cycle), plane]),
        () => tr('вид сечения {{0}}', [poly(claim.cycle)]),
      );
    case 'angle': {
      const target = claim.target;
      switch (target.kind) {
        case 'rays':
          return tr('угол {{0}}', [names([target.first, target.at, target.second])]);
        case 'lines':
          return tr('угол между прямыми {{0}} и {{1}}', [line(target.first), line(target.second)]);
        case 'line-plane':
          return named(
            [target.plane],
            ([plane]) => tr('угол между прямой {{0}} и плоскостью {{1}}', [line(target.line), plane]),
            () => tr('угол между прямой {{0}} и плоскостью', [line(target.line)]),
          );
        case 'planes':
          return named(
            [target.first, target.second],
            ([first, second]) => tr('угол между плоскостями {{0}} и {{1}}', [first, second]),
            () => tr('угол между двумя плоскостями'),
          );
        case 'dihedral':
          return tr('двугранный угол при ребре {{0}}', [line(target.edge)]);
        default:
          return target satisfies never;
      }
    }
    case 'planes-perpendicular':
      return named(
        [claim.first, claim.second],
        ([first, second]) => tr('плоскости {{0}} и {{1}} перпендикулярны', [first, second]),
        () => tr('две плоскости перпендикулярны'),
      );
    case 'distance-to-line-sq':
      return tr('расстояние от точки {{0}} до прямой {{1}}', [names([claim.point]), line(claim.line)]);
    case 'distance-between-lines-sq':
      return tr('расстояние между прямыми {{0}} и {{1}}', [line(claim.first), line(claim.second)]);
    case 'regular-polygon':
      return claim.cycle.length === 4
        ? tr('{{0}} — квадрат', [poly(claim.cycle)])
        : tr('{{0}} — правильный {{1}}', [poly(claim.cycle), polygonName(claim.cycle.length)]);
    case 'polygon-centre':
      return tr('точка {{0}} — центр многоугольника {{1}}', [names([claim.point]), poly(claim.cycle)]);
    case 'triangle-centroid':
      return tr('точка {{0}} — точка пересечения медиан треугольника {{1}}', [names([claim.point]), poly(claim.triangle)]);
    case 'parallelogram-centre':
      return tr('точка {{0}} — центр параллелограмма {{1}}', [names([claim.point]), poly(claim.cycle)]);
    case 'parallel-directions':
      return claim.first.some((point) => claim.second.includes(point))
        ? tr('{{0}} и {{1}} задают одну прямую', [line(claim.first), line(claim.second)])
        : tr('{{0}} ∥ {{1}}', [line(claim.first), line(claim.second)]);
    case 'equal-directed-segments':
      return tr('векторы {{0}} и {{1}} равны', [line(claim.first), line(claim.second)]);
    case 'foot-plane':
      return named(
        [claim.plane],
        ([plane]) =>
          tr('точка {{0}} — основание перпендикуляра из точки {{1}} на плоскость {{2}}', [
            names([claim.foot]),
            names([claim.point]),
            plane,
          ]),
        () => tr('точка {{0}} — основание перпендикуляра из точки {{1}} на плоскость', [names([claim.foot]), names([claim.point])]),
      );
    case 'foot-line':
      return tr('точка {{0}} — основание перпендикуляра из точки {{1}} на прямую {{2}}', [
        names([claim.foot]),
        names([claim.point]),
        line(claim.line),
      ]);
    case 'equal-plane-distances':
      return named(
        [claim.plane],
        ([plane]) => tr('точки {{0}} и {{1}} равноудалены от плоскости {{2}}', [names([claim.first]), names([claim.second]), plane]),
        () => tr('точки {{0}} и {{1}} равноудалены от плоскости', [names([claim.first]), names([claim.second])]),
      );
    case 'triangle-area-sq':
      return tr('площадь треугольника {{0}}', [poly(claim.triangle)]);
    case 'tetra-volume-sq':
      return tr('объём тетраэдра {{0}}', [poly(claim.tetra)]);
    case 'solid-surface-area':
      return tr('площадь поверхности многогранника {{0}}', [poly(claim.vertices)]);
    case 'square':
      return tr('{{0}} — квадрат', [poly(claim.cycle)]);
    case 'centre':
      return tr('точка {{0}} — центр квадрата {{1}}', [names([claim.point]), poly(claim.square)]);
    case 'division':
      return radEq(claim.t, radFromRat(rat(1, 2)))
        ? tr('точка {{0}} — середина отрезка {{1}}', [names([claim.point]), names([claim.a, claim.b])])
        : divisionOnSegment(claim)
          ? tr('положение точки {{0}} на отрезке {{1}}', [names([claim.point]), names([claim.a, claim.b])])
          : tr('положение точки {{0}} на прямой {{1}}', [names([claim.point]), names([claim.a, claim.b])]);
    case 'in-plane':
      return named(
        [claim.plane],
        ([plane]) => tr('точка {{0}} лежит в плоскости {{1}}', [names([claim.point]), plane]),
        () => tr('точка {{0}} лежит в данной плоскости', [names([claim.point])]),
      );
    case 'on-line':
      return tr('точка {{0}} лежит на прямой {{1}}', [names([claim.point]), line(claim.line)]);
    case 'line-in-plane':
      return named(
        [claim.plane],
        ([plane]) => tr('прямая {{0}} лежит в плоскости {{1}}', [line(claim.line), plane]),
        () => tr('прямая {{0}} лежит в данной плоскости', [line(claim.line)]),
      );
    case 'orthogonal-directions':
      return tr('прямые {{0}} и {{1}} перпендикулярны', [line(claim.first), line(claim.second)]);
    case 'line-perp-plane':
      return named(
        [claim.plane],
        ([plane]) => tr('прямая {{0}} перпендикулярна плоскости {{1}}', [line(claim.line), plane]),
        () => tr('прямая {{0}} перпендикулярна данной плоскости', [line(claim.line)]),
      );
    case 'length-sq':
      return tr('длина {{0}}', [line(claim.segment)]);
    case 'length-ratio-sq':
      return tr('отношение длин {{0}} и {{1}}', [line(claim.numerator), line(claim.denominator)]);
    case 'distance-sq':
      return named(
        [claim.plane],
        ([plane]) => tr('расстояние от точки {{0}} до плоскости {{1}}', [names([claim.point]), plane]),
        () => tr('расстояние от точки {{0}} до плоскости', [names([claim.point])]),
      );
    default:
      return claim satisfies never;
  }
}

/** The school theorem or definition a step relies on, such as «по теореме Пифагора»; undefined for bookkeeping rules. */
export function schoolTheoremLabel(rule: RuleId): string | undefined {
  switch (rule) {
    case 'incidence.noncollinear':
      return tr('по расположению заданных и построенных точек');
    case 'source.admit':
    case 'inverse.volume-source':
      return undefined;
    case 'metric.isosceles-trapezoid-altitude':
      return tr('по свойству высот равнобедренной трапеции и теореме Пифагора');
    case 'metric.pythagoras':
    case 'metric.pythagoras-leg':
    case 'inverse.box-edge':
    case 'metric.foot-line-lengths':
    case 'metric.perpendicular-offset-length':
    case 'pyramid.face-apothem':
    case 'pyramid.projected-median-length':
    case 'pyramid.apothem-height':
      return tr('по теореме Пифагора');
    case 'metric.pythagoras-converse':
      return tr('по теореме, обратной теореме Пифагора');
    case 'relation.pythagoras-exclusion':
      return tr('по теореме Пифагора, от противного');
    case 'length.cosine':
    case 'angle.cosine':
      return tr('по теореме косинусов');
    case 'relation.scaled-lengths-unequal':
      return tr('через сравнение коэффициентов пропорциональности');
    case 'area.isosceles':
      return tr('по свойству высоты равнобедренного треугольника');
    case 'area.heron':
      return tr('по формуле Герона');
    case 'section.menelaus':
      return tr('по теореме Менелая');
    case 'section.thales':
    case 'section.parallel-intercept':
      return tr('по теореме Фалеса');
    case 'section.translated-chord-direction':
      return tr('по свойству параллельных плоскостей');
    case 'section.translated-chord-intercept':
      return tr('по подобию треугольников');
    case 'section.parallel-chord-intercept':
      return tr('по равенству направленных отрезков между параллельными прямыми');
    case 'section.parallel-division-transfer':
      return tr('через равенство векторов');
    case 'section.thales-converse':
      return tr('по теореме, обратной теореме Фалеса');
    case 'section.thales-nonparallel':
      return tr('по теореме Фалеса, от противного');
    case 'perpendicular.three':
      return tr('по теореме о трёх перпендикулярах');
    case 'regular.inscribed-right-angle':
      return tr('по свойству вписанного угла, опирающегося на диаметр');
    case 'perpendicular.planes':
      return tr('по признаку перпендикулярности плоскостей');
    case 'perpendicular.plane-section':
      return tr('по свойству перпендикулярных плоскостей');
    case 'perpendicular.bisector-plane':
      return tr('по свойству серединной плоскости отрезка');
    case 'perpendicular.two-directions':
      return tr('по признаку перпендикулярности прямой и плоскости');
    case 'perpendicular.plane-direction':
      return tr('по определению перпендикулярности прямой и плоскости');
    case 'relation.plane-nonorthogonal':
      return tr('по признаку перпендикулярности прямой и плоскости, от противного');
    case 'perpendicular.parallel-normal':
      return tr('по свойству параллельных прямых и перпендикуляра к плоскости');
    case 'relation.nonorthogonal-transfer':
    case 'parallel.perpendicular-transfer':
      return tr('через замену прямой параллельной ей');
    case 'position.prism-base-planes':
      return tr('по определению призмы');
    case 'position.line-in-parallel-plane':
      return tr('по свойству параллельных плоскостей');
    case 'position.parallel-line-plane':
    case 'section.direction-transfer':
      return tr('по признаку параллельности прямой и плоскости');
    case 'incidence.normal-projection':
      return tr('по свойству проекции точки плоскости на перпендикулярную ей прямую');
    case 'section.direction-contained':
    case 'incidence.point-on-contained-line':
      return tr('по определению прямой, лежащей в плоскости');
    case 'position.plane-directions':
    case 'position.parallel-planes':
      return tr('по признаку параллельности плоскостей');
    case 'distance.equal-transfer':
      return tr('по равенству расстояний до плоскости');
    case 'section.plane-direction-transfer':
    case 'angle.line-plane-parallel-plane':
      return tr('по свойству параллельных плоскостей');
    case 'distance.parallel-line':
      return tr('по свойству прямой, параллельной плоскости');
    case 'position.parallel-lines':
    case 'section.parallel-membership':
      return tr('по теореме о прямой, проходящей через точку плоскости параллельно прямой этой плоскости');
    case 'parallel.transitive':
      return tr('по теореме о двух прямых, параллельных третьей');
    case 'parallel.translation-composition':
      return tr('по свойству параллельного переноса');
    case 'section.collinear-directions':
    case 'parallel.on-line':
      return tr('по свойству отрезков одной прямой');
    case 'position.parallel-carrier-outside':
      return tr('по определению параллельности прямой и плоскости');
    case 'position.parallel-apart':
      return tr('по определению параллельных прямых');
    case 'position.skew':
      return tr('по признаку скрещивающихся прямых');
    case 'position.intersection':
      return tr('по определению пересекающихся прямых');
    case 'section.transversal-nonparallel':
      return tr('по свойству параллелограмма, от противного');
    case 'section.nonparallel-transfer':
    case 'section.noncollinear-transfer':
      return tr('через замену прямых параллельными им');
    case 'section.nonparallel':
      return tr('по свойству сторон невырожденного треугольника');
    case 'position.coincident':
      return tr('по определению совпадающих прямых');
    case 'position.concurrent':
      return tr('по определению общей внутренней точки трёх отрезков');
    case 'position.outside-spanned':
      return tr('по аксиоме о плоскости, проходящей через три точки, не лежащие на одной прямой');
    case 'section.noncollinear-area':
      return tr('по свойству площади треугольника');
    case 'section.noncollinear':
      return tr('по свойству выпуклого многоугольника');
    case 'position.endpoint-identification':
      return tr('по определению точки, делящей отрезок в данном отношении');
    case 'position.parallel-plane-traces':
      return tr('по теореме о пересечении двух параллельных плоскостей третьей');
    case 'position.division-outside':
    case 'incidence.noncollinear-plane':
      return tr('по аксиоме о прямой, имеющей с плоскостью две общие точки, от противного');
    case 'position.native-outside':
      return tr('по свойству граней выпуклого многогранника');
    case 'incidence.replace-carrier':
    case 'incidence.replace-collinear':
      return tr('по аксиоме о прямой, проходящей через две точки');
    case 'incidence.line-in-plane':
      return tr('по аксиоме о двух точках прямой в плоскости');
    case 'incidence.definition':
      return tr('по определению принадлежности');
    case 'incidence.affine':
      return tr('по свойству отрезка на прямой или в плоскости');
    case 'incidence.convex-triangle':
      return tr('по свойству выпуклости треугольника');
    case 'construction.midpoint':
      return tr('по определению середины');
    case 'construction.division':
    case 'section.division-scale':
    case 'section.scale-as-division':
    case 'metric.division-pair':
    case 'metric.division-length':
      return tr('по определению точки, делящей отрезок в данном отношении');
    case 'section.division-solve':
      return tr('через уравнения для направленных долей');
    case 'construction.translation':
    case 'incidence.translation':
    case 'incidence.translation-direction':
      return tr('по свойству параллельного переноса');
    case 'incidence.parallel-carrier':
      return tr('по теореме о прямой, проходящей через точку плоскости параллельно прямой этой плоскости');
    case 'metric.translation-length':
      return tr('через свойство диагоналей параллелограмма и формулу медианы');
    case 'construction.foot-line':
    case 'construction.foot-plane':
    case 'projection.foot-line':
    case 'projection.foot-plane':
      return tr('по определению проекции точки');
    case 'construction.line-intersection':
    case 'construction.parallel-intersection':
    case 'construction.parallel-plane-intersection':
      return tr('по построению точки пересечения');
    case 'projection.division':
    case 'projection.parallel-division':
    case 'projection.parallel-line':
    case 'projection.parallel-segment':
      return tr('по свойству параллельного проектирования');
    case 'section.scale-compose':
      return tr('через произведение коэффициентов пропорциональности');
    case 'measure.ratio-scale':
      return tr('через модуль коэффициента отношения отрезков');
    case 'distance.affine-scale':
    case 'distance.share-scale':
      return tr('через пропорциональность расстояний до плоскости вдоль прямой');
    case 'metric.congruent-corner-cuts':
      return tr('по признаку равенства треугольников по двум сторонам и углу между ними и теореме косинусов');
    case 'metric.equilateral-cevians':
    case 'metric.affine-length':
      return tr('по теореме косинусов');
    case 'angle.scaled-rays':
      return tr('по свойству смежных и вертикальных углов');
    case 'similarity.parallel-division':
      return tr('по признаку подобия треугольников по двум сторонам и углу между ними');
    case 'section.scale-length':
      return tr('через модуль коэффициента пропорциональности векторов');
    case 'section.triangle-scale':
      return tr('по свойству подобных треугольников с параллельными сторонами');
    case 'section.midline-median':
      return tr('по свойству подобных треугольников с параллельными сторонами');
    case 'section.area-homothety':
    case 'area.triangle-homothety':
      return tr('по теореме об отношении площадей подобных фигур');
    case 'volume.ratio-identity':
      return tr('по свойству отношения: величина, делённая на себя, равна единице');
    case 'measure.ratio-lengths':
      return tr('по определению отношения длин');
    case 'measure.trace-meeting':
      return tr('по свойству следа секущей плоскости');
    case 'section.plane-definition':
      return tr('по определению секущей плоскости');
    case 'section.native-face':
      return tr('по определению грани многогранника');
    case 'section.boundary':
      return tr('по определению сечения многогранника');
    case 'section.shape':
      return tr('по признаку вида многоугольника');
    case 'section.parallelogram':
      return tr('по признаку параллелограмма');
    case 'section.diagonal-midpoints':
    case 'section.parallelogram-bimedian':
    case 'centre.parallelogram-diagonals':
    case 'angle.parallelogram-supplement':
    case 'parallel.midpoint-transfer':
      return tr('по свойству параллелограмма');
    case 'section.parallelogram-trace-direction':
    case 'section.parallelogram-trace-division':
      return tr('по подобию треугольников');
    case 'section.rhombus-diagonals':
      return tr('по свойству диагоналей ромба');
    case 'section.area-parallelogram':
      return tr('по формуле площади параллелограмма');
    case 'section.area-rectangle':
      return tr('по формуле площади прямоугольника');
    case 'definition.native-rectangle':
      return tr('по свойству граней прямоугольного параллелепипеда и правильной призмы');
    case 'section.area-perpendicular-diagonals':
      return tr('по формуле площади четырёхугольника через диагонали');
    case 'section.area-parallel-bases':
    case 'section.area-trapezoid':
    case 'section.area-trapezoid-strip':
      return tr('по формуле площади трапеции');
    case 'section.area-fan':
    case 'section.area-interior-fan':
    case 'area.regular-fan':
    case 'area.regular-hexagon':
      return tr('через разбиение многоугольника на треугольники');
    case 'section.area-partition':
      return tr('через сумму площадей частей');
    case 'section.polygon-partition':
      return tr('по определению разбиения многоугольника');
    case 'section.area-corner-cuts':
    case 'section.area-triangle-cuts':
    case 'section.area-three-similar-cuts':
      return tr('через вычитание площадей отсечённых углов');
    case 'section.parallel-edge-cuts':
      return tr('по теореме, обратной теореме Фалеса');
    case 'section.area-projection':
    case 'angle.area-projection':
      return tr('по формуле площади ортогональной проекции многоугольника');
    case 'polygon.projection-convex':
      return tr('по свойству ортогональной проекции выпуклого многоугольника');
    case 'section.area-goal':
      return tr('по определению площади сечения');
    case 'section.hexagonal-prism-midlevel':
      return tr('по симметрии правильного шестиугольника и свойству середин');
    case 'section.cube-midpoint-chords':
      return tr('по симметрии куба');
    case 'section.pyramid-reflected-cut':
      return tr('по симметрии относительно плоскости');
    case 'section.kind-goal':
      return tr('по определению вида сечения');
    case 'section.homothetic-lateral-edges':
      return tr('по свойству гомотетии');
    case 'section.pyramid-lateral-congruence':
    case 'section.congruent-cevians':
    case 'metric.congruent-right-triangles':
    case 'projection.common-foot':
      return tr('по признаку равенства треугольников');
    case 'area.native-congruent-faces':
      return tr('по равенству площадей равных граней');
    case 'section.equal-length':
    case 'metric.equal-segment':
      return tr('по равенству отрезков');
    case 'metric.isosceles-altitude':
      return tr('по свойству высоты равнобедренного треугольника');
    case 'relation.isosceles-nonorthogonal':
      return tr('по свойству гипотенузы и катета прямоугольного треугольника, от противного');
    case 'relation.hypotenuse-comparison':
      return tr('по свойству гипотенузы и катета прямоугольного треугольника');
    case 'relation.divided-chords-unequal':
      return tr('по теореме косинусов');
    case 'relation.equidistant-axis':
      return tr('по свойству серединного перпендикуляра');
    case 'metric.right-triangle-altitude':
      return tr('по свойству высоты прямоугольного треугольника');
    case 'metric.altitude-sine':
      return tr('через синус острого угла прямоугольного треугольника');
    case 'metric.right-triangle-offset-altitude':
      return tr('по подобию прямоугольных треугольников');
    case 'metric.altitude-area':
      return tr('по формуле высоты треугольника через его площадь');
    case 'angle.equilateral-median':
      return tr('по свойству медианы равностороннего треугольника');
    case 'angle.equilateral':
      return tr('по свойству равностороннего треугольника');
    case 'angle.isosceles-apex':
      return tr('по свойству высоты равнобедренного треугольника и формуле двойного угла');
    case 'angle.right-ratio':
      return tr('через отношение сторон прямоугольного треугольника');
    case 'angle.right-tangent':
      return tr('через тангенс угла прямоугольного треугольника');
    case 'angle.lines':
    case 'angle.lines-directions':
      return tr('по определению угла между прямыми');
    case 'angle.rays-directions':
      return tr('по определению угла между лучами');
    case 'angle.line-plane-projection':
    case 'angle.line-plane-parallel':
      return tr('по определению угла между прямой и плоскостью');
    case 'angle.line-plane-normal':
      return tr('через угол между прямой и перпендикуляром к плоскости');
    case 'angle.line-plane-section':
      return tr('по свойству перпендикулярных плоскостей и определению угла между прямой и плоскостью');
    case 'angle.line-plane-distance':
      return tr('через синус угла между прямой и плоскостью');
    case 'angle.linear-dihedral':
    case 'angle.dihedral-realization':
      return tr('по определению линейного угла двугранного угла');
    case 'angle.dihedral-half-plane':
      return tr('через независимость двугранного угла от выбора точек в его гранях');
    case 'angle.planes':
      return tr('по определению угла между плоскостями');
    case 'metric.parallel-heights':
      return tr('по свойству прямых, перпендикулярных одной плоскости');
    case 'distance.lines-common-perpendicular':
      return tr('по определению расстояния между скрещивающимися прямыми');
    case 'distance.lines-parallel':
      return tr('по определению расстояния между параллельными прямыми');
    case 'distance.lines-coplanar':
      return tr('по определению расстояния между прямыми');
    case 'distance.lines-plane':
      return tr('через расстояние от прямой до параллельной плоскости');
    case 'distance.lines-volume':
      return tr('по теореме об объёме тетраэдра через противоположные рёбра');
    case 'distance.to-line':
      return tr('по определению расстояния от точки до прямой');
    case 'distance.perpendicular':
    case 'distance.from-foot':
      return tr('по определению расстояния от точки до плоскости');
    case 'distance.zero':
      return tr('по определению: точка лежит в плоскости');
    case 'distance.central-symmetry':
      return tr('по свойству центральной симметрии');
    case 'distance.from-volume':
    case 'volume.base-height':
    case 'solid.pyramid-volume':
    case 'solid.pyramid-stated-height-volume':
      return tr('по формуле объёма пирамиды');
    case 'solid.tetrahedron-volume':
      return tr('как объём всего тела');
    case 'volume.pyramid-cut':
      return tr('по свойству сечения пирамиды плоскостью, параллельной основанию');
    case 'volume.pyramid-whole':
      return tr('как объём всей пирамиды');
    case 'volume.tetrahedron-cut':
      return tr('через произведение отношений объёмов при общей высоте');
    case 'volume.selected-tetrahedron':
      return tr('как объём выбранного тетраэдра');
    case 'volume.pyramid-partition-ratio':
    case 'volume.partition-ratio':
      return tr('через отношение объёмов частей');
    case 'volume.affine-scale':
    case 'area.edge-scale':
      return tr('через отношение величин при общей высоте');
    case 'area.common-angle':
      return tr('по теореме о площадях треугольников с общим углом');
    case 'volume.part-scale':
      return tr('через умножение объёма целого на отношение объёмов');
    case 'volume.bipyramid-partition':
    case 'volume.bipyramid-sum':
    case 'volume.bipyramid-common-altitude':
    case 'solid.octahedron-volume':
      return tr('через объёмы пирамид, составляющих бипирамиду');
    case 'volume.box-corners':
      return tr('через объём тетраэдра, вписанного в параллелепипед');
    case 'volume.trirectangular':
      return tr('по формуле объёма пирамиды с тремя прямыми углами при вершине');
    case 'solid.prism-volume':
      return tr('по формуле объёма призмы');
    case 'inverse.volume-length':
      return tr('по формуле объёма');
    case 'solid.surface-sum':
      return tr('как сумму площадей граней');
    case 'area.prism-faces':
      return tr('по свойству граней прямой призмы');
    case 'area.projected-right-triangle':
    case 'area.base-altitude':
      return tr('по формуле площади треугольника через основание и высоту');
    case 'area.right-triangle':
      return tr('по формуле площади прямоугольного треугольника');
    case 'area.equilateral':
    case 'area.square-face-diagonals':
      return tr('по формуле площади равностороннего треугольника');
    case 'area.triangle-polygon':
      return tr('по формуле площади треугольника');
    case 'regular.hexagon-directions':
    case 'regular.hexagon-centre-directions':
      return tr('по свойству правильного шестиугольника');
    case 'regular.parallel-chords':
    case 'regular.opposite-sides':
    case 'regular.diameter':
    case 'regular.hexagon-diameter':
    case 'regular.diameter-incidence':
    case 'regular.centre':
    case 'regular.hexagon-short-chords':
    case 'regular.side-altitude':
      return tr('по свойству правильного многоугольника');
    case 'regular.transversal-direction':
    case 'regular.transversal-division':
      return tr('по теореме синусов и свойству вписанных углов');
    case 'regular.chord':
      return tr('по теореме косинусов');
    case 'regular.central-angle':
      return tr('по формуле центрального угла правильного многоугольника');
    case 'regular.radius':
      return tr('по формуле радиуса описанной окружности правильного многоугольника');
    case 'definition.regular-base':
      return tr('по определению правильного многоугольника');
    case 'centre.medians-nonparallel':
    case 'centre.medians-cross':
    case 'centre.triangle-median':
      return tr('по теореме о пересечении медиан треугольника');
    case 'square.centre':
    case 'square.diagonal-directions':
    case 'square.diagonals':
      return tr('по свойству диагоналей квадрата');
    case 'square.midpoint-radius':
      return tr('по свойству квадрата: расстояние от центра до стороны равно её половине');
    case 'classification.cube-equator':
    case 'classification.cube-poles':
    case 'classification.cube-centre-edges':
      return tr('по свойству куба');
    case 'structure.box-centre-frame':
      return tr('по свойству прямоугольного параллелепипеда');
    case 'classification.bipyramid-boundary':
      return tr('по определению бипирамиды');
    case 'classification.regular-octahedron':
    case 'definition.octahedron':
    case 'octahedron.central-axes':
      return tr('по определению правильного октаэдра');
    case 'recognition.regular-tetrahedron':
    case 'body.regular-tetrahedron':
      return tr('по определению правильного тетраэдра');
    case 'body.prism':
    case 'definition.prism':
    case 'definition.general-extrusion':
      return tr('по определению призмы');
    case 'body.pyramid':
      return tr('по определению пирамиды');
    case 'definition.box':
      return tr('по определению прямоугольного параллелепипеда');
    case 'definition.general-base':
      return tr('по определению основания фигуры');
    case 'definition.general-height':
    case 'pyramid.stated-height':
      return tr('по определению высоты');
    case 'pyramid.stated-apothem':
      return tr('по определению апофемы');
    case 'pyramid.height-direction':
      return tr('по свойству высоты правильной пирамиды');
    default:
      return rule satisfies never;
  }
}

/**
 * How much a rule says about the mathematics of a step: 2 for a theorem or a formula, 1 for a definition or a
 * restatement of the goal in other terms, 0 for bookkeeping that only carries a fact (incidence, transfers).
 * A choice is named by the highest weight on the way to its goal, so a definition never hides the theorem under it.
 */
export function schoolRuleWeight(rule: RuleId): 0 | 1 | 2 {
  if (schoolTheoremLabel(rule) === undefined) return 0;
  if (rule.startsWith('incidence.') || rule.endsWith('-transfer') || rule.endsWith('-contained')) return 0;
  if (
    rule === 'section.noncollinear' ||
    rule === 'section.noncollinear-area' ||
    rule === 'section.collinear-directions' ||
    rule === 'parallel.on-line'
  )
    return 0;
  if (
    rule.startsWith('construction.') ||
    rule.startsWith('definition.') ||
    rule === 'section.area-goal' ||
    rule === 'section.boundary' ||
    rule === 'section.plane-definition' ||
    rule === 'section.native-face' ||
    rule === 'section.polygon-partition' ||
    rule === 'projection.foot-line' ||
    rule === 'projection.foot-plane' ||
    rule === 'distance.to-line' ||
    rule === 'distance.perpendicular' ||
    rule === 'distance.from-foot' ||
    rule === 'distance.zero' ||
    rule === 'distance.lines-common-perpendicular' ||
    rule === 'distance.lines-parallel' ||
    rule === 'distance.lines-coplanar'
  )
    return 1;
  return 2;
}

/** The title of the step that puts a point on the board, named by the claim that announces it. */
export function schoolConstructionTitle(claim: Claim, point: string, goalNames: GoalNames): string {
  const names = goalNames.points;
  const line = (l: LineRef): string => names(l);
  const detail = (phrase: string) => tr('Построить точку {{0}} — {{1}}', [names([point]), phrase]);
  switch (claim.kind) {
    case 'division':
      if (radEq(claim.t, radFromRat(rat(1, 2))))
        return tr('Построить точку {{0}} — середину отрезка {{1}}', [names([claim.point]), names([claim.a, claim.b])]);
      return divisionOnSegment(claim)
        ? tr('Построить точку {{0}} на отрезке {{1}}', [names([claim.point]), names([claim.a, claim.b])])
        : tr('Построить точку {{0}} на прямой {{1}}', [names([claim.point]), names([claim.a, claim.b])]);
    case 'on-line':
      return tr('Построить точку {{0}} на прямой {{1}}', [names([claim.point]), line(claim.line)]);
    case 'in-plane': {
      const plane = goalNames.plane(claim.plane);
      return plane
        ? tr('Построить точку {{0}} в плоскости {{1}}', [names([claim.point]), plane])
        : tr('Построить точку {{0}}', [names([claim.point])]);
    }
    case 'line-position':
      return claim.value === 'intersecting'
        ? tr('Построить точку {{0}} — пересечение прямых {{1}} и {{2}}', [names([claim.point]), line(claim.first), line(claim.second)])
        : tr('Построить точку {{0}}', [names([point])]);
    case 'polygon-centre':
      return detail(tr('центр многоугольника {{0}}', [names(claim.cycle)]));
    case 'parallelogram-centre':
      return detail(tr('центр параллелограмма {{0}}', [names(claim.cycle)]));
    case 'centre':
      return detail(tr('центр квадрата {{0}}', [names(claim.square)]));
    case 'triangle-centroid':
      return detail(tr('точку пересечения медиан треугольника {{0}}', [names(claim.triangle)]));
    case 'foot-line':
      return tr('Построить основание {{0}} перпендикуляра из точки {{1}} на прямую {{2}}', [
        names([claim.foot]),
        names([claim.point]),
        line(claim.line),
      ]);
    case 'foot-plane': {
      const plane = goalNames.plane(claim.plane);
      return plane
        ? tr('Построить основание {{0}} перпендикуляра из точки {{1}} на плоскость {{2}}', [
            names([claim.foot]),
            names([claim.point]),
            plane,
          ])
        : tr('Построить основание {{0}} перпендикуляра из точки {{1}} на плоскость', [names([claim.foot]), names([claim.point])]);
    }
    default: {
      const phrase = schoolGoalTitle(claim, goalNames);
      return phrase ? detail(phrase) : tr('Построить точку {{0}}', [names([point])]);
    }
  }
}

/**
 * What an introduced point is, as a noun phrase («середина отрезка AB»); undefined for a point that is only marked.
 * A point built from lines is named by its whole definition: one of the lines it lies on is not its meaning.
 */
function introducedPhrase(claim: Claim, point: string, goalNames: GoalNames, definition?: PointDefinition): string | undefined {
  const names = goalNames.points;
  const line = (l: LineRef): string => names(l);
  if (definition?.kind === 'line-intersection')
    return tr('точка пересечения прямых {{0}} и {{1}}', [line(definition.first), line(definition.second)]);
  if (definition?.kind === 'parallel-intersection')
    return tr('точка прямой {{0}}, для которой {{1}} ∥ {{2}}', [
      line(definition.carrier),
      names([definition.through, point]),
      line(definition.direction),
    ]);
  switch (claim.kind) {
    case 'division':
      return radEq(claim.t, radFromRat(rat(1, 2))) ? tr('середина отрезка {{0}}', [names([claim.a, claim.b])]) : undefined;
    case 'line-position':
      return claim.value === 'intersecting'
        ? tr('точка пересечения прямых {{0}} и {{1}}', [line(claim.first), line(claim.second)])
        : undefined;
    case 'polygon-centre':
      return tr('центр многоугольника {{0}}', [names(claim.cycle)]);
    case 'parallelogram-centre':
      return tr('центр параллелограмма {{0}}', [names(claim.cycle)]);
    case 'centre':
      return tr('центр квадрата {{0}}', [names(claim.square)]);
    case 'triangle-centroid':
      return tr('точка пересечения медиан треугольника {{0}}', [names(claim.triangle)]);
    case 'foot-line':
      return tr('основание перпендикуляра, опущенного из точки {{0}} на прямую {{1}}', [names([claim.point]), line(claim.line)]);
    case 'foot-plane': {
      const plane = goalNames.plane(claim.plane);
      return plane
        ? tr('основание перпендикуляра, опущенного из точки {{0}} на плоскость {{1}}', [names([claim.point]), plane])
        : tr('основание перпендикуляра, опущенного из точки {{0}} на плоскость', [names([claim.point])]);
    }
    default:
      return undefined;
  }
}

/** The sentence that introduces an auxiliary point in the note of the step that defines it, as a teacher says it. */
export function schoolIntroduction(
  claim: Claim,
  point: string,
  goalNames: GoalNames,
  definition?: PointDefinition,
  /** The triangle whose median the divided segment is, only where the figure proves it. */
  median?: readonly [string, string, string],
): string {
  const names = goalNames.points;
  const p = names([point]);
  if (definition?.kind === 'translation')
    return tr('Отложим от точки {{0}} вектор {{1}}, равный вектору {{2}}.', [
      names([definition.origin]),
      names([definition.origin, point]),
      names([definition.from, definition.to]),
    ]);
  const phrase = introducedPhrase(claim, point, goalNames, definition);
  if (phrase) return tr('Пусть {{0}} — {{1}}.', [p, phrase]);
  switch (claim.kind) {
    case 'division': {
      // A point that is neither the midpoint nor an endpoint is placed by its share of the segment, and the share is stated:
      // as the ratio of the two parts where the point lies between the ends, as a vector equation anywhere else.
      const share = divisionShare(claim, names);
      if (median)
        return tr('Отметим точку {{0}} на медиане {{1}} треугольника {{2}} так, что {{3}}.', [
          p,
          names([claim.a, claim.b]),
          names(median),
          share,
        ]);
      return divisionOnSegment(claim)
        ? tr('Отметим точку {{0}} на отрезке {{1}} так, что {{2}}.', [p, names([claim.a, claim.b]), share])
        : tr('Отметим точку {{0}} на прямой {{1}} так, что {{2}}.', [p, names([claim.a, claim.b]), share]);
    }
    case 'on-line':
      return tr('Отметим точку {{0}} на прямой {{1}}.', [p, names(claim.line)]);
    case 'in-plane': {
      const plane = goalNames.plane(claim.plane);
      return plane ? tr('Отметим точку {{0}} в плоскости {{1}}.', [p, plane]) : tr('Отметим точку {{0}}.', [p]);
    }
    default:
      return tr('Отметим точку {{0}}.', [p]);
  }
}

/**
 * The clause that defines a point where a title already names it: «B₁M, где M — середина отрезка CC₁». A title is read before
 * the note that introduces the point, so a title that uses a new point carries its definition.
 */
export function schoolIntroducedClause(
  claim: Claim,
  point: string,
  goalNames: GoalNames,
  definition?: PointDefinition,
): string | undefined {
  const names = goalNames.points;
  if (definition?.kind === 'parallel-intersection')
    return tr('{{0}} на прямой {{1}}, {{2}} ∥ {{3}}', [
      names([point]),
      names(definition.carrier),
      names([definition.through, point]),
      names(definition.direction),
    ]);
  if (definition?.kind === 'translation') return `→${names([definition.origin, point])} = →${names([definition.from, definition.to])}`;
  const phrase = introducedPhrase(claim, point, goalNames, definition);
  if (phrase) return tr('{{0}} — {{1}}', [names([point]), phrase]);
  return schoolIntroducedTitle(claim, goalNames);
}

/** The title of a step that only puts a point on the board: its place, not a restated incidence. */
export function schoolIntroducedTitle(
  claim: Claim,
  goalNames: GoalNames,
  introduced?: { readonly point: string; readonly definition: PointDefinition },
): string | undefined {
  const names = goalNames.points;
  if (introduced?.definition.kind === 'line-intersection')
    return tr('точка {{0}} пересечения прямых {{1}} и {{2}}', [
      names([introduced.point]),
      names(introduced.definition.first),
      names(introduced.definition.second),
    ]);
  if (introduced?.definition.kind === 'parallel-intersection')
    return tr('точка {{0}} на прямой {{1}}, {{2}} ∥ {{3}}', [
      names([introduced.point]),
      names(introduced.definition.carrier),
      names([introduced.definition.through, introduced.point]),
      names(introduced.definition.direction),
    ]);
  if (introduced?.definition.kind === 'translation')
    return tr('векторы {{0}} и {{1}} равны', [
      names([introduced.definition.origin, introduced.point]),
      names([introduced.definition.from, introduced.definition.to]),
    ]);
  switch (claim.kind) {
    case 'on-line':
      return tr('точка {{0}} на прямой {{1}}', [names([claim.point]), names(claim.line)]);
    case 'in-plane': {
      const plane = goalNames.plane(claim.plane);
      return plane ? tr('точка {{0}} в плоскости {{1}}', [names([claim.point]), plane]) : undefined;
    }
    case 'division':
      return radEq(claim.t, radFromRat(rat(1, 2)))
        ? undefined
        : divisionOnSegment(claim)
          ? tr('точка {{0}} на отрезке {{1}}', [names([claim.point]), names([claim.a, claim.b])])
          : tr('точка {{0}} на прямой {{1}}', [names([claim.point]), names([claim.a, claim.b])]);
    default:
      return undefined;
  }
}
