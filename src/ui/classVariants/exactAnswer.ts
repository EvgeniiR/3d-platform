/**
 * Solver answers append an optional companion with a top-level `\\approx`.
 * Keep the complete exact prefix, including equalities and dimensional factors;
 * an approximation inside a TeX group is part of that expression, not a companion.
 */
export function exactVariantAnswer(tex: string): string {
  let depth = 0;
  for (let index = 0; index < tex.length; index++) {
    if (tex[index] === '\\') {
      if (depth === 0 && tex.startsWith('\\approx', index) && !/[A-Za-z]/.test(tex[index + 7] ?? '')) {
        const exact = tex.slice(0, index).trimEnd();
        return exact || tex;
      }
      if (tex[index + 1] === '{' || tex[index + 1] === '}') index++;
    } else if (tex[index] === '{') depth++;
    else if (tex[index] === '}') depth = Math.max(0, depth - 1);
  }
  return tex;
}
