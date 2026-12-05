import { tr } from '../i18n/messages';
/**
 * School arguments for round-body sections whose plane is known from the construction:
 * through the axis, parallel to the bases (the points of one height share), through the centre
 * of a sphere, or parallel to its equator (the points of one latitude). Each argument replaces
 * a coordinate system, the points' coordinates and the plane equation; a plane the construction
 * does not certify keeps the coordinate derivation of `roundSectionDerivation.ts`.
 */
import type { BodyGeometry } from '../model/bodies';
import { bodySurfacePoint } from '../model/bodySurface';
import { coneSectionLevel, cylinderSectionLevel, sphereSectionLatitude } from '../model/roundSectionPremises';
import type { SectionCircle, SectionPolygon } from '../model/solidSection';
import type { PointDef, Scene } from '../model/types';
import { radAbs, radAdd, radAsRat, radDiv, radEq, radFromInt, radIsZero, radMul, radSign, radSub, type Rad } from '../math/rad';
import { displayName, escapeName, lengthAnswer, plainName, radToTex, rootValue } from '../math/format';
import { cosDeg, tryParseExact } from '../math/parse';
import { v3int, vAdd, vCross, vDot, vEq, vIsZero, vLenSq, vParallel, vScale, vSub, type V3 } from '../math/vec3';
import { labelPolygon, nameAmong, productSubstitutionTex } from './helpers';
import { lookAcross } from './stepViews';
import type { Cue, GivenPlane, Pt, SolutionStep } from './types';
import { sphereSectionRadiusStep } from './roundSectionDerivation';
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
  /** Named base and altitude witnesses retained in the axial area card. */
  polygonDimensions?: Cue[];
  /** A construction may already name the centre of the section. */
  circleCenterName?: string;
  /** The level proof already uses α for a base plane. */
  circleAreaSymbol?: string;
  /** Non-equatorial latitude sections establish the square directly. */
  circleRadiusSquared?: boolean;
}

type Body = { id: string; geometry: BodyGeometry };
type Named = Pick<Pt, 'name'>;
type SectionPlaneCue = Extract<Cue, { kind: 'plane' }>;
type AxialConstruction = Pick<SolutionStep, 'lines' | 'note' | 'cues' | 'definedPoints'> & { dimensions?: Cue[] };

const pointCuesOf = (selected: readonly Pt[]): Cue[] =>
  selected.map((point) => ({ kind: 'point', at: point.position, label: displayName(point.name), color: 'aux' }));

/**
 * A given rim point specifies the diameter in its own base. The matching diameter in
 * the other base is its translate along the axis.
 */
function cylinderAxialConstruction(
  selected: readonly Pt[],
  polygon: readonly V3[],
  occupied: readonly Named[],
  diameterGiven: boolean,
): AxialConstruction | null {
  if (polygon.length !== 4) return null;
  const nameAt = nameAmong(selected);
  const start = polygon.findIndex((point) => nameAt(point) !== null);
  if (start < 0) return null;

  // The section's cyclic order runs along the first diameter, up a generator,
  // along the second diameter and down the other generator.
  const opposite = start % 2 === 0 ? start + 1 : start - 1;
  const shifted = 3 - start;
  const shiftedOpposite = 3 - opposite;
  const labels = labelPolygon(polygon, nameAt, new Set(occupied.map((point) => plainName(point.name))));
  const [first, second, third, fourth] = [start, opposite, shifted, shiftedOpposite].map((index) => labels[index]);
  const side = (a: number, b: number): Cue => ({
    kind: 'segment',
    from: polygon[a],
    to: polygon[b],
    label: labels[a].display + labels[b].display,
    color: 'a',
  });
  return {
    lines: [`${first.tex}${second.tex}=${third.tex}${fourth.tex}=2r`],
    note: diameterGiven
      ? tr(
          'Перенесём диаметр {{0}}{{1}} вдоль оси в другое основание, получив диаметр {{2}}{{3}}. Соединим соответствующие концы образующими. Они перпендикулярны диаметрам, поэтому сечение — прямоугольник.',
          [first.display, second.display, third.display, fourth.display],
        )
      : tr(
          'Проведём в секущей плоскости диаметр {{0}}{{1}} через {{0}} и центр основания. Перенесём его вдоль оси в другое основание, получив диаметр {{2}}{{3}}. Образующие между соответствующими концами перпендикулярны диаметрам, поэтому сечение — прямоугольник.',
          [first.display, second.display, third.display, fourth.display],
        ),
    definedPoints: polygon.flatMap((point, index) => (nameAt(point) === null ? [labels[index].display] : [])),
    cues: [
      ...polygon.map((at, index): Cue => ({ kind: 'point', at, label: labels[index].display, color: 'result' })),
      side(start, opposite),
      side(shifted, shiftedOpposite),
      side(start, shifted),
      side(opposite, shiftedOpposite),
      { kind: 'angle', at: polygon[start], toward1: polygon[opposite], toward2: polygon[shifted], color: 'result' },
    ],
  };
}

/** The base trace through the axis foot cuts out a diameter, and the two generators join it to the apex. */
function coneAxialConstruction(
  geometry: Extract<BodyGeometry, { kind: 'cone' }>,
  centre: Named,
  selected: readonly Pt[],
  polygon: readonly V3[],
  occupied: readonly Named[],
): AxialConstruction | null {
  if (polygon.length !== 3) return null;
  const nameAt = nameAmong(selected);
  const labels = labelPolygon(polygon, nameAt, new Set(occupied.map((point) => plainName(point.name))));
  const start = nameAt(polygon[0]) !== null ? 0 : 1;
  const opposite = 1 - start;
  const [first, second, apex] = [start, opposite, 2].map((index) => labels[index]);
  const centreName = displayName(centre.name);
  const centreTex = escapeName(centre.name);
  const dimensionCues: Cue[] = [
    ...polygon.map((at, index): Cue => ({ kind: 'point', at, label: labels[index].display, color: 'result' })),
    { kind: 'point', at: geometry.base, label: centreName, color: 'b' },
    { kind: 'segment', from: polygon[start], to: polygon[opposite], label: first.display + second.display, color: 'a' },
    { kind: 'segment', from: geometry.base, to: geometry.apex, label: centreName + apex.display, color: 'b' },
    { kind: 'angle', at: geometry.base, toward1: polygon[start], toward2: geometry.apex, color: 'b' },
  ];
  const generator = (index: number): Cue => ({
    kind: 'segment',
    from: geometry.apex,
    to: polygon[index],
    label: apex.display + labels[index].display,
    color: 'a',
  });
  return {
    lines: [`${first.tex}${second.tex}=2r,\\quad ${centreTex}${apex.tex}=h`, `${centreTex}${apex.tex}\\perp ${first.tex}${second.tex}`],
    note:
      nameAt(polygon[start]) !== null
        ? tr(
            'Продлим {{0}}{{1}} за {{1}} до противоположной точки {{2}} окружности основания. Получим диаметр {{0}}{{2}}. Соединим его концы с вершиной {{3}}: две образующие замыкают треугольник сечения. Ось {{1}}{{3}} перпендикулярна основанию и служит его высотой.',
            [first.display, centreName, second.display, apex.display],
          )
        : tr(
            'Плоскость сечения пересекает плоскость основания по прямой через {{0}}. Эта прямая высекает диаметр {{1}}{{2}}. Соединим его концы с вершиной {{3}}: две образующие замыкают треугольник сечения. Ось {{0}}{{3}} перпендикулярна основанию и служит его высотой.',
            [centreName, first.display, second.display, apex.display],
          ),
    definedPoints: polygon.flatMap((point, index) => (nameAt(point) === null ? [labels[index].display] : [])),
    cues: [...dimensionCues, generator(start), generator(opposite)],
    dimensions: dimensionCues,
  };
}

/** The plane passes through the axis: the section is a rectangle or an isosceles triangle. */
function axialRoute(
  geometry: Exclude<BodyGeometry, { kind: 'sphere' }>,
  names: [Named, Named],
  selected: readonly Pt[],
  polygon: V3[],
  planeCue: Cue,
  occupied: readonly Named[],
  axisPremise?: SolutionStep,
): RoundSectionRoute {
  const construction =
    geometry.kind === 'cylinder'
      ? cylinderAxialConstruction(selected, polygon, occupied, axisPremise !== undefined)
      : geometry.kind === 'cone'
        ? coneAxialConstruction(geometry, names[0], selected, polygon, occupied)
        : null;
  const [first, second] = names.map((point) => escapeName(point.name));
  const [shownFirst, shownSecond] = names.map((point) => displayName(point.name));
  const far = geometry.kind === 'cone' ? geometry.apex : geometry.top;
  const axisCue: Cue = { kind: 'segment', from: geometry.base, to: far, label: shownFirst + shownSecond, color: 'b' };
  return {
    shape: 'polygon',
    needsHeight: true,
    circle: () => [],
    polygonDimensions: construction?.dimensions,
    premises: [
      ...(axisPremise ? [axisPremise] : []),
      {
        id: 'body-section-axis',
        title: axisPremise ? tr('Прямоугольник сечения') : tr('Плоскость проходит через ось'),
        lines: [
          ...(!axisPremise ? [`${first},${second}\\in\\alpha\\ \\Rightarrow\\ ${first}${second}\\subset\\alpha`] : []),
          ...(construction?.lines ?? []),
        ],
        ...(construction ? { definedPoints: construction.definedPoints } : {}),
        note:
          construction?.note ??
          (geometry.kind === 'cone'
            ? tr(
                'Плоскость сечения α содержит точки {{0}} и {{1}}, а значит, и всю ось {{0}}{{1}} конуса. Сечение осевое: основание его треугольника — диаметр основания конуса.',
                [shownFirst, shownSecond],
              )
            : tr(
                'Плоскость содержит ось {{0}}{{1}} и пересекает каждое основание по диаметру через его центр. Концы диаметров соединяют две образующие, параллельные оси. Они перпендикулярны диаметрам, поэтому сечение — прямоугольник.',
                [shownFirst, shownSecond],
              )),
        cues: [
          planeCue,
          ...(!construction?.dimensions
            ? [
                axisCue,
                { kind: 'point' as const, at: geometry.base, label: shownFirst, color: 'b' as const },
                { kind: 'point' as const, at: far, label: shownSecond, color: 'b' as const },
              ]
            : []),
          ...pointCuesOf(
            selected.filter(
              ({ position }) =>
                !vEq(position, geometry.base) && !vEq(position, far) && (!construction || !polygon.some((corner) => vEq(corner, position))),
            ),
          ),
          { kind: 'polygon', points: polygon, color: 'result', filled: true },
          ...(construction?.cues ?? []),
        ],
      },
    ],
  };
}

/** The named diameter and the direction of a generator fix an axial plane of a cylinder. */
function cylinderDiameterRoute(
  scene: Scene,
  bodyId: string,
  geometry: Extract<BodyGeometry, { kind: 'cylinder' }>,
  centres: [Named, Named],
  given: GivenPlane,
  section: SectionPolygon,
  planeCue: SectionPlaneCue,
): RoundSectionRoute | null {
  if (given.form !== 'parallel-line' || section.shape !== 'axial' || given.through.length !== 2 || given.lines.length !== 1) return null;
  const [u, v] = given.through;
  const [a, b] = given.lines[0];
  const uDef = surfaceDefinition(scene, bodyId, geometry, u);
  const vDef = surfaceDefinition(scene, bodyId, geometry, v);
  const aDef = surfaceDefinition(scene, bodyId, geometry, a);
  const bDef = surfaceDefinition(scene, bodyId, geometry, b);
  if (uDef?.kind !== 'rim-angle' || vDef?.kind !== 'rim-angle' || uDef.cap !== vDef.cap) return null;
  if (aDef?.kind !== 'side-angle' || bDef?.kind !== 'side-angle') return null;
  const centre = uDef.cap === 'base' ? geometry.base : geometry.top;
  const centreName = centres[uDef.cap === 'base' ? 0 : 1].name;
  const axis = vSub(geometry.top, geometry.base);
  const generator = vSub(b.position, a.position);
  if (!vEq(vAdd(vSub(u.position, centre), vSub(v.position, centre)), v3int(0, 0, 0)) || vIsZero(generator) || !vParallel(generator, axis))
    return null;
  const axisTex = centres.map((point) => escapeName(point.name)).join('');
  const axisLabel = centres.map((point) => displayName(point.name)).join('');
  const sideTex = escapeName(a.name) + escapeName(b.name);
  const diameterTex = escapeName(u.name) + escapeName(v.name);
  const diameterLabel = displayName(u.name) + displayName(v.name);
  const generatorLabel = displayName(a.name) + displayName(b.name);
  const plane: Cue = { ...planeCue, label: 'α' };
  const axisPremise: SolutionStep = {
    id: 'body-section-diameter-axis',
    title: tr('Плоскость проходит через ось'),
    lines: [
      `\\angle ${escapeName(u.name)}${escapeName(centreName)}${escapeName(v.name)}=180^\\circ,\\quad ${diameterTex}=2r`,
      `${sideTex}\\parallel ${axisTex},\\qquad ${axisTex}\\subset\\alpha`,
    ],
    note: tr(
      'Точки {{0}} и {{1}} лежат на противоположных концах диаметра, поэтому α содержит центр {{2}}. Точки {{3}} и {{4}} имеют один угол вокруг оси: их прямая идёт вдоль образующей. Плоскость α параллельна этой прямой и содержит {{2}}, значит она содержит всю ось {{5}}.',
      [displayName(u.name), displayName(v.name), displayName(centreName), displayName(a.name), displayName(b.name), axisLabel],
    ),
    cues: [
      plane,
      ...pointCuesOf([u, v, a, b]),
      { kind: 'point', at: geometry.base, label: displayName(centres[0].name), color: 'b' },
      { kind: 'point', at: geometry.top, label: displayName(centres[1].name), color: 'b' },
      { kind: 'segment', from: u.position, to: v.position, label: diameterLabel, color: 'a' },
      { kind: 'segment', from: a.position, to: b.position, label: generatorLabel, color: 'b' },
      { kind: 'segment', from: geometry.base, to: geometry.top, label: axisLabel, color: 'b' },
    ],
  };
  return axialRoute(geometry, centres, given.through, section.polygon, plane, scene.points, axisPremise);
}

function surfaceDefinition(scene: Scene, bodyId: string, geometry: BodyGeometry, point: Pt) {
  const def = scene.points.find((candidate) => candidate.id === point.id)?.def;
  if (!def || (def.kind !== 'rim-angle' && def.kind !== 'side-angle' && def.kind !== 'sphere-angle') || def.bodyId !== bodyId) return null;
  const certified = bodySurfacePoint(geometry, def);
  return typeof certified !== 'string' && vEq(certified, point.position) ? def : null;
}

function directedRadiusDivision(def: PointDef, centreId: string): { rimId: string; near: Rad; far: Rad } | null {
  if (def.kind === 'midpoint') {
    if (def.a === centreId) return { rimId: def.b, near: radFromInt(1), far: radFromInt(1) };
    if (def.b === centreId) return { rimId: def.a, near: radFromInt(1), far: radFromInt(1) };
  }
  if (def.kind !== 'ratio' || (def.a !== centreId && def.b !== centreId)) return null;
  const forward = def.a === centreId;
  const near = tryParseExact(forward ? def.m : def.n);
  const far = tryParseExact(forward ? def.n : def.m);
  if (!near.ok || !far.ok || radSign(near.value) <= 0 || radSign(far.value) <= 0) return null;
  return { rimId: forward ? def.b : def.a, near: near.value, far: far.value };
}

/** A division of an equatorial radius lies on the normal to the given meridian plane. */
function sphereRadiusDivisionRoute(
  scene: Scene,
  bodyId: string,
  geometry: Extract<BodyGeometry, { kind: 'sphere' }>,
  centreId: string,
  given: GivenPlane,
  section: SectionCircle,
  planeCue: SectionPlaneCue,
  allPoints: readonly Pt[],
): RoundSectionRoute | null {
  if (given.form !== 'parallel-plane' || given.through.length !== 1) return null;
  const reference = given.parallelTo;
  const centre = reference?.find((point) => point.id === centreId);
  const [foot] = given.through;
  const division = scene.points.find((point) => point.id === foot.id)?.def;
  const share = division && directedRadiusDivision(division, centreId);
  if (!reference || !centre || !share || !vEq(centre.position, geometry.center) || !vEq(foot.position, section.center)) return null;
  const rim = allPoints.find((point) => point.id === share.rimId);
  const rimDef = rim && surfaceDefinition(scene, bodyId, geometry, rim);
  if (!rim || rimDef?.kind !== 'sphere-angle') return null;
  const latitude = (def: Extract<PointDef, { kind: 'sphere-angle' }>) => tryParseExact(def.latitude);
  const rimLatitude = latitude(rimDef);
  if (!rimLatitude.ok || !radIsZero(rimLatitude.value)) return null;

  const directions = reference.flatMap((point) => {
    const def = surfaceDefinition(scene, bodyId, geometry, point);
    if (def?.kind !== 'sphere-angle') return [];
    const angle = latitude(def);
    return angle.ok ? [{ point, latitude: radAbs(angle.value) }] : [];
  });
  const equatorial = directions.find((direction) => radIsZero(direction.latitude))?.point;
  const pole = directions.find((direction) => radEq(direction.latitude, radFromInt(90)))?.point;
  if (!equatorial || !pole) return null;
  const radial = vSub(rim.position, centre.position);
  const coefficient = radDiv(share.near, radAdd(share.near, share.far));
  if (
    coefficient === null ||
    !vEq(foot.position, vAdd(centre.position, vScale(radial, coefficient))) ||
    !radIsZero(vDot(radial, vSub(equatorial.position, centre.position))) ||
    !vParallel(radial, given.plane.normal)
  )
    return null;
  const c = escapeName(centre.name);
  const f = escapeName(foot.name);
  const p = escapeName(rim.name);
  const q = escapeName(equatorial.name);
  const t = escapeName(pole.name);
  const referenceName = `(${[centre, equatorial, pole].map((point) => displayName(point.name)).join('')})`;
  const namedRadius = (point: Pt) => displayName(centre.name) + displayName(point.name);
  const distanceSq = vLenSq(vSub(foot.position, centre.position));
  const plane: Cue = { ...planeCue, label: 'α' };
  return {
    shape: 'circle',
    needsHeight: false,
    circleCenterName: foot.name,
    premises: [
      {
        id: 'body-section-distance',
        title: tr('Расстояние от центра шара до плоскости'),
        lines: [
          `\\angle ${p}${c}${q}=90^\\circ,\\quad ${c}${p}\\perp ${c}${t}`,
          `${c}${p}\\perp(${c}${q}${t}),\\quad \\alpha\\parallel(${c}${q}${t})`,
          `d=${c}${f}=r\\cdot\\dfrac{${radToTex(share.near)}}{${radToTex(share.near)}+${radToTex(share.far)}}=${lengthAnswer(rootValue(distanceSq))}`,
        ],
        note: tr(
          'Экваториальные радиусы {{0}} и {{1}} образуют прямой угол по своим долготам. Радиус к полюсу {{2}} перпендикулярен экватору. Значит, {{0}} перпендикулярен плоскости {{3}} и параллельной ей плоскости α. Точка {{4}} — основание перпендикуляра и центр сечения. Его расстояние до центра шара даёт деление радиуса.',
          [namedRadius(rim), namedRadius(equatorial), displayName(pole.name), referenceName, displayName(foot.name)],
        ),
        cues: [
          plane,
          {
            kind: 'plane',
            plane: { point: centre.position, normal: radial },
            label: referenceName,
            color: 'b',
          },
          ...pointCuesOf([centre, rim, equatorial, pole, foot]),
          ...[rim, equatorial, pole, foot].map((point): Cue => ({
            kind: 'segment',
            from: centre.position,
            to: point.position,
            label: point === foot ? 'd' : namedRadius(point),
            color: point === foot ? 'result' : 'b',
          })),
          { kind: 'angle', at: centre.position, toward1: rim.position, toward2: equatorial.position, color: 'b' },
        ],
      },
    ],
    circle: ({ center, centerName, radiusSq, witness }) => [
      sphereSectionRadiusStep(
        geometry,
        radiusSq,
        distanceSq,
        plane,
        { kind: 'point', at: center, label: displayName(centerName), color: 'aux' },
        center,
        centerName,
        witness,
        centre.name,
      ),
    ],
  };
}

/** The two directions in the base and the authored fraction along a generator fix a level. */
function coneParallelLevel(
  scene: Scene,
  bodyId: string,
  geometry: Extract<BodyGeometry, { kind: 'cone' }>,
  baseId: string,
  given: GivenPlane,
): Rad | null {
  if (given.form !== 'parallel-lines' || given.through.length !== 1 || given.lines.length !== 2) return null;
  const onBase = (point: Pt) => {
    if (point.id === baseId && vEq(point.position, geometry.base)) return true;
    const def = scene.points.find((candidate) => candidate.id === point.id)?.def;
    if (
      !def ||
      !((def.kind === 'rim-angle' && def.cap === 'base') || (def.kind === 'on-body' && def.surface === 'base')) ||
      def.bodyId !== bodyId
    )
      return false;
    const resolved = bodySurfacePoint(geometry, def);
    return typeof resolved !== 'string' && vEq(resolved, point.position);
  };
  if (!given.lines.flat().every(onBase)) return null;

  const [[a, b], [c, d]] = given.lines;
  const normal = vCross(vSub(b.position, a.position), vSub(d.position, c.position));
  const [point] = given.through;
  if (vIsZero(normal) || !vParallel(normal, given.plane.normal) || !radIsZero(vDot(normal, vSub(point.position, given.plane.point))))
    return null;

  const def = scene.points.find((candidate) => candidate.id === point.id)?.def;
  if (!def || !(def.kind === 'side-angle' || (def.kind === 'on-body' && def.surface === 'side')) || def.bodyId !== bodyId || !def.t)
    return null;
  const share = tryParseExact(def.t);
  if (!share.ok || radSign(share.value) <= 0 || radSign(radSub(share.value, radFromInt(1))) >= 0) return null;
  const resolved = bodySurfacePoint(geometry, def);
  return typeof resolved !== 'string' && vEq(resolved, point.position) ? share.value : null;
}

/** The common level is the image of the base under a dilation centered at the apex. */
function coneLevelRoute(
  geometry: Extract<BodyGeometry, { kind: 'cone' }>,
  share: Rad,
  selected: readonly Pt[],
  apex: Named,
  base: Named,
  directions?: readonly [Pt, Pt][],
): RoundSectionRoute {
  const names = selected.map((point) => escapeName(point.name));
  const plane = directions ? '\\beta' : `(${names.join('')})`;
  const sectionLabel = directions ? 'β' : `(${selected.map((point) => displayName(point.name)).join('')})`;
  const directionCues = directions?.map(([a, b]) => ({
    kind: 'segment' as const,
    from: a.position,
    to: b.position,
    color: 'b' as const,
    label: displayName(a.name) + displayName(b.name),
  }));
  const radius = rootValue(geometry.radiusSq);
  const normal = vSub(geometry.apex, geometry.base);
  const atBase = radIsZero(share);
  const sectionPlane: Cue = {
    kind: 'plane',
    plane: { point: selected[0].position, normal },
    color: 'a',
    label: atBase ? `${sectionLabel} = α` : sectionLabel,
  };
  if (atBase)
    return {
      shape: 'circle',
      needsHeight: false,
      circleAreaSymbol: `S_{${plane}}`,
      premises: [
        {
          id: 'body-section-circle',
          title: tr('Сечение совпадает с основанием'),
          lines: [`${plane}=\\alpha,\\qquad R=r=${lengthAnswer(radius)}`],
          note: tr(
            'Три различные точки окружности основания задают его плоскость α. Сечение совпадает с основанием конуса, поэтому его радиус равен r.',
          ),
          cues: [sectionPlane, ...pointCuesOf(selected)],
        },
      ],
      circle: () => [],
    };

  const ratio = radSub(radFromInt(1), share);
  const midpoint = radEq(share, ratio);
  const vertexName = displayName(apex.name);
  const baseName = displayName(base.name);
  return {
    shape: 'circle',
    premises: [
      {
        id: 'body-section-parallel',
        title: tr('Плоскость сечения из гомотетии'),
        lines: [midpoint ? `k=${radToTex(ratio)}` : `k=1-${radToTex(share)}=${radToTex(ratio)}`, `${plane}\\parallel\\alpha`],
        note: directionCues
          ? tr(
              'Прямые {{0}} и {{1}} лежат в плоскости основания α и не параллельны. Плоскость β через {{2}} параллельна обеим, поэтому β ∥ α. Доля t на образующей отсчитывается от основания, значит коэффициент гомотетии с центром в вершине равен 1 − t.',
              [directionCues[0].label, directionCues[1].label, displayName(selected[0].name)],
            )
          : midpoint
            ? tr(
                'Гомотетия с центром {{0}} и коэффициентом 1/2 переводит концы образующих в их середины. Данные точки лежат на образе окружности основания. Три различные точки окружности задают плоскость сечения, параллельную плоскости основания α.',
                [vertexName],
              )
            : tr(
                'Гомотетия с центром {{0}} переводит плоскость основания α в параллельную плоскость на доле k высоты от вершины. На трёх образующих в этой плоскости лежат данные точки, поскольку у них эта же высота. Эти три различные точки образа окружности задают плоскость сечения.',
                [vertexName],
              ),
        cues: [
          { kind: 'plane', plane: { point: geometry.base, normal }, color: 'b', label: 'α' },
          sectionPlane,
          ...(directionCues ?? []),
          { kind: 'point', at: geometry.apex, label: vertexName, color: 'aux' },
          ...pointCuesOf(selected),
        ],
      },
    ],
    needsHeight: false,
    circleAreaSymbol: `S_{${plane}}`,
    circle: ({ center, centerName, radiusSq, witness }) => {
      const shown = displayName(centerName);
      const point = witness!.point;
      const pointName = displayName(point.name);
      const endName = displayName(witness!.basePointName);
      const meridianCues = coneRadiusWitnessCues(geometry, center, centerName, ratio, witness!)!.filter(
        (cue) => cue.kind !== 'angle' && (cue.kind !== 'segment' || (cue.label !== 'h' && cue.label !== 'h₁')),
      );
      const meridian = `${vertexName}${baseName}${pointName}`;
      const view = lookAcross(vCross(normal, vSub(point.position, geometry.base)), tr('на плоскость {{0}}', [meridian]), geometry.base, {
        full: tr('плоскость {{0}}', [meridian]),
        short: meridian,
      });
      return [
        {
          id: 'body-section-circle',
          title: tr('Радиус сечения из гомотетии'),
          definedPoints: [...(witness!.introduced ? [pointName] : []), endName, shown],
          lines: [`R=kr=${productSubstitutionTex([ratio, radius])}=${rootValue(radiusSq).tex}`],
          note: tr(
            'Образующая через {{0}} оканчивается в точке {{1}} основания. Гомотетия переводит круг основания в круг сечения, центр {{2}} в {{3}} и радиус {{2}}{{1}} в {{3}}{{0}}. Проведём окружность с центром {{3}} через {{0}}.',
            [pointName, endName, baseName, shown],
          ),
          cues: [
            ...meridianCues,
            { kind: 'point', at: geometry.base, label: baseName, color: 'aux' },
            { kind: 'point', at: geometry.apex, label: vertexName, color: 'aux' },
          ],
          view,
        },
      ];
    },
  };
}

/** Three side points of one height share determine a plane parallel to the bases, or a base plane. */
function cylinderLevelRoute(
  geometry: Extract<BodyGeometry, { kind: 'cylinder' }>,
  share: Rad,
  selected: readonly Pt[],
  base: Named,
  top: Named,
): RoundSectionRoute {
  const atBase = radIsZero(share),
    atTop = radEq(share, radFromInt(1));
  const names = selected.map((point) => escapeName(point.name));
  const plane = `(${names.join('')})`;
  const level = atBase ? '0' : atTop ? 'h' : `${radToTex(share)}h`;
  const pointCues = pointCuesOf(selected);
  const midpoint = radEq(share, radSub(radFromInt(1), share));
  const normal = vSub(geometry.top, geometry.base);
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
      note: midpoint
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
      title: atBase || atTop ? tr('Плоскость основания') : tr('Плоскость, параллельная основаниям'),
      lines: [atBase ? `${plane}=\\alpha` : atTop ? `${plane}=\\beta` : `${plane}\\parallel\\alpha`],
      note:
        atBase || atTop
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
  const circle = ({ center, centerName, planeCue }: CircleContext): SolutionStep[] => {
    const shown = displayName(atBase ? base.name : atTop ? top.name : centerName);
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
                  [shown, displayName(base.name), displayName(top.name), displayName(first.name)],
                )
              : tr(
                  'Отметим точку {{0}} на оси {{1}}{{2}} на найденной высоте. Перенос нижнего основания на эту высоту даёт круг с центром {{0}}, проходящий через {{3}}.',
                  [shown, displayName(base.name), displayName(top.name), displayName(first.name)],
                ),
        cues: [
          planeCue,
          { kind: 'point', at: center, label: shown, color: 'result' },
          {
            kind: 'segment',
            from: geometry.base,
            to: geometry.top,
            color: 'aux',
            label: `${displayName(base.name)}${displayName(top.name)}`,
          },
          { kind: 'segment', from: center, to: first.position, color: 'a', label: 'R' },
          ...pointCuesOf([first]),
          { kind: 'circle', center, normal, radiusSq: geometry.radiusSq, color: 'result' },
        ],
      },
    ];
  };
  return { shape: 'circle', premises, needsHeight: false, circle, circleAreaSymbol: `S_{${plane}}` };
}

/** The plane passes through the centre of the sphere: a great circle. */
function centreStep(
  centre: Named,
  selected: readonly Pt[],
  radius: ReturnType<typeof rootValue>,
  cues: Cue[],
  plane = '\\alpha',
  premise?: string,
  rimPoint?: Named,
): SolutionStep {
  const centerName = displayName(centre.name);
  const construction = rimPoint
    ? tr('В этой плоскости проведём окружность с центром {{0}} через {{1}}. Она ограничивает круг сечения.', [
        centerName,
        displayName(rimPoint.name),
      ])
    : tr('Проведём в плоскости сечения окружность с центром {{0}} и радиусом r. Она ограничивает круг сечения.', [centerName]);
  return {
    id: 'body-section-centre',
    title: tr('Плоскость проходит через центр шара'),
    lines: [`${escapeName(centre.name)}\\in${plane},\\qquad R=r=${lengthAnswer(radius)}`],
    note: premise ? `${premise} ${construction}` : construction,
    cues: [...pointCuesOf(selected), ...cues],
  };
}

function sphereRoute(
  geometry: Extract<BodyGeometry, { kind: 'sphere' }>,
  centre: Named,
  selected: readonly Pt[],
  latitude: Rad | null,
  centralSection: SectionCircle | null,
): RoundSectionRoute {
  const radius = rootValue(geometry.radiusSq);
  if (centralSection) {
    const rim = selected.filter((point) => radEq(vLenSq(vSub(point.position, geometry.center)), geometry.radiusSq));
    const rightRadii = rim.length === 2 && radIsZero(vDot(vSub(rim[0].position, geometry.center), vSub(rim[1].position, geometry.center)));
    const plane = `(${selected.map((point) => escapeName(point.name)).join('')})`;
    const premise = rightRadii
      ? tr('Радиусы {{0}}{{1}} и {{0}}{{2}} ненулевые и перпендикулярны. Их прямые задают плоскость {{3}}.', [
          displayName(centre.name),
          ...rim.map((point) => displayName(point.name)),
          `(${selected.map((point) => displayName(point.name)).join('')})`,
        ])
      : tr('Три точки задают плоскость сечения, и одна из них — центр {{0}} шара.', [displayName(centre.name)]);
    const centerName = displayName(centre.name);
    const cues: Cue[] = [
      ...rim.map((point): Cue => ({
        kind: 'segment',
        from: geometry.center,
        to: point.position,
        label: centerName + displayName(point.name),
        color: 'a',
      })),
      {
        kind: 'circle',
        center: centralSection.center,
        normal: centralSection.normal,
        radiusSq: centralSection.radiusSq,
        color: 'result',
      },
    ];
    return {
      shape: 'circle',
      needsHeight: false,
      circle: () => [],
      premises: [centreStep(centre, selected, radius, cues, plane, premise, rim[0])],
      circleAreaSymbol: `S_{${plane}}`,
    };
  }
  const names = selected.map((point) => escapeName(point.name));
  const degrees = radToTex(latitude!),
    absolute = radToTex(radAbs(latitude!));
  const equator = radIsZero(latitude!);
  const normal = v3int(0, 0, 1);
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
            'Три различные точки одной широты лежат на окружности в плоскости, параллельной экваториальной плоскости α. Прямая пересекает окружность не более чем в двух точках, поэтому эти точки задают плоскость сечения.',
          ),
      cues: [
        { kind: 'plane', plane: { point: geometry.center, normal }, color: 'b', label: 'α' },
        ...(!equator
          ? [
              {
                kind: 'plane' as const,
                plane: { point: selected[0].position, normal },
                color: 'a' as const,
                label: `(${selected.map((point) => displayName(point.name)).join('')})`,
              },
            ]
          : []),
        { kind: 'point', at: geometry.center, label: displayName(centre.name), color: 'b' },
        ...pointCuesOf(selected),
      ],
    },
  ];
  const circle = ({ center, centerName, planeCue, radiusSq, witness }: CircleContext): SolutionStep[] => {
    if (equator)
      return [
        centreStep(centre, [], radius, [
          planeCue,
          { kind: 'point', at: geometry.center, label: displayName(centre.name), color: 'a' },
          { kind: 'circle', center, normal, radiusSq, color: 'result' },
        ]),
      ];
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
          'Опустим из {{1}} перпендикуляр на плоскость сечения в точку {{0}}. По теореме Пифагора точки сферы в этой плоскости равноудалены от {{0}}. Проведём окружность с центром {{0}} через {{2}}. Плоскость параллельна экватору, поэтому угол между {{1}}{{2}} и его проекцией {{0}}{{2}} равен модулю широты.',
          [displayName(centerName), displayName(centre.name), displayName(point.name)],
        ),
        cues: [
          { ...planeCue, color: 'aux' },
          ...sphereRadiusWitnessCues(geometry, center, centerName, witness!, centre.name).map((cue) =>
            cue.kind === 'segment' && cue.label === 'd' ? { ...cue, label: undefined } : cue,
          ),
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
  planeCue: SectionPlaneCue,
  given?: GivenPlane,
  allPoints: readonly Pt[] = selected,
): RoundSectionRoute | null {
  const definition = scene?.bodies.find((candidate) => candidate.id === body.id);
  if (!scene || !definition) return null;
  const geometry = body.geometry;
  const sceneName = (id: string): Named | null => scene.points.find((candidate) => candidate.id === id) ?? null;
  if (given && given.form !== 'points') {
    if (geometry.kind === 'cylinder' && definition.kind === 'cylinder' && section.kind === 'polygon') {
      const base = sceneName(definition.base);
      const top = sceneName(definition.top);
      return base && top ? cylinderDiameterRoute(scene, body.id, geometry, [base, top], given, section, planeCue) : null;
    }
    if (geometry.kind === 'sphere' && definition.kind === 'sphere' && section.kind === 'circle')
      return sphereRadiusDivisionRoute(scene, body.id, geometry, definition.center, given, section, planeCue, allPoints);
    if (geometry.kind !== 'cone' || definition.kind !== 'cone' || section.kind !== 'circle') return null;
    const share = coneParallelLevel(scene, body.id, geometry, definition.base, given);
    const apex = sceneName(definition.apex);
    const base = sceneName(definition.base);
    return share !== null && apex && base ? coneLevelRoute(geometry, share, selected, apex, base, given.lines) : null;
  }
  if (selected.length !== 3) return null;
  const pointOf = (id: string) => selected.find((point) => point.id === id) ?? null;
  if (geometry.kind === 'sphere' && definition.kind === 'sphere') {
    if (section.kind !== 'circle') return null;
    const centre = pointOf(definition.center);
    if (centre) return sphereRoute(geometry, centre, selected, null, section);
    const latitude = sphereSectionLatitude(scene, body, selected);
    const named = sceneName(definition.center);
    return latitude !== null && named ? sphereRoute(geometry, named, selected, latitude, null) : null;
  }
  if (geometry.kind === 'sphere' || definition.kind === 'sphere') return null;
  const farId = definition.kind === 'cone' ? definition.apex : definition.top;
  const base = pointOf(definition.base),
    far = pointOf(farId);
  if (base && far)
    return section.kind === 'polygon' && section.shape === 'axial'
      ? axialRoute(geometry, [base, far], selected, section.polygon, planeCue, scene.points)
      : null;
  if (section.kind !== 'circle' || geometry.kind === 'frustum') return null;
  const share = geometry.kind === 'cylinder' ? cylinderSectionLevel(scene, body, selected) : coneSectionLevel(scene, body, selected);
  if (share === null) return null;
  const baseName = sceneName(definition.base),
    apexName = definition.kind === 'cone' ? sceneName(definition.apex) : null;
  const topName = definition.kind === 'cylinder' ? sceneName(definition.top) : null;
  if (!baseName) return null;
  if (geometry.kind === 'cone' && apexName) return coneLevelRoute(geometry, share, selected, apexName, baseName);
  if (geometry.kind === 'cylinder' && topName) return cylinderLevelRoute(geometry, share, selected, baseName, topName);
  return null;
}
