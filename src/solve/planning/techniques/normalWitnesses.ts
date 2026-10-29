/** Finite structural direction witnesses for an explicitly requested normal; all properties remain open premises. */
import { radIsZero } from '../../../math/rad';
import { vCross, vDot, vLenSq, vSub } from '../../../math/vec3';
import { planeAnchors } from '../../claim/planes';
import { canonicalLine, stableKey } from '../../claim/identity';
import type { BackwardObligation, ClaimPattern, LineRef } from '../../claim/types';
import type { PlaneInput, StructuralIndex } from '../structure/types';
import type { TechniqueProposalWork } from './types';
import type { techniqueObjects } from './objects';

export function normalWitnesses(
  index: StructuralIndex,
  objects: ReturnType<typeof techniqueObjects>,
  normal: LineRef,
  input: PlaneInput,
  work: TechniqueProposalWork,
): readonly { target: ClaimPattern; obligation: BackwardObligation }[] {
  const positions = normal.map((id) => objects.position(id));
  if (positions.some((p) => !p)) return [];
  const direction = vSub(positions[1]!, positions[0]!);
  if (radIsZero(vLenSq(direction))) return [];
  const members = new Set(index.pointsIn(input));
  const candidates: LineRef[] = [
    ...index.structure.faces.flatMap((cycle) => cycle.map((point, at) => [point, cycle[(at + 1) % cycle.length]] as LineRef)),
    ...index.structure.normals.map((entry) => entry.line),
    ...index.structure.rings.flatMap(({ cycle, square }) =>
      square && cycle.length === 4
        ? ([
            [cycle[0], cycle[2]],
            [cycle[1], cycle[3]],
          ] as LineRef[])
        : [],
    ),
    ...(() => {
      const anchors = typeof input === 'string' ? planeAnchors(index.base, input) : input;
      return anchors.flatMap((a, i) => anchors.slice(i + 1).map((b) => [a, b] as LineRef));
    })(),
  ];
  const retained = new Map<string, LineRef>();
  for (const original of candidates) {
    if (!work.spend()) break;
    const line = canonicalLine(original.map((id) => index.canonical(id)) as unknown as LineRef);
    if (!line.every((id) => members.has(id))) continue;
    const [a, b] = line.map((id) => objects.position(id));
    if (!a || !b || radIsZero(vLenSq(vSub(b, a))) || !radIsZero(vDot(direction, vSub(b, a)))) continue;
    retained.set(stableKey(line), line);
  }
  const rows: { target: ClaimPattern; obligation: BackwardObligation }[] = [];
  const lines = [...retained.values()];
  for (let i = 0; i < lines.length; i++)
    for (let j = i + 1; j < lines.length; j++) {
      if (!work.spend()) return rows;
      const first = lines[i],
        second = lines[j];
      const [a, b, c, d] = [...first, ...second].map((id) => objects.position(id)!);
      if (radIsZero(vLenSq(vCross(vSub(b, a), vSub(d, c))))) continue;
      const other = new Set(index.onLine(second));
      const intersections = index.onLine(first).filter((id) => other.has(id));
      for (const intersection of intersections) {
        if (!work.spend()) return rows;
        for (const point of [...normal, ...first, ...second, intersection]) objects.point(point);
        const plane = objects.plane(input);
        const target: ClaimPattern = { kind: 'line-perp-plane', line: canonicalLine(normal), plane };
        const row: { target: ClaimPattern; obligation: BackwardObligation } = {
          target,
          obligation: {
            binding: { kind: 'perpendicular.two-directions', line: canonicalLine(normal), first, second, plane, intersection },
            premises: [
              { kind: 'orthogonal-directions', first: canonicalLine(normal), second: first },
              { kind: 'orthogonal-directions', first: canonicalLine(normal), second },
              { kind: 'line-in-plane', line: first, plane },
              { kind: 'line-in-plane', line: second, plane },
              { kind: 'on-line', point: intersection, line: first },
              { kind: 'on-line', point: intersection, line: second },
            ],
            conditions: [],
          },
        };
        if (work.retain && !work.retain(row)) return rows;
        rows.push(row);
      }
    }
  return rows;
}
