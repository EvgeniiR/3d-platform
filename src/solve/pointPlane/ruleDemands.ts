import { focusRules } from '../planning/focus';
import { requirePlaneTriple } from '../claim/planes';
import { RAD_ONE, RAD_ZERO, radEq, radFromRat, radSub } from '../../math/rad';
import { rat } from '../../math/rational';
import { compare, factKey, planeId, stableKey } from '../claim/identity';
import type { Carrier, Cycle, FactEntry, LineRef, RuleRegistry, RuleView, Triple } from '../claim/types';
import type { PreparedPointPlane } from './prepare';
import { Plan, shape, length, volume, ortho, regular, member, normal } from '../planning/demands';
import { appendPyramidLateralVolumeSpine } from '../planning/pyramidVolume';

const sameSet = (a: readonly string[], b: readonly string[]) => stableKey([...a].sort(compare)) === stableKey([...b].sort(compare));
function bindingKey(record: Readonly<Record<string, unknown>>, fields: readonly string[]): string {
  return stableKey(
    fields.map((key) => {
      const value = record[key];
      if (key === 'cycle') return factKey(regular(value as Cycle));
      if (Array.isArray(value)) return [...value].sort(compare);
      if (key === 'carrier') return shape(member('', value as Carrier));
      return value;
    }),
  );
}

function buildPlan(prepared: PreparedPointPlane): Plan | null {
  const {
    strategy: { id, base: b, top: t, apex: s },
    roles: { target, targetPlane },
    argumentPlan,
    snapshot,
  } = prepared;
  const axialPyramid = ['pyramid-square-centre', 'pyramid-square-far', 'pyramid-triangle-vertex', 'pyramid-hexagon-centre'].includes(id);
  if (!(
    id === 'box-corner' ||
    id === 'box-diagonal' ||
    axialPyramid ||
    id === 'prism-hexagon-side' ||
    id === 'prism-triangle-oblique' ||
    id === 'pyramid-square-height-share' ||
    id === 'tetrahedron-half-edge'
  ))
    return null;
  const plan = new Plan(snapshot);
  const midpoint = (a: string, b: string) =>
    Object.keys(snapshot.points).find((p) => {
      const d = snapshot.points[p].definition;
      return (d.kind === 'midpoint' || (d.kind === 'division' && radEq(d.t, radFromRat(rat(1, 2))))) && sameSet([d.a, d.b], [a, b]);
    });
  const footOf = (point: string) =>
    Object.keys(snapshot.points).find((p) => {
      const d = snapshot.points[p].definition;
      return d.kind === 'foot-line' && d.point === point;
    });
  const base = planeId([b[0], b[1], b[2]]);
  if (id === 'box-corner') {
    if (!t) return null;
    plan.add({ kind: 'definition.box' });
    const supporting: Triple = [b[0], b[1], b[3]],
      supportingPlane = planeId([b[0], b[1], b[2]]);
    plan.triangleAltitude(supporting, b[1], b[0]);
    plan.heightVolume(t[2], supporting, supportingPlane, b[2]);
    plan.pythagoras(b[0], b[1], b[3]);
    plan.pythagoras(b[2], b[1], t[2]);
    plan.pythagoras(t[3], b[3], t[2]);
    const face = requirePlaneTriple(snapshot, targetPlane);
    plan.add({ kind: 'area.equilateral', triangle: face }, [
      length([face[0], face[1]]),
      length([face[1], face[2]]),
      length([face[2], face[0]]),
    ]);
    plan.distanceVolume(target, targetPlane);
  } else if (id === 'box-diagonal') {
    if (!t) return null;
    plan.add({ kind: 'definition.box' });
    const supporting: Triple = [b[0], b[1], b[3]],
      supportingPlane = planeId(supporting);
    plan.triangleRight(supporting, b[0]);
    plan.heightVolume(t[2], supporting, supportingPlane, b[2]);
    plan.pythagoras(t[3], b[3], t[2]);
    plan.direction([b[0], b[3]], [b[3], t[2]], planeId([b[3], t[3], t[2]]));
    plan.triangleRight(requirePlaneTriple(snapshot, targetPlane), b[3]);
    plan.distanceVolume(target, targetPlane);
  } else if (axialPyramid) {
    if (!s) return null;
    const medianMidpoint = b.length === 3 ? midpoint(b[0], b[1]) : undefined;
    // The triangular centre is two thirds along the median from the opposite vertex.
    const o =
      b.length === 3
        ? Object.keys(snapshot.points).find((point) => {
            const d = snapshot.points[point].definition;
            return (
              d.kind === 'division' &&
              ((d.a === b[2] && d.b === medianMidpoint && radEq(d.t, radFromRat(rat(2, 3)))) ||
                (d.a === medianMidpoint && d.b === b[2] && radEq(d.t, radFromRat(rat(1, 3)))))
            );
          })
        : midpoint(b[0], b[b.length / 2]);
    if (!o) return null;
    plan.pyramidAxis(b, s, o, base, medianMidpoint);
    if (argumentPlan === 'geometry') {
      const m = medianMidpoint ?? midpoint(b[0], b[1]),
        f = footOf(o);
      if (!m || !f) return null;
      const axial = planeId([s, o, m]),
        edge = [b[0], b[1]] as const;
      plan.construct(m);
      plan.construct(f);
      plan.radius(b, o, b[0], m);
      plan.direction([s, o], edge, base);
      plan.direction([s, o], [o, m], base);
      plan.perpendicular(edge, [s, o], [o, m], axial, o);
      plan.rightAltitude(o, s, m, f);
      plan.direction(edge, [o, f], axial);
      plan.perpendicular([o, f], edge, [s, m], targetPlane, m);
      plan.distance(o, f, targetPlane);
      const anchor = medianMidpoint ?? b[0];
      if (target !== o)
        plan.add({ kind: 'distance.affine-scale', point: o, a: anchor, b: target, plane: targetPlane, inverse: true }, [
          plan.membership(anchor, { kind: 'plane', plane: targetPlane }),
          plan.division(o),
          { kind: 'distance-sq', point: o, plane: targetPlane, value: RAD_ZERO },
        ]);
    } else if (id === 'pyramid-square-far' || id === 'pyramid-triangle-vertex') {
      const m = medianMidpoint ?? midpoint(b[0], b[1]);
      if (!m) return null;
      const edge = [b[0], b[1]] as const,
        axial = planeId([s, o, m]),
        supporting = [b[0], b[1], b[2]] as const;
      plan.construct(m);
      plan.radius(b, o, b[0], m);
      plan.direction([s, o], [o, m], base);
      plan.pythagoras(o, s, m);
      // The face altitude follows from the axial plane, without measuring
      // either equal lateral edge or introducing the sought perpendicular.
      plan.direction([s, o], edge, base);
      plan.perpendicular(edge, [s, o], [o, m], axial, o);
      plan.direction(edge, [s, m], axial);
      plan.triangleAltitude(requirePlaneTriple(snapshot, targetPlane), s, m);
      if (b.length === 3)
        plan.add({ kind: 'area.equilateral', triangle: supporting }, [length([b[0], b[1]]), length([b[1], b[2]]), length([b[2], b[0]])]);
      else plan.triangleRight(supporting, b[1]);
      plan.heightVolume(s, supporting, base, o);
      plan.distanceVolume(target, targetPlane);
    } else if (snapshot.figure?.kind === 'regular-pyramid' && snapshot.figure.mode === 'side-apothem') {
      // The original apothem already owns this midpoint through the checked height triangle.
      const m = midpoint(b[0], b[1]);
      if (!m) return null;
      const edge = [b[0], b[1]] as const,
        axial = planeId([s, o, m]),
        supporting: Triple = [o, b[0], b[1]];
      plan.radius(b, o, b[0], m);
      plan.direction([s, o], edge, base);
      plan.perpendicular(edge, [s, o], [o, m], axial, o);
      plan.direction(edge, [s, m], axial);
      plan.triangleAltitude(supporting, o, m);
      plan.triangleAltitude(requirePlaneTriple(snapshot, targetPlane), s, m);
      plan.heightVolume(s, supporting, base, o);
      plan.distanceVolume(target, targetPlane);
    } else {
      for (const vertex of [b[0], b[1]]) {
        plan.radius(b, o, vertex);
        plan.direction([s, o], [o, vertex], base);
        plan.pythagoras(o, s, vertex);
      }
      const supporting: Triple = [o, b[0], b[1]];
      if (b.length === 6)
        plan.add({ kind: 'area.equilateral', triangle: supporting }, [length([o, b[0]]), length([o, b[1]]), length([b[0], b[1]])]);
      else plan.heron(supporting);
      plan.heightVolume(s, supporting, base, o);
      plan.heron(requirePlaneTriple(snapshot, targetPlane));
      plan.distanceVolume(target, targetPlane);
    }
  } else if (id === 'prism-hexagon-side') {
    const h = Object.keys(snapshot.points).find((p) => {
      const d = snapshot.points[p].definition;
      return (
        d.kind === 'division' &&
        ((d.a === b[1] && d.b === b[2] && radEq(d.t, radFromRat(rat(-1, 2)))) ||
          (d.a === b[2] && d.b === b[1] && radEq(d.t, radFromRat(rat(3, 2)))))
      );
    });
    if (!h || !t) return null;
    plan.native(b, true);
    plan.construct(h);
    plan.altitude(b, b[0], [b[1], b[2]], h);
    if (argumentPlan === 'geometry') {
      plan.direction([b[1], t[1]], [b[0], h], base);
      plan.perpendicular([b[0], h], [b[1], b[2]], [b[1], t[1]], targetPlane, b[1]);
      // H is on the extended side; the native lateral face supplies any fourth vertex.
      plan.add({ kind: 'incidence.point-on-contained-line', point: h, line: [b[1], b[2]], plane: targetPlane }, [
        plan.membership(h, { kind: 'line', line: [b[1], b[2]] }),
        plan.contained([b[1], b[2]], targetPlane),
      ]);
      plan.distance(target, h, targetPlane);
    } else {
      const face = [b[1], b[2], t[2]] as const;
      const q = t[2],
        lower = b[2],
        tri = [b[0], b[1], b[2]] as const;
      plan.triangleAltitude(tri, b[0], h);
      plan.heightVolume(q, tri, base, lower);
      plan.direction([lower, q], [b[1], b[2]], base);
      plan.triangleRight(face, lower);
      plan.distanceVolume(target, targetPlane, face);
    }
  } else if (id === 'pyramid-square-height-share') {
    const o = midpoint(b[0], b[2]);
    if (!o || !s) return null;
    const edge = plan.division(target);
    if (edge.kind !== 'division') return null;
    const anchor = b[1],
      t = edge.a === anchor ? edge.t : radSub(RAD_ONE, edge.t);
    plan.pyramidAxis(b, s, o, argumentPlan === 'geometry' ? targetPlane : base);
    if (argumentPlan === 'geometry') {
      const image = Object.keys(snapshot.points).find((point) => {
        const d = snapshot.points[point].definition;
        if (d.kind !== 'division' && d.kind !== 'midpoint') return false;
        const u = d.kind === 'midpoint' ? radFromRat(rat(1, 2)) : d.t;
        return (d.a === anchor && d.b === o && radEq(u, t)) || (d.a === o && d.b === anchor && radEq(radSub(RAD_ONE, u), t));
      });
      if (!image) return null;
      const axis: LineRef = [s, o],
        parallel: LineRef = [target, image];
      plan.construct(image);
      plan.add({ kind: 'similarity.parallel-division', vertex: anchor, first: s, second: o, point: target, image }, [
        edge,
        plan.division(image),
        length(axis),
      ]);
      plan.add({ kind: 'perpendicular.parallel-normal', line: parallel, normal: axis, plane: targetPlane }, [
        { kind: 'parallel-directions', first: parallel, second: axis },
        normal(axis, targetPlane),
      ]);
      plan.add({ kind: 'projection.foot-plane', point: target, foot: image, plane: targetPlane }, [
        plan.membership(image, { kind: 'plane', plane: targetPlane }),
        normal(parallel, targetPlane),
      ]);
      plan.add({ kind: 'distance.from-foot', point: target, foot: image, plane: targetPlane }, [
        { kind: 'foot-plane', point: target, plane: targetPlane, foot: image },
        length(parallel),
      ]);
    } else {
      const tri = requirePlaneTriple(snapshot, base);
      // The original height is independent data; its base triangle is measured once and reused after scaling.
      const right = tri.find((p) => tri.filter((q) => q !== p).every((q) => (b.indexOf(q) - b.indexOf(p) + 4) % 2 === 1));
      if (!right) return null;
      if (snapshot.figure?.kind === 'regular-pyramid' && snapshot.figure.mode !== 'side-height') {
        const n = midpoint(b[0], b[1]),
          f = footOf(o);
        if (!n || !f) return null;
        appendPyramidLateralVolumeSpine(plan, {
          cycle: b,
          apex: s,
          centre: o,
          midpoint: n,
          foot: f,
          base,
          axial: planeId([s, o, n]),
          lateral: planeId([s, b[0], b[1]]),
        });
      } else {
        plan.triangleRight(tri, right);
        plan.heightVolume(s, tri, base, o);
      }
      plan.add({ kind: 'volume.affine-scale', fixed: tri, a: anchor, b: s, point: target }, [
        edge,
        volume([...tri, s]),
        ...[...tri, anchor].map((p) => plan.membership(p, { kind: 'plane', plane: base })),
      ]);
      plan.distanceVolume(target, targetPlane, tri);
    }
  } else if (id === 'tetrahedron-half-edge' && argumentPlan === 'volume') {
    if (!s) return null;
    // An independent native face supplies the whole tetrahedron's height before the target share scales its volume.
    const centre = Object.keys(snapshot.points).find((point) => {
      const d = snapshot.points[point].definition;
      const median = d.kind === 'division' ? snapshot.points[d.b]?.definition : undefined;
      return (
        d.kind === 'division' &&
        radEq(d.t, radFromRat(rat(2, 3))) &&
        (median?.kind === 'midpoint' || (median?.kind === 'division' && radEq(median.t, radFromRat(rat(1, 2)))))
      );
    });
    const d = centre && snapshot.points[centre].definition;
    if (!centre || !d || d.kind !== 'division') return null;
    const median = snapshot.points[d.b].definition;
    if (median.kind !== 'midpoint' && !(median.kind === 'division' && radEq(median.t, radFromRat(rat(1, 2))))) return null;
    const supporting = [d.a, median.a, median.b] as const;
    const apex = [...b, s].find((point) => !supporting.includes(point));
    if (!apex) return null;
    const supportingPlane = planeId(supporting);
    plan.pyramidAxis(supporting, apex, centre, supportingPlane, d.b);
    plan.radius(supporting, centre, d.a);
    plan.direction([apex, centre], [centre, d.a], supportingPlane);
    plan.add({ kind: 'metric.pythagoras-leg', at: centre, a: d.a, b: apex }, [
      ortho([centre, d.a], [centre, apex]),
      length([centre, d.a]),
      length([d.a, apex]),
    ]);
    plan.add({ kind: 'area.equilateral', triangle: supporting }, [
      length([supporting[0], supporting[1]]),
      length([supporting[1], supporting[2]]),
      length([supporting[2], supporting[0]]),
    ]);
    plan.heightVolume(apex, supporting, supportingPlane, centre);
    const fixed = requirePlaneTriple(snapshot, targetPlane);
    const edge = plan.division(target);
    if (edge.kind !== 'division') return null;
    const anchor = edge.a === s ? edge.b : edge.a;
    plan.add({ kind: 'volume.affine-scale', fixed, a: anchor, b: s, point: target }, [
      edge,
      volume([...fixed, s]),
      ...[...fixed, anchor].map((point) => plan.membership(point, { kind: 'plane', plane: targetPlane })),
    ]);
    plan.add({ kind: 'area.equilateral', triangle: fixed }, [
      length([fixed[0], fixed[1]]),
      length([fixed[1], fixed[2]]),
      length([fixed[2], fixed[0]]),
    ]);
    plan.distanceVolume(target, targetPlane, fixed);
  } else if (id === 'tetrahedron-half-edge') {
    // The textbook perpendicular of a point of a lateral edge: the parallel to the height meets the median from the
    // edge's base end at the same share, similar triangles give its length, and its foot lies in the base.
    const edge = plan.division(target);
    if (edge.kind !== 'division' || !s) return null;
    const anchor = edge.a === s ? edge.b : edge.a;
    const side = midpoint(b[1], b[2]);
    const centre = Object.keys(snapshot.points).find((p) => {
      const d = snapshot.points[p].definition;
      return d.kind === 'division' && d.a === b[0] && d.b === side && radEq(d.t, radFromRat(rat(2, 3)));
    });
    const image = centre && midpoint(anchor, centre);
    if (!side || !centre || !image) return null;
    const axis: LineRef = [s, centre],
      parallel: LineRef = [target, image];
    plan.pyramidAxis(b, s, centre, base, side);
    plan.radius(b, centre, anchor);
    plan.direction(axis, [anchor, centre], base);
    plan.add({ kind: 'metric.pythagoras-leg', at: centre, a: anchor, b: s }, [
      ortho([centre, anchor], [centre, s]),
      length([centre, anchor]),
      length([anchor, s]),
    ]);
    plan.construct(image);
    plan.add({ kind: 'similarity.parallel-division', vertex: anchor, first: s, second: centre, point: target, image }, [
      plan.division(target),
      plan.division(image),
      length(axis),
    ]);
    plan.add({ kind: 'perpendicular.parallel-normal', line: parallel, normal: axis, plane: base }, [
      { kind: 'parallel-directions', first: parallel, second: axis },
      normal(axis, base),
    ]);
    plan.add({ kind: 'projection.foot-plane', point: target, foot: image, plane: base }, [
      plan.membership(image, { kind: 'plane', plane: base }),
      normal(parallel, base),
    ]);
    plan.add({ kind: 'distance.from-foot', point: target, foot: image, plane: base }, [
      { kind: 'foot-plane', point: target, plane: base, foot: image },
      length(parallel),
    ]);
  } else if (argumentPlan === 'volume') {
    if (!t) return null;
    const m = midpoint(t[0], t[1]);
    if (!m) return null;
    const top = planeId([t[0], t[1], t[2]]),
      lateralBase = [b[0], t[0], b[1]] as const;
    const lateral = planeId(lateralBase),
      height = [t[2], m] as const,
      vertical = [b[0], t[0]] as const;
    plan.native(t, true);
    plan.construct(m);
    plan.altitude(t, t[2], [t[0], t[1]], m);
    plan.direction(vertical, height, top);
    plan.perpendicular(height, vertical, [t[0], t[1]], lateral, t[0]);
    plan.direction(vertical, [b[0], b[1]], base);
    plan.triangleRight(lateralBase, b[0]);
    plan.heightVolume(t[2], lateralBase, lateral, m);
    // Two native lateral rectangles supply the oblique face's sides, then Heron its area.
    for (const i of [0, 1]) {
      plan.direction([b[i], t[i]], [t[i], t[2]], top);
      plan.add({ kind: 'metric.pythagoras', at: t[i] }, [ortho([t[i], b[i]], [t[i], t[2]]), length([t[i], b[i]]), length([t[i], t[2]])]);
    }
    const face = requirePlaneTriple(snapshot, targetPlane);
    plan.add({ kind: 'area.heron', triangle: face }, [length([b[0], b[1]]), length([b[0], t[2]]), length([b[1], t[2]])]);
    plan.distanceVolume(target, targetPlane);
  } else {
    if (!t) return null;
    const h = midpoint(b[0], b[1]),
      m = midpoint(t[0], t[1]);
    if (!h || !m) return null;
    const f = footOf(m);
    if (!f) return null;
    const top = planeId([t[0], t[1], t[2]]),
      axial = planeId([h, m, t[2]]);
    const ab: LineRef = [b[0], b[1]],
      pq: LineRef = [t[0], t[1]],
      vertical: LineRef = [b[0], t[0]],
      hm: LineRef = [h, m],
      mc: LineRef = [m, t[2]];
    plan.native(t, true);
    for (const p of [h, m, f]) plan.construct(p);
    plan.altitude(t, t[2], pq, m);
    plan.add({ kind: 'parallel.midpoint-transfer', a: b[0], b: b[1], p: t[0], q: t[1], h, m }, [
      { kind: 'equal-directed-segments', first: ab, second: pq },
      plan.division(h),
      plan.division(m),
    ]);
    plan.add({ kind: 'metric.equal-segment', first: vertical, second: hm }, [
      { kind: 'equal-directed-segments', first: vertical, second: hm },
      length(vertical),
    ]);
    plan.direction(vertical, mc, top);
    plan.transfer(vertical, hm, mc);
    plan.direction(vertical, ab, base);
    plan.transfer(vertical, hm, ab);
    plan.transfer(pq, ab, mc);
    plan.rightAltitude(m, h, t[2], f);
    plan.perpendicular(ab, hm, mc, axial, m);
    plan.direction(ab, [m, f], axial);
    plan.perpendicular([m, f], ab, [h, t[2]], targetPlane, h);
    plan.distance(m, f, targetPlane);
    plan.add({ kind: 'distance.parallel-line', point: target, other: m, line: pq, carrier: ab, plane: targetPlane }, [
      plan.membership(target, { kind: 'line', line: pq }),
      plan.membership(m, { kind: 'line', line: pq }),
      { kind: 'parallel-directions', first: pq, second: ab },
      plan.contained(ab, targetPlane),
    ]);
    plan.add({ kind: 'distance.equal-transfer', point: target, other: m, plane: targetPlane }, [
      { kind: 'equal-plane-distances', first: target, second: m, plane: targetPlane },
      { kind: 'distance-sq', point: m, plane: targetPlane, value: RAD_ZERO },
    ]);
  }
  // Admission selects only demanded semantic sources, preserving their original authority checks.
  const wanted = new Set([...plan.demands.values()].flatMap((entries) => entries.flatMap((entry) => [...entry.facts])));
  for (const [source, record] of Object.entries(snapshot.sources))
    if (wanted.has(shape(record.claim))) plan.add({ kind: 'source.admit', source });
  return plan;
}

/** Focus only declared configurations; all proof checks, costs and curriculum metadata remain intact. */
export function focusPointPlaneRules(
  prepared: PreparedPointPlane,
  rules: RuleRegistry,
  registry: RuleRegistry = rules,
  options: { readonly finiteOnly?: true } = {},
): RuleRegistry {
  const plan = buildPlan(prepared);
  if (!plan) return options.finiteOnly ? rules : combine(rules);
  const indexed = new WeakMap<readonly FactEntry[], Map<string, FactEntry[]>>();
  function index(view: RuleView): Map<string, FactEntry[]> | null {
    const cached = indexed.get(view.facts);
    if (cached) return cached;
    const found = new Map<string, FactEntry[]>();
    for (const entry of view.facts) {
      if (!view.spend()) return null;
      const key = shape(entry.claim),
        group = found.get(key) ?? [];
      group.push(entry);
      found.set(key, group);
    }
    indexed.set(view.facts, found);
    return found;
  }
  const focused = rules.map((rule) => {
    const demands = plan.demands.get(rule.id) ?? [];
    // A rule's finite binding patterns share one schema; index them before search starts.
    const fields = Object.keys(demands[0]?.binding ?? {}).sort(compare);
    const bindings = new Map(demands.map((demand) => [bindingKey(demand.binding, fields), demand]));
    // Several bindings may request the same premise. Select that real fact once before joining.
    const requested = new Set(demands.flatMap((demand) => [...demand.facts]));
    function* propose(view: RuleView) {
      if (!demands.length) return;
      const facts = index(view);
      if (!facts) return;
      const selected = new Map<string, FactEntry>();
      for (const key of requested) {
        if (!view.spend()) return;
        for (const entry of facts.get(key) ?? []) {
          if (!view.spend()) return;
          selected.set(entry.key, entry);
        }
      }
      const entries = [...selected.values()].sort((a, b) => compare(a.key, b.key));
      for (const proposal of rule.propose({ ...view, facts: entries, byKey: undefined, byShape: undefined, factRevision: undefined })) {
        if (!view.spend()) return;
        const demand = bindings.get(bindingKey(proposal.binding as unknown as Record<string, unknown>, fields));
        if (!demand) continue;
        let accepted = true;
        for (const key of proposal.premises) {
          if (!view.spend()) return;
          const entry = selected.get(key);
          if (!entry || !demand.facts.has(shape(entry.claim))) {
            accepted = false;
            break;
          }
        }
        if (accepted) yield proposal;
      }
    }
    return {
      ...rule,
      discovery: { kind: 'fact-shapes' as const, shapes: [...requested].sort(compare), propose },
      propose,
    };
  });
  return options.finiteOnly ? focused : combine(focused);
  function combine(accelerators: RuleRegistry): RuleRegistry {
    const inferred = focusRules(prepared.snapshot, [], registry, undefined, {
      goals: [
        { kind: 'distance-sq', point: prepared.roles.target, plane: prepared.roles.targetPlane },
        ...(plan?.requests.flatMap((request) => request.facts) ?? []),
      ],
    });
    return inferred.map((rule) => {
      const accelerator = accelerators.find((entry) => entry.id === rule.id);
      if (!accelerator || (plan && rule.id === 'source.admit')) return rule;
      // Without a finite spine the native proposer already enumerates every binding from all facts.
      // Run it once; the shared profile still supplies independent theorem IDs outside this registry.
      if (!plan) return accelerator;
      return {
        ...accelerator,
        deferredDiscovery: rule.deferredDiscovery,
        *propose(view: RuleView) {
          const seen = new Set<string>();
          for (const proposer of [accelerator, rule])
            for (const proposal of proposer.propose(view)) {
              if (!view.spend('registration')) return;
              const key = stableKey(proposal);
              if (seen.has(key)) continue;
              seen.add(key);
              yield proposal;
            }
        },
      };
    });
  }
}
