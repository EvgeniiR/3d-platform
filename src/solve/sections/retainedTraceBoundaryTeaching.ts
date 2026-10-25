/** Printed construction and signed-division stages, bound to the retained source-role orbit. */
import { RAD_ONE, radAdd, radDiv, radMul, radNeg, radSub } from '../../math/rad';
import type { Application, LineRef, ProofSnapshot } from '../claim/types';
import { directedScaleValue } from '../rules/sectionRatios';
import type { TraceSectionCapability } from '../rules/sectionTraceSources';
import type { TeachingRow } from './teachingModel';
import { sameLine, type TraceTeaching } from './retainedTraceTeachingCore';
import { colonDivisorTex } from '../helpers';
const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((p) => b.includes(p));
export function retainedBoundaryTeaching(
  snapshot: ProofSnapshot,
  cap: TraceSectionCapability,
  b: TraceTeaching,
  faceMetrics?: { roots: readonly Application[]; rows: readonly TeachingRow[] },
): Application {
  const { one, row, literal } = b,
    alpha = snapshot.section!.plane,
    boundary = one('section.boundary');
  const goal = (edge: LineRef) => {
    const found = snapshot.section!.goalCorners.filter((g) => sameLine(g.edge, edge));
    if (found.length !== 1) throw Error('Unexpected trace goal carrier');
    return found[0].point;
  };
  const scaleValue = (app: Application, first: LineRef, second: LineRef) => {
    const found = app.outputs
      .filter((c) => c.kind === 'directed-scale' || c.kind === 'equal-directed-segments')
      .flatMap((c) => {
        const value = directedScaleValue(c, first, second);
        return value ? [value] : [];
      });
    if (found.length !== 1) throw Error('Missing directed trace coefficient');
    return found[0];
  };
  if (cap.orbit === 'box-three-edge-trapezoid') {
    const { A, D, A1, C1, D1, K, L, M } = cap.roles,
      P = goal([A, D]),
      meet = one('construction.parallel-intersection', (a) => a.binding.point === P),
      triangles = one('section.triangle-scale', (a) => sameSet(a.binding.first, [D, M, P]) && sameSet(a.binding.second, [D1, L, K]));
    if (meet.binding.through !== M || !sameLine(meet.binding.direction, [K, L]) || !sameSet(boundary.binding.cycle, [K, L, M, P]))
      throw Error('Unexpected trapezoid trace');
    const coefficient = scaleValue(triangles, [D, P], [D1, K]),
      k = b.division(K, [D1, A1]).t,
      dp = b.division(P, [D, A]).t;
    const side = b
      .inputs(triangles)
      .find((c) => (c.kind === 'directed-scale' || c.kind === 'equal-directed-segments') && directedScaleValue(c, [D, M], [D1, L]));
    if (!side || (side.kind !== 'directed-scale' && side.kind !== 'equal-directed-segments'))
      throw Error('Missing parallel-face side ratio');
    const dm = b.division(M, [D, cap.roles.C]).t,
      dl = b.division(L, [D1, C1]).t;
    b.stage(
      'trace-parallel-faces',
      'Следы на параллельных гранях',
      'Следы секущей плоскости на параллельных гранях параллельны. Треугольники с соответственно параллельными сторонами подобны; равные рёбра куба переводят заданные доли в отношения сторон. Полученная доля лежит внутри ребра. Четыре полных отрезка на гранях замыкают всё сечение.',
      320,
      [boundary],
      [
        b.intro(meet),
        row(triangles, (n) => `\\triangle ${[D, M, P].map(n.tex).join('')}\\sim\\triangle ${[D1, L, K].map(n.tex).join('')}`),
        row(
          triangles,
          (n) => `\\dfrac{${n.line([D, M])}}{${n.line([D1, L])}}=${literal(dm)} : ${colonDivisorTex(literal(dl))}=${literal(coefficient)}`,
        ),
        row(
          triangles,
          (n) => `\\dfrac{${n.line([D, P])}}{${n.line([D1, K])}}=\\dfrac{${n.line([D, M])}}{${n.line([D1, L])}}=${literal(coefficient)}`,
        ),
        row(
          one('section.scale-as-division', (a) => a.binding.point === P),
          (n) => `\\dfrac{${n.line([D, P])}}{${n.line([D, A])}}=${literal(coefficient)}\\cdot ${literal(k)}=${literal(dp)}`,
        ),
        row(boundary, (n) => `\\Sigma=${[K, L, M, P].map(n.tex).join('')}`),
      ],
    );
    return boundary;
  }
  if (cap.orbit === 'box-vertex-parallel-diagonal') {
    const { A, B, C, D, A1, C1, D1, M } = cap.roles,
      P = goal([A, B]),
      xMeet = one('construction.parallel-intersection', (a) => a.binding.through === A1),
      X = xMeet.binding.point,
      xTriangles = one('section.triangle-scale', (a) => a.binding.first.includes(X)),
      diagonals = one('section.diagonal-midpoints', (a) => a.binding.point === M),
      reached = one('incidence.point-on-contained-line', (a) => a.binding.point === C && a.binding.plane === alpha),
      pMeet = one('construction.parallel-intersection', (a) => a.binding.point === P),
      pTriangles = one('section.triangle-scale', (a) => a.binding.first.includes(P));
    if (
      !sameLine(xMeet.binding.carrier, [D, D1]) ||
      !sameLine(xMeet.binding.direction, [B, C1]) ||
      !sameSet(diagonals.binding.cycle, [D1, X, C1, C]) ||
      !sameLine(reached.binding.line, [X, M]) ||
      !sameLine(pMeet.binding.direction, [A1, M]) ||
      pMeet.binding.through !== C ||
      !sameSet(boundary.binding.cycle, [A1, P, C, M])
    )
      throw Error('Unexpected reached cube vertex trace');
    b.stage(
      'trace-exterior-vertex',
      'Продолжение следа до вершины',
      'Строим параллель на плоскости грани. Соответствующие стороны двух треугольников параллельны и равны, поэтому отрезок на продолжении равен боковому ребру. Получается параллелограмм. Его диагонали делятся пополам, поэтому заданная середина лежит и на второй диагонали, а след проходит через вершину куба.',
      337,
      [reached],
      [
        b.intro(xMeet),
        row(xTriangles, (n) => `${n.line([D1, X])}=${n.line([C, C1])}`),
        row(
          xTriangles,
          (n) =>
            `\\dfrac{\\overline{${n.line([D, X])}}}{\\overline{${n.line([D, D1])}}}=1+${literal(scaleValue(xTriangles, [D1, X], [C, C1]))}=${literal(radAdd(RAD_ONE, scaleValue(xTriangles, [D1, X], [C, C1])))}`,
        ),
        row(diagonals, (n) => `${n.line([D1, M])}=${n.line([M, C1])},\\quad ${n.line([X, M])}=${n.line([M, C])}`),
        row(reached, (n) => `${n.tex(C)}\\in ${n.line([X, M])},\\quad ${n.tex(C)}\\in\\alpha`),
      ],
    );
    b.stage(
      'trace-base-midpoint',
      'Замыкание сечения через середину',
      'На параллельных верхней и нижней гранях следы параллельны. Подобие треугольников с соответственно параллельными сторонами переносит заданную половину верхнего ребра на ребро основания. Четыре полных отрезка на гранях образуют всё сечение.',
      280,
      [boundary],
      [
        b.intro(pMeet),
        row(pTriangles, (n) => `\\triangle ${[B, C, P].map(n.tex).join('')}\\sim\\triangle ${[D1, A1, M].map(n.tex).join('')}`),
        row(
          pTriangles,
          (n) =>
            `\\dfrac{\\overline{${n.line([B, P])}}}{\\overline{${n.line([D1, M])}}}=${literal(scaleValue(pTriangles, [B, P], [D1, M]))}`,
        ),
        row(
          one('section.scale-as-division', (a) => a.binding.point === P),
          (n) => b.share(n, P, [B, A]),
        ),
        row(boundary, (n) => `\\Sigma=${[A1, P, C, M].map(n.tex).join('')}`),
      ],
    );
    return boundary;
  }
  if (cap.orbit === 'tetrahedron-three-edge-menelaus') {
    const { A, B, C, D, M, N, K } = cap.roles,
      P = goal([A, D]),
      xMeet = one('construction.line-intersection', (a) => sameLine(a.binding.first, [M, N])),
      X = xMeet.binding.point,
      pMeet = one('construction.line-intersection', (a) => a.binding.point === P),
      first = one('section.menelaus', (a) => a.binding.target === X),
      second = one('section.menelaus', (a) => a.binding.target === P);
    if (
      !sameLine(xMeet.binding.second, [A, C]) ||
      !sameLine(pMeet.binding.first, [X, K]) ||
      !sameLine(pMeet.binding.second, [A, D]) ||
      !sameSet(first.binding.triangle, [A, B, C]) ||
      !sameSet(second.binding.triangle, [A, C, D]) ||
      !sameSet(boundary.binding.cycle, [M, N, K, P])
    )
      throw Error('Unexpected Menelaus trace');
    const signedRatio = (point: string, carrier: LineRef) => {
      const t = b.division(point, carrier).t;
      return radDiv(t, radSub(RAD_ONE, t))!;
    };
    const m = signedRatio(M, [A, B]),
      n = signedRatio(N, [B, C]),
      x = signedRatio(X, [A, C]),
      k = signedRatio(K, [C, D]);
    b.stage(
      'trace-menelaus-exterior',
      'Теорема Менелая и внешний след',
      'Продлеваем прямую через две заданные точки до третьей стороны треугольника. По теореме Менелая произведение направленных отношений на прямых сторон равно −1. Знак найденного отношения определяет внешнее положение точки; из него находим направленную долю.',
      300,
      [first],
      [
        b.intro(xMeet),
        row(
          first,
          (names) =>
            `u=\\dfrac{${names.line([A, M])}}{${names.line([M, B])}}=${literal(m)},\\quad v=\\dfrac{${names.line([B, N])}}{${names.line([N, C])}}=${literal(n)}`,
        ),
        row(first, (names) => `\\dfrac{\\overline{${names.line([C, X])}}}{\\overline{${names.line([X, A])}}}=-1:(u\\cdot v)`),
        row(
          first,
          (names) =>
            `\\dfrac{\\overline{${names.line([C, X])}}}{\\overline{${names.line([X, A])}}}=-1:(${literal(radMul(m, n))})=${literal(radDiv(radNeg(RAD_ONE), radMul(m, n))!)}`,
        ),
        row(first, (names) => b.share(names, X, [C, A])),
      ],
    );
    b.stage(
      'trace-menelaus-corner',
      'Теорема Менелая и четвёртая вершина',
      'Прямая через внешний след и третью заданную точку лежит в секущей плоскости. Второе применение теоремы Менелая в соседней грани даёт отношение на последнем ребре. Полученная внутренняя доля и четыре полных отрезка на гранях доказывают весь замкнутый контур сечения.',
      303,
      [boundary],
      [
        b.intro(pMeet),
        row(
          second,
          (names) =>
            `u=\\dfrac{\\overline{${names.line([A, X])}}}{\\overline{${names.line([X, C])}}}=${literal(x)},\\quad v=\\dfrac{${names.line([C, K])}}{${names.line([K, D])}}=${literal(k)}`,
        ),
        row(
          second,
          (names) =>
            `\\dfrac{${names.line([D, P])}}{${names.line([P, A])}}=-1:(u\\cdot v)=-1:(${literal(radMul(x, k))})=${literal(radDiv(radNeg(RAD_ONE), radMul(x, k))!)}`,
        ),
        row(second, (names) => b.share(names, P, [A, D])),
        row(boundary, (names) => `\\Sigma=${[M, N, K, P].map(names.tex).join('')}`),
      ],
    );
    return boundary;
  }
  if (cap.orbit === 'box-vertex-parallel-plane') {
    const { A, B, C, D, A1, B1, C1, D1, E, K } = cap.roles,
      R = goal([C, C1]),
      P = goal([B, B1]),
      Q = goal([A, A1]),
      rMeet = one('construction.parallel-intersection', (a) => a.binding.point === R),
      xMeet = one('construction.parallel-intersection', (a) => a.binding.through === D1 && sameLine(a.binding.direction, [C, E])),
      X = xMeet.binding.point,
      rShare = one('section.scale-as-division', (a) => a.binding.point === R),
      xShare = one('section.scale-as-division', (a) => a.binding.point === X),
      xTriangles = one('section.triangle-scale', (a) => a.binding.first.includes(X) && a.binding.first.includes(D1)),
      rMember = one('section.parallel-membership', (a) => a.binding.point === R && a.binding.plane === alpha),
      xMember = one('section.parallel-membership', (a) => a.binding.point === X && a.binding.plane === alpha);
    if (
      rMeet.binding.through !== D1 ||
      !sameLine(rMeet.binding.direction, [C, K]) ||
      !sameLine(rMeet.binding.carrier, [C, C1]) ||
      !sameLine(xMeet.binding.carrier, [B1, C1]) ||
      !sameSet(boundary.binding.cycle, [D1, R, P, Q])
    )
      throw Error('Unexpected plane-parallel section correspondence');
    const ratio = b.division(X, [B1, C1]).t,
      coefficient = scaleValue(xTriangles, [C1, X], [B, C]),
      cr = b.division(R, [C, C1]).t;
    b.stage(
      'trace-exterior-direction',
      'Внешний след второго направления',
      'Проводим через заданную вершину параллель прямой заданной плоскости. Треугольники с соответственно параллельными сторонами подобны. Отношение заданных долей определяет внешний след на продолжении верхнего ребра; построенная точка лежит в секущей плоскости.',
      300,
      [xShare, xMember],
      [
        b.intro(xMeet),
        row(xTriangles, (n) => `\\triangle ${[C1, D1, X].map(n.tex).join('')}\\sim\\triangle ${[B, E, C].map(n.tex).join('')}`),
        row(
          xTriangles,
          (n) =>
            `\\dfrac{${n.line([C1, X])}}{${n.line([B1, C1])}}=1 : ${colonDivisorTex(literal(b.division(E, [B, A]).t))}=${literal(coefficient)}`,
        ),
        row(xShare, (n) => `\\dfrac{${n.line([B1, X])}}{${n.line([B1, C1])}}=1+${literal(coefficient)}=${literal(ratio)}`),
      ],
    );
    const pMeet = one('construction.line-intersection', (a) => a.binding.point === P),
      pTriangles = one('section.triangle-scale', (a) => a.binding.first.includes(P) && a.binding.first.includes(X)),
      tMeet = one('construction.parallel-intersection', (a) => a.binding.through === P && sameLine(a.binding.direction, [A, B])),
      T = tMeet.binding.point,
      intercept = one('section.parallel-intercept', (a) => a.binding.m === T),
      qMeet = one('construction.parallel-intersection', (a) => a.binding.point === Q),
      qTriangles = one('section.triangle-scale', (a) => a.binding.first.includes(Q)),
      qShare = one('section.division-solve', (a) => a.binding.target.point === Q);
    if (
      !sameLine(pMeet.binding.first, [X, R]) ||
      !sameLine(pMeet.binding.second, [B, B1]) ||
      !sameSet(pTriangles.binding.first, [X, B1, P]) ||
      !sameSet(pTriangles.binding.second, [X, C1, R]) ||
      !sameLine(tMeet.binding.carrier, [A, A1]) ||
      qMeet.binding.through !== P ||
      !sameLine(qMeet.binding.direction, [C, K]) ||
      !sameLine(qMeet.binding.carrier, [A, A1]) ||
      !sameSet(qTriangles.binding.second, [D, C, K])
    )
      throw Error('Unexpected translated closing trace');
    scaleValue(pTriangles, [B1, P], [C1, R]);
    const rTop = b.division(R, [C1, C]).t,
      pTop = b.division(P, [B1, B]).t,
      level = b.division(T, [A, A1]).t,
      k = b.division(K, [D, D1]).t,
      q = b.division(Q, [A, A1]).t;
    b.stage(
      'trace-two-lateral-corners',
      'Две вершины и диагональ сечения',
      'Параллель первому направлению даёт внутреннюю точку бокового ребра. Подобные треугольники на соседней грани определяют вторую вершину. Доли рёбер задают катеты; теорема Пифагора на гранях и для пространственной диагонали даёт нужные длины.',
      300,
      [rShare, rMember, pTriangles, ...(faceMetrics?.roots ?? [])],
      [
        b.intro(rMeet),
        row(rShare, (n) => `\\dfrac{${n.line([C, R])}}{${n.line([C, C1])}}=\\dfrac{${n.line([K, D1])}}{${n.line([D, D1])}}=${literal(cr)}`),
        b.intro(pMeet),
        row(
          pTriangles,
          (n) =>
            `\\dfrac{${n.line([B1, P])}}{${n.line([B1, B])}}=\\dfrac{${n.line([C1, R])}}{${n.line([C1, C])}}\\cdot\\dfrac{${n.line([X, B1])}}{${n.line([X, C1])}}=${literal(rTop)}\\cdot(${literal(ratio)} : ${colonDivisorTex(literal(coefficient))})=${literal(pTop)}`,
        ),
        ...(faceMetrics?.rows ?? []),
      ],
    );
    b.stage(
      'trace-translated-level',
      'Перенос уровня на соседнее ребро',
      'Через найденную точку проводим параллель ребру основания. Параллельные равные боковые рёбра отсекают равные доли: это следует из теоремы Фалеса. Полученный отрезок равен соответствующему ребру основания.',
      260,
      [intercept],
      [b.intro(tMeet), row(intercept, (n) => `${b.share(n, T, [A, A1])},\\quad ${b.share(n, P, [B, B1])}`)],
    );
    b.stage(
      'trace-final-lateral-corner',
      'Последняя вершина и полное сечение',
      'Следующая параллель образует треугольники с равными соответственно параллельными сторонами. Складываем направленные доли на последнем боковом ребре. Четыре полных отрезка на гранях замыкают всё сечение.',
      260,
      [boundary],
      [
        b.intro(qMeet),
        row(qTriangles, (n) => `\\triangle ${[T, P, Q].map(n.tex).join('')}\\cong\\triangle ${[D, C, K].map(n.tex).join('')}`),
        row(qShare, (n) => `\\dfrac{${n.line([A, Q])}}{${n.line([A, A1])}}=${literal(level)}+${literal(k)}=${literal(q)}`),
        row(boundary, (n) => `\\Sigma=${[D1, R, P, Q].map(n.tex).join('')}`),
      ],
    );
    return boundary;
  }
  throw Error('The retained trace boundary needs its own complete teaching schema');
}
