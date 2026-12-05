/** Coordinate volumes with a regular polygon on an exact circular section or rim. */
import { planeFromPoints, polygonAreaVector } from '../geometry/section';
import { tr } from '../i18n/messages';
import { displayName, escapeName, radToTex, valueInContextTex } from '../math/format';
import { cosDeg, sinDeg, tryParseExact } from '../math/parse';
import {
  radAbs,
  radAsRat,
  radEq,
  radFromInt,
  radIsZero,
  radMul,
  radMulRat,
  radNeg,
  radSign,
  radSqrt,
  radSquare,
  radSub,
  type Rad,
} from '../math/rad';
import { rat } from '../math/rational';
import { v3int, vCross, vDot, vEq, vLenSq, vParallel, vSub, type V3 } from '../math/vec3';
import { resolveBodies, type BodyGeometry } from '../model/bodies';
import { resolveScene } from '../model/resolveScene';
import { solidSection, type SectionCircle } from '../model/solidSection';
import type { ResolvedScene, Scene, SceneBody } from '../model/types';
import type { CoordinateOperations } from './coordinateOperations';
import { coordinateSymbols } from './dimensions';
import { abbreviatedLabel, abbreviatedName, freshPointName, productSubstitutionTex } from './helpers';
import { roundDimensionEvidence } from './roundDimensions';
import { sphereRadiusWitnessCues } from './roundSectionWitnesses';
import type { Cue, Pt, SolutionStep, SolveInput } from './types';

type Shape = { base: readonly Pt[]; apex: Pt } | { base: readonly Pt[]; top: readonly Pt[] };

type Named = Pick<Pt, 'name' | 'position'>;

const pointCue = ({ name, position }: Named): Cue => ({ kind: 'point', at: position, color: 'aux', label: displayName(name) });

function roundCircle(geometry: BodyGeometry, ring: readonly Pt[]): SectionCircle | null {
  if (ring.length < 3) return null;
  const plane = planeFromPoints(ring[0].position, ring[1].position, ring[2].position);
  if (!plane) return null;
  const cut = solidSection(geometry, plane);
  if (!cut.ok || cut.section.kind !== 'circle') return null;
  const circle = cut.section;
  return ring.every(({ position }) => {
    const radial = vSub(position, circle.center);
    return radIsZero(vDot(radial, circle.normal)) && radEq(vLenSq(radial), circle.radiusSq);
  })
    ? circle
    : null;
}

function regularCircleArea(ring: readonly Pt[], circle: SectionCircle) {
  const n = ring.length;
  // The exact trigonometric table uses 15° steps.
  if (24 % n !== 0) return null;
  const theta = rat(360, n);
  const radii = ring.map(({ position }) => vSub(position, circle.center));
  const dot = radMul(circle.radiusSq, cosDeg(theta));
  let orientation = 0;
  for (let i = 0; i < n; i += 1) {
    const a = radii[i],
      b = radii[(i + 1) % n];
    const sign = radSign(vDot(vCross(a, b), circle.normal));
    if (!sign || (orientation && orientation !== sign) || !radEq(vDot(a, b), dot)) return null;
    orientation = sign;
  }
  const factor = radMulRat(sinDeg(theta), rat(n, 2));
  const value = radMul(circle.radiusSq, factor);
  const vector = polygonAreaVector(ring.map(({ position }) => position));
  return radEq(radMulRat(vLenSq(vector), rat(1, 4)), radSquare(value)) ? { degrees: theta.n.toString(), factor, value, vector } : null;
}

function authoredAzimuth(scene: Scene, bodyId: string, point: Pt, cap?: 'base' | 'top'): bigint | null {
  const def = scene.points.find(({ id }) => id === point.id)?.def;
  if (!def) return null;
  const rim = def.kind === 'rim-angle' && def.bodyId === bodyId && (cap === undefined || def.cap === cap);
  const sphere = def.kind === 'sphere-angle' && def.bodyId === bodyId && cap === undefined;
  const raw = rim ? def.angle : sphere ? def.longitude : null;
  const parsed = raw === null ? null : tryParseExact(raw);
  const angle = parsed?.ok ? radAsRat(parsed.value) : null;
  return angle?.d === 1n ? angle.n : null;
}

function angularGaps(angles: readonly bigint[]): bigint | null {
  const n = BigInt(angles.length);
  if (n < 3n || 24n % n !== 0n) return null;
  const follows = (step: bigint) => angles.every((angle, i) => (angles[(i + 1) % angles.length] - angle - step) % 360n === 0n);
  const step = 360n / n;
  return follows(step) ? step : follows(-step) ? -step : null;
}

interface Reading {
  center: Named;
  radius: 'r' | 'R';
  height: Rad;
  dimensions: SolutionStep[];
  circle: SolutionStep;
  closure: SolutionStep;
}

interface Source {
  scene: Scene;
  resolved: ResolvedScene;
  input: SolveInput;
  body: SceneBody;
}

function sphereReading(
  source: Source,
  sphere: Extract<BodyGeometry, { kind: 'sphere' }>,
  shape: Extract<Shape, { apex: Pt }>,
  circle: SectionCircle,
): Reading | null {
  const { input, scene, resolved, body } = source;
  if (body.kind !== 'sphere' || !vParallel(circle.normal, v3int(0, 0, 1))) return null;

  const latitudeOf = ({ id }: Pt) => {
    const def = scene.points.find((point) => point.id === id)?.def;
    if (def?.kind !== 'sphere-angle' || def.bodyId !== body.id) return null;
    const latitude = tryParseExact(def.latitude);
    return latitude.ok ? latitude.value : null;
  };
  const { base, apex } = shape;
  const phi = latitudeOf(base[0]),
    pole = latitudeOf(apex);
  if (
    !phi ||
    !pole ||
    !radEq(radAbs(pole), radFromInt(90)) ||
    !base.every((point) => {
      const latitude = latitudeOf(point);
      return latitude && radEq(latitude, phi);
    })
  )
    return null;
  const theta = radAsRat(phi);
  const from = resolved.byId.get(body.center);
  const radius = radSqrt(sphere.radiusSq);
  if (!theta || !radius || !from?.position) return null;
  const offset = radMul(radius, sinDeg(theta));
  const end = radSign(pole) < 0 ? radNeg(radius) : radius;
  if (
    !radEq(offset, radSub(circle.center.z, sphere.center.z)) ||
    !radEq(end, radSub(apex.position.z, sphere.center.z)) ||
    !radEq(circle.radiusSq, radSub(sphere.radiusSq, radSquare(offset)))
  )
    return null;
  const height = radAbs(radSub(end, offset));
  const known = resolved.valid.find(({ position }) => vEq(position, circle.center));
  const center = {
    name: known?.name ?? freshPointName(input.allPoints!, ['H', 'H1', 'H2']),
    position: circle.center,
  };
  const h = escapeName(center.name),
    s = escapeName(apex.name);
  const z = coordinateSymbols(input.scale)[2];
  const evidence = roundDimensionEvidence(scene, body, sphere);
  if (evidence.error || !(evidence.radiusGiven || evidence.radiusDerived)) return null;
  const heightLabel = displayName(apex.name) + displayName(center.name);
  return {
    center,
    radius: 'R',
    height,
    dimensions: evidence.steps.map((step) => ({ ...step, id: `${step.id}-${body.id}` })),
    circle: {
      id: 'polyhedron-round-circle',
      title: tr('Окружность основания пирамиды'),
      lines: [
        `${escapeName(from.name)}=(0;0;0),\\qquad\\varphi=${radToTex(phi)}^\\circ`,
        `r=${radToTex(radius)},\\qquad ${z}_{${h}}=r\\sin\\varphi=${radToTex(offset)}`,
        `R^2=r^2-${z}_{${h}}^2=${valueInContextTex(radius, 'power-base')}^2-${valueInContextTex(offset, 'power-base')}^2=${radToTex(circle.radiusSq)}`,
      ],
      note: tr(
        'Начало координат — центр шара, положительное направление оси {{0}} — к северному полюсу. Одна широта задаёт одну плоскость основания. Её сечение со сферой — окружность с центром {{1}} на оси. Квадрат её радиуса находим из уравнения сферы.',
        [z, displayName(center.name)],
      ),
      cues: [
        { ...circle, color: 'b' },
        ...base.map(pointCue),
        ...sphereRadiusWitnessCues(sphere, circle.center, center.name, { point: base[0], introduced: false, basePointName: '' }, from.name),
      ],
      ...(!known ? { defines: displayName(center.name) } : {}),
    },
    closure: {
      id: 'polyhedron-height',
      title: tr('Высота пирамиды'),
      lines: [`${z}_{${s}}=r\\sin(${radToTex(pole)}^\\circ)=${radToTex(end)}`, `h=${s}${h}=|${z}_{${s}}-${z}_{${h}}|=${radToTex(height)}`],
      note: tr('Вершина {{0}} лежит на оси и является полюсом сферы. Длина перпендикуляра {{1}} равна модулю разности осевых координат.', [
        displayName(apex.name),
        heightLabel,
      ]),
      cues: [
        { kind: 'polygon', points: base.map(({ position }) => position), color: 'a' },
        pointCue(apex),
        pointCue(center),
        { kind: 'segment', from: apex.position, to: center.position, color: 'result', label: heightLabel, dashed: true },
      ],
    },
  };
}

function capReading(
  source: Source,
  geometry: BodyGeometry,
  shape: Shape,
  circle: SectionCircle,
  azimuths: readonly bigint[],
): Reading | null {
  const { scene, resolved, body } = source;
  if (geometry.kind !== 'cylinder' && geometry.kind !== 'cone') return null;
  if (body.kind !== 'cylinder' && body.kind !== 'cone') return null;
  const prism = 'top' in shape;
  const endPoint = geometry.kind === 'cylinder' ? geometry.top : geometry.apex;
  const endId = body.kind === 'cylinder' ? body.top : body.apex;
  const reversed = geometry.kind === 'cylinder' && vEq(circle.center, endPoint);
  if (!reversed && !vEq(circle.center, geometry.base)) return null;
  const axis = vSub(endPoint, geometry.base);
  const shift = reversed ? vSub(geometry.base, endPoint) : axis;
  const radius = radSqrt(circle.radiusSq),
    height = radSqrt(vLenSq(axis));
  if (!radius || !height || !radEq(circle.radiusSq, geometry.radiusSq)) return null;
  const named = (id: string, position: V3) => {
    const point = resolved.byId.get(id);
    return point && { name: point.name, position };
  };
  const center = named(reversed ? endId : body.base, circle.center);
  const far = named(reversed ? body.base : endId, reversed ? geometry.base : endPoint);
  if (!center || !far) return null;

  let pairs: { from: Pt; to: Pt }[] = [];
  if (prism) {
    if (geometry.kind !== 'cylinder' || shape.top.length !== shape.base.length) return null;
    const oppositeCap = reversed ? 'base' : 'top';
    const top = shape.top.map((point) => ({ point, azimuth: authoredAzimuth(scene, body.id, point, oppositeCap) }));
    const corresponding = shape.base.map(
      (a, i) =>
        top.find(
          ({ point, azimuth }) => azimuth !== null && (azimuth - azimuths[i]) % 360n === 0n && vEq(vSub(point.position, a.position), shift),
        )?.point,
    );
    if (!corresponding.every((point) => point !== undefined)) return null;
    const otherCircle = roundCircle(geometry, corresponding);
    if (!otherCircle || !vEq(otherCircle.center, far.position)) return null;
    pairs = shape.base.map((from, i) => ({ from, to: corresponding[i] }));
  } else if (geometry.kind !== 'cone' || shape.apex.id !== endId || !vEq(shape.apex.position, far.position)) return null;

  const evidence = roundDimensionEvidence(scene, body, geometry);
  if (evidence.error || !(evidence.heightGiven || evidence.heightDerived) || !(evidence.radiusGiven || evidence.radiusDerived)) return null;
  const label = displayName(center.name) + displayName(far.name);
  const example = pairs[0];
  const exampleAzimuth = ((azimuths[0] % 360n) + 360n) % 360n;
  const axisCue: Cue = { kind: 'segment', from: center.position, to: far.position, label, color: 'result' };
  const pn = abbreviatedLabel(shape.base.map(({ name }) => displayName(name)));
  const polygon: Cue = { kind: 'polygon', points: shape.base.map(({ position }) => position), color: 'a', label: pn };
  return {
    center,
    radius: 'r',
    height,
    dimensions: evidence.steps.map((step) => ({ ...step, id: `${step.id}-${body.id}` })),
    circle: {
      id: 'polyhedron-round-circle',
      title: tr('Окружность основания {{0}}', [pn]),
      lines: [`r=${radToTex(radius)}`],
      note: tr('Вершины основания лежат на окружности с центром {{0}}. Её плоскость перпендикулярна оси круглого тела.', [
        displayName(center.name),
      ]),
      cues: [
        polygon,
        { ...circle, color: 'b' },
        pointCue(center),
        pointCue(far),
        axisCue,
        ...shape.base.map(pointCue),
        { kind: 'segment', from: center.position, to: shape.base[0].position, label: 'r', color: 'b' },
      ],
    },
    closure: {
      id: 'polyhedron-height',
      title: prism ? tr('Перенос оснований и высота призмы') : tr('Высота пирамиды'),
      lines: [
        ...(example
          ? [
              `\\theta_{${escapeName(example.from.name)}}\\equiv\\theta_{${escapeName(example.to.name)}}\\equiv${exampleAzimuth}^\\circ\\pmod{360^\\circ}`,
              "\\theta_{P_i}\\equiv\\theta_{P_i'}\\pmod{360^\\circ}",
              `\\overrightarrow{P_iP_i'}=\\overrightarrow{${escapeName(center.name)}${escapeName(far.name)}}`,
            ]
          : []),
        `h=${escapeName(center.name)}${escapeName(far.name)}=${radToTex(height)}`,
      ],
      note: prism
        ? tr(
            'Радиусы окружностей равны, а углы отсчитываются от одного направления. Сопоставим вершины Pᵢ и Pᵢ′ с одинаковым угловым направлением. Их радиус-векторы относительно своих центров равны. Поэтому вектор между вершинами равен осевому вектору между центрами, длина которого даёт высоту призмы.',
          )
        : tr(
            'Вершина пирамиды совпадает с вершиной конуса. Её проекция на плоскость основания — центр окружности, поэтому высота пирамиды равна высоте конуса.',
          ),
      cues: [
        polygon,
        pointCue(center),
        pointCue(far),
        axisCue,
        ...(example
          ? [
              { kind: 'polygon' as const, points: pairs.map(({ to }) => to.position), color: 'b' as const },
              pointCue(example.from),
              pointCue(example.to),
              ...pairs.map(({ from, to }, i): Cue => ({
                kind: 'vector',
                from: from.position,
                to: to.position,
                color: 'b',
                ...(i === 0 ? { label: displayName(from.name) + displayName(to.name) } : {}),
              })),
            ]
          : []),
      ],
    },
  };
}

export function coordinateRoundVolume(
  input: SolveInput,
  shapes: readonly Shape[],
  volume: Rad,
  bodyCues: Cue[],
  operations: CoordinateOperations,
  stepId: (id: string) => string,
): SolutionStep[] | null {
  const scene = input.scene;
  if (!scene?.bodies.length || !input.allPoints) return null;
  const resolved = resolveScene(scene);
  const geometries = new Map(resolveBodies(scene, resolved).map(({ id, geometry }) => [id, geometry]));
  for (const shape of shapes) {
    const { base } = shape;
    const others = 'apex' in shape ? [shape.apex] : shape.top;
    if (
      ![...base, ...others].every((point) => {
        const actual = resolved.byId.get(point.id);
        return actual?.position && actual.name === point.name && vEq(point.position, actual.position);
      })
    )
      continue;
    for (const body of scene.bodies) {
      const geometry = geometries.get(body.id);
      if (!geometry) continue;
      const azimuths = base.map((point) => authoredAzimuth(scene, body.id, point));
      if (!azimuths.every((angle) => angle !== null)) continue;
      const step = angularGaps(azimuths);
      if (step === null) continue;
      const circle = roundCircle(geometry, base);
      if (!circle) continue;
      const regular = regularCircleArea(base, circle);
      if (!regular) continue;
      const source = { scene, resolved, body, input };
      const reading =
        geometry.kind === 'sphere' && 'apex' in shape
          ? sphereReading(source, geometry, shape, circle)
          : capReading(source, geometry, shape, circle, azimuths);
      if (!reading) continue;
      const prism = 'top' in shape;
      if (!radEq(volume, radMulRat(radMul(regular.value, reading.height), rat(1, prism ? 1 : 3)))) continue;
      const polygonLabel = abbreviatedLabel(base.map(({ name }) => displayName(name)));
      const areaName = `S_{${abbreviatedName(base.map(({ name }) => escapeName(name)))}}`;
      const areaStep = 'polyhedron-round-base-area';
      const center = reading.center;
      const [first, next] = base;
      const { degrees } = regular;
      // Keep the contour's independently calculated area with the polar argument.
      operations.measureArea(base, regular.vector, stepId(areaStep), areaName);
      return [
        ...reading.dimensions,
        reading.circle,
        {
          id: areaStep,
          title: tr('Площадь основания {{0}}', [polygonLabel]),
          lines: [
            `\\theta_{i+1}-\\theta_i\\equiv${step}^\\circ\\pmod{360^\\circ}`,
            `${areaName}=\\dfrac{${base.length}}{2}${reading.radius}^2\\sin ${degrees}^\\circ`,
            `${areaName}=${productSubstitutionTex([regular.factor, circle.radiusSq])}=${radToTex(regular.value)}`,
          ],
          note: tr(
            'Вдоль контура заданные угловые направления соседних радиусов отличаются на {{0}}°. Равные центральные треугольники заполняют основание. Площадь каждого равна половине произведения двух радиусов на синус угла между ними.',
            [degrees],
          ),
          cues: [
            { kind: 'polygon', points: base.map(({ position }) => position), color: 'a', label: polygonLabel },
            { ...circle, color: 'b' },
            pointCue(center),
            ...base.map(pointCue),
            ...[first, next].map((point): Cue => ({ kind: 'segment', from: center.position, to: point.position, color: 'b' })),
            { kind: 'angle', at: center.position, toward1: first.position, toward2: next.position, label: `${degrees}°`, color: 'b' },
          ],
        },
        reading.closure,
        {
          id: 'polyhedron-volume',
          title: tr('Объём'),
          lines: [
            `V=${prism ? '' : '\\dfrac13'}${areaName}\\cdot h`,
            `V=${prism ? '' : '\\dfrac13\\cdot '}${productSubstitutionTex([regular.value, reading.height])}=${radToTex(volume)}`,
          ],
          note: prism
            ? tr('Объём призмы равен произведению площади основания на высоту.')
            : tr('Объём пирамиды равен трети произведения площади основания на высоту.'),
          cues: bodyCues,
        },
      ];
    }
  }
  return null;
}
