/** An affine plane meeting the three axes has an equation in intercept form. */
import { tr } from '../i18n/messages';
import { displayName, escapeName, linearFormTex, radToTex, toSmallestIntegers, valueInContextTex } from '../math/format';
import { RAD_ONE, type Rad, radDiv, radEq, radFromInt, radIsZero, radMul, radSub, radSum } from '../math/rad';
import { vIsZero } from '../math/vec3';
import type { AffineCoordinates } from './affineCoordinates';
import { signedSumTex, substitutedTerm, vectorTex } from './helpers';
import type { GivenPlane, Pt, SolutionStep, SolveInput } from './types';

const axes = ['x', 'y', 'z'] as const;

/** Choose the vertex from which the statement locates the three intercepts. The resulting
 * basis and each point's coordinates are still justified by the ordinary affine derivation. */
export function interceptOrigin(input: SolveInput, plane: GivenPlane, ends: readonly Pt[]): Pt | undefined {
  const vertices = input.scene?.points.filter((p) => p.role === 'vertex');
  if (vertices?.length !== 4 || plane.form !== 'points' || plane.through.length !== 3) return undefined;
  const vertexIds = new Set(vertices.map((p) => p.id));
  return ends.find((end) => {
    if (!vertexIds.has(end.id)) return false;
    const interceptEnds = plane.through.map(({ id }) => {
      if (id === end.id) return undefined;
      if (vertexIds.has(id)) return id;
      const def = input.scene?.points.find((p) => p.id === id)?.def;
      if (!def || (def.kind !== 'midpoint' && def.kind !== 'ratio' && def.kind !== 'on-line')) return undefined;
      return def.a === end.id ? def.b : def.b === end.id ? def.a : undefined;
    });
    return new Set(interceptEnds).size === 3 && interceptEnds.every((id) => id !== undefined && vertexIds.has(id));
  });
}

export function interceptMeeting(
  frame: AffineCoordinates,
  plane: GivenPlane,
  origin: Pt,
  from: Pt,
  to: Pt,
  meeting: Pt,
  fraction: Rad,
): Pick<SolutionStep, 'note' | 'lines'> | null {
  if (!vIsZero(frame.position(origin))) return null;
  const intercepts = plane.through.map((p) => frame.position(p));
  const reciprocal: Rad[] = [];
  for (const axis of axes) {
    const intercept = intercepts.find((p) => !radIsZero(p[axis]) && axes.every((other) => other === axis || radIsZero(p[other])));
    const coefficient = intercept && radDiv(RAD_ONE, intercept[axis]);
    if (!coefficient) return null;
    reciprocal.push(coefficient);
  }
  const normalized = toSmallestIntegers([...reciprocal, RAD_ONE]);
  if (!normalized) return null;
  const [x, y, z, rhs] = normalized;
  const forward = origin.id === from.id;
  const far = forward ? to : from;
  const farPosition = frame.position(far);
  const weights = axes.map((_, i) => radFromInt(normalized[i]));
  const sum = radSum(...axes.map((axis, i) => radMul(weights[i], farPosition[axis])));
  const rayShare = forward ? fraction : radSub(RAD_ONE, fraction);
  if (radIsZero(sum) || !radEq(radMul(sum, rayShare), radFromInt(rhs))) return null;
  const factor = forward ? 't' : '(1-t)';
  const substitution = axes.every((axis) => radEq(farPosition[axis], farPosition.x))
    ? `${valueInContextTex(farPosition.x, 'factor')}\\left(${signedSumTex(weights.map((weight) => substitutedTerm(weight)))}\\right)`
    : `\\left(${signedSumTex(axes.flatMap((axis, i) => (radIsZero(farPosition[axis]) ? [] : [substitutedTerm(farPosition[axis], weights[i])])))}\\right)`;
  const prefix = (point: Pt) => escapeName(point.name);
  return {
    lines: [
      `${linearFormTex(x, y, z, 0n)}=${rhs}`,
      `t=\\dfrac{${prefix(from)}${prefix(meeting)}}{${prefix(from)}${prefix(to)}},\\quad ${vectorTex(origin, meeting)}=${factor}${vectorTex(origin, far)}`,
      `${factor}\\cdot ${substitution}=${rhs}`,
      `${valueInContextTex(sum, 'factor')}${factor}=${rhs},\\quad t=${radToTex(fraction)}`,
    ],
    note: tr(
      'Точки {{0}} лежат на разных осях. В уравнении плоскости с правой частью 1 коэффициенты обратны их ненулевым координатам. Приводим уравнение к целым коэффициентам и подставляем координаты {{1}}, пропорциональные координатам {{2}}.',
      [plane.through.map((p) => displayName(p.name)).join(', '), displayName(meeting.name), displayName(far.name)],
    ),
  };
}
