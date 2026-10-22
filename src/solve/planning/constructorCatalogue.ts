/** Freeze the exact constructors a prepared snapshot admits; enumeration never invents parameters. */
import { radAsRat } from '../../math/rad';
import { compare, immutable, stableKey } from '../claim/identity';
import { definitionParents } from '../claim/truth';
import type { Placement, PointRecord, ProofSnapshot } from '../claim/types';
export const SECTION_CONSTRUCTOR_LIMITS: Readonly<{ auxiliaries: number; depth: number; enumeration: number }> = Object.freeze({
  auxiliaries: 8,
  depth: 8,
  enumeration: 128,
});
export interface ConstructorCatalogue {
  readonly manifest: 'section-fixed-constructors-v1';
  /** Exact definitions, including rational parameters, are already part of snapshot identity. */
  readonly entries: readonly string[];
  readonly limits: typeof SECTION_CONSTRUCTOR_LIMITS;
}
type ConstructorRejection = 'auxiliaries' | 'depth' | 'enumeration' | 'unsupported-definition' | 'missing-parent' | 'cycle';
export function freezeConstructorCatalogue(
  base: ProofSnapshot,
  auxiliaries: Readonly<Record<string, PointRecord>>,
  corners: readonly Placement[],
  limits = SECTION_CONSTRUCTOR_LIMITS,
):
  | { readonly ok: true; readonly catalogue: ConstructorCatalogue; readonly examined: number; readonly depth: number }
  | { readonly ok: false; readonly reason: ConstructorRejection; readonly examined: number } {
  for (const value of Object.values(limits)) if (!Number.isInteger(value) || value < 0) throw Error('Invalid constructor limit');
  const entries = Object.keys(auxiliaries).sort(compare),
    goalCorners = new Set(corners.map((c) => c.point));
  let examined = 0;
  if (entries.filter((p) => !goalCorners.has(p)).length > limits.auxiliaries) return { ok: false, reason: 'auxiliaries', examined };
  const depths = new Map<string, number>(),
    active = new Set<string>();
  let reason: ConstructorRejection | undefined;
  function visit(point: string): number {
    if (depths.has(point)) return depths.get(point)!;
    if (base.points[point]) {
      if (auxiliaries[point] && stableKey(auxiliaries[point]) !== stableKey(base.points[point])) reason = 'unsupported-definition';
      return 0;
    }
    if (active.has(point)) {
      reason = 'cycle';
      return 0;
    }
    const record = auxiliaries[point];
    if (!record) {
      reason = 'missing-parent';
      return 0;
    }
    if (examined >= limits.enumeration) {
      reason = 'enumeration';
      return 0;
    }
    examined++;
    const definition = record.definition;
    if (
      record.origin !== 'auxiliary' ||
      definition.kind === 'fixed' ||
      definition.kind === 'authored-intersection' ||
      definition.kind === 'face-center' ||
      (definition.kind === 'division' && !radAsRat(definition.t))
    ) {
      reason = 'unsupported-definition';
      return 0;
    }
    active.add(point);
    let depth = 1;
    for (const parent of definitionParents(definition)) {
      depth = Math.max(depth, 1 + visit(parent));
      if (reason) break;
    }
    active.delete(point);
    if (depth > limits.depth) reason = 'depth';
    depths.set(point, depth);
    return depth;
  }
  let depth = 0;
  for (const point of entries) {
    depth = Math.max(depth, visit(point));
    if (reason) break;
  }
  return reason
    ? { ok: false, reason, examined }
    : immutable({ ok: true, catalogue: { manifest: 'section-fixed-constructors-v1', entries, limits }, examined, depth });
}
