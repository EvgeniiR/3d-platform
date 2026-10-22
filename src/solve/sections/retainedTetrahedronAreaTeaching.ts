/** Complete school presentation of the checked right-trihedral MNKP section proof. */
import { RAD_ONE, radAdd, radEq, radFromInt, radMul, radSub } from '../../math/rad';
import type { LineRef, ProofSnapshot, ReplayedProof } from '../claim/types';
import { SECTION_AUTHORITY, sectionCapability } from '../rules/sectionSources';
import { retainedBoundaryTeaching } from './retainedTraceBoundaryTeaching';
import { checkedTraceTeaching, sameLine, type AppOf } from './retainedTraceTeachingCore';
import type { SectionTeachingModel, TeachingRow } from './teachingModel';
const sameSet = (a: readonly string[], c: readonly string[]) => a.length === c.length && a.every((p) => c.includes(p));
export function retainedTetrahedronAreaTeachingModel(snapshot: ProofSnapshot, proof: ReplayedProof): SectionTeachingModel | null {
  try {
    const cap = sectionCapability(snapshot),
      f = snapshot.figure;
    if (cap?.family !== 'trace-section' || cap.orbit !== 'tetrahedron-three-edge-menelaus' || !SECTION_AUTHORITY.validate(snapshot))
      return null;
    const { A, B, C, D, M, N, K } = cap.roles;
    if (
      f?.kind !== 'general-pyramid' ||
      f.templateId !== 'general-tetrahedron' ||
      f.base.kind !== 'triangle' ||
      f.base.given.mode !== 'sas' ||
      f.base.given.angle !== '90' ||
      f.vertical.foot.kind !== 'base-vertex' ||
      f.vertical.foot.point !== A ||
      f.apex !== D
    )
      return null;
    const b = checkedTraceTeaching(snapshot, proof),
      { one, row, root, literal, length, inputLength } = b;
    const P = snapshot.section!.goalCorners.find((g) => sameLine(g.edge, [A, D]))?.point;
    if (!P || snapshot.section!.goalCorners.length !== 1) return null;
    const footN = one('projection.foot-line', (a) => a.binding.point === N),
      U = footN.binding.foot;
    const midpoint = one('construction.midpoint', (a) => sameLine([a.binding.a, a.binding.b], [A, C])),
      V = midpoint.binding.point;
    const uConstruct = one('construction.division', (a) => a.binding.point === U);
    const half = radSub(RAD_ONE, b.division(M, [A, B]).t);
    if (
      !radEq(half, b.division(M, [A, B]).t) ||
      !radEq(b.division(K, [C, D]).t, half) ||
      !radEq(b.division(V, [A, C]).t, half) ||
      !radEq(b.division(U, [B, A]).t, b.division(N, [B, C]).t) ||
      !sameLine(footN.binding.line, [A, B])
    )
      return null;
    const introduces = new Set(proof.applications.flatMap((a) => a.introduces));
    if (introduces.size !== 4 || !introduces.has(U) || !introduces.has(V) || !introduces.has(P)) return null;
    retainedBoundaryTeaching(snapshot, cap, b);
    const dm = one('metric.division-length', (a) => a.binding.point === M),
      du = one('metric.division-length', (a) => a.binding.point === U),
      dp = one('metric.division-length', (a) => a.binding.point === P);
    const un = one('section.scale-length', (a) => sameLine(a.binding.first, [U, N])),
      um = one('metric.division-pair', (a) => sameLine([a.binding.first, a.binding.second], [U, M]));
    const mn = one('metric.pythagoras', (a) => sameLine([a.binding.a, a.binding.b], [M, N]));
    const thalesU = one('section.thales-converse', (a) => a.binding.apex === B);
    if (
      !sameLine(thalesU.binding.first, [C, A]) ||
      !sameLine(thalesU.binding.second, [N, U]) ||
      mn.binding.at !== U ||
      !sameLine(un.binding.second, [A, C]) ||
      !sameLine([um.binding.a, um.binding.b], [A, B])
    )
      return null;
    const t = b.division(N, [B, C]).t;
    b.stage(
      'tetrahedron-base-foot',
      'Перпендикуляр из точки основания',
      'На стороне основания строим точку с той же долей от вершины, что у заданной точки соседней стороны. Обратная теорема Фалеса даёт параллель катету, поэтому это перпендикуляр к другому катету.',
      317,
      [footN],
      [
        row(uConstruct, (n) => `${n.tex(U)}\\in ${n.line([A, B])},\\quad ${b.share(n, U, [B, A])}`),
        row(thalesU, (n) => `${n.line([U, N])}\\parallel ${n.line([A, C])},\\quad ${n.line([U, N])}\\perp ${n.line([A, B])}`),
      ],
    );
    b.stage(
      'tetrahedron-base-metrics',
      'Длины в основании',
      'Доли на одной прямой определяют длины отрезков. Параллельный отрезок находим по подобию. Затем применяем теорему Пифагора к треугольнику с доказанным прямым углом.',
      240,
      [dm, du, dp, un, um, mn],
      [
        ...b.divisionRows(dm),
        ...b.divisionRows(du),
        ...b.divisionRows(dp),
        row(
          un,
          (n) =>
            `${n.line([U, N])}=${literal(t)}\\cdot ${n.line([A, C])}=${literal(t)}\\cdot ${root(inputLength(un, [A, C]))}=${root(length(un, [U, N]))}`,
        ),
        row(
          um,
          (n) =>
            `${n.line([U, M])}=\\left|${n.line([A, U])}-${n.line([A, M])}\\right|=\\left|${root(length(du, [A, U]))}-${root(length(dm, [A, M]))}\\right|=${root(length(um, [U, M]))}`,
        ),
        b.pythagorasRow(mn),
      ],
    );
    const dv = one('metric.division-length', (a) => a.binding.point === V),
      vk = one('section.scale-length', (a) => sameLine(a.binding.first, [V, K]));
    const thalesV = one('section.thales-converse', (a) => a.binding.apex === C),
      normal = one('perpendicular.parallel-normal', (a) => sameLine(a.binding.line, [V, K]));
    const nv = one('metric.perpendicular-offset-length', (a) => a.binding.point === N),
      kp = one('metric.perpendicular-offset-length', (a) => a.binding.point === K);
    const pyth = (a: string, c: string, at: string) => {
      const app = one('metric.pythagoras', (x) => sameLine([x.binding.a, x.binding.b], [a, c]));
      if (app.binding.at !== at) throw Error('Unexpected tetrahedron right angle');
      return app;
    };
    const mv = pyth(M, V, A),
      nk = pyth(N, K, V),
      mk = pyth(M, K, V),
      mp = pyth(M, P, A);
    if (
      !sameLine(thalesV.binding.first, [A, D]) ||
      !sameLine(thalesV.binding.second, [V, K]) ||
      !sameLine(normal.binding.normal, [A, D]) ||
      !sameLine(vk.binding.second, [A, D]) ||
      nv.binding.corner !== A ||
      nv.binding.first !== U ||
      nv.binding.second !== V ||
      nv.binding.firstEnd !== B ||
      nv.binding.secondEnd !== C ||
      kp.binding.corner !== A ||
      kp.binding.first !== V ||
      kp.binding.second !== P ||
      kp.binding.firstEnd !== C ||
      kp.binding.secondEnd !== D
    )
      return null;
    function offset(app: AppOf<'metric.perpendicular-offset-length'>): TeachingRow {
      const d = app.binding,
        across = [d.corner, d.first] as LineRef,
        along = [d.corner, d.second] as LineRef,
        shift = [d.first, d.point] as LineRef,
        target = [d.point, d.second] as LineRef;
      return row(
        app,
        (n) =>
          `${n.line(target)}^{2}=${n.line(across)}^{2}+(${n.line(along)}-${n.line(shift)})^{2}=${literal(inputLength(app, across))}+(${root(inputLength(app, along))}-${root(inputLength(app, shift))})^{2}=${literal(length(app, target))}`,
      );
    }
    b.stage(
      'tetrahedron-section-sides',
      'Средняя линия и перпендикуляр к основанию',
      'Средняя линия грани параллельна высоте тетраэдра, поэтому перпендикулярна основанию.',
      304,
      [normal],
      [
        b.intro(midpoint),
        row(thalesV, (n) => `${n.line([V, K])}\\parallel ${n.line([A, D])}`),
        row(
          normal,
          (n) =>
            `${n.line([A, D])}\\perp(${n.plane(normal.binding.plane)})\\quad\\Longrightarrow\\quad ${n.line([V, K])}\\perp(${n.plane(normal.binding.plane)})`,
        ),
      ],
    );
    b.stage(
      'tetrahedron-section-metrics',
      'Длины сторон сечения',
      'В прямоугольных треугольниках применяем теорему Пифагора. Для отрезка в основании катеты равны поперечному смещению и разности продольных смещений; для отрезка в боковой грани используем такую же разность вдоль вертикального катета.',
      300,
      [dv, vk, nv, kp, mv, nk, mk],
      [
        row(
          dv,
          (n) =>
            `${n.tex(V)}\\in ${n.line([A, C])},\\quad ${n.line([A, V])}=${n.line([V, C])}=\\dfrac{${n.line([A, C])}}2=${root(length(dv, [A, V]))}`,
          b.consumed(dv),
        ),
        row(
          vk,
          (n) =>
            `${n.line([V, K])}\\parallel ${n.line([A, D])},\\quad ${n.line([V, K])}=\\dfrac{${n.line([A, D])}}2=\\dfrac{${root(inputLength(vk, [A, D]))}}2=${root(length(vk, [V, K]))}`,
        ),
        offset(nv),
        b.pythagorasRow(mv),
        b.pythagorasRow(nk),
        b.pythagorasRow(mk),
        offset(kp),
      ],
    );
    const first = one('area.heron', (a) => sameSet(a.binding.triangle, [M, N, K])),
      second = one('area.heron', (a) => sameSet(a.binding.triangle, [M, K, P]));
    function heron(app: AppOf<'area.heron'>, i: number, sides: readonly [LineRef, LineRef, LineRef]): TeachingRow[] {
      const [u, v, w] = sides.map((side) => inputLength(app, side)),
        p = radAdd(u, v),
        q = radSub(p, w),
        area = b.claim(app, 'triangle-area-sq');
      return [
        row(app, (n) => `u_{${i}}=${n.line(sides[0])}^{2}=${literal(u)},\\quad v_{${i}}=${n.line(sides[1])}^{2}=${literal(v)}`),
        row(app, (n) => `w_{${i}}=${n.line(sides[2])}^{2}=${literal(w)},\\quad p_{${i}}=u_{${i}}+v_{${i}}=${literal(p)}`),
        row(app, () => `q_{${i}}=p_{${i}}-w_{${i}}=${literal(q)},\\quad 16S_{${i}}^{2}=4\\cdot u_{${i}}\\cdot v_{${i}}-q_{${i}}^{2}`),
        row(
          app,
          () =>
            `16S_{${i}}^{2}=4\\cdot ${literal(u)}\\cdot ${literal(v)}-\\left(${literal(q)}\\right)^{2}=${literal(radMul(radFromInt(16), area.value))},\\quad S_{${i}}^{2}=${literal(area.value)}`,
        ),
      ];
    }
    for (const [app, index, sides] of [
      [
        first,
        1,
        [
          [M, N],
          [N, K],
          [M, K],
        ],
      ],
      [
        second,
        2,
        [
          [M, K],
          [K, P],
          [M, P],
        ],
      ],
    ] as const) {
      b.stage(
        `tetrahedron-heron-${index}`,
        'Площадь треугольника',
        'Применяем формулу Герона к трём доказанным сторонам: u, v, w — квадраты сторон, p = u + v и q = p − w. Тогда 16S² = 4uv − q². Равенство численных площадей не означает равенство треугольников.',
        270,
        index === 1 ? [mp, app] : [app],
        [...(index === 1 ? [b.pythagorasRow(mp)] : []), ...heron(app, index, sides)],
      );
    }
    const fan = one('section.area-fan'),
      finish = one('section.area-goal'),
      area1 = b.claim(first, 'triangle-area-sq'),
      area2 = b.claim(second, 'triangle-area-sq'),
      answer = b.claim(finish, 'section-area-sq');
    if (
      fan.binding.triangles.length !== 2 ||
      !fan.binding.triangles.every((triangle) => sameSet(triangle, [M, N, K]) || sameSet(triangle, [M, K, P]))
    )
      return null;
    b.stage(
      'tetrahedron-area-sum',
      'Площадь всего сечения',
      'Берём положительные площади двух доказанных треугольников. Их сумма равна площади всего сечения, поскольку диагональ разбивает выпуклый контур без перекрытия. Равенство численных площадей не требует утверждать равенство треугольников.',
      271,
      [fan, finish],
      [
        row(fan, () => `S_{1}=${root(area1.value)},\\quad S_{2}=${root(area2.value)}`),
        row(fan, () => `S=S_{1}+S_{2}=${root(area1.value)}+${root(area2.value)}=${root(answer.value)}`),
        row(finish, () => `S=${root(answer.value)}`),
      ],
    );
    return b.finish(9);
  } catch {
    return null;
  }
}
