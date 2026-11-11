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
import { sinDeg } from '../math/parse';
import { vLenSq, vSub, type V3 } from '../math/vec3';
import { productSubstitutionTex } from './helpers';
import { sphereSectionRadiusStep } from './roundSectionDerivation';
import type { Cue, Pt, SolutionStep } from './types';
import { coneRadiusWitnessCues, type CircleRadiusWitness } from './roundSectionWitnesses';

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
  /** The remark of the section computation (`solidSection`), shown with the last step. */
  note: string;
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
                'Плоскость сечения α содержит точки {{0}} и {{1}}, а значит, и всю ось {{0}}{{1}} цилиндра. Сечение осевое — прямоугольник: две его стороны — диаметры оснований, две другие — образующие.',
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
): RoundSectionRoute {
  const cone = geometry.kind === 'cone';
  const atBase = radIsZero(share),
    atTop = !cone && radEq(share, radFromInt(1));
  const names = selected.map((point) => escapeName(point.name));
  const plane = `(${names.join('')})`;
  const level = atBase ? '0' : atTop ? 'h' : `${radToTex(share)}h`;
  const pointCues = pointCuesOf(selected);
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
      title: tr('Одинаковая высота над основанием'),
      lines: [`${names.map((name) => `h_{${name}}`).join('=')}=${level}`],
      note: cone
        ? tr(
            'Здесь h — высота конуса, а h с именем точки — её расстояние до плоскости основания. Точки делят образующие, идущие от основания к вершине, в одном и том же отношении, поэтому находятся на одной высоте над основанием.',
          )
        : tr(
            'Здесь h — высота цилиндра, а h с именем точки — её расстояние до плоскости нижнего основания. Образующие параллельны оси и равны h. Точки делят их в одном и том же отношении, считая от нижнего конца, поэтому находятся на одинаковой высоте независимо от выбора образующих.',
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
              'Обозначим плоскость основания через α. Три точки сечения находятся на одной высоте по одну сторону от плоскости основания, поэтому их плоскость параллельна α.',
            )
        : atBase || atTop
          ? tr(
              'Обозначим плоскости нижнего и верхнего оснований через α и β. Все три точки лежат в {{0}} основании. Три различные точки окружности не лежат на одной прямой, поэтому задают плоскость этого основания.',
              [atBase ? tr('нижнем') : tr('верхнем')],
            )
          : tr(
              'Обозначим плоскость нижнего основания через α. Плоскость, параллельная α на найденной высоте внутри цилиндра, содержит все три точки. Различные образующие дают три различные точки окружности; они неколлинеарны и однозначно задают плоскость сечения.',
            ),
      cues: planeCues,
    },
  ];
  const radius = rootValue(geometry.radiusSq);
  const circle = ({ center, centerName, planeCue, witness }: CircleContext): SolutionStep[] => {
    const centerCue: Cue = { kind: 'point', at: center, label: displayName(centerName), color: 'result' };
    if (!cone)
      return [
        {
          id: 'body-section-circle',
          title: tr('Сечение — круг'),
          lines: [`R = r = ${lengthAnswer(radius)}`],
          note: tr(
            '{{0}} — точка пересечения оси цилиндра с плоскостью сечения. Сечение, параллельное основаниям или совпадающее с основанием, — равный основанию круг с центром в этой точке.',
            [displayName(centerName)],
          ),
          cues: [planeCue, centerCue],
        },
      ];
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
    const ratio = radSub(radFromInt(1), share);
    const shown = displayName(centerName);
    const o = escapeName(base.name),
      s = escapeName(apex!.name),
      o1 = escapeName(centerName);
    return [
      {
        id: 'body-section-circle',
        title: tr('Радиус сечения из подобия'),
        definedPoints: [...(witness!.introduced ? [displayName(witness!.point.name)] : []), displayName(witness!.basePointName)],
        lines: [
          `${o}${o1}=h_{${names[0]}}=${level}`,
          `\\dfrac{R}{r}=\\dfrac{${s}${o1}}{${s}${o}}=\\dfrac{h-${o}${o1}}{h}=1-${radToTex(share)}=${radToTex(ratio)}`,
          `R=${productSubstitutionTex([ratio, radius])}=${lengthAnswer(rootValue(radMul(geometry.radiusSq, radMul(ratio, ratio))))}`,
        ],
        note: tr(
          '{{0}} — пересечение оси с плоскостью сечения. Продлеваем образующую через {{3}} до точки {{4}} основания. В общей осевой плоскости радиусы параллельны, оба треугольника прямоугольные и имеют общий угол при {{2}}. По двум углам они подобны: R : r = {{2}}{{0}} : {{2}}{{1}}.',
          [shown, displayName(base.name), displayName(apex!.name), displayName(witness!.point.name), displayName(witness!.basePointName)],
        ),
        cues: [
          ...coneRadiusWitnessCues(geometry, center, centerName, ratio, witness!)!,
          { kind: 'point', at: geometry.base, label: displayName(base.name), color: 'aux' },
          { kind: 'point', at: geometry.apex, label: displayName(apex!.name), color: 'aux' },
        ],
      },
    ];
  };
  return { shape: 'circle', premises, needsHeight: false, circle };
}

/** The plane passes through the centre of the sphere: a great circle. */
function centreStep(centre: Named, selected: readonly Pt[], radius: ReturnType<typeof rootValue>, cues: Cue[]): SolutionStep {
  return {
    id: 'body-section-centre',
    title: tr('Плоскость проходит через центр шара'),
    lines: [`${escapeName(centre.name)}\\in\\alpha,\\qquad R=r=${lengthAnswer(radius)}`],
    note: tr(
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
  if (throughCentre)
    return {
      shape: 'circle',
      needsHeight: false,
      circle: () => [],
      premises: [centreStep(centre, selected, radius, [])],
    };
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
        ? tr('Все три точки лежат на экваторе, поэтому плоскость сечения α — плоскость экватора. Она проходит через центр шара.')
        : tr(
            'Точки заданы на одной широте {{0}}°: каждая находится на расстоянии r·sin {{1}}° от плоскости экватора по одну сторону от неё. Поэтому их плоскость параллельна плоскости экватора, и перпендикуляр к ней из центра шара перпендикулярен и плоскости экватора.',
            [degrees, absolute],
          ),
      cues: pointCuesOf(selected),
    },
  ];
  const circle = ({ center, centerName, planeCue, note, radiusSq, witness }: CircleContext): SolutionStep[] => {
    if (equator) return [centreStep(centre, [], radius, [planeCue])];
    const centerCue: Cue = { kind: 'point', at: center, label: displayName(centerName), color: 'aux' };
    const distanceSq = vLenSq(vSub(center, geometry.center));
    const distance = rootValue(distanceSq);
    const sine = sinDeg(radAsRat(radAbs(latitude!))!);
    const o = escapeName(centre.name),
      o1 = escapeName(centerName);
    const last = sphereSectionRadiusStep(geometry, radiusSq, distanceSq, planeCue, centerCue, center, centerName, witness, centre.name);
    return [
      {
        id: 'body-section-distance',
        title: tr('Расстояние от центра шара до плоскости'),
        lines: [`d=${o}${o1}=r\\sin ${absolute}^\\circ=${productSubstitutionTex([radius, sine])}=${lengthAnswer(distance)}`],
        note: tr(
          '{{0}} — основание перпендикуляра из центра {{1}} на плоскость сечения. Центр лежит в плоскости экватора, параллельной плоскости сечения, поэтому длина {{1}}{{0}} равна расстоянию между этими плоскостями.',
          [displayName(centerName), displayName(centre.name)],
        ),
        cues: [planeCue, centerCue, { kind: 'segment', from: geometry.center, to: center, color: 'aux', label: 'd' }],
      },
      { ...last, note: `${note} ${last.note ?? ''}`.trim() },
    ];
  };
  return { shape: 'circle', premises, needsHeight: false, circle };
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
  if (base && far) return section.kind === 'polygon' && section.shape === 'axial' ? axialRoute(geometry, [base, far], selected, section.polygon, planeCue) : null;
  if (section.kind !== 'circle') return null;
  const share = geometry.kind === 'cylinder' ? cylinderSectionLevel(scene, body, selected) : coneSectionLevel(scene, body, selected);
  if (share === null) return null;
  const baseName = sceneName(definition.base),
    apexName = definition.kind === 'cone' ? sceneName(definition.apex) : null;
  if (!baseName || (definition.kind === 'cone' && !apexName)) return null;
  return levelRoute(geometry, share, selected, apexName, baseName);
}
