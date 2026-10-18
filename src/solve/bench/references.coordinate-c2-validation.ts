/** Independent finite frame, affine closure, semantic plane and edge-ledger truth.
 * No coordinate production/replay, section, hull, area or classification solver is imported.
 */
import { parseExact } from '../../math/parse';
import { RAD_ZERO, radAdd, radEq, radFromRat, radIsZero, radMul, radSign, radSquare, radSub, type Rad } from '../../math/rad';
import { v3, vAdd, vCentroid, vCross, vDot, vEq, vIsZero, vLenSq, vScale, vSub, type V3 } from '../../math/vec3';
import { parseRatioParts } from '../../model/definitions';
import { div, need, q } from './references.geometry';
import type { CoordinateC2Fixture } from './references.coordinate-c2-fixtures';
import type { CoordinateC2Reference } from './references.coordinate-c2';

type Edge = readonly [string, string];
interface Check {
  readonly claim: string;
  readonly holds: boolean;
  readonly role: 'source' | 'intermediate' | 'answer' | 'manifest';
}
const nonzero = (v: V3) => {
  if (vIsZero(v)) throw new Error('Degenerate direction');
  return v;
};
const sameNames = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && new Set(a).size === a.length && a.every((id) => b.includes(id));

/** The two regular base tables are elementary triangle/square formulas, not the production n-gon recurrence. */
export function coordinateC2Source(fixture: CoordinateC2Fixture) {
  const { id, params } = fixture.template,
    zero = RAD_ZERO;
  const positive = (key: string) => {
    const value = parseExact(need(params[key], `missing dimension ${key}`));
    if (radSign(value) <= 0) throw new Error('Nonpositive dimension');
    return value;
  };
  const a = positive('a');
  let base: V3[],
    top: V3[],
    baseNames: string[],
    topNames: string[],
    center = v3(zero, zero, zero);
  if (id === 'cube' || id === 'box') {
    if ((params.definition ?? (id === 'cube' ? 'edge' : 'edges')) !== (id === 'cube' ? 'edge' : 'edges'))
      throw new Error('Unstated direct dimensions');
    const b = id === 'cube' ? a : positive('b'),
      c = id === 'cube' ? a : positive('c');
    base = [v3(zero, zero, zero), v3(a, zero, zero), v3(a, b, zero), v3(zero, b, zero)];
    top = base.map((p) => vAdd(p, v3(zero, zero, c)));
    baseNames = ['A', 'B', 'C', 'D'];
    topNames = ['A1', 'B1', 'C1', 'D1'];
  } else {
    if ((params.baseMeasure ?? 'side') !== 'side' || (id === 'pyramid' && (params.heightMode ?? 'height') !== 'height'))
      throw new Error('Unstated regular dimensions');
    if ((id === 'prism' && params.n !== '3') || (id === 'pyramid' && params.n !== '4'))
      throw new Error('Regular frame outside independent slice');
    const h = positive('h'),
      half = div(a, q(2));
    if (id === 'prism') {
      const altitude = radMul(half, parseExact('√3'));
      base = [v3(zero, zero, zero), v3(a, zero, zero), v3(half, altitude, zero)];
      center = v3(half, div(altitude, q(3)), zero);
      baseNames = ['A', 'B', 'C'];
      topNames = ['A1', 'B1', 'C1'];
      top = base.map((p) => vAdd(p, v3(zero, zero, h)));
    } else {
      base = [v3(zero, zero, zero), v3(a, zero, zero), v3(a, a, zero), v3(zero, a, zero)];
      center = v3(half, half, zero);
      baseNames = ['A', 'B', 'C', 'D'];
      topNames = ['S'];
      top = [vAdd(center, v3(zero, zero, h))];
    }
    if (!vEq(vCentroid(base), center)) throw new Error('Incorrect independent base centre');
    const origin = params.origin ?? (id === 'pyramid' ? 'center' : 'vertex');
    if (origin !== 'center' && origin !== 'vertex') throw new Error('Unknown stored origin');
    if (origin === 'center') {
      base = base.map((p) => vSub(p, center));
      top = top.map((p) => vSub(p, center));
    }
  }
  const native = [...baseNames, ...topNames],
    positions: Record<string, V3> = Object.fromEntries(native.map((name, i) => [name, [...base, ...top][i]]));
  const baseEdges: Edge[] = baseNames.map((name, i) => [name, baseNames[(i + 1) % baseNames.length]]);
  const edges: Edge[] =
    id === 'pyramid'
      ? [...baseEdges, ...baseNames.map((name): Edge => [name, 'S'])]
      : [
          ...baseEdges,
          ...topNames.map((name, i): Edge => [name, topNames[(i + 1) % topNames.length]]),
          ...baseNames.map((name, i): Edge => [name, topNames[i]]),
        ];
  const faces: readonly string[][] =
    id === 'pyramid'
      ? [baseNames, ...baseEdges.map(([a, b]) => [a, b, 'S'])]
      : [baseNames, topNames, ...baseEdges.map(([a, b], i) => [a, b, topNames[(i + 1) % topNames.length], topNames[i]])];
  const definitions = new Map(fixture.extras.map((extra) => [extra.name, extra.def]));
  if (definitions.size !== fixture.extras.length || fixture.extras.some((e) => native.includes(e.name)))
    throw new Error('Duplicate source point');
  const active = new Set<string>(),
    authored: string[] = [],
    shares: Record<string, Rad> = {};
  const point = (name: string): V3 => {
    if (positions[name]) return positions[name];
    if (active.has(name)) throw new Error('Cyclic affine definition');
    active.add(name);
    const def = need(definitions.get(name), `missing source point ${name}`),
      from = point(def.a),
      to = point(def.b);
    let share: Rad;
    if (def.kind === 'midpoint') share = q(1, 2);
    else if (def.kind === 'ratio') {
      const parts = parseRatioParts(def.m, def.n);
      if (!parts.m.ok || !parts.n.ok || parts.bothZero) throw new Error('Invalid nonnegative rational ratio');
      const m = radFromRat(parts.m.value),
        n = radFromRat(parts.n.value);
      share = div(m, radAdd(m, n));
    } else {
      nonzero(vSub(to, from));
      share = parseExact(def.t);
    }
    positions[name] = vAdd(from, vScale(vSub(to, from), share));
    shares[name] = share;
    authored.push(name);
    active.delete(name);
    return positions[name];
  };
  const r = fixture.plane.refs,
    form = fixture.plane.form;
  if (
    (form === undefined && r.length !== 3) ||
    (form === 'parallel-line' && r.length !== 4) ||
    (form === 'parallel-lines' && r.length !== 5) ||
    (form === 'parallel-plane' && (r.length < 4 || r.length > 41))
  )
    throw new Error('Invalid plane cardinality');
  const p = r.map(point),
    anchor = need(p[0], 'missing plane anchor');
  let directions: readonly [V3, V3];
  if (form === undefined) directions = [vSub(p[1], p[0]), vSub(p[2], p[0])];
  else if (form === 'parallel-line') directions = [vSub(p[1], p[0]), vSub(p[3], p[2])];
  else if (form === 'parallel-lines') directions = [vSub(p[2], p[1]), vSub(p[4], p[3])];
  else directions = [vSub(p[2], p[1]), vSub(p[3], p[1])];
  const normal = nonzero(vCross(nonzero(directions[0]), nonzero(directions[1]))),
    offset = vDot(normal, anchor);
  const value = (p: V3) => radSub(vDot(normal, p), offset);
  if (form === 'parallel-line' && radIsZero(value(p[2]))) throw new Error('Parallel line lies in target plane');
  if (form === 'parallel-lines' && [p[1], p[3]].some((v) => radIsZero(value(v))))
    throw new Error('Parallel direction carrier lies in target plane');
  if (form === 'parallel-plane') {
    if (new Set(r.slice(1)).size !== r.length - 1 || r.slice(1).includes(r[0])) throw new Error('Repeated reference plane point');
    if (p.slice(4).some((v) => !radIsZero(vDot(normal, vSub(v, p[1]))))) throw new Error('Noncoplanar reference plane');
    if (radIsZero(value(p[1]))) throw new Error('Reference plane equals target plane');
  }
  return { positions, native, authored, shares, edges, faces, directions, normal, offset, center, value };
}

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value !== null && typeof value === 'object')
    return `{${Object.entries(value)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${JSON.stringify(k)}:${stable(v)}`)
      .join(',')}}`;
  return JSON.stringify(value);
}
const sourceKey = (f: CoordinateC2Fixture) =>
  stable({ template: f.template, plane: f.plane, extras: [...f.extras].sort((a, b) => a.name.localeCompare(b.name)) });

export function coordinateC2Parallelogram(p: readonly V3[]): boolean {
  return p.length === 4 && vEq(vSub(p[1], p[0]), vSub(p[2], p[3])) && vEq(vSub(p[2], p[1]), vSub(p[3], p[0]));
}

export function validateCoordinateC2Reference(
  reference: CoordinateC2Reference,
  retained: CoordinateC2Fixture,
  supplied = retained,
  suppliedPositions?: Readonly<Record<string, V3>>,
): readonly Check[] {
  const checks: Check[] = [];
  const check = (claim: string, holds: boolean, role: Check['role'] = 'intermediate') => checks.push({ claim, holds, role });
  check(
    'Original task definitions are retained',
    reference.fixture === retained.id && supplied.id === retained.id && sourceKey(retained) === sourceKey(supplied),
    'source',
  );
  if (checks.some((c) => !c.holds)) return checks;
  const source = coordinateC2Source(supplied),
    { positions, native, authored, edges, faces, normal, offset, value } = source;
  if (suppliedPositions)
    check(
      'Supplied positions equal re-derived native and authored positions',
      Object.entries(positions).every(([id, p]) => !!suppliedPositions[id] && vEq(p, suppliedPositions[id])),
      'source',
    );
  check('Complete demanded affine closure', sameNames(Object.keys(reference.authored), authored));
  for (const id of authored) check(`Authored coordinate ${id}`, !!reference.authored[id] && vEq(positions[id], reference.authored[id]));
  check(
    'Both form-specific directions are retained',
    source.directions.every((v, i) => vEq(v, reference.directions[i])),
  );
  check('Raw cross product and anchor offset', vEq(normal, reference.normal) && radEq(offset, reference.offset));
  check('All native evaluations are present', sameNames(Object.keys(reference.vertexValues), native));
  for (const id of native)
    check(`Plane evaluation ${id}`, !!reference.vertexValues[id] && radEq(value(positions[id]), reference.vertexValues[id]));
  const boundary = reference.boundary,
    at = new Map(boundary.map((p) => [p.id, p.at]));
  check(
    'Distinct boundary names and positions',
    at.size === boundary.length && boundary.every((p, i) => boundary.every((q, j) => i === j || !vEq(p.at, q.at))),
  );
  const met: V3[] = [],
    membership = new Map<string, Set<number>>();
  const add = (p: V3, edge: Edge) => {
    if (!met.some((q) => vEq(p, q))) met.push(p);
    const named = boundary.find((q) => vEq(p, q.at));
    if (named) {
      const fs = membership.get(named.id) ?? new Set<number>();
      faces.forEach((f, i) => {
        if (edge.every((id) => f.includes(id))) fs.add(i);
      });
      membership.set(named.id, fs);
    }
  };
  check('Complete edge ledger exactly once', reference.ledger.length === edges.length);
  let fresh = 0,
    authoredCrossings = 0;
  for (let i = 0; i < edges.length; i++) {
    const edge = edges[i],
      [a, b] = edge,
      A = positions[a],
      B = positions[b],
      fa = value(A),
      fb = value(B),
      sa = radSign(fa),
      sb = radSign(fb),
      w = need(reference.ledger[i], 'missing edge ledger row');
    check(`Ledger edge order ${a}/${b}`, w.edge[0] === a && w.edge[1] === b);
    if (sa === 0 && sb === 0) {
      check('Contained edge retains both native identities', w.kind === 'contained' && sameNames(w.points, [a, b]));
      add(A, edge);
      add(B, edge);
    } else if (sa === 0 || sb === 0) {
      const id = sa === 0 ? a : b;
      check('Endpoint retains native identity', w.kind === 'endpoint' && w.points.length === 1 && w.points[0] === id);
      add(positions[id], edge);
    } else if (sa === sb) check('Strict same-side edge has no meeting', w.kind === 'none' && w.points.length === 0);
    else {
      const share = div(fa, radSub(fa, fb)),
        meeting = vAdd(A, vScale(vSub(B, A), share));
      check('Crossing has its exact directed share', w.kind === 'crossing' && w.share !== undefined && radEq(w.share, share));
      check(
        'Crossing names exactly its boundary point',
        w.points.length === 1 && !!at.get(w.points[0]) && vEq(at.get(w.points[0])!, meeting),
      );
      const reused = authored.find((id) => vEq(positions[id], meeting));
      if (reused) {
        authoredCrossings++;
        check(
          'An authored meeting is reused with its proved identity',
          authored.includes(w.points[0]) && vEq(positions[w.points[0]], meeting),
        );
      } else {
        fresh++;
        check(
          'Fresh corner does not steal a reserved name',
          !native.includes(w.points[0]) && !supplied.extras.some((e) => e.name === w.points[0]),
        );
      }
      add(meeting, edge);
    }
  }
  check(
    'Boundary equals the complete set of edge intersections',
    boundary.length >= 3 && met.length === boundary.length && met.every((p) => boundary.some((q) => vEq(p, q.at))),
  );
  for (let i = 0; i < boundary.length; i++) {
    const a = boundary[i],
      b = boundary[(i + 1) % boundary.length],
      incident = membership.get(a.id);
    check('Every boundary chord lies in a native face', !!incident && [...incident].some((face) => membership.get(b.id)?.has(face)));
    check(
      'Cyclic orientation and strict convexity',
      boundary.every(
        (p, j) => j === i || j === (i + 1) % boundary.length || radSign(vDot(vCross(vSub(b.at, a.at), vSub(p.at, a.at)), normal)) > 0,
      ),
    );
    check('Named native/authored boundary points retain their coordinates', !positions[a.id] || vEq(positions[a.id], a.at));
  }
  const p = boundary.map((p) => p.at),
    first = need(p[0], 'empty boundary');
  const fans = p.slice(1, -1).map((p, i) => vCross(vSub(p, first), vSub(boundary[i + 2].at, first)));
  check('Every oriented fan product appears once', fans.length === reference.fan.length && fans.every((v, i) => vEq(v, reference.fan[i])));
  const sum = fans.reduce(vAdd, v3(RAD_ZERO, RAD_ZERO, RAD_ZERO));
  check('Exact binary fan sum', vEq(sum, reference.sum));
  // Independent area comparison: shoelace in a nondegenerate coordinate projection,
  // then restore by |normal|/|normal component|. This is not the fan implementation.
  const axis = (['x', 'y', 'z'] as const).find((axis) => !radIsZero(normal[axis]))!;
  const [u, v] = axis === 'x' ? (['y', 'z'] as const) : axis === 'y' ? (['z', 'x'] as const) : (['x', 'y'] as const);
  const twice = p.reduce(
    (total, a, i) => radAdd(total, radSub(radMul(a[u], p[(i + 1) % p.length][v]), radMul(a[v], p[(i + 1) % p.length][u]))),
    RAD_ZERO,
  );
  const areaSquared = div(radMul(radSquare(twice), vLenSq(normal)), radMul(q(4), radSquare(normal[axis])));
  check('Projected shoelace agrees with the fan', radEq(areaSquared, div(vLenSq(sum), q(4))));
  check('Exact squared section area', radSign(areaSquared) > 0 && radEq(areaSquared, reference.expected.squared), 'answer');
  const parallelogram = coordinateC2Parallelogram(p);
  check(
    'Exactly one fan and the independently justified parallelogram candidate',
    sameNames(
      reference.costs.map((cost) => cost.recipe),
      ['fan', ...(parallelogram ? ['parallelogram'] : [])],
    ),
    'manifest',
  );
  if (parallelogram)
    check(
      'Parallelogram cross has full area, without a quarter factor',
      radEq(vLenSq(vCross(vSub(p[1], p[0]), vSub(p[3], p[0]))), areaSquared),
    );
  for (const cost of reference.costs) {
    const regular = supplied.template.id === 'prism' || supplied.template.id === 'pyramid',
      n = Number(supplied.template.params.n);
    const units: Record<string, number> = {
      'source.length': 0,
      'length.from-source': 0,
      frame: 1,
      'template.vertex': 1,
      'source.regular-dimension': 0,
      'regular.frame': 1,
      'regular.vertex': 1,
      'regular.base': n - 1 + (supplied.template.id === 'pyramid' || supplied.template.params.origin === 'center' ? n : 0),
      'source.division': 0,
      'point.affine': 2,
      'vector.difference': 1,
      'plane.normal': 3,
      'plane.equation': 1,
      'plane.equation-defined': 1,
      'plane.value': 1,
      'edge.meet': 2,
      'edge.meet-authored': 2,
      'section.boundary': 1,
      'area.fan-cross': 5,
      'vector.sum': 1,
      'area.from-cross': 2,
      'section.parallelogram': 2,
      'area.parallelogram-cross': 3,
      'area.from-parallelogram': 2,
    };
    check(
      'Frozen coordinate operation valuation',
      cost.policy === 'coordinate-section-v2-independent' &&
        new Set(cost.operations.map((p) => p.operation)).size === cost.operations.length &&
        cost.operations.every((p) => Number.isSafeInteger(p.count) && p.count >= 0 && p.unitCost === units[p.operation]),
      'manifest',
    );
    check(
      'Frozen operation total includes genuinely new corners',
      cost.newCorners === fresh && cost.total === cost.operations.reduce((total, op) => total + op.count * op.unitCost, 2 * fresh),
      'manifest',
    );
    const requiredCounts: Record<string, number> = {
      ...(regular
        ? { 'source.regular-dimension': 2, 'regular.frame': 1, 'regular.base': 1, 'regular.vertex': native.length }
        : { 'source.length': 3, 'length.from-source': 3, frame: 1, 'template.vertex': native.length }),
      'source.division': authored.length,
      'point.affine': authored.length,
      'vector.difference': 2,
      'plane.normal': 1,
      [supplied.plane.form ? 'plane.equation-defined' : 'plane.equation']: 1,
      'plane.value': native.length,
      'edge.meet': edges.length - authoredCrossings,
      'edge.meet-authored': authoredCrossings,
      'section.boundary': 1,
      ...(cost.recipe === 'fan'
        ? { 'area.fan-cross': fans.length, 'vector.sum': fans.length - 1, 'area.from-cross': 1 }
        : { 'section.parallelogram': 1, 'area.parallelogram-cross': 1, 'area.from-parallelogram': 1 }),
    };
    // Missing zero counts are harmless; required zero-cost source applications are not optional.
    const counts = new Map(cost.operations.map((op) => [op.operation, op.count]));
    check(
      'Every recipe operation has its exact count',
      Object.entries(requiredCounts).every(([operation, count]) => (counts.get(operation) ?? 0) === count) &&
        cost.operations.every((op) => op.count === (requiredCounts[op.operation] ?? 0)),
      'manifest',
    );
    check(
      'Area suffix belongs to its declared candidate',
      cost.recipe === 'fan' || (cost.recipe === 'parallelogram' && parallelogram),
      'manifest',
    );
  }
  return checks;
}
