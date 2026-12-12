/** A checked base and apex determine the whole boundary, in the same order for ids and positions. */
export function pyramidFaces<T>(base: readonly T[], apex: T): T[][] {
  return [[...base], ...base.map((point, i) => [point, base[(i + 1) % base.length], apex])];
}
