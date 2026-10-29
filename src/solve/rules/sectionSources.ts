import { figureCapabilities } from './figureCapabilities';
import { sectionBoundaryInventory, type SectionBoundaryInventory } from './sectionBoundaryInventory';
import { vEq } from '../../math/vec3';
import { resolvePoint } from '../claim/truth';
/** Original section requests authorize source roles, never section incidences or metric results. */
import { radEq, radFromInt, radDiv, radSign, radSub, RAD_ONE, type Rad } from '../../math/rad';
import { canonicalLine, compare, immutable, isImmutableData, semanticPlaneId, stableKey } from '../claim/identity';
import { planeDependencies } from '../claim/planes';
import { figureFaces } from '../claim/sectionTruth';
import type { Cycle, LineRef, Placement, PlaneRecord, ProofSnapshot, SourceAuthority, Triple } from '../claim/types';
import { traceSectionCapability, type TraceSectionCapability } from './sectionTraceSources';
import { FIGURE_AUTHORITY, selectedDefinitionClosure } from './figureSources';
import { authoredRelativeDefinition, definitionWitnesses } from '../definitions/declarations';
import { compatibleSourceExtension } from '../claim/sourceLifecycle';
import { SECTION_CONSTRUCTOR_LIMITS } from '../claim/constructorCatalogue';

export { authoredPlaneRecord as sectionPlaneRecord } from '../claim/planes';
import { authoredPlaneRecord as sectionPlaneRecord } from '../claim/planes';

type NativeSectionOrbit =
  | 'box-corner-triangle'
  | 'box-diagonal-rectangle'
  | 'box-opposite-edge-rectangle'
  | 'box-edge-point-triangle'
  | 'prism6-long-rectangle'
  | 'prism6-short-rectangle'
  | 'octahedron-central-square'
  | 'pyramid12-axial-triangle';
export interface HomotheticSectionCapability {
  readonly family: 'homothetic-section';
  readonly orbit: 'pyramid-base-level' | 'pyramid-face-parallel-line' | 'pyramid-reference-directions' | 'pyramid-face-parallel-plane';
  readonly apex: string;
  /** Proposed correspondence only: every image division and both convex cycles still need proof. */
  readonly reference: Cycle;
  readonly rays: readonly { readonly edge: LineRef; readonly given: string | null }[];
  readonly goalCorners: 1 | 2 | 3;
  readonly auxiliaries: 3;
}
type SectionBoundarySlot = { readonly point: string } | { readonly edge: LineRef };
type ParallelFaceBoundarySlot = SectionBoundarySlot;
export type ParallelFaceSectionCapability = {
  readonly family: 'parallel-face-section';
  /** Original semantic plane anchors, including any anchor interior to a complete boundary edge. */
  readonly anchors: Triple;
  readonly boundary: readonly [ParallelFaceBoundarySlot, ParallelFaceBoundarySlot, ParallelFaceBoundarySlot, ParallelFaceBoundarySlot];
  readonly auxiliaries: 3;
} & (
  | {
      readonly orbit: 'pyramid-edge-level';
      readonly roles: Readonly<Record<'A' | 'B' | 'C' | 'D' | 'S' | 'K', string>>;
      readonly goalCorners: 1;
    }
  | {
      readonly orbit: 'box-opposite-face';
      readonly roles: Readonly<Record<'A' | 'B' | 'C' | 'D' | 'A1' | 'B1' | 'C1' | 'D1' | 'K', string>>;
      readonly goalCorners: 1;
    }
  | {
      readonly orbit: 'prism-base-level';
      readonly roles: Readonly<Record<'A' | 'B' | 'C' | 'D' | 'A1' | 'B1' | 'C1' | 'D1' | 'K' | 'L' | 'M', string>>;
      readonly goalCorners: 1;
    }
  | {
      readonly orbit: 'prism-edge-level';
      readonly roles: Readonly<Record<'A' | 'B' | 'C' | 'A1' | 'B1' | 'C1' | 'K', string>>;
      readonly goalCorners: 1;
    }
  | {
      readonly orbit: 'prism-interior-anchor';
      readonly roles: Readonly<Record<'A' | 'B' | 'C' | 'A1' | 'B1' | 'C1' | 'K' | 'L' | 'M', string>>;
      readonly goalCorners: 0;
    }
);
export type MidpointSectionCapability = {
  readonly family: 'midpoint-section';
  readonly anchors: Triple;
  /** Inventory only: every proposed edge midpoint and reached vertex still needs a theorem proof. */
  readonly boundary: readonly SectionBoundarySlot[];
  readonly auxiliaries: 3;
} & (
  | {
      readonly orbit: 'cube-midpoint-hexagon' | 'box-midpoint-hexagon';
      readonly roles: Readonly<Record<'A' | 'B' | 'C' | 'D' | 'A1' | 'B1' | 'C1' | 'D1' | 'M' | 'N' | 'K', string>>;
      readonly goalCorners: 3;
    }
  | {
      readonly orbit: 'tetrahedron-midpoint-square';
      readonly roles: Readonly<Record<'A' | 'B' | 'C' | 'D' | 'M' | 'N' | 'K', string>>;
      readonly goalCorners: 1;
    }
  | {
      readonly orbit: 'prism6-opposite-edge-hexagon';
      readonly roles: Readonly<Record<'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'A1' | 'B1' | 'C1' | 'D1' | 'E1' | 'F1', string>>;
      readonly goalCorners: 2;
    }
);
export type SectionCapability =
  | SectionBoundaryInventory
  | TraceSectionCapability
  | MidpointSectionCapability
  | ParallelFaceSectionCapability
  | HomotheticSectionCapability
  | {
      readonly family: 'native-section';
      readonly orbit: NativeSectionOrbit;
      /** Original request anchors; the cycle is only a finite recipe inventory, never a source claim. */
      readonly anchors: Triple;
      readonly cycle: Cycle;
      readonly goalCorners: 0;
      readonly auxiliaries: 3;
    }
  | {
      readonly family: 'cube-parallel-triangle';
      readonly roles: Readonly<Record<'A' | 'B' | 'C' | 'D' | 'A1' | 'B1' | 'C1' | 'D1' | 'K', string>>;
      readonly goalCorners: 5;
      readonly auxiliaries: 3;
    }
  | {
      readonly family: 'pyramid-midpoint-diagonal';
      readonly roles: Readonly<Record<'A' | 'B' | 'C' | 'D' | 'S' | 'M', string>>;
      readonly goalCorners: 2;
      readonly auxiliaries: 3;
    };
const sameLine = (a: LineRef, b: LineRef) => stableKey(canonicalLine(a)) === stableKey(canonicalLine(b));
const sameSet = (a: readonly string[], b: readonly string[]) => stableKey([...a].sort()) === stableKey([...b].sort());

/** Canonical traversal does not change teacher-authored plane anchor order. */
function canonicalCycle(cycle: Cycle): Cycle {
  const variants = [cycle, [...cycle].reverse()].flatMap((order) => order.map((_p, i) => [...order.slice(i), ...order.slice(0, i)]));
  return variants.sort((a, b) => compare(stableKey(a), stableKey(b)))[0];
}
function nativeCapability(snapshot: ProofSnapshot, anchors: Triple): SectionCapability | null {
  const figure = snapshot.figure!;
  if (new Set(anchors).size !== 3) return null;
  const candidates: { orbit: NativeSectionOrbit; cycle: Cycle }[] = [];
  const add = (orbit: NativeSectionOrbit, cycle: Cycle) => {
    if (anchors.every((p) => cycle.includes(p))) candidates.push({ orbit, cycle: canonicalCycle(cycle) });
  };
  if (figure.kind === 'box') {
    const faces = figureFaces(figure);
    const neighbors = (point: string) =>
      new Set(faces.flatMap((face) => face.flatMap((p, i) => (p === point ? [face[(i + 1) % 4], face[(i + 3) % 4]] : []))));
    // All corner triangles, but no arbitrary plane through three vertices.
    for (const face of faces)
      for (let start = 0; start < 4; start++)
        for (const step of [1, -1]) {
          const [A, B, C, D] = [0, 1, 2, 3].map((i) => face[(start + step * i + 4) % 4]);
          const A1 = [...neighbors(A)].find((p) => !face.includes(p))!;
          add('box-corner-triangle', [B, D, A1]);
          const C1 = [...neighbors(C)].find((p) => !face.includes(p))!;
          // An interior point of the opposite edge gives a complete triangular cut;
          // its authored share authorizes a role, not any incidence or metric fact.
          for (const p of anchors) if (authoredShare(snapshot, p, C, C1)) add('box-edge-point-triangle', [B, D, p]);
        }
    const b = figure.bottom,
      t = figure.top;
    for (let i = 0; i < 4; i++) {
      add('box-diagonal-rectangle', [b[i], b[(i + 2) % 4], t[(i + 2) % 4], t[i]]);
      add('box-opposite-edge-rectangle', [b[i], b[(i + 1) % 4], t[(i + 2) % 4], t[(i + 3) % 4]]);
    }
  } else if (figure.kind === 'regular-prism' && figure.bottom.length === 6) {
    for (let i = 0; i < 6; i++)
      for (const step of [2, 3]) {
        const j = (i + step) % 6;
        add(step === 3 ? 'prism6-long-rectangle' : 'prism6-short-rectangle', [
          figure.bottom[i],
          figure.bottom[j],
          figure.top[j],
          figure.top[i],
        ]);
      }
  } else if (figure.kind === 'regular-octahedron') {
    const [a, b, c, d] = figure.equator,
      [north, south] = figure.poles;
    for (const cycle of [figure.equator, [north, a, south, c], [north, b, south, d]]) add('octahedron-central-square', cycle);
  } else if (figure.kind === 'regular-pyramid' && figure.base.length === 12) {
    for (let i = 0; i < 6; i++) add('pyramid12-axial-triangle', [figure.base[i], figure.base[i + 6], figure.apex]);
  }
  // Different inventories for one request would signal an invalid topology partition.
  if (!candidates.length || candidates.some((c) => !sameSet(c.cycle, candidates[0].cycle))) return null;
  const chosen = candidates.sort((a, b) => compare(stableKey(a), stableKey(b)))[0];
  return immutable({ family: 'native-section', ...chosen, anchors, goalCorners: 0, auxiliaries: 3 });
}

/** Read only an original authored division, normalized from a toward b. */
function authoredShare(snapshot: ProofSnapshot, point: string, a: string, b: string): Rad | null {
  const record = snapshot.points[point];
  if (record?.origin !== 'given') return null;
  const d = definitionWitnesses(point, record.definition).find((claim) => claim.kind === 'division');
  if (!d || d.kind !== 'division') return null;
  const t = d.a === a && d.b === b ? d.t : d.a === b && d.b === a ? radSub(RAD_ONE, d.t) : null;
  return t && radSign(t) > 0 && radSign(radSub(RAD_ONE, t)) > 0 ? t : null;
}
function midpointCapability(snapshot: ProofSnapshot, anchors: Triple): MidpointSectionCapability | null {
  const figure = figureCapabilities(snapshot.figure);
  if (!figure || new Set(anchors).size !== 3) return null;
  const half = radDiv(RAD_ONE, radFromInt(2))!;
  const midpoint = (a: string, b: string) =>
    anchors.find((point) => {
      const t = authoredShare(snapshot, point, a, b);
      return t !== null && radEq(t, half);
    });
  const common = { family: 'midpoint-section' as const, anchors, auxiliaries: 3 as const };
  const candidates: MidpointSectionCapability[] = [];
  if (figure.kind === 'box') {
    const cube = figure.edges.every((edge) => radEq(edge, figure.edges[0]));
    const faces = figureFaces(figure);
    const neighbours = (point: string) =>
      new Set(faces.flatMap((face) => face.flatMap((p, i) => (p === point ? [face[(i + 1) % 4], face[(i + 3) % 4]] : []))));
    for (const face of faces)
      for (let at = 0; at < 4; at++)
        for (const step of [1, -1]) {
          const [A, B, C, D] = [0, 1, 2, 3].map((i) => face[(at + step * i + 4) % 4]);
          const [A1, B1, C1, D1] = [A, B, C, D].map((p) => [...neighbours(p)].find((q) => !face.includes(q))!);
          const M = midpoint(A, B),
            N = midpoint(B, C),
            K = midpoint(C, C1);
          if (M && N && K && sameSet(anchors, [M, N, K]))
            candidates.push({
              ...common,
              orbit: cube ? 'cube-midpoint-hexagon' : 'box-midpoint-hexagon',
              roles: { A, B, C, D, A1, B1, C1, D1, M, N, K },
              boundary: [{ point: M }, { point: N }, { point: K }, { edge: [C1, D1] }, { edge: [D1, A1] }, { edge: [A, A1] }],
              goalCorners: 3,
            });
        }
  } else if (figure.kind === 'regular-tetrahedron') {
    for (const A of figure.vertices)
      for (const B of figure.vertices.filter((p) => p !== A))
        for (const C of figure.vertices.filter((p) => p !== A && p !== B)) {
          const D = figure.vertices.find((p) => p !== A && p !== B && p !== C)!;
          const M = midpoint(A, B),
            N = midpoint(A, C),
            K = midpoint(C, D);
          if (M && N && K && sameSet(anchors, [M, N, K]))
            candidates.push({
              ...common,
              orbit: 'tetrahedron-midpoint-square',
              roles: { A, B, C, D, M, N, K },
              boundary: [{ point: M }, { point: N }, { point: K }, { edge: [B, D] }],
              goalCorners: 1,
            });
        }
  } else if (figure.kind === 'regular-prism' && figure.bottom.length === 6) {
    for (const [bottom, top] of [
      [figure.bottom, figure.top],
      [figure.top, figure.bottom],
    ])
      for (let at = 0; at < 6; at++)
        for (const step of [1, -1]) {
          const ids = [0, 1, 2, 3, 4, 5].map((i) => (at + step * i + 6) % 6);
          const [A, B, C, D, E, F] = ids.map((i) => bottom[i]),
            [A1, B1, C1, D1, E1, F1] = ids.map((i) => top[i]);
          if (sameSet(anchors, [A1, B1, D]))
            candidates.push({
              ...common,
              orbit: 'prism6-opposite-edge-hexagon',
              roles: { A, B, C, D, E, F, A1, B1, C1, D1, E1, F1 },
              boundary: [{ point: A1 }, { point: B1 }, { edge: [C, C1] }, { point: D }, { point: E }, { edge: [F, F1] }],
              goalCorners: 2,
            });
        }
  }
  const inventory = (cap: MidpointSectionCapability) =>
    cap.boundary
      .map((slot) => ('point' in slot ? ['point', slot.point] : ['edge', ...canonicalLine(slot.edge)]))
      .map(stableKey)
      .sort();
  if (!candidates.length || candidates.some((cap) => stableKey(inventory(cap)) !== stableKey(inventory(candidates[0])))) return null;
  return immutable(candidates.sort((a, b) => compare(stableKey(a), stableKey(b)))[0]);
}
/** Resolve only the declared M inventory; this helper supplies no midpoint or regularity premise. */
export function midpointSectionCycle(capability: MidpointSectionCapability, goals: readonly Placement[]): Cycle | null {
  if (goals.length !== capability.goalCorners || new Set(goals.map((goal) => goal.point)).size !== goals.length) return null;
  const cycle: string[] = [];
  for (const slot of capability.boundary) {
    if ('point' in slot) cycle.push(slot.point);
    else {
      const matches = goals.filter((goal) => sameLine(goal.edge, slot.edge));
      if (matches.length !== 1) return null;
      cycle.push(matches[0].point);
    }
  }
  return new Set(cycle).size === cycle.length ? cycle : null;
}

function parallelFaceCapability(snapshot: ProofSnapshot, anchors: Triple): ParallelFaceSectionCapability | null {
  const figure = figureCapabilities(snapshot.figure);
  if (!figure || new Set(anchors).size !== 3) return null;
  const candidates: ParallelFaceSectionCapability[] = [];
  const common = { family: 'parallel-face-section' as const, anchors, auxiliaries: 3 as const };
  if (
    (figure.kind === 'regular-pyramid' && figure.base.length === 4) ||
    (figure.kind === 'general-pyramid' && figure.base.kind === 'parallelogram')
  ) {
    const base = figure.kind === 'regular-pyramid' ? figure.base : figure.base.cycle;
    for (let start = 0; start < 4; start++)
      for (const step of [1, -1]) {
        const [A, B, C, D] = [0, 1, 2, 3].map((i) => base[(start + step * i + 4) % 4]),
          S = figure.apex;
        const K = anchors.find((p) => authoredShare(snapshot, p, S, C));
        if (K && sameSet(anchors, [A, B, K]))
          candidates.push({
            ...common,
            orbit: 'pyramid-edge-level',
            roles: { A, B, C, D, S, K },
            boundary: [{ point: A }, { point: B }, { point: K }, { edge: [S, D] }],
            goalCorners: 1,
          });
      }
  } else if (figure.kind === 'box' || (figure.kind === 'general-prism' && figure.base.kind === 'parallelogram')) {
    const faces = figureFaces(figure);
    const neighbors = (point: string) =>
      new Set(faces.flatMap((face) => face.flatMap((p, i) => (p === point ? [face[(i + 1) % 4], face[(i + 3) % 4]] : []))));
    for (const face of faces)
      for (let start = 0; start < 4; start++)
        for (const step of [1, -1]) {
          const [A, B, C, D] = [0, 1, 2, 3].map((i) => face[(start + step * i + 4) % 4]);
          const [A1, B1, C1, D1] = [A, B, C, D].map((p) => [...neighbors(p)].find((q) => !face.includes(q))!);
          const K = anchors.find((p) => authoredShare(snapshot, p, C, C1));
          if (K && sameSet(anchors, [A1, D1, K]))
            candidates.push({
              ...common,
              orbit: 'box-opposite-face',
              roles: { A, B, C, D, A1, B1, C1, D1, K },
              boundary: [{ point: A1 }, { point: D1 }, { point: K }, { edge: [B, B1] }],
              goalCorners: 1,
            });
        }
  } else if (
    (figure.kind === 'regular-prism' && figure.bottom.length === 3) ||
    (figure.kind === 'general-prism' && figure.base.kind === 'triangle')
  ) {
    const nativeBottom = figure.kind === 'regular-prism' ? figure.bottom : figure.base.cycle;
    for (const [bottom, top] of [
      [nativeBottom, figure.top],
      [figure.top, nativeBottom],
    ])
      for (let start = 0; start < 3; start++)
        for (const step of [1, -1]) {
          const ids = [0, 1, 2].map((i) => (start + step * i + 3) % 3);
          const [A, B, C] = ids.map((i) => bottom[i]),
            [A1, B1, C1] = ids.map((i) => top[i]);
          const K = anchors.find((p) => authoredShare(snapshot, p, A, B));
          if (K && sameSet(anchors, [K, B1, C1]))
            candidates.push({
              ...common,
              orbit: 'prism-edge-level',
              roles: { A, B, C, A1, B1, C1, K },
              boundary: [{ point: K }, { edge: [A, C] }, { point: C1 }, { point: B1 }],
              goalCorners: 1,
            });
          const L = anchors.find((p) => authoredShare(snapshot, p, B, C));
          const M = anchors.find((p) => authoredShare(snapshot, p, A1, C1));
          if (K && L && M && sameSet(anchors, [K, L, M]) && radEq(authoredShare(snapshot, K, B, A)!, authoredShare(snapshot, L, B, C)!))
            candidates.push({
              ...common,
              orbit: 'prism-interior-anchor',
              roles: { A, B, C, A1, B1, C1, K, L, M },
              boundary: [{ point: K }, { point: L }, { point: C1 }, { point: A1 }],
              goalCorners: 0,
            });
        }
  }
  if (figure.kind === 'general-prism' && figure.base.kind === 'parallelogram') {
    const bottom = figure.base.cycle,
      top = figure.top;
    for (let start = 0; start < 4; start++)
      for (const step of [1, -1]) {
        const ids = [0, 1, 2, 3].map((i) => (start + step * i + 4) % 4);
        const [A, B, C, D] = ids.map((i) => bottom[i]),
          [A1, B1, C1, D1] = ids.map((i) => top[i]);
        const K = anchors.find((p) => authoredShare(snapshot, p, A, A1)),
          L = anchors.find((p) => authoredShare(snapshot, p, B, B1)),
          M = anchors.find((p) => authoredShare(snapshot, p, C, C1));
        if (
          K &&
          L &&
          M &&
          sameSet(anchors, [K, L, M]) &&
          radEq(authoredShare(snapshot, K, A, A1)!, authoredShare(snapshot, L, B, B1)!) &&
          radEq(authoredShare(snapshot, K, A, A1)!, authoredShare(snapshot, M, C, C1)!)
        )
          candidates.push({
            ...common,
            orbit: 'prism-base-level',
            roles: { A, B, C, D, A1, B1, C1, D1, K, L, M },
            boundary: [{ point: K }, { point: L }, { point: M }, { edge: [D, D1] }],
            goalCorners: 1,
          });
      }
  }
  // Equivalent native relabellings must propose the same complete inventory.
  const inventory = (cap: ParallelFaceSectionCapability) =>
    cap.boundary
      .map((slot) => ('point' in slot ? ['point', slot.point] : ['edge', ...canonicalLine(slot.edge)]))
      .map(stableKey)
      .sort();
  if (!candidates.length || candidates.some((cap) => stableKey(inventory(cap)) !== stableKey(inventory(candidates[0])))) return null;
  return immutable(candidates.sort((a, b) => compare(stableKey(a), stableKey(b)))[0]);
}
/** Proposed complete F cycle only; theorem replay must independently prove every placement and chord. */
export function parallelFaceSectionCycle(capability: ParallelFaceSectionCapability, goals: readonly Placement[]): Cycle | null {
  if (goals.length !== capability.goalCorners || new Set(goals.map((g) => g.point)).size !== goals.length) return null;
  const cycle: string[] = [];
  for (const slot of capability.boundary) {
    if ('point' in slot) cycle.push(slot.point);
    else {
      const matches = goals.filter((goal) => sameLine(goal.edge, slot.edge));
      if (matches.length !== 1) return null;
      cycle.push(matches[0].point);
    }
  }
  return new Set(cycle).size === cycle.length ? cycle : null;
}

/** Resolve the declared finite trace inventory; no computed section polygon supplies a slot. */
export function traceSectionCycle(capability: TraceSectionCapability, goals: readonly Placement[]): Cycle | null {
  if (goals.length !== capability.goalCorners || new Set(goals.map((goal) => goal.point)).size !== goals.length) return null;
  const cycle = capability.boundary.map((slot) => {
    if ('point' in slot) return slot.point;
    const matching = goals.filter((goal) => sameLine(goal.edge, slot.edge));
    return matching.length === 1 ? matching[0].point : null;
  });
  return cycle.every((point): point is string => point !== null) && new Set(cycle).size === cycle.length ? cycle : null;
}

function homotheticCapability(snapshot: ProofSnapshot, record: PlaneRecord): HomotheticSectionCapability | null {
  const figure = figureCapabilities(snapshot.figure);
  if (snapshot.section?.kind !== 'section' || figure?.kind !== 'regular-pyramid') return null;
  const base = figure.base,
    S = figure.apex;
  if ('triple' in record) {
    if (![4, 6].includes(base.length)) return null;
    const given = base.map((b) => record.triple.find((p) => authoredShare(snapshot, p, S, b)) ?? null);
    if (given.filter(Boolean).length !== 3 || !record.triple.every((p) => given.includes(p))) return null;
    const consecutive = base.some((_b, i) => [0, 1, 2].every((offset) => given[(i + offset) % base.length] !== null));
    if (!consecutive) return null;
    const shares = base.flatMap((b, i) => (given[i] ? [authoredShare(snapshot, given[i]!, S, b)!] : []));
    if (!shares.every((t) => radEq(t, shares[0]))) return null;
    return immutable({
      family: 'homothetic-section',
      orbit: 'pyramid-base-level',
      apex: S,
      reference: base,
      rays: base.map((b, i) => ({ edge: [S, b] as LineRef, given: given[i] })),
      goalCorners: base.length === 4 ? 1 : 3,
      auxiliaries: 3,
    });
  }
  if (base.length !== 3) return null;
  const d = record.definition;
  for (const C of base)
    for (const A of base.filter((p) => p !== C)) {
      const B = base.find((p) => p !== C && p !== A)!;
      if (d.form === 'parallel-line' && sameLine(d.line, [S, A])) {
        const M = d.points.find((p) => authoredShare(snapshot, p, C, S));
        const N = d.points.find((p) => authoredShare(snapshot, p, C, B));
        if (M && N && M !== N && radEq(authoredShare(snapshot, M, C, S)!, authoredShare(snapshot, N, C, B)!))
          return immutable({
            family: 'homothetic-section',
            orbit: 'pyramid-face-parallel-line',
            apex: C,
            reference: [S, A, B],
            rays: [
              { edge: [C, S], given: M },
              { edge: [C, A], given: null },
              { edge: [C, B], given: N },
            ],
            goalCorners: 1,
            auxiliaries: 3,
          });
      }
      if (d.form === 'parallel-plane' && sameSet(d.reference, [S, A, B]) && authoredShare(snapshot, d.point, C, S))
        return immutable({
          family: 'homothetic-section',
          orbit: 'pyramid-face-parallel-plane',
          apex: C,
          reference: [S, A, B],
          rays: [
            { edge: [C, S], given: d.point },
            { edge: [C, A], given: null },
            { edge: [C, B], given: null },
          ],
          goalCorners: 2,
          auxiliaries: 3,
        });
      if (d.form === 'parallel-lines' && authoredShare(snapshot, d.point, S, A)) {
        const K = d.lines[0].find((p) => d.lines[1].includes(p));
        const k = K && authoredShare(snapshot, K, S, C);
        if (
          K &&
          k &&
          radEq(k, radDiv(RAD_ONE, radFromInt(2))!) &&
          ((sameLine(d.lines[0], [A, K]) && sameLine(d.lines[1], [B, K])) || (sameLine(d.lines[1], [A, K]) && sameLine(d.lines[0], [B, K])))
        )
          return immutable({
            family: 'homothetic-section',
            orbit: 'pyramid-reference-directions',
            apex: S,
            reference: [A, B, K],
            rays: [
              { edge: [S, A], given: d.point },
              { edge: [S, B], given: null },
              { edge: [S, C], given: null },
            ],
            goalCorners: 2,
            auxiliaries: 3,
          });
      }
    }
  return null;
}
/** Resolve a complete proposed H inventory by native edge, without selecting coordinates or shares. */
export function homotheticSectionCycle(capability: HomotheticSectionCapability, goals: readonly Placement[]): Cycle | null {
  if (goals.length !== capability.goalCorners || new Set(goals.map((g) => g.point)).size !== goals.length) return null;
  const cycle: string[] = [];
  for (const ray of capability.rays) {
    if (ray.given) cycle.push(ray.given);
    else {
      const matching = goals.filter((p) => sameLine(p.edge, ray.edge));
      if (matching.length !== 1) return null;
      cycle.push(matching[0].point);
    }
  }
  return new Set(cycle).size === cycle.length ? cycle : null;
}

/** Finite native role orbits; neither positions nor successful proof searches select a family. */
export function sectionStrategyCapability(snapshot: ProofSnapshot): SectionCapability | null {
  const figure = snapshot.figure,
    request = snapshot.section;
  if (!figure || !request) return null;
  const record = snapshot.planes[request.plane];
  if (!record) return null;
  const traced = traceSectionCapability(snapshot, record);
  if (traced) return traced;
  const homothetic = homotheticCapability(snapshot, record);
  if (homothetic) return homothetic;
  if ('triple' in record)
    return (
      midpointCapability(snapshot, record.triple) ??
      parallelFaceCapability(snapshot, record.triple) ??
      nativeCapability(snapshot, record.triple)
    );
  const d = record.definition;
  if (figure.kind === 'box' && d.form === 'parallel-plane' && figure.edges.every((e) => radEq(e, figure.edges[0]))) {
    const record = snapshot.points[d.point];
    const k = record?.origin === 'given' && definitionWitnesses(d.point, record.definition).find((claim) => claim.kind === 'division');
    if (!k || k.kind !== 'division') return null;
    if (radSign(k.t) <= 0 || radSign(radSub(RAD_ONE, k.t)) <= 0) return null;
    const faces = figureFaces(figure);
    const neighbors = (point: string) =>
      new Set(faces.flatMap((face) => face.flatMap((p, i) => (p === point ? [face[(i + 1) % 4], face[(i + 3) % 4]] : []))));
    for (const face of faces)
      for (let start = 0; start < 4; start++)
        for (const step of [1, -1]) {
          const [A, B, C, D] = [0, 1, 2, 3].map((i) => face[(start + step * i + 4) % 4]);
          const [A1, B1, C1, D1] = [A, B, C, D].map((p) => [...neighbors(p)].find((q) => !face.includes(q))!);
          if (sameLine([k.a, k.b], [A, A1]) && sameSet(d.reference, [A1, B, C1]))
            return immutable({
              family: 'cube-parallel-triangle',
              roles: { A, B, C, D, A1, B1, C1, D1, K: d.point },
              goalCorners: 5,
              auxiliaries: 3,
            });
        }
  }
  if (figure.kind === 'regular-pyramid' && figure.base.length === 4 && d.form === 'parallel-line') {
    for (let start = 0; start < 4; start++)
      for (const step of [1, -1]) {
        const [A, B, C, D] = [0, 1, 2, 3].map((i) => figure.base[(start + step * i + 4) % 4]);
        const M = d.points.find((p) => p !== C),
          record = M ? snapshot.points[M] : undefined;
        if (!M || !d.points.includes(C) || record?.origin !== 'given') continue;
        const m = definitionWitnesses(M, record.definition).find((claim) => claim.kind === 'division');
        if (!m || m.kind !== 'division') continue;
        if (sameLine([m.a, m.b], [figure.apex, B]) && radEq(m.t, radDiv(RAD_ONE, radFromInt(2))!) && sameLine(d.line, [B, D]))
          return immutable({
            family: 'pyramid-midpoint-diagonal',
            roles: { A, B, C, D, S: figure.apex, M },
            goalCorners: 2,
            auxiliaries: 3,
          });
      }
  }
  return null;
}

/** Retained strategy hints are optional; the original exact cut owns source eligibility. */
export function sectionCapability(snapshot: ProofSnapshot): SectionCapability | null {
  return sectionStrategyCapability(snapshot) ?? sectionBoundaryInventory(snapshot);
}

/** Only entries in the independently retained request are candidates for the corner allowance. */
const declaredRoles: SourceAuthority = {
  validate: () => false,
  goalCorner(snapshot, point) {
    const role = snapshot.section?.goalCorners.find((entry) => entry.point === point);
    return role && snapshot.section ? { plane: snapshot.section.plane, edge: role.edge } : null;
  },
};
const checked = new WeakMap<ProofSnapshot, boolean>();
function validate(snapshot: ProofSnapshot): boolean {
  if (checked.has(snapshot)) return checked.get(snapshot)!;
  let valid = false;
  try {
    valid = check(snapshot);
  } catch {
    valid = false;
  }
  if (isImmutableData(snapshot)) checked.set(snapshot, valid);
  return valid;
}
function check(snapshot: ProofSnapshot): boolean {
  if (!FIGURE_AUTHORITY.validate(snapshot)) return false;
  const original = snapshot.admission,
    request = snapshot.section;
  if (!original?.question || !request || original.question.kind !== request.kind || !['section', 'section-kind'].includes(request.kind))
    return false;
  const plane = sectionPlaneRecord(original.question.plane);
  if (!plane || semanticPlaneId(plane) !== request.plane || semanticPlaneId(snapshot.planes[request.plane]) !== request.plane) return false;
  const dependencies = planeDependencies(snapshot, request.plane);
  if (
    !sameSet([...new Set(original.initialSelected ?? original.selected)], [...new Set(original.question.plane.refs)]) ||
    !sameSet(dependencies, original.question.plane.refs)
  )
    return false;
  const closure = selectedDefinitionClosure(original.scene, original.selected);
  if (!closure) return false;
  const native = new Set(figureFaces(snapshot.figure!).flat());
  for (const point of closure) {
    const authored = original.scene.points.find((entry) => entry.id === point);
    if (!native.has(point) && (!authored || !authoredRelativeDefinition(authored.def))) return false;
  }
  const inventory = sectionBoundaryInventory(snapshot);
  if (
    !inventory ||
    request.goalCorners.length > SECTION_CONSTRUCTOR_LIMITS.enumeration ||
    new Set(request.goalCorners.map((role) => role.point)).size !== request.goalCorners.length
  )
    return false;
  for (const placement of request.goalCorners) {
    const slot = inventory.slots.find((entry) => entry.edge && sameLine(entry.edge, placement.edge));
    const point = resolvePoint(snapshot, placement.point);
    if (!slot || snapshot.points[placement.point]?.origin !== 'auxiliary' || !point || !vEq(point, slot.position)) return false;
  }
  // Resource limits are checked against the actual proof introductions during replay.
  // A valid construction definition does not lose source authority because another
  // argument for the same question uses fewer auxiliary points.
  return true;
}

/** A shared active arena may retain several exact definitions for one boundary slot; a proof selects its own contour. */
export function compatibleSectionSourceExtension(previous: ProofSnapshot, next: ProofSnapshot): boolean {
  if (
    !validate(previous) ||
    !validate(next) ||
    previous.section?.kind !== next.section?.kind ||
    previous.section?.plane !== next.section?.plane
  )
    return false;
  // Authored spelling order is presentation; both original admissions already resolve the same exact question plane.
  const mathematicalPrevious = { ...previous, admission: { ...previous.admission!, question: next.admission!.question } };
  if (!compatibleSourceExtension(mathematicalPrevious, next)) return false;
  return previous.section!.goalCorners.every((role) =>
    next.section!.goalCorners.some((candidate) => stableKey(candidate) === stableKey(role)),
  );
}

export const SECTION_AUTHORITY: SourceAuthority = Object.freeze({
  validate,
  compatibleExtension: compatibleSectionSourceExtension,
  goalCorner(snapshot: ProofSnapshot, point: string) {
    return validate(snapshot) ? declaredRoles.goalCorner!(snapshot, point) : null;
  },
});
