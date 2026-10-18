/** Retained school trace configurations: original definitions select roles, never proof facts. */
import { RAD_ONE, radDiv, radEq, radFromInt, radMul, radSign, radSub, type Rad } from '../../math/rad';
import { canonicalLine, compare, immutable, stableKey } from '../claim/identity';
import { figureFaces } from '../claim/sectionTruth';
import type { LineRef, PlaneRecord, ProofSnapshot, Triple } from '../claim/types';

type BoxRoles = Readonly<Record<'A' | 'B' | 'C' | 'D' | 'A1' | 'B1' | 'C1' | 'D1', string>>;
type BoundarySlot = { readonly point: string } | { readonly edge: LineRef };
type Common = {
  readonly family: 'trace-section';
  readonly boundary: readonly BoundarySlot[];
  readonly auxiliaries: 3;
};
export type TraceSectionCapability = Common &
  (
    | {
        readonly orbit: 'box-three-edge-trapezoid';
        readonly roles: BoxRoles & Readonly<Record<'K' | 'L' | 'M', string>>;
        readonly goalCorners: 1;
      }
    | { readonly orbit: 'box-vertex-parallel-diagonal'; readonly roles: BoxRoles & Readonly<Record<'M', string>>; readonly goalCorners: 1 }
    | {
        readonly orbit: 'prism-two-parallel-lines';
        readonly roles: Readonly<Record<'A' | 'B' | 'C' | 'A1' | 'B1' | 'C1' | 'M' | 'N', string>>;
        readonly goalCorners: 1;
      }
    | {
        readonly orbit: 'box-vertex-parallel-plane';
        readonly roles: BoxRoles & Readonly<Record<'E' | 'K', string>>;
        readonly goalCorners: 3;
      }
    | {
        readonly orbit: 'tetrahedron-three-edge-menelaus';
        readonly roles: Readonly<Record<'A' | 'B' | 'C' | 'D' | 'M' | 'N' | 'K', string>>;
        readonly goalCorners: 1;
      }
  );
const sameLine = (a: LineRef, b: LineRef) => stableKey(canonicalLine(a)) === stableKey(canonicalLine(b));
const sameSet = (a: readonly string[], b: readonly string[]) => stableKey([...a].sort()) === stableKey([...b].sort());
function share(snapshot: ProofSnapshot, point: string, a: string, b: string): Rad | null {
  const record = snapshot.points[point];
  if (record?.origin !== 'given' || record.definition.kind !== 'division') return null;
  const d = record.definition,
    t = d.a === a && d.b === b ? d.t : d.a === b && d.b === a ? radSub(RAD_ONE, d.t) : null;
  return t && radSign(t) > 0 && radSign(radSub(RAD_ONE, t)) > 0 ? t : null;
}
const interior = (t: Rad | null): t is Rad => !!t && radSign(t) > 0 && radSign(radSub(RAD_ONE, t)) > 0;
const half = radDiv(RAD_ONE, radFromInt(2))!;

/** All role choices come from native topology and selected authored relative definitions. */
export function traceSectionCapability(snapshot: ProofSnapshot, record: PlaneRecord): TraceSectionCapability | null {
  if (snapshot.section?.kind !== 'section' || !snapshot.figure) return null;
  const candidates: TraceSectionCapability[] = [],
    common = { family: 'trace-section' as const, auxiliaries: 3 as const },
    figure = snapshot.figure;
  if (figure.kind === 'box') {
    const faces = figureFaces(figure),
      neighbors = (point: string) =>
        new Set(faces.flatMap((face) => face.flatMap((p, i) => (p === point ? [face[(i + 1) % 4], face[(i + 3) % 4]] : []))));
    for (const face of faces)
      for (let at = 0; at < 4; at++)
        for (const step of [1, -1]) {
          const [A, B, C, D] = [0, 1, 2, 3].map((i) => face[(at + step * i + 4) % 4]),
            [A1, B1, C1, D1] = [A, B, C, D].map((p) => [...neighbors(p)].find((q) => !face.includes(q))!),
            roles = { A, B, C, D, A1, B1, C1, D1 };
          if ('triple' in record) {
            const anchors = record.triple,
              K = anchors.find((p) => share(snapshot, p, A1, D1)),
              L = anchors.find((p) => share(snapshot, p, D1, C1)),
              M = anchors.find((p) => share(snapshot, p, C, D));
            if (K && L && M && sameSet(anchors, [K, L, M])) {
              // Corresponding parallel triangles put DP/DA=(DM/DC)(D1K/D1A1)/(D1L/D1C1).
              const dp = radDiv(radMul(share(snapshot, M, D, C)!, share(snapshot, K, D1, A1)!), share(snapshot, L, D1, C1)!)!;
              if (interior(dp))
                candidates.push({
                  ...common,
                  orbit: 'box-three-edge-trapezoid',
                  roles: { ...roles, K, L, M },
                  boundary: [{ point: K }, { point: L }, { point: M }, { edge: [A, D] }],
                  goalCorners: 1,
                });
            }
          } else {
            const d = record.definition;
            if (d.form === 'parallel-line' && d.points.includes(A1) && sameLine(d.line, [B, C1])) {
              const M = d.points.find((p) => p !== A1),
                t = M && share(snapshot, M, D1, C1);
              if (M && t && radEq(t, half))
                candidates.push({
                  ...common,
                  orbit: 'box-vertex-parallel-diagonal',
                  roles: { ...roles, M },
                  boundary: [{ point: A1 }, { edge: [A, B] }, { point: C }, { point: M }],
                  goalCorners: 1,
                });
            }
            if (d.form === 'parallel-plane' && d.point === D1 && d.reference.includes(C)) {
              const E = d.reference.find((p) => share(snapshot, p, A, B)),
                K = d.reference.find((p) => share(snapshot, p, D, D1));
              if (E && K && sameSet(d.reference, [C, E, K])) {
                const p = radSub(RAD_ONE, radMul(share(snapshot, K, D, D1)!, radSub(radFromInt(2), share(snapshot, E, A, B)!)));
                if (interior(p))
                  candidates.push({
                    ...common,
                    orbit: 'box-vertex-parallel-plane',
                    roles: { ...roles, E, K },
                    boundary: [{ point: D1 }, { edge: [C, C1] }, { edge: [B, B1] }, { edge: [A, A1] }],
                    goalCorners: 3,
                  });
              }
            }
          }
        }
  } else if (
    figure.kind === 'regular-prism' &&
    figure.bottom.length === 3 &&
    'definition' in record &&
    record.definition.form === 'parallel-lines'
  ) {
    const d = record.definition;
    for (const [bottom, top] of [
      [figure.bottom, figure.top],
      [figure.top, figure.bottom],
    ])
      for (let at = 0; at < 3; at++)
        for (const step of [1, -1]) {
          const ids = [0, 1, 2].map((i) => (at + step * i + 3) % 3),
            [A, B, C] = ids.map((i) => bottom[i]),
            [A1, B1, C1] = ids.map((i) => top[i]),
            N = d.point,
            M = d.lines.flat().find((p) => share(snapshot, p, B1, C1));
          if (
            M &&
            radEq(share(snapshot, M, B1, C1)!, half) &&
            radEq(share(snapshot, N, C, C1) ?? RAD_ONE, half) &&
            ((sameLine(d.lines[0], [A1, M]) && sameLine(d.lines[1], [B, C1])) ||
              (sameLine(d.lines[1], [A1, M]) && sameLine(d.lines[0], [B, C1])))
          )
            candidates.push({
              ...common,
              orbit: 'prism-two-parallel-lines',
              roles: { A, B, C, A1, B1, C1, M, N },
              boundary: [{ point: A }, { edge: [B, C] }, { point: N }],
              goalCorners: 1,
            });
        }
  } else if (figure.kind === 'general-pyramid' && figure.templateId === 'general-tetrahedron' && 'triple' in record) {
    const vertices = [...figure.base.cycle, figure.apex];
    for (const A of vertices)
      for (const B of vertices.filter((p) => p !== A))
        for (const C of vertices.filter((p) => p !== A && p !== B)) {
          const D = vertices.find((p) => ![A, B, C].includes(p))!,
            anchors: Triple = record.triple,
            M = anchors.find((p) => share(snapshot, p, A, B)),
            N = anchors.find((p) => share(snapshot, p, B, C)),
            K = anchors.find((p) => share(snapshot, p, C, D));
          if (!M || !N || !K || !sameSet(anchors, [M, N, K])) continue;
          const m = share(snapshot, M, A, B)!,
            n = share(snapshot, N, B, C)!,
            k = share(snapshot, K, C, D)!,
            denominator = radSub(radSub(RAD_ONE, m), n),
            x = radDiv(radMul(m, n), radSub(n, radSub(RAD_ONE, m)));
          if (!x || radSign(x) >= 0 || radSign(denominator) <= 0) continue;
          const p = radDiv(radMul(x, k), radSub(radSub(x, RAD_ONE), radMul(x, k)));
          // A second Menelaus intercept must lie strictly on AD; other cut topologies are separate inventories.
          if (interior(p))
            candidates.push({
              ...common,
              orbit: 'tetrahedron-three-edge-menelaus',
              roles: { A, B, C, D, M, N, K },
              boundary: [{ point: M }, { point: N }, { point: K }, { edge: [A, D] }],
              goalCorners: 1,
            });
        }
  }
  return candidates.length ? immutable(candidates.sort((a, b) => compare(stableKey(a), stableKey(b)))[0]) : null;
}
