import { tr } from '../i18n/messages';
import { displayName, escapeName, radToTex, valueInContextTex } from '../math/format';
import { ExprError, parseExact, sinDeg } from '../math/parse';
import { radAbs, radAsRat, radEq, radFromInt, radIsZero, radMul, radMulRat, radSqrt, radSub, type Rad } from '../math/rad';
import { rat } from '../math/rational';
import { vEq, vLen, vMid, vSub, vTriple } from '../math/vec3';
import { resolveBodyGeometry } from '../model/bodies';
import { bodySurfacePoint, type BodySurfaceDef } from '../model/bodySurface';
import { resolveScene } from '../model/resolveScene';
import { factorTex, vectorTex } from './helpers';
import { roundDimensionEvidence } from './roundDimensions';
import type { Cue, CueColor, Pt, SolutionStep, SolveInput } from './types';

type RimAngle = Extract<BodySurfaceDef, { kind: 'rim-angle' }>;

/** The opposite edges of the tetrahedron are diameters of two caps of the same cylinder. */
export function coordinateRoundTetrahedron(input: SolveInput, points: readonly Pt[], volume: Rad, bodyCues: Cue[]): SolutionStep[] | null {
  const { scene, allPoints } = input;
  if (!scene || !allPoints || points.length !== 4) return null;
  const definitions = new Map(scene.points.map(({ id, def }) => [id, def]));
  const rims = points.map(({ id }) => definitions.get(id));
  const firstRim = rims[0];
  if (firstRim?.kind !== 'rim-angle' || !rims.every((def): def is RimAngle => def?.kind === 'rim-angle' && def.bodyId === firstRim.bodyId))
    return null;
  const body = scene.bodies.find(({ id }) => id === firstRim.bodyId);
  if (body?.kind !== 'cylinder') return null;
  const { byId } = resolveScene(scene);
  const geometry = resolveBodyGeometry(body, (id) => byId.get(id)?.position ?? 'Missing cylinder reference');
  if (typeof geometry === 'string' || geometry.kind !== 'cylinder') return null;

  try {
    const vertices = points.map((point, index) => ({ point, rim: rims[index], angle: parseExact(rims[index].angle) }));
    if (
      vertices.some(({ point, rim }) => {
        const certified = bodySurfacePoint(geometry, rim);
        return typeof certified === 'string' || !vEq(certified, point.position);
      })
    )
      return null;
    const lower = vertices.filter(({ rim }) => rim.cap === 'base');
    const upper = vertices.filter(({ rim }) => rim.cap === 'top');
    if (lower.length !== 2 || upper.length !== 2) return null;
    const [{ point: a }, { point: c }] = lower;
    const [{ point: b }, { point: d }] = upper;
    if (!vEq(vMid(a.position, c.position), geometry.base) || !vEq(vMid(b.position, d.position), geometry.top)) return null;

    const axis = vSub(geometry.top, geometry.base);
    const height = vLen(axis);
    const radius = radSqrt(geometry.radiusSq);
    const turn = radSub(upper[0].angle, lower[0].angle);
    const degrees = radAsRat(turn);
    if (!height || !radius || !degrees) return null;
    const sine = sinDeg(degrees);
    const determinant = radMulRat(radMul(radMul(geometry.radiusSq, height), sine), rat(4n));
    const u = vSub(c.position, a.position),
      v = vSub(d.position, b.position),
      w = vSub(b.position, a.position);
    if (radIsZero(determinant) || !radEq(determinant, vTriple(u, v, w)) || !radEq(radMulRat(radAbs(determinant), rat(1n, 6n)), volume))
      return null;

    const dimensions = roundDimensionEvidence(scene, body, geometry);
    if (dimensions.error || !(dimensions.radiusGiven || dimensions.radiusDerived) || !(dimensions.heightGiven || dimensions.heightDerived))
      return null;

    const edgeCue = (from: Pt, to: Pt, color: CueColor): Cue => ({
      kind: 'vector',
      from: from.position,
      to: to.position,
      color,
      label: displayName(from.name) + displayName(to.name),
    });
    const axisCue: Cue = { kind: 'segment', from: geometry.base, to: geometry.top, label: 'h', color: 'result', dashed: true };
    const label = (point: Pt) => `\\theta_{${escapeName(point.name)}}`;
    const angleRows = [lower, upper].map((pair) =>
      pair.map(({ point, angle }) => `${label(point)}=${radToTex(angle)}^\\circ`).join(',\\quad '),
    );
    const diameter = radMul(radFromInt(2n), radius);
    const directions = [edgeCue(a, c, 'a'), edgeCue(b, d, 'b'), axisCue];
    return [
      ...dimensions.steps.map((step) => ({ ...step, id: `${step.id}-${body.id}` })),
      {
        id: 'polyhedron-cap-diameters',
        title: tr('Диаметры в основаниях'),
        lines: [
          ...angleRows,
          `\\theta=${label(b)}-${label(a)}=${radToTex(turn)}^\\circ`,
          `\\vec u=${vectorTex(a, c)},\\quad \\vec v=${vectorTex(b, d)}`,
          `|\\vec u|=|\\vec v|=2r=${radToTex(diameter)}`,
        ],
        note: tr(
          'В обоих основаниях углы отсчитываются от одного направления. В каждой паре углы отличаются на пол-оборота, поэтому оба ребра — диаметры. Первую ось направляем по нижнему диаметру, третью — вдоль оси цилиндра от нижнего основания к верхнему.',
        ),
        cues: [
          { kind: 'circle', center: geometry.base, normal: axis, radiusSq: geometry.radiusSq, color: 'a' },
          { kind: 'circle', center: geometry.top, normal: axis, radiusSq: geometry.radiusSq, color: 'b' },
          ...directions,
          ...points.map((point): Cue => ({ kind: 'point', at: point.position, label: displayName(point.name), color: 'aux' })),
        ],
      },
      {
        id: 'polyhedron-cap-tetrahedron-volume',
        title: tr('Объём тетраэдра по определителю'),
        lines: [
          `\\vec w=${vectorTex(a, b)},\\quad ${vectorTex(a, d)}=\\vec w+\\vec v`,
          'V=\\dfrac{\\left|\\det(\\vec u,\\vec w,\\vec w+\\vec v)\\right|}{6}=\\dfrac{|\\Delta|}{6}',
          '\\Delta=\\det(\\vec u,\\vec v,\\vec w)',
          '\\Delta=\\begin{vmatrix}2r&0&0\\\\2r\\cos\\theta&2r\\sin\\theta&0\\\\w_1&w_2&h\\end{vmatrix}',
          '\\Delta=4r^2h\\sin\\theta',
          `\\Delta=4\\cdot ${valueInContextTex(radius, 'power-base')}^2\\cdot ${factorTex(height)}\\cdot ${factorTex(sine)}=${radToTex(determinant)}`,
          `V=\\dfrac{${radToTex(radAbs(determinant))}}{6}=${radToTex(volume)}`,
        ],
        note: tr(
          'Берём три ребра из одной вершины. Линейность определителя позволяет заменить сумму на вектор верхнего диаметра, а перестановка меняет только знак. У вектора между основаниями третья координата равна высоте, и только она входит в разложение определителя.',
        ),
        cues: [...bodyCues, ...directions, edgeCue(a, b, 'aux'), edgeCue(a, d, 'aux')],
      },
    ];
  } catch (error) {
    if (error instanceof ExprError) return null;
    throw error;
  }
}
