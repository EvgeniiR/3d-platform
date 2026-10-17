/** Separation by a proved plane membership, never by a coordinate noncollinearity premise. */
import { compare, factKey } from '../claim/identity';
import type { Claim } from '../claim/types';
import { boundPremises, direction, makeRule, planeNormal, result } from './pilotIncidence';

export const incidenceNoncollinearPlane = makeRule({
  id: 'incidence.noncollinear-plane',
  family: 'definition',
  chapter: 'foundations',
  cost: 0,
  *bindings(view) {
    const members = new Map<string, string[]>(),
      outside: Extract<Claim, { kind: 'not-in-plane' }>[] = [];
    for (const { claim } of [...view.facts].sort((a, b) => compare(a.key, b.key))) {
      if (!view.spend()) return;
      if (claim.kind === 'in-plane') {
        const points = members.get(claim.plane) ?? [];
        points.push(claim.point);
        members.set(claim.plane, points);
      }
      if (claim.kind === 'not-in-plane') outside.push(claim);
    }
    const requested = view.requestedTriangles && new Set<string>();
    for (const triangle of view.requestedTriangles ?? []) {
      if (!view.spend()) return;
      requested!.add(factKey({ kind: 'noncollinear', triangle }));
    }
    for (const { point: r, plane } of outside) {
      if (!view.spend()) return;
      const points = members.get(plane) ?? [];
      for (let i = 0; i < points.length; i++)
        for (let j = i + 1; j < points.length; j++) {
          if (!view.spend()) return;
          for (const triangle of [
            [points[i], points[j], r],
            [points[j], points[i], r],
          ] as const) {
            if (!view.spend()) return;
            if (requested && !requested.has(factKey({ kind: 'noncollinear', triangle }))) continue;
            yield { kind: 'incidence.noncollinear-plane', triangle, plane };
          }
        }
    }
  },
  hypotheses(snapshot, { triangle, plane }) {
    const [p, q, r] = triangle;
    return new Set(triangle).size === 3 && direction(snapshot, [p, q]) && planeNormal(snapshot, plane)
      ? [
          { kind: 'in-plane', point: p, plane },
          { kind: 'in-plane', point: q, plane },
          { kind: 'not-in-plane', point: r, plane },
        ]
      : null;
  },
  bound: {
    domain: (view, { triangle: [p, q, r], plane }) =>
      new Set([p, q, r]).size === 3 && Boolean(direction(view.snapshot, [p, q]) && planeNormal(view.snapshot, plane)),
    select: function* (view, { triangle, plane }) {
      if (view.requestedTriangles !== undefined) {
        let requested = false;
        for (const candidate of view.requestedTriangles) {
          if (!view.spend()) return;
          if (factKey({ kind: 'noncollinear', triangle: candidate }) === factKey({ kind: 'noncollinear', triangle })) requested = true;
        }
        if (!requested) return;
      }
      const [p, q, r] = triangle;
      const premises = boundPremises(view, [
        { kind: 'in-plane', point: p, plane },
        { kind: 'in-plane', point: q, plane },
        { kind: 'not-in-plane', point: r, plane },
      ]);
      if (premises) yield premises;
    },
  },
  conclude: (_snapshot, { triangle }) => result({ kind: 'noncollinear', triangle }),
});

export const incidenceConvexTriangle = makeRule({
  id: 'incidence.convex-triangle',
  family: 'definition',
  chapter: 'foundations',
  cost: 0,
  *bindings(view) {
    if (view.requestedBindings !== undefined) {
      for (const binding of view.requestedBindings) {
        if (!view.spend()) return;
        if (binding.kind === 'incidence.convex-triangle') yield binding;
      }
      return;
    }
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'noncollinear') yield { kind: 'incidence.convex-triangle', triangle: claim.triangle };
    }
  },
  hypotheses(_snapshot, { triangle }) {
    return triangle.length === 3 && new Set(triangle).size === 3 ? [{ kind: 'noncollinear', triangle }] : null;
  },
  bound: {
    domain: (_view, { triangle }) => triangle.length === 3 && new Set(triangle).size === 3,
    select: function* (view, { triangle }) {
      const premises = boundPremises(view, [{ kind: 'noncollinear', triangle }]);
      if (premises) yield premises;
    },
  },
  conclude: (_snapshot, { triangle }) => result({ kind: 'convex-polygon', cycle: triangle }),
});

export const INCIDENCE_SEPARATION_RULES = [incidenceNoncollinearPlane, incidenceConvexTriangle] as const;
