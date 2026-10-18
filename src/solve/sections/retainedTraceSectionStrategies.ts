/** Complete bounded school traces for the retained three-point and parallel-plane source orbits. */
import { RAD_ONE, radDiv, radMul, radNeg, radSub } from '../../math/rad';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { traceSectionCapability } from '../rules/sectionTraceSources';
import type { SectionPlanner } from './types';
import { TraceBoundaryBuilder as Builder, contained, direction, equal, member, nc, on, parallel } from './traceBoundaryBuilder';

export const retainedTraceSectionCorners: SectionPlanner = ({ base, context, question, route }) => {
  const record = base.planes[question.plane],
    cap = record && traceSectionCapability(base, record);
  if (
    !cap ||
    !SECTION_AUTHORITY.validate(base) ||
    route ||
    !['synthetic', 'traces'].includes(context.method) ||
    base.section?.plane !== question.plane ||
    question.kind !== 'section'
  )
    return [];
  const b = new Builder(base, question),
    s = b.s,
    alpha = question.plane;
  if (cap.orbit === 'tetrahedron-three-edge-menelaus') {
    const { A, B, C, D, M, N, K } = cap.roles,
      abc = b.plane([A, B, C]),
      acd = b.plane([A, C, D]);
    b.noncollinearTriangle([B, A, C]);
    s.add({ kind: 'section.thales-nonparallel', apex: B, first: [A, C], second: [M, N] }, [
      nc([B, A, C]),
      b.share(M, B, A),
      b.share(N, B, C),
    ]);
    const X = b.lineMeet([M, N], [A, C], abc, 'X', false);
    b.menelaus([A, B, C], M, N, X);
    b.noncollinearTriangle([C, A, D]);
    s.add({ kind: 'section.thales-nonparallel', apex: C, first: [A, D], second: [X, K] }, [
      nc([C, A, D]),
      b.share(X, C, A),
      b.share(K, C, D),
    ]);
    const P = b.lineMeet([X, K], [A, D], acd, 'P');
    b.menelaus([A, C, D], X, K, P);
    return [b.finish(`section.trace.${cap.orbit}.corners`, [M, N, K, P])];
  }
  if (cap.orbit === 'box-three-edge-trapezoid') {
    const { A, B, C, D, A1, B1, C1, D1, K, L, M } = cap.roles,
      top = b.plane([A1, B1, C1]),
      bottom = b.plane([A, B, C]);
    b.inDirection([K, L], top);
    b.inDirection([K, L], alpha);
    b.parallelPlanes(
      top,
      bottom,
      [
        [A1, B1],
        [A1, D1],
      ],
      [
        [A, B],
        [A, D],
      ],
    );
    b.planeDirection([K, L], top, bottom);
    b.nonparallel([K, L], [D1, K], [D1, K, L]);
    b.subparallel([D1, K], [D1, A1]);
    b.transitive([A, D], [D1, A1], [D1, K]);
    b.subparallel([K, L], [K, L]);
    b.transferNonparallel([A, D], [K, L], [D1, K], [K, L]);
    const P = b.parallelMeet(M, [K, L], [A, D], bottom, 'P');
    b.subparallel([D, M], [D, C]);
    b.subparallel([D1, L], [D1, C1]);
    b.transitive([D, M], [D, C], [D1, C1]);
    b.transitive([D, M], [D1, C1], [D1, L]);
    b.subparallel([D, P], [D, A]);
    b.transitive([D, P], [D, A], [D1, A1]);
    b.subparallel([D1, K], [D1, A1]);
    b.transitive([D, P], [D1, A1], [D1, K]);
    const dm = b.divisionScale(M, D, C),
      dl = b.divisionScale(L, D1, C1);
    // The native DC and D1C1 are equal; preserve it explicitly between the two side shares.
    const dmTop = b.compose([D, M], [D, C], [D1, C1], dm, equal([D, C], [D1, C1]));
    const known = b.compose([D, M], [D1, C1], [D1, L], dmTop, dl);
    b.triangleScale(
      [D, M, P],
      [D1, L, K],
      [D, M],
      [D1, L],
      [known, parallel([D, M], [D1, L]), parallel([D, P], [D1, K]), parallel([M, P], [L, K])],
    );
    const dk = b.divisionScale(K, D1, A1),
      dp = b.compose(
        [D, P],
        [D1, K],
        [D, A],
        b.relation([D, P], [D1, K]),
        b.compose([D1, K], [D1, A1], [D, A], dk, equal([D1, A1], [D, A])),
      );
    const t = radDiv(radMul(b.share(M, D, C).t, b.share(K, D1, A1).t), b.share(L, D1, C1).t)!;
    b.asDivision(P, D, A, t, dp);
    return [b.finish(`section.trace.${cap.orbit}.corners`, [K, L, M, P])];
  }
  if (cap.orbit === 'box-vertex-parallel-diagonal') {
    const { A, B, C, D, A1, B1, C1, D1, M } = cap.roles,
      left = b.plane([A, D, D1]),
      rear = b.plane([C, D, D1]),
      top = b.plane([A1, B1, C1]),
      bottom = b.plane([A, B, C]);
    s.add({ kind: 'section.parallelogram', cycle: [A, B, C1, D1] }, [equal([A, B], [D1, C1])]);
    b.inDirection([A, D1], left);
    b.transferDirection([B, C1], [A, D1], left);
    b.nonparallel([D, D1], [A, D1], [A, D, D1]);
    b.subparallel([D, D1], [D, D1]);
    b.transferNonparallel([D, D1], [B, C1], [D, D1], [A, D1]);
    const X = b.parallelMeet(A1, [B, C1], [D, D1], left, 'X', false);
    b.subparallel([D1, X], [D, D1]);
    b.transitive([D1, X], [D, D1], [C, C1]);
    b.triangleScale(
      [D1, A1, X],
      [C, B, C1],
      [D1, A1],
      [C, B],
      [equal([D1, A1], [C, B]), parallel([D1, X], [C, C1]), parallel([A1, X], [B, C1])],
    );
    const xScale = b.compose([D1, X], [C, C1], [D1, D], b.relation([D1, X], [C, C1]), equal([C, C1], [D, D1]));
    const dx = b.asDivision(X, D1, D, radNeg(RAD_ONE), xScale);
    b.solveDivision({ point: X, a: D, b: D1 }, radSub(RAD_ONE, dx.t), [dx]);
    s.add({ kind: 'section.parallelogram', cycle: [D1, X, C1, C] }, [b.relation([D1, X], [C, C1])]);
    const half = b.share(M, D1, C1).t,
      dm = { kind: 'division' as const, point: M, a: X, b: C, t: half };
    s.add({ kind: 'section.diagonal-midpoints', cycle: [D1, X, C1, C], point: M }, [
      { kind: 'shape', cycle: [D1, X, C1, C], property: 'parallelogram' },
      b.share(M, D1, C1),
    ]);
    b.solveDivision({ point: C, a: X, b: M }, radDiv(RAD_ONE, half)!, [dm]);
    b.online(C, [X, M]);
    b.contain([X, M], alpha);
    s.add({ kind: 'incidence.point-on-contained-line', point: C, line: [X, M], plane: alpha }, [on(C, [X, M]), contained([X, M], alpha)]);
    b.events.push({ kind: 'join', carrier: rear, through: [X, M], target: C, edge: [C, C1] });
    b.inDirection([A1, M], top);
    b.inDirection([A1, M], alpha);
    b.parallelPlanes(
      top,
      bottom,
      [
        [A1, B1],
        [A1, D1],
      ],
      [
        [A, B],
        [A, D],
      ],
    );
    b.planeDirection([A1, M], top, bottom);
    b.nonparallel([D1, M], [A1, M], [D1, A1, M]);
    b.subparallel([D1, M], [D1, C1]);
    b.transitive([A, B], [D1, C1], [D1, M]);
    b.subparallel([A1, M], [A1, M]);
    b.transferNonparallel([A, B], [A1, M], [D1, M], [A1, M]);
    const P = b.parallelMeet(C, [A1, M], [A, B], bottom, 'P');
    b.subparallel([B, P], [B, A]);
    b.transitive([B, P], [B, A], [D1, C1]);
    b.transitive([B, P], [D1, C1], [D1, M]);
    b.triangleScale(
      [B, C, P],
      [D1, A1, M],
      [B, C],
      [D1, A1],
      [equal([C, B], [D1, A1]), parallel([B, P], [D1, M]), parallel([C, P], [A1, M])],
    );
    const dScale = b.divisionScale(M, D1, C1),
      dBase = b.compose([D1, M], [D1, C1], [B, A], dScale, equal([D1, C1], [A, B]));
    const pScale = b.compose([B, P], [D1, M], [B, A], b.relation([B, P], [D1, M]), dBase);
    b.asDivision(P, B, A, half, pScale);
    return [b.finish(`section.trace.${cap.orbit}.corners`, [A1, P, C, M])];
  }
  if (cap.orbit === 'box-vertex-parallel-plane') {
    const { A, B, C, D, A1, B1, C1, D1, E, K } = cap.roles,
      rear = b.plane([C, D, D1]),
      top = b.plane([A1, B1, C1]),
      bottom = b.plane([A, B, C]),
      front = b.plane([A, B, B1]),
      right = b.plane([B, C, C1]);
    const k = b.share(K, D, D1).t,
      e = b.share(E, A, B).t;
    b.inDirection([C, K], rear);
    b.nonparallel([D, K], [C, K], [D, C, K]);
    b.subparallel([D, K], [D, D1]);
    b.transitive([C, C1], [D, D1], [D, K]);
    b.subparallel([C, K], [C, K]);
    b.transferNonparallel([C, C1], [C, K], [D, K], [C, K]);
    const R = b.parallelMeet(D1, [C, K], [C, C1], rear, 'R');
    b.subparallel([C1, R], [C, C1]);
    b.transitive([C1, R], [C, C1], [D, D1]);
    b.transitive([C1, R], [D, D1], [D, K]);
    b.triangleScale(
      [C1, D1, R],
      [D, C, K],
      [C1, D1],
      [D, C],
      [equal([D1, C1], [D, C]), parallel([C1, R], [D, K]), parallel([D1, R], [C, K])],
    );
    const dk = b.divisionScale(K, D, D1),
      dkDown = b.compose([D, K], [D, D1], [C1, C], dk, equal([D, D1], [C, C1]));
    const rScale = b.compose([C1, R], [D, K], [C1, C], b.relation([C1, R], [D, K]), dkDown);
    const rDown = b.asDivision(R, C1, C, k, rScale);
    b.solveDivision({ point: R, a: C, b: C1 }, radSub(RAD_ONE, k), [rDown]);
    b.inDirection([C, E], bottom);
    b.parallelPlanes(
      bottom,
      top,
      [
        [A, B],
        [A, D],
      ],
      [
        [A1, B1],
        [A1, D1],
      ],
    );
    b.planeDirection([C, E], bottom, top);
    b.nonparallel([B, C], [C, E], [B, E, C]);
    b.subparallel([B, C], [B, C]);
    b.subparallel([C, E], [C, E]);
    b.transferNonparallel([B1, C1], [C, E], [B, C], [C, E]);
    const X = b.parallelMeet(D1, [C, E], [B1, C1], top, 'X', false);
    b.subparallel([C1, X], [B1, C1]);
    b.transitive([C1, X], [B1, C1], [B, C]);
    const be = b.divisionScale(E, B, A),
      beTop = b.compose([B, E], [B, A], [C1, D1], be, equal([B, A], [C1, D1]));
    b.triangleScale([C1, D1, X], [B, E, C], [C1, D1], [B, E], [beTop, parallel([C1, X], [B, C]), parallel([D1, X], [E, C])]);
    const xDown = b.compose([C1, X], [B, C], [C1, B1], b.relation([C1, X], [B, C]), equal([B, C], [B1, C1]));
    const x0 = radNeg(radDiv(RAD_ONE, radSub(RAD_ONE, e))!),
      dx0 = b.asDivision(X, C1, B1, x0, xDown),
      x = radSub(RAD_ONE, x0);
    const dx = b.solveDivision({ point: X, a: B1, b: C1 }, x, [dx0]);
    b.nonparallel([X, R], [C1, R], [X, C1, R]);
    b.subparallel([C1, R], [C, C1]);
    b.transitive([B, B1], [C, C1], [C1, R]);
    b.subparallel([X, R], [X, R]);
    b.transferNonparallel([X, R], [B, B1], [X, R], [C1, R]);
    const P = b.lineMeet([X, R], [B, B1], right, 'P');
    b.subparallel([B1, P], [B1, B]);
    b.subparallel([C1, R], [C1, C]);
    b.transitive([C1, R], [C1, C], [B1, B]);
    b.transitive([C1, R], [B1, B], [B1, P]);
    const inner = radDiv(radSub(x, RAD_ONE), x)!;
    b.solveDivision({ point: C1, a: X, b: B1 }, inner, [dx]);
    const xSide = b.divisionScale(C1, X, B1);
    b.subparallel([X, P], [X, R]);
    b.triangleScale([X, B1, P], [X, C1, R], [X, B1], [X, C1], [xSide, parallel([C1, R], [B1, P]), parallel([X, R], [X, P])]);
    const rBase = b.compose([C1, R], [C1, C], [B1, B], rScale, equal([C1, C], [B1, B])),
      pScale = b.compose([B1, P], [C1, R], [B1, B], b.relation([C1, R], [B1, P]), rBase);
    const topShare = radDiv(k, inner)!,
      dp0 = b.asDivision(P, B1, B, topShare, pScale),
      p = radSub(RAD_ONE, topShare),
      dp = b.solveDivision({ point: P, a: B, b: B1 }, p, [dp0]);
    b.inDirection([B, A], front);
    b.nonparallel([A, A1], [B, A], [A, B, A1]);
    const T = b.parallelMeet(P, [B, A], [A, A1], front, 'T', false, false);
    b.nonparallel([B, A], [B, B1], [B, A, B1]);
    s.add({ kind: 'section.parallel-intercept', a: B, b: A, p: B1, q: A1, h: P, m: T }, [
      equal([B, A], [B1, A1]),
      { kind: 'not-parallel-directions', first: [B, A], second: [B, B1] },
      dp,
      on(T, [A, A1]),
      parallel([P, T], [B, A]),
    ]);
    const dt = b.register({ kind: 'division', point: T, a: A, b: A1, t: p });
    b.parallelPlanes(
      rear,
      front,
      [
        [D, C],
        [D, D1],
      ],
      [
        [A, B],
        [A, A1],
      ],
    );
    b.planeDirection([C, K], rear, front);
    b.transitive([A, A1], [D, D1], [D, K]);
    b.transferNonparallel([A, A1], [C, K], [D, K], [C, K]);
    const Q = b.parallelMeet(P, [C, K], [A, A1], front, 'Q');
    const tp = b.compose([T, P], [A, B], [D, C], equal([P, T], [B, A]), equal([A, B], [D, C]));
    b.subparallel([T, Q], [A, A1]);
    b.transitive([T, Q], [A, A1], [D, D1]);
    b.transitive([T, Q], [D, D1], [D, K]);
    b.triangleScale([T, P, Q], [D, C, K], [T, P], [D, C], [tp, parallel([T, Q], [D, K]), parallel([P, Q], [C, K])]);
    const tq = b.compose(
      [T, Q],
      [D, K],
      [A, A1],
      b.relation([T, Q], [D, K]),
      b.compose([D, K], [D, D1], [A, A1], dk, equal([D, D1], [A, A1])),
    );
    b.divisionScale(T, A, A1);
    const qRelative = radDiv(k, radSub(RAD_ONE, p))!,
      qr = b.asDivision(Q, T, A1, qRelative, b.compose([T, Q], [A, A1], [T, A1], tq, b.relation([T, A1], [A, A1])));
    b.solveDivision({ point: Q, a: A, b: A1 }, radSub(RAD_ONE, radMul(k, radSub(RAD_ONE, e))), [dt, qr]);
    return [b.finish(`section.trace.${cap.orbit}.corners`, [D1, R, P, Q])];
  }
  if (cap.orbit === 'prism-two-parallel-lines') {
    const { A, B, C, A1, B1, C1, M, N } = cap.roles,
      face = b.plane([B, C, C1]);
    b.inDirection([B, C1], face);
    b.nonparallel([B, C], [B, C1], [B, C, C1]);
    const P = b.parallelMeet(N, [B, C1], [B, C], face, 'P');
    b.thales(C, [C1, B], [N, P]);
    const dp = b.share(P, C, B),
      dm = b.share(M, B1, C1);
    s.add({ kind: 'parallel.midpoint-transfer', a: B, b: C, p: B1, q: C1, h: P, m: M }, [equal([B, C], [B1, C1]), dp, dm]);
    // Transfer the midpoint translation from the native parallel lateral edge.
    const native = b.compose([P, M], [B, B1], [A, A1], equal([P, M], [B, B1]), equal([B, B1], [A, A1]));
    s.add({ kind: 'section.parallelogram', cycle: [A, A1, M, P] }, [native]);
    s.add({ kind: 'section.parallel-membership', point: A, through: P, direction: [A1, M], plane: alpha }, [
      member(P, alpha),
      parallel([P, A], [A1, M]),
      direction([A1, M], alpha),
    ]);
    return [b.finish(`section.trace.${cap.orbit}.corners`, [A, P, N])];
  }
  return [];
};
