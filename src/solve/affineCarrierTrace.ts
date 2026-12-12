/** Restrict a checked plane meeting to an affine chart on a shared extrusion carrier. */
import { planeFromPoints } from '../geometry/section';
import { tr } from '../i18n/messages';
import { displayName, escapeName, radToTex } from '../math/format';
import { RAD_ONE, RAD_ZERO, radEq, type Rad } from '../math/rad';
import { vAdd, vEq, vNeg, vScale, vSub, type V3 } from '../math/vec3';
import { affineCoefficients, affineDivisionEndpoints, affineSystem, type AffineCoordinates, type AffinePlane } from './affineCoordinates';
import { approximateWidth, freshPointName, linearInT, vectorTex } from './helpers';
import type { Cue, Pt, SolutionStep, SolveInput } from './types';

type Edge = readonly [Pt, Pt];
const symbol = (point: Pt) => escapeName(point.name);
const names = (points: readonly Pt[]) => points.map(({ name }) => displayName(name)).join('');
const letters = (points: readonly Pt[]) => points.map(symbol).join('');
const tuple = (x: string, y: string) => `\\left(${x};\\ ${y}\\right)`;
const pair = (x: Rad, y: Rad): V3 => ({ x, y, z: RAD_ZERO });
const marker = (point: Pt): Cue => ({ kind: 'point', at: point.position, label: displayName(point.name), color: 'aux' });
const segment = ([a, b]: Edge, color: 'a' | 'b' | 'aux'): Cue => ({ kind: 'segment', from: a.position, to: b.position, color });
const row = (items: readonly string[]) => {
  const combined = items.join(',\\quad ');
  return approximateWidth(combined) <= 70 ? [combined] : items;
};

function extrusionSide(input: SolveInput, frame: AffineCoordinates, point: Pt): Edge | undefined {
  const native = frame.extrusionEdges.find((edge) => edge.some(({ id }) => id === point.id));
  if (native) return native;
  const def = affineDivisionEndpoints(input, point.id);
  if (!def) return;
  return frame.extrusionEdges.find(([a, b]) => (a.id === def.a && b.id === def.b) || (a.id === def.b && b.id === def.a));
}

/** A chord in a base supplies a second point of the reference trace if just one reference point lies in the carrier. */
function baseCrossing(
  frame: AffineCoordinates,
  flat: readonly [Edge, Edge],
  reference: readonly Pt[],
  named: readonly Pt[],
  excluded: Pt,
  meeting: Pt,
) {
  for (const layer of [0, 1] as const) {
    const base: Edge = [flat[0][layer], flat[1][layer]];
    const level = layer === 0 ? RAD_ZERO : RAD_ONE;
    const points = reference.filter((point) => radEq(frame.position(point).z, level));
    for (let first = 0; first < points.length; first++)
      for (const end of points.slice(first + 1)) {
        const chord: Edge = [points[first], end];
        const columns = [frame.vector(...base), vNeg(frame.vector(...chord))];
        const offset = frame.vector(base[0], chord[0]);
        const coefficients = affineCoefficients(columns, offset);
        if (!coefficients) continue;
        const at = vAdd(base[0].position, vScale(vSub(base[1].position, base[0].position), coefficients[0]));
        if (vEq(at, excluded.position) || vEq(at, meeting.position)) continue;
        const visible = [...named, ...reference, ...base];
        const existing = visible.find((point) => vEq(at, point.position));
        const point: Pt = existing ?? {
          id: 'affine-reference-base-meeting',
          name: freshPointName([...visible, meeting], ['T', 'X', 'R']),
          position: at,
        };
        const axisEnds = frame.basis.slice(0, 3).map((corner) => frame.extrusionEdges.find(([p]) => p.id === corner.id)![layer]);
        const [origin, x, y] = axisEnds;
        const coordinates = (p: Pt) => {
          const { x, y } = frame.position(p);
          return `${symbol(p)}=${tuple(radToTex(x), radToTex(y))}`;
        };
        const support = [...new Map([...base, ...chord].map((p) => [p.id, p])).values()];
        const opening: SolutionStep = {
          id: 'affine-reference-base-meeting',
          title: tr('Пересечение прямых {{0}} и {{1}} в основании', [names(chord), names(base)]),
          ...(existing ? {} : { defines: displayName(point.name) }),
          lines: [
            `${symbol(point)}=${letters(chord)}\\cap ${letters(base)}`,
            `${symbol(origin)}=(0;0),\\quad \\vec{e}_1=${vectorTex(origin, x)},\\quad \\vec{e}_2=${vectorTex(origin, y)}`,
            ...row(support.map(coordinates)),
            `${vectorTex(base[0], point)}=u\\,${vectorTex(...base)},\\quad ${vectorTex(chord[0], point)}=v\\,${vectorTex(...chord)}`,
            ...row(affineSystem(columns, offset, ['u', 'v'])),
            `u=${radToTex(coefficients[0])}`,
          ],
          note: tr(
            'Прямые {{0}} и {{1}} лежат в одном основании. Первая лежит в плоскости ({{2}}), вторая — в ({{3}}), поэтому их точка пересечения лежит в обеих плоскостях. Находим её из равенства координат.',
            [names(chord), names(base), names(reference), names([flat[0][0], flat[1][0], flat[1][1], flat[0][1]])],
          ),
          cues: [segment(chord, 'a'), segment(base, 'b'), marker(point)],
        };
        return { point, local: pair(coefficients[0], level), opening };
      }
  }
  return undefined;
}

export function affineCarrierTraceMeeting(
  input: SolveInput,
  frame: AffineCoordinates,
  plane: AffinePlane,
  from: Pt,
  to: Pt,
  meeting: Pt,
  t: Rad,
) {
  const given = plane.given;
  const translated = given.form === 'parallel-plane';
  const reference = translated ? given.parallelTo : given.form === 'points' ? given.through : undefined;
  if (reference?.length !== 3) return;
  const native = new Set(frame.extrusionEdges.flat().map(({ id }) => id));
  const hasLocalReading = (point: Pt) => {
    if (native.has(point.id)) return true;
    const division = affineDivisionEndpoints(input, point.id);
    return division && native.has(division.a) && native.has(division.b);
  };
  if (!reference.every(hasLocalReading) || (translated && !hasLocalReading(plane.origin))) return;
  const first = extrusionSide(input, frame, from);
  const second = extrusionSide(input, frame, to);
  const anchor = translated ? extrusionSide(input, frame, plane.origin) : undefined;
  if (!first || !second || first === second || (anchor && anchor !== first && anchor !== second)) return;
  const [a, a1] = first;
  const [b, b1] = second;
  const axes = [frame.vector(a, b), frame.vector(a, a1)] as const;
  if (!vEq(axes[1], frame.vector(b, b1))) return;
  const inCarrier = (p: Pt) => {
    const coefficients = affineCoefficients(axes, frame.vector(a, p));
    return coefficients && pair(coefficients[0], coefficients[1]);
  };
  const start = inCarrier(from);
  const end = inCarrier(to);
  const known = reference.flatMap((point) => {
    const local = inCarrier(point);
    return local ? [{ point, local }] : [];
  });
  if (!start || !end || !known.length || known.length > 2) return;
  const [p, q] = known;
  const onCut = translated ? plane.origin : p.point;
  const through = translated ? inCarrier(onCut) : p.local;
  if (!through) return;
  const named = [...(input.allPoints ?? []), from, to, plane.origin];
  const cutting = q ? undefined : baseCrossing(frame, [first, second], reference, named, p.point, meeting);
  const r = q ?? cutting;
  if (!r) return;
  const direction = vSub(r.local, p.local);
  const globalDirection = vAdd(vScale(axes[0], direction.x), vScale(axes[1], direction.y));
  if (!affineCoefficients(plane.directions, globalDirection)) return;
  const columns = [vSub(end, start), vNeg(direction)];
  const offset = vSub(through, start);
  const checked = affineCoefficients(columns, offset);
  if (!checked || !radEq(checked[0], t)) return;
  const carrier = [a, b, b1, a1];
  const carrierPlane = planeFromPoints(a.position, b.position, a1.position);
  if (!carrierPlane) return;
  const along = (base: V3, vector: V3, parameter: string) =>
    tuple(linearInT(base.x, vector.x, parameter), linearInT(base.y, vector.y, parameter));
  const fixed = (p: Pt, value: V3) => `${symbol(p)}=${tuple(radToTex(value.x), radToTex(value.y))}`;
  const traceName = names([p.point, r.point]);
  const origin = tr('Начало координат в точке {{0}}.', [displayName(a.name)]);
  const tracing = translated
    ? tr(
        'В плоскости ({{0}}) след плоскости ({{1}}) — прямая {{2}}. След заданной параллельной плоскости проходит через {{3}} параллельно {{2}}. Приравниваем координаты точки на этом следе и на отрезке {{4}}.',
        [names(carrier), names(reference), traceName, displayName(onCut.name), names([from, to])],
      )
    : tr(
        'Плоскость ({{0}}) пересекает плоскость ({{1}}) по прямой {{2}}. В базисе плоскости ({{1}}) приравниваем координаты точки на {{2}} и на отрезке {{3}}.',
        [names(reference), names(carrier), traceName, names([from, to])],
      );
  return {
    opening: cutting?.opening,
    lines: [
      `\\vec{b}_1=${vectorTex(a, b)},\\quad \\vec{b}_2=${vectorTex(a, a1)}`,
      ...row([fixed(p.point, p.local), fixed(r.point, r.local)]),
      `${vectorTex(from, meeting)}=t\\,${vectorTex(from, to)},\\quad ${vectorTex(onCut, meeting)}=s\\,${vectorTex(p.point, r.point)}`,
      `${symbol(meeting)}=${along(start, columns[0], 't')}=${along(through, direction, 's')}`,
      ...row(affineSystem(columns, offset, ['t', 's'])),
      `t=${radToTex(t)}`,
    ],
    note: `${origin} ${tracing}`,
    cues: [
      { kind: 'plane' as const, plane: carrierPlane, outline: carrier.map(({ position }) => position), color: 'aux' as const },
      segment([p.point, r.point], 'a'),
      ...(translated ? [segment([onCut, meeting], 'a')] : []),
      ...(cutting ? [marker(cutting.point)] : []),
    ],
  };
}
