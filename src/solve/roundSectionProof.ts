import { tr } from '../i18n/messages';
/**
 * School arguments for round-body sections whose plane is known from the construction:
 * through the axis, parallel to the bases (the points of one height share), through the centre
 * of a sphere, or parallel to its equator (the points of one latitude). Each argument replaces
 * a coordinate system, the points' coordinates and the plane equation; a plane the construction
 * does not certify keeps the coordinate derivation of `roundSectionDerivation.ts`.
 */
import type { BodyGeometry } from '../model/bodies';
import { coneSectionLevel, cylinderSectionLevel, sphereSectionLatitude } from '../model/roundSectionPremises';
import type { SectionCircle, SectionPolygon } from '../model/solidSection';
import type { Scene } from '../model/types';
import { radAbs, radAsRat, radEq, radFromInt, radIsZero, radMul, radSub, type Rad } from '../math/rad';
import { displayName, escapeName, lengthAnswer, radToTex, rootValue } from '../math/format';
import { cosDeg } from '../math/parse';
import { vDot, vEq, vLenSq, vSub, type V3 } from '../math/vec3';
import { productSubstitutionTex } from './helpers';
import type { Cue, Pt, SolutionStep } from './types';
import { coneRadiusWitnessCues, sphereRadiusWitnessCues, type CircleRadiusWitness } from './roundSectionWitnesses';

/** A label must remain distinct from existing point names in both renderers. */
export function sectionCenterName(points: readonly Pt[], scene?: Scene): string {
  const occupied = new Set([...points, ...(scene?.points ?? [])].map((point) => displayName(point.name)));
  let name = 'O',
    index = 0;
  while (occupied.has(displayName(name))) name = `O${++index}`;
  return name;
}

/** What the circle of a section needs from the solver once the premises are written. */
interface CircleContext {
  center: V3;
  radiusSq: Rad;
  /** The label of the section's centre, distinct from every point of the scene. */
  centerName: string;
  planeCue: Cue;
  witness: CircleRadiusWitness | null;
}

export interface RoundSectionRoute {
  shape: 'circle' | 'polygon';
  /** Steps that replace the coordinate system, the points' coordinates and the plane equation. */
  premises: SolutionStep[];
  /** The body's height is used by the argument (an axial section); otherwise it is not asked for. */
  needsHeight: boolean;
  /** Steps that find the radius of a circular section; empty when `premises` already end with it. */
  circle: (context: CircleContext) => SolutionStep[];
  /** The level proof already uses α for a base plane. */
  circleAreaSymbol?: string;
  /** Non-equatorial latitude sections establish the square directly. */
  circleRadiusSquared?: boolean;
}

type Body = { id: string; geometry: BodyGeometry };
type Named = Pick<Pt, 'name'>;

const pointCuesOf = (selected: readonly Pt[]): Cue[] =>
  selected.map((point) => ({ kind: 'point', at: point.position, label: displayName(point.name), color: 'aux' }));

/** The plane passes through the axis: the section is a rectangle or an isosceles triangle. */
function axialRoute(
  geometry: Exclude<BodyGeometry, { kind: 'sphere' }>,
  names: [Named, Named],
  selected: readonly Pt[],
  polygon: V3[],
  planeCue: Cue,
): RoundSectionRoute {
  const [first, second] = names.map((point) => escapeName(point.name));
  const [shownFirst, shownSecond] = names.map((point) => displayName(point.name));
  return {
    shape: 'polygon',
    needsHeight: true,
    circle: () => [],
    premises: [
      {
        id: 'body-section-axis',
        title: tr('Плоскость проходит через ось'),
        lines: [`${first},${second}\\in\\alpha\\ \\Rightarrow\\ ${first}${second}\\subset\\alpha`],
        note:
          geometry.kind === 'cone'
            ? tr(
                'Плоскость сечения α содержит точки {{0}} и {{1}}, а значит, и всю ось {{0}}{{1}} конуса. Сечение осевое: основание его треугольника — диаметр основания конуса.',
                [shownFirst, shownSecond],
              )
            : tr(
                'Плоскость содержит ось {{0}}{{1}} и пересекает каждое основание по диаметру через его центр. Концы диаметров соединяют две образующие, параллельные оси. Они перпендикулярны диаметрам, поэтому сечение — прямоугольник.',
                [shownFirst, shownSecond],
              ),
        cues: [planeCue, ...pointCuesOf(selected), { kind: 'polygon', points: polygon, color: 'result', filled: true }],
      },
    ],
  };
}

/** Three side points of one height share: the plane is parallel to the base (or is the base). */
function levelRoute(
  geometry: Exclude<BodyGeometry, { kind: 'sphere' }>,
  share: Rad,
  selected: readonly Pt[],
  apex: Named | null,
  base: Named,
  top: Named | null,
): RoundSectionRoute {
  const cone = geometry.kind === 'cone';
  const atBase = radIsZero(share),
    atTop = !cone && radEq(share, radFromInt(1));
  const names = selected.map((point) => escapeName(point.name));
  const plane = `(${names.join('')})`;
  const level = atBase ? '0' : atTop ? 'h' : `${radToTex(share)}h`;
  const pointCues = pointCuesOf(selected);
  const coneScale = cone && !atBase ? radSub(radFromInt(1), share) : null;
  const midpoint = radEq(share, radSub(radFromInt(1), share));
  const far = geometry.kind === 'cone' ? geometry.apex : geometry.top;
  const normal = vSub(far, geometry.base);
  const sectionLabel = `(${selected.map((point) => displayName(point.name)).join('')})`;
  const planeCues: Cue[] = [
    ...(atBase || atTop ? [] : [{ kind: 'plane' as const, plane: { point: geometry.base, normal }, color: 'b' as const, label: 'α' }]),
    {
      kind: 'plane',
      plane: { point: selected[0].position, normal },
      color: 'a',
      label: atBase ? `${sectionLabel} = α` : atTop ? `${sectionLabel} = β` : sectionLabel,
    },
    ...pointCues,
  ];
  const premises: SolutionStep[] = [
    {
      id: 'body-section-level',
      title: coneScale ? tr('Коэффициент гомотетии') : tr('Одинаковая высота над основанием'),
      lines: [
        coneScale
          ? midpoint
            ? `k=${radToTex(coneScale)}`
            : `k=1-${radToTex(share)}=${radToTex(coneScale)}`
          : `${names.map((name) => `h_{${name}}`).join('=')}=${level}`,
      ],
      note: coneScale
        ? midpoint
          ? tr(
              'Точки — середины образующих. Поэтому гомотетия с центром в вершине {{0}} и коэффициентом k переводит концы этих образующих на окружности основания в данные точки.',
              [displayName(apex!.name)],
            )
          : tr(
              'На каждой образующей доля от основания одна и та же. Доля k от вершины {{0}} дополняет её до единицы. Гомотетия с центром {{0}} и коэффициентом k переводит концы образующих на окружности основания в данные точки.',
              [displayName(apex!.name)],
            )
        : cone
          ? tr(
              'Здесь h — высота конуса, а h с именем точки — её расстояние до плоскости основания. Точки делят образующие, идущие от основания к вершине, в одном и том же отношении, поэтому находятся на одной высоте над основанием.',
            )
          : midpoint
            ? tr(
                'Образующие цилиндра перпендикулярны основаниям и имеют длину h. Поэтому каждая из трёх середин находится на высоте h/2 над нижним основанием.',
              )
            : tr(
                'Образующие цилиндра перпендикулярны основаниям и имеют длину h. Точки отсекают от них одну и ту же долю длины, считая от нижнего конца, поэтому их высоты над нижним основанием равны.',
              ),
      cues: pointCues,
    },
    {
      id: 'body-section-parallel',
      title:
        atBase || atTop
          ? tr('Плоскость основания')
          : cone
            ? tr('Плоскость, параллельная основанию')
            : tr('Плоскость, параллельная основаниям'),
      lines: [atBase ? `${plane}=\\alpha` : atTop ? `${plane}=\\beta` : `${plane}\\parallel\\alpha`],
      note: cone
        ? atBase
          ? tr(
              'Обозначим плоскость основания через α. Все три точки лежат в основании конуса. Три различные точки окружности не лежат на одной прямой, поэтому задают плоскость основания.',
            )
          : tr(
              'Гомотетия переводит плоскость основания α в параллельную плоскость, а окружность основания — в окружность в этой плоскости. На ней лежат три различные точки. Они неколлинеарны, поэтому их плоскость и есть плоскость сечения.',
            )
        : atBase || atTop
          ? tr(
              'Обозначим плоскости нижнего и верхнего оснований через α и β. Все три точки лежат в {{0}} основании. Три различные точки окружности не лежат на одной прямой, поэтому задают плоскость этого основания.',
              [atBase ? tr('нижнем') : tr('верхнем')],
            )
          : tr(
              'Перенос вдоль оси на найденную высоту переводит плоскость нижнего основания α в параллельную плоскость, а его окружность — в окружность через данные точки. На каждой образующей получается одна точка. Три различные точки окружности не лежат на одной прямой и однозначно задают плоскость сечения.',
            ),
      cues: planeCues,
    },
  ];
  const radius = rootValue(geometry.radiusSq);
  const circle = ({ center, centerName, planeCue, witness }: CircleContext): SolutionStep[] => {
    const centerCue: Cue = { kind: 'point', at: center, label: displayName(centerName), color: 'result' };
    if (!cone) {
      const shown = displayName(atBase ? base.name : atTop ? top!.name : centerName);
      const circleCue: Cue = { kind: 'circle', center, normal, radiusSq: geometry.radiusSq, color: 'result' };
      const first = selected[0];
      return [
        {
          id: 'body-section-circle',
          title: tr('Сечение — круг'),
          ...(atBase || atTop ? {} : { definedPoints: [shown] }),
          lines: [`R=${escapeName(shown)}${escapeName(first.name)}=r=${lengthAnswer(radius)}`],
          note:
            atBase || atTop
              ? tr('Сечение совпадает с основанием, поэтому его центр — {{0}}, а радиус равен радиусу основания.', [shown])
              : midpoint
                ? tr(
                    'Отметим середину {{0}} отрезка {{1}}{{2}}. В плоскости сечения проведём окружность с центром {{0}} через {{3}}. Она ограничивает круг, полученный переносом нижнего основания на половину высоты.',
                    [shown, displayName(base.name), displayName(top!.name), displayName(first.name)],
                  )
                : tr(
                    'Отметим точку {{0}} на оси {{1}}{{2}} на найденной высоте. Перенос нижнего основания на эту высоту даёт круг с центром {{0}}, проходящий через {{3}}.',
                    [shown, displayName(base.name), displayName(top!.name), displayName(first.name)],
                  ),
          cues: [
            planeCue,
            { ...centerCue, label: shown },
            { kind: 'segment', from: geometry.base, to: far, color: 'aux', label: `${displayName(base.name)}${displayName(top!.name)}` },
            { kind: 'segment', from: center, to: first.position, color: 'a', label: 'R' },
            ...pointCuesOf([first]),
            circleCue,
          ],
        },
      ];
    }
    if (atBase)
      return [
        {
          id: 'body-section-circle',
          title: tr('Сечение совпадает с основанием'),
          lines: [`R=r=${lengthAnswer(radius)}`],
          note: tr('Плоскость сечения — плоскость основания, поэтому сечение — основание конуса и его радиус R равен r.'),
          cues: [planeCue],
        },
      ];
    const ratio = coneScale!;
    const shown = displayName(centerName);
    const meridianCues = coneRadiusWitnessCues(geometry, center, centerName, ratio, witness!)!;
    const basePointName = displayName(witness!.basePointName);
    return [
      {
        id: 'body-section-circle',
        title: tr('Радиус сечения из гомотетии'),
        definedPoints: [shown],
        lines: [`R=kr=${productSubstitutionTex([ratio, radius])}=${rootValue(radMul(geometry.radiusSq, radMul(ratio, ratio))).tex}`],
        note: tr(
          'Каждый отрезок от вершины до точки основания пересекает плоскость сечения в образе этой точки. Значит, круг сечения — образ круга основания, а его центр {{0}} — образ центра {{1}}. Радиус основания r умножается на k и даёт радиус сечения R.',
          [shown, displayName(base.name)],
        ),
        cues: [
          ...meridianCues.filter((cue) => cue.kind !== 'point' || cue.label !== basePointName),
          { kind: 'point', at: geometry.base, label: displayName(base.name), color: 'aux' },
          { kind: 'point', at: geometry.apex, label: displayName(apex!.name), color: 'aux' },
        ],
      },
    ];
  };
  return {
    shape: 'circle',
    premises,
    needsHeight: false,
    circle,
    circleAreaSymbol: `S_{${plane}}`,
  };
}

/** The plane passes through the centre of the sphere: a great circle. */
function centreStep(
  centre: Named,
  selected: readonly Pt[],
  radius: ReturnType<typeof rootValue>,
  cues: Cue[],
  plane = '\\alpha',
  premise?: string,
): SolutionStep {
  return {
    id: 'body-section-centre',
    title: tr('Плоскость проходит через центр шара'),
    lines: [`${escapeName(centre.name)}\\in${plane},\\qquad R=r=${lengthAnswer(radius)}`],
    note: premise
      ? `${premise} ${tr('Плоскость проходит через центр шара, поэтому сечение — большой круг радиуса r.')}`
      : tr(
          'Плоскость сечения α проходит через центр {{0}} шара. Сечение шара плоскостью, проходящей через его центр, — большой круг радиуса r.',
          [displayName(centre.name)],
        ),
    cues: [...pointCuesOf(selected), ...cues],
  };
}

function sphereRoute(
  geometry: Extract<BodyGeometry, { kind: 'sphere' }>,
  centre: Named,
  selected: readonly Pt[],
  latitude: Rad | null,
  throughCentre: boolean,
): RoundSectionRoute {
  const radius = rootValue(geometry.radiusSq);
  if (throughCentre) {
    const others = selected.filter((point) => !vEq(point.position, geometry.center));
    const rays = others.map((point) => vSub(point.position, geometry.center));
    const rightRadii = rays.length === 2 && rays.every((ray) => radEq(vLenSq(ray), geometry.radiusSq)) && radIsZero(vDot(rays[0], rays[1]));
    const plane = `(${selected.map((point) => escapeName(point.name)).join('')})`;
    const premise = rightRadii
      ? tr('Радиусы {{0}}{{1}} и {{0}}{{2}} ненулевые и перпендикулярны. Их прямые задают плоскость {{3}}.', [
          displayName(centre.name),
          ...others.map((point) => displayName(point.name)),
          `(${selected.map((point) => displayName(point.name)).join('')})`,
        ])
      : tr('Три точки задают плоскость сечения, и одна из них — центр {{0}} шара.', [displayName(centre.name)]);
    return {
      shape: 'circle',
      needsHeight: false,
      circle: () => [],
      premises: [centreStep(centre, selected, radius, [], plane, premise)],
      circleAreaSymbol: `S_{${plane}}`,
    };
  }
  const names = selected.map((point) => escapeName(point.name));
  const degrees = radToTex(latitude!),
    absolute = radToTex(radAbs(latitude!));
  const equator = radIsZero(latitude!);
  const premises: SolutionStep[] = [
    {
      id: 'body-section-level',
      title: tr('Одна широта'),
      lines: [`${names.map((name) => `\\varphi_{${name}}`).join('=')}=${degrees}^\\circ`],
      note: equator
        ? tr(
            'Все три точки лежат на экваторе. Три различные точки окружности неколлинеарны, поэтому задают плоскость экватора α. Она проходит через центр шара.',
          )
        : tr(
            'Точки одной широты лежат на окружности в плоскости, параллельной экватору. Долготы различны, поэтому это три различные точки окружности. Они неколлинеарны и задают плоскость сечения.',
          ),
      cues: pointCuesOf(selected),
    },
  ];
  const circle = ({ center, centerName, planeCue, radiusSq, witness }: CircleContext): SolutionStep[] => {
    if (equator) return [centreStep(centre, [], radius, [planeCue])];
    const cosine = cosDeg(radAsRat(radAbs(latitude!))!);
    const cosineSq = radMul(cosine, cosine);
    const point = witness!.point;
    const o = escapeName(centre.name);
    const m = escapeName(point.name);
    const foot = escapeName(centerName);
    return [
      {
        id: 'body-section-circle',
        title: tr('Радиус сечения по широте'),
        defines: displayName(centerName),
        lines: [
          `r=${o}${m},\\qquad R=${foot}${m},\\qquad \\angle ${o}${m}${foot}=${absolute}^\\circ`,
          `R=r\\cos ${absolute}^\\circ`,
          `R^2=r^2\\cos^2 ${absolute}^\\circ=${productSubstitutionTex([geometry.radiusSq, cosineSq])}=${radToTex(radiusSq)}`,
        ],
        note: tr(
          '{{0}} — проекция центра шара {{1}} на плоскость сечения и центр круга сечения. Отрезок {{0}}{{2}} — проекция радиуса шара {{1}}{{2}} на плоскость сечения. Эта плоскость параллельна экватору, поэтому угол между радиусом и проекцией равен модулю широты.',
          [displayName(centerName), displayName(centre.name), displayName(point.name)],
        ),
        cues: [
          { ...planeCue, color: 'aux' },
          ...sphereRadiusWitnessCues(geometry, center, centerName, witness!, centre.name),
          { kind: 'angle', at: point.position, toward1: geometry.center, toward2: center, color: 'b', label: `${absolute}°` },
        ],
      },
    ];
  };
  return {
    shape: 'circle',
    premises,
    needsHeight: false,
    circle,
    ...(!equator ? { circleAreaSymbol: `S_{(${names.join('')})}`, circleRadiusSquared: true } : {}),
  };
}

/**
 * The school argument for a section whose plane the construction determines, or `null` when
 * only the coordinate derivation applies. Every premise is certified against the definitions
 * of the selected points (`model/roundSectionPremises.ts`), never read from coordinates.
 */
export function roundSectionRoute(
  scene: Scene | undefined,
  body: Body,
  selected: readonly Pt[],
  section: SectionCircle | SectionPolygon,
  planeCue: Cue,
): RoundSectionRoute | null {
  const definition = scene?.bodies.find((candidate) => candidate.id === body.id);
  if (!scene || !definition || selected.length !== 3) return null;
  const geometry = body.geometry;
  const pointOf = (id: string) => selected.find((point) => point.id === id) ?? null;
  const sceneName = (id: string): Named | null => scene.points.find((candidate) => candidate.id === id) ?? null;
  if (geometry.kind === 'sphere' && definition.kind === 'sphere') {
    if (section.kind !== 'circle') return null;
    const centre = pointOf(definition.center);
    if (centre) return sphereRoute(geometry, centre, selected, null, true);
    const latitude = sphereSectionLatitude(scene, body, selected);
    const named = sceneName(definition.center);
    return latitude !== null && named ? sphereRoute(geometry, named, selected, latitude, false) : null;
  }
  if (geometry.kind === 'sphere' || definition.kind === 'sphere') return null;
  const farId = definition.kind === 'cone' ? definition.apex : definition.top;
  const base = pointOf(definition.base),
    far = pointOf(farId);
  if (base && far)
    return section.kind === 'polygon' && section.shape === 'axial'
      ? axialRoute(geometry, [base, far], selected, section.polygon, planeCue)
      : null;
  if (section.kind !== 'circle') return null;
  const share = geometry.kind === 'cylinder' ? cylinderSectionLevel(scene, body, selected) : coneSectionLevel(scene, body, selected);
  if (share === null) return null;
  const baseName = sceneName(definition.base),
    apexName = definition.kind === 'cone' ? sceneName(definition.apex) : null;
  const topName = definition.kind === 'cylinder' ? sceneName(definition.top) : null;
  if (!baseName || (definition.kind === 'cone' && !apexName) || (definition.kind === 'cylinder' && !topName)) return null;
  return levelRoute(geometry, share, selected, apexName, baseName, topName);
}
