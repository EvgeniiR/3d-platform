/** Mathematical text and drawing hints of generic school-proof claims: display only, never saved and never proof authority. */
import type { AppLocale } from '../../i18n/locale';
import { tr } from '../../i18n/messages';
import { dimensionalEquationTex, PLAIN_SCALE, type MeasureScale } from '../../math/dimension';
import { radToTex, rootValue } from '../../math/format';
import { radIsZero, radSign } from '../../math/rad';
import type { PlaneDef } from '../../model/planeRef';
import { valueFreeClaim } from '../claim/valueFree';
import type { AngleTarget, Claim, LineRef, PlaneRecord, RuleId, SectionKindValue, SectionShapeProperty } from '../claim/types';
import type { ExplorationPresentation } from './types';
import { schoolConstructionTitle, schoolGoalTitle, schoolTheoremLabel } from './schoolProofNames';
import type { SchoolProofAction, SchoolProofGoal } from './schoolProofLanguage';

/** How a point or a plane of the proof is named for the reader. */
export interface SchoolProofNaming {
  /** The display name of a point id; unknown points are returned as they are. */
  point(id: string): string;
  /** The points of a plane in reading order, when the plane is given by three points. */
  plane(id: string): readonly string[] | undefined;
  /**
   * A plane given by parallelism, which has no triple: its name as the statement writes it, «(K, L ∥ SC)», and the
   * points that name mentions.
   */
  defined?(id: string): { readonly text: string; readonly points: readonly string[] } | undefined;
  /** Whether a point is on the board of the path; absent, every point is. A point still to be built is never named or drawn. */
  built?(id: string): boolean;
}

/** The display name of a plane, «(ABC)» or «(K, L ∥ SC)», as the statement writes it; undefined when the plane has no name. */
export function planeName(naming: SchoolProofNaming, id: string): string | undefined {
  const points = naming.plane(id);
  return points ? `(${points.map((point) => naming.point(point)).join('')})` : naming.defined?.(id)?.text;
}

/** The point ids a plane's name mentions; undefined when the plane has no name. */
export function planePoints(naming: SchoolProofNaming, id: string): readonly string[] | undefined {
  return naming.plane(id) ?? naming.defined?.(id)?.points;
}

const SHAPES: Record<SectionKindValue, string> = {
  parallelogram: 'параллелограмм',
  rectangle: 'прямоугольник',
  rhombus: 'ромб',
  'equilateral-triangle': 'равносторонний треугольник',
  'isosceles-triangle': 'равнобедренный треугольник',
  trapezoid: 'трапеция',
  'right-trapezoid': 'прямоугольная трапеция',
  'isosceles-trapezoid': 'равнобедренная трапеция',
  square: 'квадрат',
  'isosceles-right-triangle': 'равнобедренный прямоугольный треугольник',
  'regular-polygon': 'правильный многоугольник',
  polygon: 'многоугольник',
};
const shapeWord = (kind: SectionKindValue | SectionShapeProperty, locale: AppLocale) => tr(SHAPES[kind], [], locale);

/** Point ids a claim names, in claim order; planes contribute their defining points. */
export function claimPoints(claim: Claim, naming: SchoolProofNaming): string[] {
  const ids: string[] = [];
  const visit = (value: unknown, key?: string): void => {
    if (typeof value === 'string') {
      if (key === 'plane' || key === 'first' || key === 'second') {
        const plane = planePoints(naming, value);
        if (plane) ids.push(...plane);
        else if (!value.startsWith('plane:')) ids.push(value);
      } else if (!value.startsWith('plane:') && key !== 'kind' && key !== 'value' && key !== 'property') ids.push(value);
    } else if (Array.isArray(value)) value.forEach((item) => visit(item, key));
    else if (value && typeof value === 'object')
      for (const [name, child] of Object.entries(value))
        if (name !== 'value' && name !== 'scale' && name !== 't' && name !== 'terms') visit(child, name);
  };
  visit(claim);
  return [...new Set(ids)];
}

/** The drawing hints of a claim: its points, segments, planes and polygons, by id; nothing that names a point not yet built. */
export function claimDrawing(
  claim: Claim,
  role: 'premise' | 'result',
  naming: SchoolProofNaming,
): Pick<ExplorationPresentation, 'points' | 'segments' | 'planes' | 'polygons'> {
  const segments: (readonly [string, string])[] = [],
    planes: (readonly [string, string, string])[] = [],
    polygons: { readonly cycle: readonly string[]; readonly role: 'premise' | 'result' }[] = [],
    points: string[] = [];
  const line = (value: readonly string[]) => segments.push([value[0], value[1]]);
  const cycle = (value: readonly string[]) => polygons.push({ cycle: value, role });
  const plane = (id: string) => {
    const triple = naming.plane(id);
    if (triple?.length === 3) planes.push([triple[0], triple[1], triple[2]]);
  };
  const edges = (value: readonly string[]) => {
    for (let i = 0; i < value.length; i++) for (let j = i + 1; j < value.length; j++) segments.push([value[i], value[j]]);
  };
  switch (claim.kind) {
    case 'length-sq':
      line(claim.segment);
      break;
    case 'length-ratio-sq':
      line(claim.numerator);
      line(claim.denominator);
      break;
    case 'distance-sq':
      points.push(claim.point);
      plane(claim.plane);
      break;
    case 'distance-to-line-sq':
      points.push(claim.point);
      line(claim.line);
      break;
    case 'distance-between-lines-sq':
    case 'parallel-directions':
    case 'orthogonal-directions':
    case 'equal-length':
    case 'length-less':
    case 'unequal-length':
    case 'not-orthogonal-directions':
    case 'not-parallel-directions':
    case 'equal-directed-segments':
    case 'directed-scale':
      line(claim.first);
      line(claim.second);
      break;
    case 'line-position':
      line(claim.first);
      line(claim.second);
      if (claim.value === 'intersecting') points.push(claim.point);
      break;
    case 'on-line':
      points.push(claim.point);
      line(claim.line);
      break;
    case 'foot-line':
      points.push(claim.point, claim.foot);
      line(claim.line);
      line([claim.point, claim.foot]);
      break;
    case 'foot-plane':
      points.push(claim.point, claim.foot);
      line([claim.point, claim.foot]);
      plane(claim.plane);
      break;
    case 'line-in-plane':
    case 'line-perp-plane':
    case 'line-plane-parallel':
    case 'direction-in-plane':
      line(claim.line);
      plane(claim.plane);
      break;
    case 'in-plane':
    case 'not-in-plane':
      points.push(claim.point);
      plane(claim.plane);
      break;
    case 'equal-plane-distances':
      points.push(claim.first, claim.second);
      plane(claim.plane);
      break;
    case 'planes-parallel':
    case 'planes-perpendicular':
    case 'parallel-plane-directions':
      plane(claim.first);
      plane(claim.second);
      break;
    case 'division':
      points.push(claim.point, claim.a, claim.b);
      line([claim.a, claim.b]);
      break;
    case 'triangle-area-sq':
    case 'noncollinear':
      cycle(claim.triangle);
      break;
    case 'triangle-centroid':
      points.push(claim.point);
      cycle(claim.triangle);
      break;
    case 'parallel-triangles':
      cycle(claim.first);
      cycle(claim.second);
      break;
    case 'section-area-sq':
    case 'section-kind':
    case 'section-boundary':
      cycle(claim.cycle);
      plane(claim.plane);
      break;
    case 'polygon-area-sq':
    case 'convex-polygon':
    case 'shape':
    case 'regular-polygon':
    case 'square':
      cycle(claim.cycle);
      break;
    case 'polygon-centre':
    case 'parallelogram-centre':
      points.push(claim.point);
      cycle(claim.cycle);
      break;
    case 'centre':
      points.push(claim.point);
      cycle(claim.square);
      break;
    case 'polygon-partition':
      cycle(claim.cycle);
      for (const part of claim.parts) cycle(part);
      break;
    case 'tetra-volume-sq':
    case 'regular-tetrahedron':
      points.push(...(claim.kind === 'tetra-volume-sq' ? claim.tetra : claim.vertices));
      edges(claim.kind === 'tetra-volume-sq' ? claim.tetra : claim.vertices);
      break;
    case 'solid-volume-sq':
    case 'polyhedron-volume-sq':
    case 'polyhedron-kind':
    case 'solid-surface-area':
      points.push(...claim.vertices);
      break;
    case 'volume-ratio':
      points.push(...claim.numerator, ...claim.denominator);
      break;
    case 'prism-body':
      cycle(claim.base);
      cycle(claim.top);
      break;
    case 'pyramid-body':
      points.push(claim.apex);
      cycle(claim.base);
      break;
    case 'bipyramid-poles':
    case 'bipyramid-partition':
      points.push(claim.centre);
      line(claim.poles);
      cycle(claim.equator);
      break;
    case 'square-bipyramid-boundary':
      line(claim.poles);
      cycle(claim.equator);
      break;
    case 'segments-concurrent':
      for (const segment of claim.segments) line(segment);
      points.push(claim.point);
      break;
    case 'pyramid-partition':
      points.push(claim.apex);
      cycle(claim.base);
      cycle(claim.cut);
      break;
    case 'tetrahedron-partition':
      points.push(...claim.tetra);
      cycle(claim.cut);
      break;
    case 'angle':
      switch (claim.target.kind) {
        case 'rays':
          points.push(claim.target.at, claim.target.first, claim.target.second);
          line([claim.target.at, claim.target.first]);
          line([claim.target.at, claim.target.second]);
          break;
        case 'lines':
          line(claim.target.first);
          line(claim.target.second);
          break;
        case 'line-plane':
          line(claim.target.line);
          plane(claim.target.plane);
          break;
        case 'planes':
          plane(claim.target.first);
          plane(claim.target.second);
          break;
        case 'dihedral':
          line(claim.target.edge);
          points.push(claim.target.first, claim.target.second);
          break;
        default:
          claim.target satisfies never;
      }
      break;
    default:
      claim satisfies never;
  }
  const on = (ids: readonly string[]) => ids.every((id) => naming.built?.(id) !== false);
  const shown = {
    points: points.filter((id) => on([id])),
    segments: segments.filter(on),
    planes: planes.filter(on),
    polygons: polygons.filter((item) => on(item.cycle)),
  };
  return {
    ...(shown.points.length ? { points: [...new Set(shown.points)] } : {}),
    ...(shown.segments.length ? { segments: shown.segments } : {}),
    ...(shown.planes.length ? { planes: shown.planes } : {}),
    ...(shown.polygons.length ? { polygons: shown.polygons } : {}),
  };
}

const POWERS: Partial<Record<Claim['kind'], 1 | 2 | 3>> = {
  'length-sq': 1,
  'distance-sq': 1,
  'distance-to-line-sq': 1,
  'distance-between-lines-sq': 1,
  'triangle-area-sq': 2,
  'polygon-area-sq': 2,
  'section-area-sq': 2,
  'tetra-volume-sq': 3,
  'solid-volume-sq': 3,
  'polyhedron-volume-sq': 3,
};

/** Generic TeX of a fact with its value; empty when the claim has no school reading. */
export function schoolFactText(
  claim: Claim,
  naming: SchoolProofNaming,
  scale: MeasureScale = PLAIN_SCALE,
  locale: AppLocale = 'ru',
): string {
  const n = (id: string) => naming.point(id);
  const line = (ids: readonly string[]) => ids.map(n).join('');
  const names = (ids: readonly string[]) => ids.map(n).join('');
  const plane = (id: string) => planeName(naming, id);
  const word = (source: string) => `\\text{${tr(source, [], locale)}}`;
  const measured = (left: string, value: string) => dimensionalEquationTex(`${left}=${value}`, POWERS[claim.kind] ?? 0, scale);
  const root = (value: Parameters<typeof rootValue>[0]) => rootValue(value).tex;
  const relation = (left: string | undefined, symbol: string, right: string | undefined) =>
    left !== undefined && right !== undefined ? `${left}${symbol}${right}` : '';
  switch (claim.kind) {
    case 'length-sq':
      return measured(line(claim.segment), root(claim.value));
    case 'length-ratio-sq':
      return `\\frac{${line(claim.numerator)}}{${line(claim.denominator)}}=${root(claim.value)}`;
    case 'distance-sq': {
      const target = plane(claim.plane);
      return target ? measured(`\\rho(${n(claim.point)},${target})`, root(claim.value)) : '';
    }
    case 'distance-to-line-sq':
      return measured(`\\rho(${n(claim.point)},${line(claim.line)})`, root(claim.value));
    case 'distance-between-lines-sq':
      return measured(`\\rho(${line(claim.first)},${line(claim.second)})`, root(claim.value));
    case 'triangle-area-sq':
      return measured(`S_{${names(claim.triangle)}}`, root(claim.value));
    case 'polygon-area-sq':
      return measured(`S_{${names(claim.cycle)}}`, root(claim.value));
    case 'section-area-sq':
      return measured(`S_{${names(claim.cycle)}}`, root(claim.value));
    case 'tetra-volume-sq':
      return measured(`V_{${names(claim.tetra)}}`, root(claim.value));
    case 'solid-volume-sq':
    case 'polyhedron-volume-sq':
      return measured(`V_{${names(claim.vertices)}}`, root(claim.value));
    case 'volume-ratio':
      return `V_{${names(claim.numerator)}}:V_{${names(claim.denominator)}}=${radToTex(claim.value)}`;
    case 'solid-surface-area':
      return `S_{${names(claim.vertices)}}`;
    case 'angle': {
      const target = angleTarget(claim.target, n, line, plane);
      if (!target) return '';
      const { cosSquared, cosSign } = claim.value;
      if (radIsZero(cosSquared)) return `${target}=90^\\circ`;
      const cos = `${cosSign < 0 ? '-' : ''}${root(cosSquared)}`;
      return `\\cos${target}=${cos}`;
    }
    case 'section-kind':
      return `${names(claim.cycle)}:\\ \\text{${shapeWord(claim.value, locale)}}`;
    case 'shape':
      return `${names(claim.cycle)}:\\ \\text{${shapeWord(claim.property, locale)}}`;
    case 'polyhedron-kind':
      return `${names(claim.vertices)}:\\ ${word(claim.value === 'regular-octahedron' ? 'правильный октаэдр' : 'правильный тетраэдр')}`;
    case 'regular-tetrahedron':
      return `${names(claim.vertices)}:\\ ${word('правильный тетраэдр')}`;
    case 'line-position': {
      const pair = [line(claim.first), line(claim.second)];
      if (claim.value === 'parallel') return `${pair[0]}\\parallel ${pair[1]}`;
      if (claim.value === 'coincident') return `${pair[0]}=${pair[1]}`;
      if (claim.value === 'intersecting') return `${pair[0]}\\cap ${pair[1]}=${n(claim.point)}`;
      return `${pair[0]},\\ ${pair[1]}:\\ ${word('скрещиваются')}`;
    }
    case 'parallel-directions':
    case 'parallel-plane-directions':
      return claim.kind === 'parallel-directions'
        ? `${line(claim.first)}\\parallel ${line(claim.second)}`
        : relation(plane(claim.first), '\\parallel ', plane(claim.second));
    case 'orthogonal-directions':
      return `${line(claim.first)}\\perp ${line(claim.second)}`;
    case 'not-orthogonal-directions':
      return `${line(claim.first)}\\not\\perp ${line(claim.second)}`;
    case 'not-parallel-directions':
      return `${line(claim.first)}\\nparallel ${line(claim.second)}`;
    case 'equal-length':
      return `${line(claim.first)}=${line(claim.second)}`;
    case 'length-less':
      return `${line(claim.first)}<${line(claim.second)}`;
    case 'unequal-length':
      return `${line(claim.first)}\\ne ${line(claim.second)}`;
    case 'equal-directed-segments':
      return `\\overrightarrow{${line(claim.first)}}=\\overrightarrow{${line(claim.second)}}`;
    case 'directed-scale':
      return `\\overrightarrow{${line(claim.first)}}=${radSign(claim.scale) < 0 ? '-' : ''}${radToTex(claim.scale).replace(/^-/, '')}\\,\\overrightarrow{${line(claim.second)}}`;
    case 'parallel-triangles':
      return `\\triangle ${names(claim.first)}\\sim\\triangle ${names(claim.second)},\\ k=${radToTex(claim.scale)}`;
    case 'line-perp-plane':
      return relation(line(claim.line), '\\perp ', plane(claim.plane));
    case 'line-plane-parallel':
      return relation(line(claim.line), '\\parallel ', plane(claim.plane));
    case 'planes-parallel':
      return relation(plane(claim.first), '\\parallel ', plane(claim.second));
    case 'planes-perpendicular':
      return relation(plane(claim.first), '\\perp ', plane(claim.second));
    case 'in-plane':
      return relation(n(claim.point), '\\in ', plane(claim.plane));
    case 'not-in-plane':
      return relation(n(claim.point), '\\notin ', plane(claim.plane));
    case 'on-line':
      return `${n(claim.point)}\\in ${line(claim.line)}`;
    case 'line-in-plane':
    case 'direction-in-plane':
      return relation(line(claim.line), '\\subset ', plane(claim.plane));
    case 'foot-plane': {
      const target = plane(claim.plane);
      return target ? `${n(claim.point)}${n(claim.foot)}\\perp ${target},\\ ${n(claim.foot)}\\in ${target}` : '';
    }
    case 'foot-line':
      return `${n(claim.point)}${n(claim.foot)}\\perp ${line(claim.line)},\\ ${n(claim.foot)}\\in ${line(claim.line)}`;
    case 'equal-plane-distances': {
      const target = plane(claim.plane);
      return target ? `\\rho(${n(claim.first)},${target})=\\rho(${n(claim.second)},${target})` : '';
    }
    case 'division':
      return `\\frac{${line([claim.a, claim.point])}}{${line([claim.a, claim.b])}}=${radToTex(claim.t)}`;
    case 'noncollinear':
      return `${names(claim.triangle)}:\\ ${word('не лежат на одной прямой')}`;
    case 'square':
      return `${names(claim.cycle)}:\\ ${word('квадрат')}`;
    case 'convex-polygon':
      return `${names(claim.cycle)}:\\ ${word('выпуклый многоугольник')}`;
    case 'regular-polygon':
      return `${names(claim.cycle)}:\\ ${word('правильный многоугольник')}`;
    case 'triangle-centroid':
      return `${n(claim.point)}:\\ ${word('точка пересечения медиан')}\\ ${names(claim.triangle)}`;
    case 'centre':
      return `${n(claim.point)}:\\ ${word('центр')}\\ ${names(claim.square)}`;
    case 'polygon-centre':
      return `${n(claim.point)}:\\ ${word('центр')}\\ ${names(claim.cycle)}`;
    case 'parallelogram-centre':
      return `${n(claim.point)}:\\ ${word('центр')}\\ ${names(claim.cycle)}`;
    case 'section-boundary':
      return `${names(claim.cycle)}:\\ ${word('сечение')}`;
    default:
      return '';
  }
}
function angleTarget(
  target: AngleTarget,
  n: (id: string) => string,
  line: (ids: readonly string[]) => string,
  plane: (id: string) => string | undefined,
): string | undefined {
  switch (target.kind) {
    case 'rays':
      return `\\angle ${n(target.first)}${n(target.at)}${n(target.second)}`;
    case 'lines':
      return `\\angle(${line(target.first)},\\,${line(target.second)})`;
    case 'line-plane': {
      const p = plane(target.plane);
      return p ? `\\angle(${line(target.line)},\\,${p})` : undefined;
    }
    case 'planes': {
      const first = plane(target.first),
        second = plane(target.second);
      return first && second ? `\\angle(${first},\\,${second})` : undefined;
    }
    case 'dihedral':
      return `\\angle ${n(target.first)}${line(target.edge)}${n(target.second)}`;
  }
}

/** How the goal and construction titles name points and planes under `naming`. */
const goalNamesOf = (naming: SchoolProofNaming) => ({
  points: (ids: readonly string[]) => ids.map((id) => naming.point(id)).join(''),
  plane: (id: string) => planeName(naming, id),
  board: (ids: readonly string[]) => ids.every((id) => naming.built?.(id) !== false),
});

/** A value-free phrase for a goal: the school name when one is known, else a generic one naming the points. */
export function schoolGoalPresentation(goal: SchoolProofGoal, naming: SchoolProofNaming, locale: AppLocale): ExplorationPresentation {
  const claim = goal.claim,
    names = (ids: readonly string[]) => ids.map((id) => naming.point(id)).join('');
  const calculate = valueFreeClaim(claim) !== claim;
  const title =
    schoolGoalTitle(claim, goalNamesOf(naming)) ??
    (calculate
      ? tr('Найти величину, заданную точками {{0}}', [names(claimPoints(claim, naming))], locale)
      : tr('Установить свойство точек {{0}}', [names(claimPoints(claim, naming))], locale));
  return { title, operation: calculate ? 'calculate' : 'establish', ...claimDrawing(claim, 'result', naming) };
}

/** What names one choice and what it draws. */
export interface SchoolChoiceInfo {
  readonly action: SchoolProofAction;
  /** The title of the printed step, the name of last resort. */
  readonly stepTitle: string;
  readonly premises: readonly Claim[];
  /** The theorems that name the choice, principal first. */
  readonly theorems: readonly RuleId[];
  /** The point this choice builds when its goal announces one. */
  readonly builds?: string;
  /** The exact checked announcement, before value-free goal projection. */
  readonly construction?: Claim;
  /** Normal carrier consumed by the same projection-and-distance argument. */
  readonly normalProjection?: LineRef;
}

/**
 * A choice: «Построить точку P …» when the goal announces a point, else the school theorems that conclude the goal,
 * or the title of the printed step that applies them.
 */
export function schoolActionPresentation(info: SchoolChoiceInfo, naming: SchoolProofNaming, locale: AppLocale): ExplorationPresentation {
  const { action } = info;
  const target = schoolGoalPresentation(action.target, naming, locale);
  const premise = info.premises.map((claim) => claimDrawing(claim, 'premise', naming));
  const polygons = [...(target.polygons ?? []), ...premise.flatMap((entry) => entry.polygons ?? [])],
    segments = [...(target.segments ?? []), ...premise.flatMap((entry) => entry.segments ?? [])],
    planes = [...(target.planes ?? []), ...premise.flatMap((entry) => entry.planes ?? [])],
    points = [...(target.points ?? []), ...premise.flatMap((entry) => entry.points ?? [])];
  const labels = [...new Set(info.theorems.map((rule) => schoolTheoremLabel(rule)).filter((label): label is string => !!label))];
  const normalTitle =
    info.normalProjection && info.normalProjection.every((point) => !naming.built || naming.built(point))
      ? tr('через прямую {{0}}, перпендикулярную плоскости', [info.normalProjection.map((point) => naming.point(point)).join('')], locale)
      : undefined;
  const title = info.builds
    ? schoolConstructionTitle(info.construction ?? action.target.claim, info.builds, goalNamesOf(naming))
    : normalTitle
      ? normalTitle
      : labels.length > 1
        ? tr('{{0}} и {{1}}', [labels[0], labels[1]], locale)
        : (labels[0] ?? info.stepTitle);
  return {
    title,
    ...(info.builds ? { titleForm: 'action' as const } : {}),
    ...(target.operation ? { operation: info.builds ? ('construct' as const) : target.operation } : {}),
    ...(points.length ? { points: [...new Set(points)] } : {}),
    ...(segments.length ? { segments } : {}),
    ...(planes.length ? { planes } : {}),
    ...(polygons.length ? { polygons } : {}),
  };
}

/** The plane given by parallelism as the statement reads it. */
export function planeDefOf(definition: Extract<PlaneRecord, { readonly definition: unknown }>['definition']): PlaneDef {
  switch (definition.form) {
    case 'parallel-line':
      return { form: 'parallel-line', points: definition.points, line: definition.line };
    case 'parallel-lines':
      return { form: 'parallel-lines', point: definition.point, lines: definition.lines };
    case 'parallel-plane':
      return { form: 'parallel-plane', point: definition.point, plane: definition.reference };
  }
}

/** The point ids a plane given by parallelism mentions. */
export function planeDefinitionPoints(def: PlaneDef): readonly string[] {
  switch (def.form) {
    case 'points':
      return def.points;
    case 'parallel-line':
      return [...def.points, ...def.line];
    case 'parallel-lines':
      return [def.point, ...def.lines[0], ...def.lines[1]];
    case 'parallel-plane':
      return [def.point, ...def.plane];
  }
}
