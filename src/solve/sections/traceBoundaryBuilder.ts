/** Shared finite trace bookkeeping. Every inferred share is registered only with its theorem demand. */
import { appendParallelDirections } from '../planning/schoolConstructions';
import { RAD_ONE, radDiv, radMul, radSub, type Rad } from '../../math/rad';
import { auxiliaryId, compare, factKey, immutable, stableKey } from '../claim/identity';
import type { Cycle, DivisionRef, LineRef, Placement, ProofSnapshot, Triple } from '../claim/types';
import type { ClaimDemand } from '../planning/demandTypes';
import { MetricSpine, metricLine as line } from '../planning/metricDemands';
import { directedScaleValue } from '../rules/sectionRatios';
import { sectionNativeFaces } from '../rules/sectionIncidence';
import type { SectionPlanRecipe, SectionTraceEvent } from './types';

export type Division = Extract<ClaimDemand, { kind: 'division' }>;
export const member = (point: string, plane: string): ClaimDemand => ({ kind: 'in-plane', point, plane });
export const on = (point: string, carrier: LineRef): ClaimDemand => ({ kind: 'on-line', point, line: carrier });
export const contained = (carrier: LineRef, plane: string): ClaimDemand => ({ kind: 'line-in-plane', line: carrier, plane });
export const direction = (carrier: LineRef, plane: string): ClaimDemand => ({ kind: 'direction-in-plane', line: carrier, plane });
export const parallel = (first: LineRef, second: LineRef): ClaimDemand => ({ kind: 'parallel-directions', first, second });
export const equal = (first: LineRef, second: LineRef): ClaimDemand => ({ kind: 'equal-directed-segments', first, second });
const scale = (first: LineRef, second: LineRef, coefficient: Rad = RAD_ONE): ClaimDemand => ({
  kind: 'directed-scale',
  first,
  second,
  scale: coefficient,
});
export const nc = (triangle: Triple): Extract<ClaimDemand, { kind: 'noncollinear' }> => ({ kind: 'noncollinear', triangle });
const sameLine = (a: LineRef, b: LineRef) => stableKey(line(...a)) === stableKey(line(...b));

export class TraceBoundaryBuilder {
  readonly s: MetricSpine;
  readonly native: readonly Cycle[];
  readonly shares = new Map<string, Division>();
  readonly goals: Placement[] = [];
  readonly events: SectionTraceEvent[] = [];
  private readonly noncollinear = new Set<string>();
  private readonly scales: Extract<ClaimDemand, { kind: 'directed-scale' | 'equal-directed-segments' }>[] = [];
  private readonly introduced = new Set<string>();
  /** Planes through three given points, besides the question plane and the native faces: their points are members by definition. */
  private readonly carried = new Map<string, Triple>();
  constructor(
    readonly base: ProofSnapshot,
    readonly question: SectionPlanRecipe['question'],
  ) {
    this.s = new MetricSpine(base);
    this.native = sectionNativeFaces(base.figure!);
    for (const point of Object.keys(base.points)) {
      const d = this.s.division(point);
      if (d) {
        this.s.construct(point);
        this.register(d);
      }
    }
    for (const face of this.native) this.facePlane(face);
    this.s.add({ kind: 'section.plane-definition', plane: question.plane });
  }
  register(d: Division) {
    this.shares.set(d.point, d);
    this.s.registerDivision(d.point, d.a, d.b, d.t);
    return d;
  }
  share(point: string, a: string, b: string): Division {
    const d = this.shares.get(point);
    if (!d || !sameLine([d.a, d.b], [a, b])) throw Error('A trace share needs a retained theorem');
    return { kind: 'division', point, a, b, t: d.a === a ? d.t : radSub(RAD_ONE, d.t) };
  }
  facePlane(face: Cycle) {
    const plane = this.s.carrier([face[0], face[1], face[2]]);
    this.s.add({ kind: 'section.native-face', cycle: face, plane });
    return plane;
  }
  plane(points: readonly string[]) {
    const face = this.native.find((f) => points.every((p) => f.includes(p)));
    if (!face) throw Error('A trace must name a native face plane');
    return this.facePlane(face);
  }
  evidence(points: readonly string[]): ClaimDemand[] {
    return [...new Set(points)].flatMap((point) => {
      const r = this.s.snapshot.points[point];
      if (r?.origin !== 'auxiliary') return [];
      const d = r.definition;
      if (d.kind === 'line-intersection') return [on(point, d.first)];
      if (d.kind === 'parallel-intersection') return [on(point, d.carrier)];
      return this.s.evidence([point]);
    });
  }
  online(point: string, carrier: LineRef): void {
    carrier = line(...carrier);
    if (carrier.includes(point)) {
      this.s.add({ kind: 'incidence.definition', point, carrier: { kind: 'line', line: carrier } }, this.evidence(carrier));
      return;
    }
    const definition = this.s.snapshot.points[point]?.definition;
    if (definition?.kind === 'line-intersection' && [definition.first, definition.second].some((l) => sameLine(l, carrier))) return;
    if (definition?.kind === 'parallel-intersection' && sameLine(definition.carrier, carrier)) return;
    const d = this.shares.get(point);
    if (!d || !sameLine([d.a, d.b], carrier)) throw Error('A trace incidence needs a retained division');
    this.online(d.a, carrier);
    this.online(d.b, carrier);
    this.s.add({ kind: 'incidence.affine', point, carrier: { kind: 'line', line: carrier } }, [d, on(d.a, carrier), on(d.b, carrier)]);
  }
  /** The plane through `triple`, whose three points are members by the plane's own definition. */
  carry(triple: Triple): string {
    const plane = this.s.carrier(triple);
    if (!this.carried.has(plane)) {
      this.carried.set(plane, triple);
      this.s.add({ kind: 'section.plane-definition', plane });
    }
    return plane;
  }
  inPlane(point: string, plane: string): void {
    if (plane === this.question.plane || this.carried.get(plane)?.includes(point)) return;
    const face = this.native.find((f) => this.facePlane(f) === plane);
    if (!face) throw Error('Unknown trace carrier');
    if (face.includes(point)) return;
    const d = this.shares.get(point);
    if (d && [d.a, d.b].every((p) => face.includes(p))) {
      this.s.add({ kind: 'incidence.affine', point, carrier: { kind: 'plane', plane } }, [d, member(d.a, plane), member(d.b, plane)]);
      return;
    }
    const r = this.s.snapshot.points[point]?.definition,
      carriers = r?.kind === 'line-intersection' ? [r.first, r.second] : r?.kind === 'parallel-intersection' ? [r.carrier] : [];
    const carrier = carriers.find((l) => l.every((p) => face.includes(p)));
    if (!carrier) throw Error('A trace point has no proved face incidence');
    this.contain(carrier, plane);
    this.s.add({ kind: 'incidence.point-on-contained-line', point, line: carrier, plane }, [on(point, carrier), contained(carrier, plane)]);
  }
  contain(carrier: LineRef, plane: string): LineRef {
    carrier = line(...carrier);
    carrier.forEach((p) => this.inPlane(p, plane));
    this.s.add({ kind: 'incidence.line-in-plane', line: carrier, plane }, [...carrier.map((p) => member(p, plane))]);
    return carrier;
  }
  inDirection(carrier: LineRef, plane: string) {
    carrier = this.contain(carrier, plane);
    this.s.add({ kind: 'section.direction-contained', line: carrier, plane }, [contained(carrier, plane)]);
  }
  transferDirection(carrier: LineRef, reference: LineRef, plane: string, relation = parallel(carrier, reference)) {
    this.s.add({ kind: 'section.direction-transfer', line: carrier, reference, plane }, [relation, direction(reference, plane)]);
  }
  subparallel(first: LineRef, carrier: LineRef) {
    [...new Set([...first, ...carrier])].forEach((p) => this.online(p, carrier));
    this.s.add(
      { kind: 'parallel.on-line', first: line(...first), second: line(...carrier) },
      first.map((p) => on(p, carrier)),
    );
    return parallel(first, carrier);
  }
  transitive(first: LineRef, via: LineRef, second: LineRef, a = parallel(first, via), b = parallel(via, second)) {
    this.s.add({ kind: 'parallel.transitive', first, via, second }, [a, b]);
    return parallel(first, second);
  }
  divisionScale(point: string, a: string, b: string) {
    const d = this.share(point, a, b);
    this.s.add({ kind: 'section.division-scale', division: { point, a, b } }, [d]);
    const relation = scale([a, point], [a, b], d.t) as Extract<ClaimDemand, { kind: 'directed-scale' }>;
    this.scales.push(relation);
    this.scales.push({ kind: 'directed-scale', first: [point, b], second: [a, b], scale: radSub(RAD_ONE, d.t) });
    return relation;
  }
  compose(first: LineRef, via: LineRef, second: LineRef, a: ClaimDemand, b: ClaimDemand) {
    this.s.add({ kind: 'section.scale-compose', first, via, second }, [a, b]);
    const left = (a.kind === 'directed-scale' || a.kind === 'equal-directed-segments') && directedScaleValue(a, first, via),
      right = (b.kind === 'directed-scale' || b.kind === 'equal-directed-segments') && directedScaleValue(b, via, second);
    if (!left || !right) throw Error('Missing directed composition coefficient');
    const relation = scale(first, second, radMul(left, right)) as Extract<ClaimDemand, { kind: 'directed-scale' }>;
    this.scales.push(relation);
    return relation;
  }
  relation(first: LineRef, second: LineRef) {
    const found = this.scales.find((c) => directedScaleValue(c, first, second));
    if (!found) throw Error('Missing directed triangle side');
    return found;
  }
  asDivision(point: string, a: string, b: string, t: Rad, relation: ClaimDemand) {
    this.s.add({ kind: 'section.scale-as-division', point, a, b }, [relation]);
    return this.register({ kind: 'division', point, a, b, t });
  }
  solveDivision(target: DivisionRef, t: Rad, equations: readonly [Division] | readonly [Division, Division]) {
    if (equations.length === 1 && equations[0].point === target.point && sameLine([equations[0].a, equations[0].b], [target.a, target.b]))
      return this.register({ kind: 'division', ...target, t });
    this.s.add(
      {
        kind: 'section.division-solve',
        target,
        equations: equations.map(({ point, a, b }) => ({ point, a, b })) as [DivisionRef] | [DivisionRef, DivisionRef],
      },
      equations,
    );
    return this.register({ kind: 'division', ...target, t });
  }
  triangleScale(first: Triple, second: Triple, knownFirst: LineRef, knownSecond: LineRef, relations: readonly ClaimDemand[]) {
    this.noncollinearTriangle(second);
    this.s.add({ kind: 'section.triangle-scale', first, second, knownFirst, knownSecond }, [nc(second), ...relations]);
    const known = relations.find(
      (r) => (r.kind === 'directed-scale' || r.kind === 'equal-directed-segments') && directedScaleValue(r, knownFirst, knownSecond),
    );
    if (!known || (known.kind !== 'directed-scale' && known.kind !== 'equal-directed-segments')) throw Error('Missing triangle side ratio');
    const k = directedScaleValue(known, knownFirst, knownSecond)!;
    for (const [i, j] of [
      [0, 1],
      [0, 2],
      [1, 2],
    ])
      this.scales.push({ kind: 'directed-scale', first: [first[i], first[j]], second: [second[i], second[j]], scale: k });
  }
  ncTransfer(triangle: Triple, reference: Triple, first: ClaimDemand, second: ClaimDemand) {
    this.noncollinearTriangle(reference);
    this.s.add({ kind: 'section.noncollinear-transfer', triangle, reference }, [nc(reference), first, second]);
    this.noncollinear.add(factKey(nc(triangle)));
  }
  parallelPlanes(first: string, second: string, a: readonly [LineRef, LineRef], b: readonly [LineRef, LineRef]) {
    for (let i = 0; i < 2; i++) {
      this.inDirection(a[i], first);
      this.inDirection(b[i], second);
      this.transferDirection(a[i], b[i], second);
    }
    this.nonparallel(a[0], a[1], [a[0][0], a[0][1], a[1].find((p) => !a[0].includes(p))!]);
    const directions = a.map((d) => line(...d)).sort((x, y) => compare(stableKey(x), stableKey(y))) as unknown as readonly [
      LineRef,
      LineRef,
    ];
    this.s.add({ kind: 'position.plane-directions', first, second, directions }, [
      ...directions.flatMap((d) => [direction(d, first), direction(d, second)]),
      { kind: 'not-parallel-directions', first: directions[0], second: directions[1] },
    ]);
  }
  planeDirection(carrier: LineRef, first: string, second: string) {
    this.s.add({ kind: 'section.plane-direction-transfer', line: carrier, first, second }, [
      { kind: 'parallel-plane-directions', first, second },
      direction(carrier, first),
    ]);
  }
  /** Native face convexity or a separating native face proves every noncollinearity. */
  noncollinearTriangle(triangle: Triple): void {
    const key = factKey(nc(triangle));
    if (this.noncollinear.has(key)) return;
    this.noncollinear.add(key);
    const face = this.native.find((f) => triangle.every((p) => f.includes(p)));
    if (face) {
      this.s.add({ kind: 'section.noncollinear', triangle, cycle: face }, [{ kind: 'convex-polygon', cycle: face }]);
      return;
    }
    // Two rays from one native vertex: a nonzero proved side share preserves noncollinearity.
    for (let at = 0; at < 3; at++) {
      const [a, b, c] = [triangle[at], triangle[(at + 1) % 3], triangle[(at + 2) % 3]],
        replace = (p: string) => {
          const d = this.shares.get(p);
          return d && [d.a, d.b].includes(a) ? (d.a === a ? d.b : d.a) : p;
        },
        rb = replace(b),
        rc = replace(c);
      if ((rb === b && rc === c) || new Set([a, rb, rc]).size !== 3) continue;
      if (!this.native.some((f) => [a, rb, rc].every((p) => f.includes(p)))) continue;
      const reference: Triple = [a, rb, rc],
        proposed: Triple = [a, b, c];
      this.noncollinearTriangle(reference);
      const relation = (p: string, r: string) => (p === r ? this.subparallel([a, p], [a, r]) : this.divisionScale(p, a, r));
      this.s.add({ kind: 'section.noncollinear-transfer', triangle: proposed, reference }, [
        nc(reference),
        relation(b, rb),
        relation(c, rc),
      ]);
      return;
    }
    for (const f of this.native) {
      const supported = (p: string) =>
        f.includes(p) || (!!this.shares.get(p) && [this.shares.get(p)!.a, this.shares.get(p)!.b].every((q) => f.includes(q)));
      const inside = triangle.filter(supported);
      if (inside.length !== 2) continue;
      const outside = triangle.find((p) => !inside.includes(p))!,
        d = this.native.flat().includes(outside) ? undefined : this.shares.get(outside),
        plane = this.facePlane(f);
      if (d && !f.includes(d.a) && !f.includes(d.b)) {
        const carrier = line(d.a, d.b);
        if (![d.a, d.b].every((p) => this.native.flat().includes(p))) continue;
        const pairs = f.flatMap((a, i) => f.slice(i + 1).map((b) => line(a, b)));
        const reference = pairs.find((pair) => appendParallelDirections(this.s, carrier, pair));
        if (!reference) continue;
        inside.forEach((p) => this.inPlane(p, plane));
        this.inDirection(reference, plane);
        this.transferDirection(carrier, reference, plane);
        this.online(d.a, carrier);
        this.online(outside, carrier);
        this.s.add({ kind: 'position.native-outside', point: d.a, plane, face: f });
        this.s.add({ kind: 'position.parallel-line-plane', line: carrier, plane, witness: d.a }, [
          direction(carrier, plane),
          on(d.a, carrier),
          { kind: 'not-in-plane', point: d.a, plane },
        ]);
        this.s.add({ kind: 'position.parallel-carrier-outside', point: outside, line: carrier, plane }, [
          on(outside, carrier),
          { kind: 'line-plane-parallel', line: carrier, plane },
        ]);
        this.s.add({ kind: 'incidence.noncollinear-plane', triangle: [inside[0], inside[1], outside], plane }, [
          ...inside.map((p) => member(p, plane)),
          { kind: 'not-in-plane', point: outside, plane },
        ]);
        return;
      }
      if (d ? f.includes(d.a) === f.includes(d.b) : !this.native.flat().includes(outside)) continue;
      inside.forEach((p) => this.inPlane(p, plane));
      if (d) {
        const a = f.includes(d.a) ? d.a : d.b,
          b = a === d.a ? d.b : d.a;
        this.s.add({ kind: 'position.native-outside', point: b, plane, face: f });
        this.s.add({ kind: 'position.division-outside', point: outside, a, b, plane }, [
          d,
          member(a, plane),
          { kind: 'not-in-plane', point: b, plane },
        ]);
      } else this.s.add({ kind: 'position.native-outside', point: outside, plane, face: f });
      this.s.add({ kind: 'incidence.noncollinear-plane', triangle: [inside[0], inside[1], outside], plane }, [
        ...inside.map((p) => member(p, plane)),
        { kind: 'not-in-plane', point: outside, plane },
      ]);
      return;
    }
    // A positive area supplies an independent school certificate when no separating
    // native face proves noncollinearity (for example, three distinct parallel edges).
    if (triangle.every((point, i) => this.s.ensureLength(point, triangle[(i + 1) % 3]))) {
      this.s.add(
        { kind: 'area.heron', triangle },
        triangle.map((point, i) => ({
          kind: 'length-sq' as const,
          segment: [point, triangle[(i + 1) % 3]] as LineRef,
        })),
      );
      this.s.add({ kind: 'section.noncollinear-area', triangle }, [{ kind: 'triangle-area-sq', triangle }]);
      return;
    }
    this.noncollinear.delete(key);
    throw Error('A trace noncollinearity has no structural or metric proof');
  }
  nonparallel(first: LineRef, second: LineRef, triangle: Triple) {
    this.noncollinearTriangle(triangle);
    this.s.add({ kind: 'section.nonparallel', first, second, triangle }, [nc(triangle)]);
  }
  transferNonparallel(first: LineRef, second: LineRef, referenceFirst: LineRef, referenceSecond: LineRef) {
    this.s.add({ kind: 'section.nonparallel-transfer', first, second, referenceFirst, referenceSecond }, [
      { kind: 'not-parallel-directions', first: referenceFirst, second: referenceSecond },
      parallel(first, referenceFirst),
      parallel(second, referenceSecond),
    ]);
  }
  parallelMeet(through: string, along: LineRef, carrier: LineRef, plane: string, name: string, goal = true, inAlpha = true) {
    const definition = { kind: 'parallel-intersection' as const, through, direction: along, carrier },
      point = auxiliaryId(definition);
    this.s.auxiliaries[point] = { origin: 'auxiliary', definition, preferredName: name };
    this.inPlane(through, plane);
    this.contain(carrier, plane);
    this.s.add({ kind: 'construction.parallel-intersection', point, through, direction: along, carrier, plane }, [
      member(through, plane),
      direction(along, plane),
      contained(carrier, plane),
      { kind: 'not-parallel-directions', first: carrier, second: along },
    ]);
    this.introduced.add(point);
    if (goal) this.goals.push({ point, edge: carrier });
    if (inAlpha)
      this.s.add({ kind: 'section.parallel-membership', point, through, direction: along, plane: this.question.plane }, [
        member(through, this.question.plane),
        parallel([through, point], along),
        direction(along, this.question.plane),
      ]);
    if (inAlpha) this.events.push({ kind: 'parallel', carrier: plane, through, along, target: point, edge: carrier });
    return point;
  }
  lineMeet(first: LineRef, second: LineRef, plane: string, name: string, goal = true) {
    const definition = { kind: 'line-intersection' as const, first, second },
      point = auxiliaryId(definition);
    this.s.auxiliaries[point] = { origin: 'auxiliary', definition, preferredName: name };
    this.contain(first, plane);
    this.contain(second, plane);
    this.s.add({ kind: 'construction.line-intersection', point, first, second, plane }, [
      contained(first, plane),
      contained(second, plane),
      { kind: 'not-parallel-directions', first, second },
    ]);
    this.contain(first, this.question.plane);
    this.s.add({ kind: 'incidence.point-on-contained-line', point, line: first, plane: this.question.plane }, [
      on(point, first),
      contained(first, this.question.plane),
    ]);
    this.introduced.add(point);
    if (goal) this.goals.push({ point, edge: second });
    this.events.push({ kind: 'join', carrier: plane, through: first, target: point, edge: second });
    return point;
  }
  thales(apex: string, first: LineRef, second: LineRef) {
    const known = this.share(second[0], apex, first[0]);
    this.noncollinearTriangle([apex, ...first]);
    second.forEach((p, i) => this.online(p, [apex, first[i]]));
    this.s.add({ kind: 'section.thales', apex, first, second }, [
      nc([apex, ...first]),
      on(second[0], [apex, first[0]]),
      on(second[1], [apex, first[1]]),
      parallel(second, first),
      known,
    ]);
    return this.register({ kind: 'division', point: second[1], a: apex, b: first[1], t: known.t });
  }
  menelaus(triangle: Triple, first: string, second: string, target: string) {
    const [a, b, c] = triangle,
      m = this.share(first, a, b),
      n = this.share(second, b, c),
      rest = radMul(radSub(RAD_ONE, m.t), radSub(RAD_ONE, n.t)),
      t = radDiv(rest, radSub(rest, radMul(m.t, n.t)));
    if (!t) throw Error('Parallel Menelaus transversal');
    this.noncollinearTriangle(triangle);
    this.online(target, [c, a]);
    this.s.add({ kind: 'section.menelaus', triangle, first, second, target }, [
      nc(triangle),
      on(target, [first, second]),
      on(target, [c, a]),
      m,
      n,
    ]);
    return this.register({ kind: 'division', point: target, a: c, b: a, t });
  }
  finish(id: string, proposed: Cycle): SectionPlanRecipe {
    const placements: Placement[] = proposed.map((point) => {
      const goal = this.goals.find((g) => g.point === point);
      if (goal) return goal;
      const d = this.shares.get(point);
      if (d && !this.native.flat().includes(point)) return { point, edge: [d.a, d.b] };
      const face = this.native.find((f) => f.includes(point))!,
        at = face.indexOf(point);
      return { point, edge: [point, face[(at + 1) % face.length]] };
    });
    placements.sort((a, b) => {
      const first = this.goals.some((g) => g.point === a.point) || this.native.flat().includes(a.point),
        second = this.goals.some((g) => g.point === b.point) || this.native.flat().includes(b.point);
      return first !== second
        ? first
          ? -1
          : 1
        : compare(
            first
              ? factKey(member(a.point, this.question.plane) as Extract<ClaimDemand, { kind: 'in-plane' }>)
              : factKey(this.shares.get(a.point)!),
            second
              ? factKey(member(b.point, this.question.plane) as Extract<ClaimDemand, { kind: 'in-plane' }>)
              : factKey(this.shares.get(b.point)!),
          );
    });
    const supports = (p: string, face: Cycle) =>
      face.includes(p) || placements.find((g) => g.point === p)!.edge.every((v) => face.includes(v));
    const chords = this.native
      .flatMap((face) => {
        const touched = proposed.filter((p) => supports(p, face));
        return touched.length === 2 ? [{ edge: [touched[0], touched[1]] as LineRef, face }] : [];
      })
      .filter((c, i, all) => all.findIndex((d) => sameLine(d.edge, c.edge)) === i);
    const cycle: string[] = [],
      faces: Cycle[] = [];
    let current = [...proposed].sort(compare)[0],
      previous: string | undefined;
    while (cycle.length < proposed.length) {
      if (cycle.includes(current)) throw Error('Trace cycle repeats a corner');
      const incident = chords.filter((c) => c.edge.includes(current));
      if (incident.length !== 2) throw Error('Trace cycle has an incomplete face chord');
      const next = incident.find((c) => !c.edge.includes(previous ?? ''))!;
      cycle.push(current);
      faces.push(next.face);
      previous = current;
      current = next.edge.find((p) => p !== current)!;
    }
    if (current !== cycle[0]) throw Error('Trace cycle is open');
    // A plane through a complete native face is bounded by that face; the boundary theorem states its own vertex order.
    const supporting = this.native.find((face) => face.length === cycle.length && face.every((point) => cycle.includes(point)));
    if (supporting) {
      const next = (at: number) => supporting[(at + 1) % supporting.length];
      const adjacent = supporting.map((point, at) =>
        this.native.find(
          (face) =>
            face !== supporting &&
            face.some((q, j) => stableKey(line(point, next(at))) === stableKey(line(q, face[(j + 1) % face.length]))),
        ),
      );
      if (adjacent.every(Boolean)) {
        cycle.splice(0, cycle.length, ...supporting);
        faces.splice(0, faces.length, ...(adjacent as Cycle[]));
      }
    }
    this.noncollinearTriangle([cycle[0], cycle[1], cycle[2]]);
    this.s.add({ kind: 'section.boundary', plane: this.question.plane, cycle, placements, faces }, [
      ...cycle.map((p) => member(p, this.question.plane)),
      ...cycle.flatMap((p) => [
        ...(this.shares.has(p) && !this.native.flat().includes(p) ? [this.shares.get(p)!] : []),
        ...this.goals.filter((goal) => goal.point === p).map((goal) => on(p, goal.edge)),
      ]),
      nc([cycle[0], cycle[1], cycle[2]]),
      ...this.native
        .filter((face) => factKey({ kind: 'convex-polygon', cycle: face }) === factKey({ kind: 'convex-polygon', cycle }))
        .map((): ClaimDemand => ({ kind: 'convex-polygon', cycle })),
    ]);
    const traced = new Set(
      this.events.map((e) => (e.kind === 'parallel' ? stableKey(line(e.through, e.target)) : stableKey(line(...e.through)))),
    );
    for (let i = 0; i < cycle.length; i++) {
      const point = cycle[i],
        target = cycle[(i + 1) % cycle.length];
      if (traced.has(stableKey(line(point, target)))) continue;
      this.events.push({
        kind: 'join',
        carrier: this.facePlane(faces[i]),
        through: [point, target],
        target,
        edge: placements.find((p) => p.point === target)!.edge,
      });
    }
    return immutable({
      id,
      question: this.question,
      cycle,
      auxiliaries: this.s.auxiliaries,
      goalCorners: this.goals,
      planes: this.s.planes,
      ruleIds: [...new Set(this.s.demands.map((d) => d.binding.kind))],
      demands: this.s.demands,
      traceEvents: this.events,
    });
  }
}
