/** Minimum cosine between the final sheet normal and the viewing direction. */
export const FOLD_VIEW_MIN_NORMAL_SHARE = 0.5;

export type Direction3 = readonly [number, number, number];

function normalize(value: Direction3): [number, number, number] | null {
  const length = Math.hypot(value[0], value[1], value[2]);
  if (!Number.isFinite(length) || length <= 1e-12) return null;
  return [value[0] / length, value[1] / length, value[2] / length];
}

/**
 * Keep a final net readable without discarding the teacher's tangential orientation.
 * Readable inputs are returned normalized and otherwise unchanged. An edge-on input is
 * lifted only as far as the threshold, towards the side of the sheet already nearest
 * to the camera; its normalized tangential component keeps its direction.
 */
export function readableFoldDirection(
  direction: Direction3,
  sheetNormal: Direction3,
  minimum = FOLD_VIEW_MIN_NORMAL_SHARE,
): [number, number, number] | null {
  const view = normalize(direction);
  const normal = normalize(sheetNormal);
  if (!view || !normal || !Number.isFinite(minimum) || minimum < 0 || minimum >= 1) return null;
  const dot = view[0] * normal[0] + view[1] * normal[1] + view[2] * normal[2];
  if (Math.abs(dot) >= minimum) return view;

  const tangent: [number, number, number] = [
    view[0] - normal[0] * dot,
    view[1] - normal[1] * dot,
    view[2] - normal[2] * dot,
  ];
  const tangentLength = Math.hypot(...tangent);
  const normalShare = dot < 0 ? -minimum : minimum;
  const tangentShare = Math.sqrt(1 - minimum * minimum);
  if (tangentLength <= 1e-12) {
    return [normal[0] * Math.sign(dot || 1), normal[1] * Math.sign(dot || 1), normal[2] * Math.sign(dot || 1)];
  }
  return [
    tangent[0] * tangentShare / tangentLength + normal[0] * normalShare,
    tangent[1] * tangentShare / tangentLength + normal[1] * normalShare,
    tangent[2] * tangentShare / tangentLength + normal[2] * normalShare,
  ];
}
