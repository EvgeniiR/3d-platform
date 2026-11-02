/** A bounded screen search asks the ordinary picker; it never invents picking rules. */
export type PracticeScreenPoint = readonly [number, number];

export function findPracticeSpot(
  from: PracticeScreenPoint,
  to: PracticeScreenPoint,
  width: number,
  height: number,
  accepts: (point: PracticeScreenPoint) => boolean,
): PracticeScreenPoint | null {
  // Clip the drawn span to the canvas, leaving room for the visible 48 px ring.
  const inset = 24;
  if (width <= inset * 2 || height <= inset * 2) return null;
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  let low = 0;
  let high = 1;
  for (const [origin, delta, min, max] of [
    [from[0], dx, inset, width - inset],
    [from[1], dy, inset, height - inset],
  ]) {
    if (Math.abs(delta) < 1e-9) {
      if (origin < min || origin > max) return null;
    } else {
      const a = (min - origin) / delta;
      const b = (max - origin) / delta;
      low = Math.max(low, Math.min(a, b));
      high = Math.min(high, Math.max(a, b));
    }
  }
  if (low > high) return null;
  const length = Math.hypot(dx, dy) * (high - low);
  // Short crowded lines get pixel spacing; long spans share a fixed query budget.
  // Exhaustion means no verified candidate, not that selecting the line is impossible.
  const count = Math.max(1, Math.min(256, Math.ceil(length)));
  const at = (index: number): PracticeScreenPoint => {
    const share = low + ((high - low) * index) / count;
    return [from[0] + dx * share, from[1] + dy * share];
  };
  const answers = new Map<number, boolean>();
  const accepted = (index: number): boolean => {
    if (!answers.has(index)) answers.set(index, accepts(at(index)));
    return answers.get(index)!;
  };
  // Prefer a location with four pixels of verified space on either side. Retain a
  // narrow success only as a last resort; the named selection remains available.
  let narrow: PracticeScreenPoint | null = null;
  const middle = Math.floor(count / 2);
  for (let offset = 0; offset <= count; offset++) {
    const index = middle + (offset % 2 ? Math.ceil(offset / 2) : -offset / 2);
    if (index < 0 || index > count) continue;
    const point = at(index);
    if (!accepted(index)) continue;
    narrow ??= point;
    const reach = length > 0 ? Math.ceil((4 * count) / length) : count + 1;
    if (index >= reach && index + reach <= count && accepted(index - reach) && accepted(index + reach)) return point;
  }
  return narrow;
}
