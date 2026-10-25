import { radEq, radIsZero } from '../../math/rad';
import { vCross, vDot, vIsZero, vLenSq, vSub, type V3 } from '../../math/vec3';
import { isImmutableData } from '../claim/identity';
import { resolvePoint } from '../claim/truth';
import type { PointRecord, ProofSnapshot, Triple } from '../claim/types';

interface Slots {
  readonly right: Map<string, boolean>;
  readonly altitude: Map<string, Map<string, boolean>>;
  readonly isosceles: Map<string, boolean>;
  equilateral?: boolean;
}
interface Inventory {
  readonly snapshot: ProofSnapshot;
  readonly ids: readonly string[];
  readonly roots: Map<string, V3 | null>;
  readonly triangles: Map<string, Slots>;
}
interface InventoryNode {
  readonly next: Map<string, Map<PointRecord, InventoryNode>>;
  inventory?: Inventory;
}
const node = (): InventoryNode => ({ next: new Map() });

/** Candidate eligibility only: no metric attempts or proof facts belong to this view. */
export interface TriangleCandidateGeometry {
  pointIds(): readonly string[];
  right(vertex: string): boolean;
  altitude(vertex: string, foot: string): boolean;
  equilateral(): boolean;
  /** The two sides at the vertex are equal. */
  isosceles(vertex: string): boolean;
}

/** One generation owns this memo. Only exact ordered inventories of owned records can share reads. */
export class TriangleCandidateGeometryMemo {
  private readonly inventories = node();
  private retained = 0;

  constructor(
    private readonly base: ProofSnapshot,
    private readonly limit: number,
  ) {}

  /** The private generator keeps this seed stable while suspended; returned forks own every mutation. */
  triangle(read: () => ProofSnapshot, triangle: Triple): TriangleCandidateGeometry {
    const snapshot = read(),
      entries = Object.entries(snapshot.points);
    let inventory: Inventory | undefined, slots: Slots | undefined;
    if (isImmutableData(this.base) && entries.every(([, record]) => isImmutableData(record))) {
      let cursor: InventoryNode | undefined = this.inventories;
      for (const [id, record] of entries) cursor = cursor?.next.get(id)?.get(record);
      inventory = cursor?.inventory;
      const key = JSON.stringify(triangle);
      slots = inventory?.triangles.get(key);
      if (!slots && this.retained < this.limit) {
        // Reserve before publishing any path, token, root table or slots. Overflow lookups allocate nothing retained.
        this.retained++;
        if (!inventory) {
          cursor = this.inventories;
          for (const [id, record] of entries) {
            let records: Map<PointRecord, InventoryNode> | undefined = cursor!.next.get(id);
            if (!records) cursor!.next.set(id, (records = new Map()));
            let child: InventoryNode | undefined = records.get(record);
            if (!child) records.set(record, (child = node()));
            cursor = child;
          }
          // resolvePoint reads points alone. Retain neither a spine nor its mutable planes/demands.
          inventory = {
            snapshot: Object.freeze({ points: Object.freeze(Object.fromEntries(entries)) }) as ProofSnapshot,
            ids: Object.freeze(entries.map(([id]) => id)),
            roots: new Map(),
            triangles: new Map(),
          };
          cursor!.inventory = inventory;
        }
        slots = { right: new Map(), altitude: new Map(), isosceles: new Map() };
        inventory.triangles.set(key, slots);
      }
    }
    // Unsupported ownership and saturation use the same arithmetic, reading the live seed at each original root call.
    const retained = slots ? inventory : undefined;
    const ordered = retained ? ([...triangle] as unknown as Triple) : triangle;
    const point = (id: string): V3 | null => {
      if (!retained || !Object.hasOwn(retained.snapshot.points, id)) return resolvePoint(read(), id);
      if (retained.roots.has(id)) return retained.roots.get(id)!;
      const result = resolvePoint(retained.snapshot, id);
      retained.roots.set(id, result); // A completed null is distinct from an absent root; recursion is never shared.
      return result;
    };
    const right = (vertex: string): boolean => {
      const [a, b] = ordered.filter((p) => p !== vertex);
      const [v, u, w] = [vertex, a, b].map(point);
      return !!v && !!u && !!w && radIsZero(vDot(vSub(u, v), vSub(w, v)));
    };
    const altitude = (vertex: string, foot: string): boolean => {
      const [a, b] = ordered.filter((p) => p !== vertex);
      const [p, q, r, h] = [a, b, vertex, foot].map(point);
      return !!p && !!q && !!r && !!h && vIsZero(vCross(vSub(h, p), vSub(q, p))) && radIsZero(vDot(vSub(r, h), vSub(q, p)));
    };
    const equilateral = (): boolean => {
      const p = ordered.map(point);
      const sides = p.every(Boolean) ? p.map((v, i) => vLenSq(vSub(v!, p[(i + 1) % 3]!))) : [];
      return sides.length === 3 && sides.every((value) => radEq(value, sides[0]));
    };
    const isosceles = (vertex: string): boolean => {
      const [a, b] = ordered.filter((p) => p !== vertex);
      const [v, u, w] = [vertex, a, b].map(point);
      return !!v && !!u && !!w && radEq(vLenSq(vSub(u, v)), vLenSq(vSub(w, v)));
    };
    return {
      pointIds: () => (retained ? retained.ids : Object.keys(read().points)),
      right: (vertex) => {
        if (!slots || !ordered.includes(vertex)) return right(vertex);
        if (!slots.right.has(vertex)) slots.right.set(vertex, right(vertex));
        return slots.right.get(vertex)!;
      },
      altitude: (vertex, foot) => {
        if (!slots || !ordered.includes(vertex) || !Object.hasOwn(retained!.snapshot.points, foot)) return altitude(vertex, foot);
        let feet = slots.altitude.get(vertex);
        if (!feet) slots.altitude.set(vertex, (feet = new Map()));
        if (!feet.has(foot)) feet.set(foot, altitude(vertex, foot));
        return feet.get(foot)!;
      },
      isosceles: (vertex) => {
        if (!slots || !ordered.includes(vertex)) return isosceles(vertex);
        if (!slots.isosceles.has(vertex)) slots.isosceles.set(vertex, isosceles(vertex));
        return slots.isosceles.get(vertex)!;
      },
      equilateral: () => {
        if (!slots) return equilateral();
        return (slots.equilateral ??= equilateral());
      },
    };
  }
}
