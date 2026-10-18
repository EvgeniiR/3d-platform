/** Exact, step-local witnesses for the radius arguments of circular sections. */
import { displayName } from '../math/format';
import { RAD_ONE, RAD_ZERO, radDiv, radEq, radIsZero, radSign, radSqrt } from '../math/rad';
import { vAdd, vCross, vDot, vIsZero, vLenSq, vScale, vSub } from '../math/vec3';
import type { V3 } from '../math/vec3';
import type { BodyGeometry } from '../model/bodies';
import type { SectionCircle } from '../model/solidSection';
import type { Cue, Pt } from './types';

export interface CircleRadiusWitness {
  readonly point: Pt;
  readonly introduced: boolean;
  /** Reserved for the corresponding point on a cone's base circle. */
  readonly basePointName: string;
}

/** Reuse a genuine given circle point, otherwise construct an exact radius in its plane. */
export function circleRadiusWitness(
  section: SectionCircle,
  selected: readonly Pt[],
  occupied: readonly Pick<Pt, 'name'>[],
): CircleRadiusWitness | null {
  if (vIsZero(section.normal) || radSign(section.radiusSq) <= 0) return null;
  const names = new Set([...occupied, ...selected].map((point) => displayName(point.name)));
  const fresh = (stem: string) => {
    let name = stem,
      index = 0;
    while (names.has(displayName(name))) name = `${stem}${++index}`;
    names.add(displayName(name));
    return name;
  };
  const onCircle = selected.find((point) => {
    const arm = vSub(point.position, section.center);
    return radIsZero(vDot(arm, section.normal)) && radEq(vLenSq(arm), section.radiusSq);
  });
  if (onCircle) return { point: onCircle, introduced: false, basePointName: fresh('X') };
  // The choice is a construction, not a distinguished meridian of the body (D-083).
  for (const axis of [
    { x: RAD_ONE, y: RAD_ZERO, z: RAD_ZERO },
    { x: RAD_ZERO, y: RAD_ONE, z: RAD_ZERO },
    { x: RAD_ZERO, y: RAD_ZERO, z: RAD_ONE },
  ]) {
    const direction = vCross(section.normal, axis);
    if (vIsZero(direction)) continue;
    const ratio = radDiv(section.radiusSq, vLenSq(direction));
    const factor = ratio && radSqrt(ratio);
    if (!factor) continue;
    const name = fresh('X');
    return {
      point: { id: `section-witness-${name}`, name, position: vAdd(section.center, vScale(direction, factor)) },
      introduced: true,
      basePointName: fresh('X'),
    };
  }
  return null;
}

export function sphereRadiusWitnessCues(
  body: Extract<BodyGeometry, { kind: 'sphere' }>,
  center: V3,
  centerName: string,
  witness: CircleRadiusWitness,
  bodyCenterName?: string,
): Cue[] {
  const x = witness.point.position;
  const cues: Cue[] = [
    { kind: 'point', at: body.center, label: bodyCenterName && displayName(bodyCenterName), color: 'aux' },
    { kind: 'point', at: center, label: displayName(centerName), color: 'aux' },
    { kind: 'point', at: x, label: displayName(witness.point.name), color: 'a' },
    { kind: 'segment', from: body.center, to: x, color: 'a', label: 'r' },
    { kind: 'segment', from: center, to: x, color: 'result', label: 'R' },
  ];
  if (!vIsZero(vSub(body.center, center)))
    cues.push(
      { kind: 'segment', from: body.center, to: center, color: 'aux', label: 'd' },
      { kind: 'angle', at: center, toward1: body.center, toward2: x, color: 'result' },
    );
  return cues;
}

/** The same generator and meridian contain both right triangles; no second arbitrary radius. */
export function coneRadiusWitnessCues(
  body: Extract<BodyGeometry, { kind: 'cone' }>,
  center: V3,
  centerName: string,
  ratio: NonNullable<ReturnType<typeof radDiv>>,
  witness: CircleRadiusWitness,
): Cue[] | null {
  if (radSign(ratio) <= 0 || vIsZero(vSub(body.apex, body.base))) return null;
  const inverse = radDiv(RAD_ONE, ratio);
  if (!inverse) return null;
  const x = witness.point.position;
  const basePoint = vAdd(body.base, vScale(vSub(x, center), inverse));
  return [
    { kind: 'plane', plane: { point: body.base, normal: vCross(vSub(body.apex, body.base), vSub(basePoint, body.base)) }, color: 'aux' },
    { kind: 'polygon', points: [body.apex, body.base, basePoint], color: 'a', filled: false },
    { kind: 'polygon', points: [body.apex, center, x], color: 'b', filled: false },
    { kind: 'segment', from: body.base, to: basePoint, color: 'a', label: 'r' },
    { kind: 'segment', from: center, to: x, color: 'b', label: 'R' },
    { kind: 'segment', from: body.base, to: body.apex, color: 'a', label: 'h' },
    { kind: 'segment', from: center, to: body.apex, color: 'b', label: 'h₁' },
    { kind: 'point', at: center, label: displayName(centerName), color: 'aux' },
    { kind: 'point', at: x, label: displayName(witness.point.name), color: 'b' },
    { kind: 'point', at: basePoint, label: displayName(witness.basePointName), color: 'a' },
    { kind: 'angle', at: body.base, toward1: body.apex, toward2: basePoint, color: 'a' },
    { kind: 'angle', at: center, toward1: body.apex, toward2: x, color: 'b' },
  ];
}
