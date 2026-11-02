/** Mathematical compatibility is independent of display names, unused eligible objects and research allowances. */
import { stableKey } from './identity';
import type { PointRecord, ProofSnapshot } from './types';

export const mathematicalPoint = (record: PointRecord) => ({ origin: record.origin, definition: record.definition });
export const mathematicalPlane = (record: ProofSnapshot['planes'][string]) =>
  'triple' in record ? { triple: [...record.triple].sort() } : record;

/** This key locates a source job; the current authenticated source still validates every adoption. */
export function mathematicalSourceIdentity(snapshot: ProofSnapshot): string {
  return stableKey({
    figure: snapshot.figure,
    points: Object.fromEntries(Object.entries(snapshot.points).map(([id, record]) => [id, mathematicalPoint(record)])),
    planes: Object.fromEntries(Object.entries(snapshot.planes).map(([id, record]) => [id, mathematicalPlane(record)])),
    sources: snapshot.sources,
    selected: snapshot.admission?.selected,
    question: snapshot.admission?.question,
  });
}

/** Only freshly admitted figure sources opt into this contract; legacy and section frames remain fixed. */
export function compatibleSourceExtension(previous: ProofSnapshot, next: ProofSnapshot): boolean {
  if (previous.admission?.lifecycle !== 'definition-arena-v1' || next.admission?.lifecycle !== 'definition-arena-v1') return false;
  return preservesOriginalMathematics(previous, next);
}

/** A family extends its certificate inventory without replacing original givens or existing carriers. */
export function preservesOriginalMathematics(previous: ProofSnapshot, next: ProofSnapshot): boolean {
  if (
    stableKey(previous.figure) !== stableKey(next.figure) ||
    stableKey(previous.admission?.question) !== stableKey(next.admission?.question)
  )
    return false;
  for (const [id, record] of Object.entries(previous.points))
    if (!next.points[id] || stableKey(mathematicalPoint(next.points[id])) !== stableKey(mathematicalPoint(record))) return false;
  for (const [id, record] of Object.entries(previous.sources)) if (stableKey(next.sources[id]) !== stableKey(record)) return false;
  for (const [id, record] of Object.entries(previous.planes))
    if (!next.planes[id] || stableKey(mathematicalPlane(next.planes[id])) !== stableKey(mathematicalPlane(record))) return false;
  return true;
}
