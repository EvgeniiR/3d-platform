import { figureCapabilities } from '../rules/figureCapabilities';
/** A finite parallel-projection argument for two tetrahedron medians and a third face median. */
import { RAD_ONE, radDiv, radEq, radFromInt, radSub } from '../../math/rad';
import type { Claim, DivisionRef, LineRef, ProofSnapshot, Triple } from '../claim/types';
import { figureFaces } from '../claim/sectionTruth';
import { MetricSpine } from '../planning/metricDemands';
import type { ClaimDemand } from '../planning/demandTypes';
import { sameLine } from '../rules/pilotIncidence';
import type { MeasureRecipe } from './types';

const half = radDiv(RAD_ONE, radFromInt(2))!;
const third = radDiv(RAD_ONE, radFromInt(3))!;
const sixth = radDiv(RAD_ONE, radFromInt(6))!;
const twoFifths = radDiv(radFromInt(2), radFromInt(5))!;
const member = (point: string, plane: string): Claim => ({ kind: 'in-plane', point, plane });
const on = (point: string, line: LineRef): Claim => ({ kind: 'on-line', point, line });
const nc = (triangle: Triple): Claim => ({ kind: 'noncollinear', triangle });
const par = (first: LineRef, second: LineRef): Claim => ({ kind: 'parallel-directions', first, second });
const div = (point: string, a: string, b: string, t = half): Extract<Claim, { kind: 'division' }> => ({ kind: 'division', point, a, b, t });
const scale = (first: LineRef, second: LineRef, k = half): Extract<Claim, { kind: 'directed-scale' }> => ({
  kind: 'directed-scale',
  first,
  second,
  scale: k,
});

export function intersectionRatioRecipes(base: ProofSnapshot, numerator: LineRef, denominator: LineRef): readonly MeasureRecipe[] {
  const figure = figureCapabilities(base.figure);
  if (figure?.kind !== 'regular-tetrahedron') return [];
  const inspect = new MetricSpine(base),
    native = new Set(figure.vertices);
  for (const [pq, cm] of [
    [numerator, denominator],
    [denominator, numerator],
  ] as const) {
    for (const [P, Q] of [pq, [pq[1], pq[0]]] as readonly LineRef[]) {
      const q = base.points[Q]?.definition,
        p = base.points[P]?.definition;
      if (
        q?.kind !== 'authored-intersection' ||
        q.definition.kind !== 'cross-lines' ||
        q.definition.a !== P ||
        !q.definition.along ||
        p?.kind !== 'authored-intersection' ||
        p.definition.kind !== 'cross-plane' ||
        p.definition.along ||
        !p.definition.b ||
        p.definition.form !== 'parallel-line' ||
        !sameLine(q.definition.along, cm)
      )
        continue;
      const M = cm.find((id) => !native.has(id)),
        C = cm.find((id) => native.has(id));
      if (!M || !C) continue;
      const md = inspect.division(M);
      if (!md || !radEq(md.t, half) || ![md.a, md.b].every((id) => native.has(id))) continue;
      const B = [q.definition.c, q.definition.d].find((id) => native.has(id));
      const L = [q.definition.c, q.definition.d].find((id) => !native.has(id));
      if (!B || !L || ![md.a, md.b].includes(B)) continue;
      const A = md.a === B ? md.b : md.a,
        ld = inspect.division(L);
      const K = [p.definition.a, p.definition.b].find((id) => id !== A),
        kd = K && inspect.division(K);
      if (!K || !ld || !kd || !radEq(ld.t, half) || !radEq(kd.t, half)) continue;
      const D = [ld.a, ld.b].find((id) => id !== C);
      if (
        !D ||
        !native.has(D) ||
        new Set([A, B, C, D]).size !== 4 ||
        !sameLine([ld.a, ld.b], [C, D]) ||
        !sameLine([kd.a, kd.b], [B, D]) ||
        !sameLine([p.definition.a, p.definition.b], [A, K]) ||
        !sameLine(p.definition.refs.slice(0, 2) as unknown as LineRef, [B, L]) ||
        !sameLine(p.definition.refs.slice(2) as unknown as LineRef, [C, M])
      )
        continue;
      const plan = new MetricSpine(base),
        plane = plan.carrier([A, B, C]);
      // Native-face orientation follows the source; labels and authored array order do not select the proof.
      const face = figureFaces(figure).find((f) => [A, B, C].every((id) => f.includes(id)))!;
      plan.add({ kind: 'section.native-face', cycle: face, plane });
      plan.add({ kind: 'section.noncollinear', cycle: face, triangle: [A, B, C] }, [{ kind: 'convex-polygon', cycle: face }]);
      plan.add({ kind: 'position.native-outside', point: D, plane, face });
      for (const point of [K, L, M, P, Q])
        for (const [source, record] of Object.entries(base.sources))
          if (record.origin.kind === 'point-definition' && record.origin.point === point) plan.add({ kind: 'source.admit', source });
      plan.add({ kind: 'position.division-outside', point: L, a: C, b: D, plane }, [
        member(C, plane),
        { kind: 'not-in-plane', point: D, plane },
        div(L, C, D),
      ]);
      const axis: LineRef = [B, L],
        axisFacts: Claim[] = [member(B, plane), { kind: 'not-in-plane', point: L, plane }];
      const projected = (through: string, name: string) => {
        const point = plan.addAux({ kind: 'parallel-plane-intersection', through, direction: axis, plane: [A, B, C] }, name);
        plan.add({ kind: 'construction.parallel-plane-intersection', point, through, direction: axis, plane }, axisFacts);
        return point;
      };
      const E = projected(D, 'E'),
        F = projected(K, 'F'),
        R = projected(P, 'R');
      const endpoint = (point: string, line: LineRef, evidence: ClaimDemand[] = []) =>
        plan.add({ kind: 'incidence.definition', point, carrier: { kind: 'line', line } }, evidence);
      endpoint(L, axis);
      const projectionDivision = (
        point: string,
        a: string,
        b: string,
        foot: string,
        firstFoot: string,
        secondFoot: string,
        division: Claim,
      ) => {
        const facts: Claim[] = [division, ...axisFacts];
        for (const [original, image] of [
          [a, firstFoot],
          [b, secondFoot],
          [point, foot],
        ]) {
          facts.push(member(image, plane));
          if (original !== image) facts.push(axis.includes(image) ? on(original, axis) : par([original, image], axis));
        }
        plan.add({ kind: 'projection.parallel-division', point, a, b, foot, firstFoot, secondFoot, direction: axis, plane }, facts);
      };
      projectionDivision(L, C, D, B, C, E, div(L, C, D));
      projectionDivision(K, B, D, F, B, E, div(K, B, D));
      plan.add({ kind: 'projection.parallel-line', point: P, a: A, b: K, foot: R, firstFoot: A, secondFoot: F, direction: axis, plane }, [
        on(P, [A, K]),
        ...axisFacts,
        member(A, plane),
        member(F, plane),
        member(R, plane),
        par([K, F], axis),
        par([P, R], axis),
      ]);
      plan.add({ kind: 'incidence.affine', point: M, carrier: { kind: 'plane', plane } }, [
        div(M, A, B),
        member(A, plane),
        member(B, plane),
      ]);
      plan.add({ kind: 'projection.parallel-segment', first: [P, Q], second: [R, B], reference: [C, M], direction: axis, plane }, [
        par([P, Q], [C, M]),
        member(C, plane),
        member(M, plane),
        ...axisFacts,
        member(R, plane),
        par([P, R], axis),
        on(Q, axis),
      ]);
      const solveDivision = (
        equations: readonly [DivisionRef] | readonly [DivisionRef, DivisionRef],
        target: DivisionRef,
        facts: Claim[],
      ) => plan.add({ kind: 'section.division-solve', equations, target }, facts);
      solveDivision(
        [
          { point: B, a: C, b: E },
          { point: F, a: B, b: E },
        ],
        { point: B, a: F, b: C },
        [div(B, C, E), div(F, B, E)],
      );
      solveDivision(
        [
          { point: B, a: C, b: E },
          { point: F, a: B, b: E },
        ],
        { point: C, a: B, b: F },
        [div(B, C, E), div(F, B, E)],
      );
      const FBC = on(F, [B, C]);
      endpoint(E, [C, E], [member(E, plane)]);
      plan.add({ kind: 'incidence.affine', point: F, carrier: { kind: 'line', line: [C, E] } }, [
        div(F, B, E),
        on(B, [C, E]),
        on(E, [C, E]),
      ]);
      plan.add({ kind: 'incidence.replace-carrier', point: F, line: [B, C], carrier: [C, E] }, [on(F, [C, E]), on(B, [C, E])]);
      plan.add({ kind: 'incidence.replace-collinear', triangle: [B, C, A], point: F }, [nc([A, B, C]), FBC]);
      const ncABF = nc([A, B, F]);
      const CBF = on(C, [B, F]);
      plan.add({ kind: 'incidence.replace-carrier', point: C, line: [B, F], carrier: [B, C] }, [FBC]);
      endpoint(B, [B, A]);
      endpoint(A, [B, A]);
      plan.add({ kind: 'incidence.affine', point: M, carrier: { kind: 'line', line: [B, A] } }, [
        div(M, A, B),
        on(A, [B, A]),
        on(B, [B, A]),
      ]);
      plan.add({ kind: 'section.thales-nonparallel', apex: B, first: [F, A], second: [C, M] }, [
        ncABF,
        div(C, B, F, radFromInt(-2)),
        div(M, B, A),
        CBF,
        on(M, [B, A]),
      ]);
      for (const line of [
        [A, F],
        [C, M],
      ] as const)
        plan.add(
          { kind: 'incidence.line-in-plane', line, plane },
          line.map((id) => member(id, plane)),
        );
      const T = plan.addAux({ kind: 'line-intersection', first: [A, F], second: [C, M] }, 'T');
      plan.add({ kind: 'construction.line-intersection', point: T, first: [A, F], second: [C, M], plane }, [
        { kind: 'line-in-plane', line: [A, F], plane },
        { kind: 'line-in-plane', line: [C, M], plane },
        { kind: 'not-parallel-directions', first: [C, M], second: [F, A] },
      ]);
      plan.add({ kind: 'incidence.replace-collinear', triangle: [A, F, B], point: R }, [ncABF, on(R, [A, F])]);
      plan.add({ kind: 'incidence.replace-collinear', triangle: [F, A, C], point: T }, [nc([F, A, C]), on(T, [A, F])]);
      // Establish the other orientation of the first noncollinear triangle through its proved carrier.
      plan.add({ kind: 'incidence.replace-collinear', triangle: [C, B, A], point: F }, [nc([A, B, C]), FBC]);
      plan.add({ kind: 'incidence.replace-carrier', point: T, line: [A, R], carrier: [A, F] }, [on(T, [A, F]), on(R, [A, F])]);
      plan.add({ kind: 'incidence.replace-carrier', point: R, line: [F, T], carrier: [A, F] }, [on(R, [A, F]), on(T, [A, F])]);
      plan.add({ kind: 'section.thales', apex: A, first: [B, R], second: [M, T] }, [
        nc([A, B, R]),
        on(M, [A, B]),
        on(T, [A, R]),
        par([M, T], [B, R]),
        div(M, A, B),
      ]);
      // BR is parallel to CM by the parallelogram. MT is on CM; parallel transitivity keeps that premise explicit.
      endpoint(M, [C, M]);
      plan.add({ kind: 'section.collinear-directions', first: [M, T], second: [C, M], carrier: [C, M] }, [
        on(T, [C, M]),
        on(M, [C, M]),
        on(C, [C, M]),
      ]);
      endpoint(C, [C, M]);
      plan.add({ kind: 'parallel.transitive', first: [M, T], via: [C, M], second: [R, B] }, [par([M, T], [C, M]), par([R, B], [C, M])]);
      plan.add({ kind: 'section.thales', apex: F, first: [C, T], second: [B, R] }, [
        nc([F, C, T]),
        on(B, [F, C]),
        on(R, [F, T]),
        par([B, R], [C, T]),
        div(B, F, C, third),
      ]);
      // The connector CT has the same direction as CM, through T on the same supporting line.
      plan.add({ kind: 'section.collinear-directions', first: [C, T], second: [C, M], carrier: [C, M] }, [
        on(C, [C, M]),
        on(T, [C, M]),
        on(M, [C, M]),
      ]);
      plan.add({ kind: 'parallel.transitive', first: [B, R], via: [C, M], second: [C, T] }, [par([R, B], [C, M]), par([C, T], [C, M])]);
      plan.add({ kind: 'incidence.replace-carrier', point: B, line: [F, C], carrier: [B, C] }, [FBC]);
      const compose = (first: LineRef, via: LineRef, second: LineRef, facts: Claim[]) =>
        plan.add({ kind: 'section.scale-compose', first, via, second }, facts);
      compose([M, T], [B, R], [C, T], [scale([M, T], [B, R]), scale([B, R], [C, T], third)]);
      plan.add({ kind: 'section.scale-as-division', point: M, a: T, b: C }, [scale([M, T], [C, T], sixth)]);
      plan.add({ kind: 'section.division-scale', division: { point: M, a: T, b: C } }, [div(M, T, C, sixth)]);
      compose([B, R], [C, T], [C, M], [scale([B, R], [C, T], third), scale([M, C], [T, C], radSub(RAD_ONE, sixth))]);
      compose(
        [P, Q],
        [B, R],
        [C, M],
        [{ kind: 'equal-directed-segments', first: [P, Q], second: [R, B] }, scale([B, R], [C, M], twoFifths)],
      );
      plan.add({ kind: 'measure.ratio-scale', numerator, denominator }, [scale([P, Q], [C, M], radSub(radFromInt(0), twoFifths))]);
      const recipe = plan.finish('measure.ratio.parallel-projection');
      if (recipe) return [{ ...recipe, argument: 'parallel-projection-ratio', auxiliaryAllowance: 4 }];
    }
  }
  return [];
}
