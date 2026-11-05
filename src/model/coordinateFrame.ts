import { tr } from '../i18n/messages';
import { RAD_ZERO } from '../math/rad';
import { v3int, type V3 } from '../math/vec3';

/**
 * The rectangular coordinate frame of the space as a vocabulary: the axes Ox, Oy, Oz and the
 * coordinate planes Oxy, Oyz, Ozx. The frame belongs to every scene (D-102); a definition names
 * an axis or a plane by these codes, and the codes are what a document stores. Labels exist only
 * here: they are mathematical notation, not translated. Pure; imports only `math/`.
 */

export type CoordinateAxis = 'x' | 'y' | 'z';
export type CoordinatePlane = 'xy' | 'yz' | 'zx';

export const COORDINATE_AXES: readonly CoordinateAxis[] = ['x', 'y', 'z'];
export const COORDINATE_PLANES: readonly CoordinatePlane[] = ['xy', 'yz', 'zx'];

/** The exact unit vector along an axis. */
export function axisDirection(axis: CoordinateAxis): V3 {
  return axis === 'x' ? v3int(1, 0, 0) : axis === 'y' ? v3int(0, 1, 0) : v3int(0, 0, 1);
}

/** The axis perpendicular to a coordinate plane: Oxy → Oz, Oyz → Ox, Ozx → Oy. */
export function planeNormalAxis(plane: CoordinatePlane): CoordinateAxis {
  return plane === 'xy' ? 'z' : plane === 'yz' ? 'x' : 'y';
}

/** The coordinate plane perpendicular to an axis: Oz → Oxy, Ox → Oyz, Oy → Ozx. */
export function planePerpendicularTo(axis: CoordinateAxis): CoordinatePlane {
  return axis === 'z' ? 'xy' : axis === 'x' ? 'yz' : 'zx';
}

/** The two axes that lie in a coordinate plane, in the order its name spells them. */
export function planeAxes(plane: CoordinatePlane): readonly [CoordinateAxis, CoordinateAxis] {
  return plane === 'xy' ? ['x', 'y'] : plane === 'yz' ? ['y', 'z'] : ['z', 'x'];
}

/** The foot of the perpendicular from `p` to an axis: the other two coordinates become zero. */
export function axisFoot(p: V3, axis: CoordinateAxis): V3 {
  return { x: axis === 'x' ? p.x : RAD_ZERO, y: axis === 'y' ? p.y : RAD_ZERO, z: axis === 'z' ? p.z : RAD_ZERO };
}

/** The foot of the perpendicular from `p` to a coordinate plane: the coordinate along its normal becomes zero. */
export function planeFoot(p: V3, plane: CoordinatePlane): V3 {
  const normal = planeNormalAxis(plane);
  return { x: normal === 'x' ? RAD_ZERO : p.x, y: normal === 'y' ? RAD_ZERO : p.y, z: normal === 'z' ? RAD_ZERO : p.z };
}

/** What a point is projected onto: one of the axes or one of the coordinate planes. */
export type FrameTarget = { kind: 'axis'; axis: CoordinateAxis } | { kind: 'plane'; plane: CoordinatePlane };

/** The foot of the perpendicular from `p` to the target. */
export function frameFoot(p: V3, target: FrameTarget): V3 {
  return target.kind === 'axis' ? axisFoot(p, target.axis) : planeFoot(p, target.plane);
}

export function axisLabel(axis: CoordinateAxis): 'Ox' | 'Oy' | 'Oz' {
  return axis === 'x' ? 'Ox' : axis === 'y' ? 'Oy' : 'Oz';
}

/** The name of a coordinate plane the way the textbook writes it: Oxy, Oyz, Ozx. */
export function coordinatePlaneLabel(plane: CoordinatePlane): 'Oxy' | 'Oyz' | 'Ozx' {
  return plane === 'xy' ? 'Oxy' : plane === 'yz' ? 'Oyz' : 'Ozx';
}

/** «Ось абсцисс» and its kin: what the axis is called as a noun. */
export function axisNoun(axis: CoordinateAxis): string {
  return axis === 'x' ? tr('ось абсцисс') : axis === 'y' ? tr('ось ординат') : tr('ось аппликат');
}

/** «Абсцисса» and its kin: what the coordinate along the axis is called. */
export function coordinateNoun(axis: CoordinateAxis): string {
  return axis === 'x' ? tr('абсцисса') : axis === 'y' ? tr('ордината') : tr('аппликата');
}

/** «на оси Ox» / «в плоскости Oxy»: where a point lies when it is its own projection. */
export function frameTargetPlace(target: FrameTarget): string {
  return target.kind === 'axis'
    ? tr('на оси {{0}}', [axisLabel(target.axis)])
    : tr('в плоскости {{0}}', [coordinatePlaneLabel(target.plane)]);
}

/** «на ось Ox» / «на плоскость Oxy»: what a projection is made onto. */
export function frameTargetOnto(target: FrameTarget): string {
  return target.kind === 'axis'
    ? tr('на ось {{0}}', [axisLabel(target.axis)])
    : tr('на плоскость {{0}}', [coordinatePlaneLabel(target.plane)]);
}
