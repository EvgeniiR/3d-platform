import { ratioAnswerTex } from '../helpers';
/** Six dependency-checked school stages for the parallel-projection ratio certificate. */
import { tr } from '../../i18n/messages';
import { rootValue } from '../../math/format';
import { radEq, radDiv, RAD_ONE, radFromInt } from '../../math/rad';
import { factKey } from '../claim/identity';
import type { Application, Claim, ReplayedProof, RenderPlan } from '../claim/types';
import type { MathApplicationContext } from '../templates/math';
import { createSectionGeometry } from '../templates/sectionIncidence';

export function intersectionRatioAssembly(proof: ReplayedProof) {
  const apps = proof.applications;
  const segment = apps.find((app) => app.binding.kind === 'projection.parallel-segment');
  const line = apps.find((app) => app.binding.kind === 'projection.parallel-line');
  if (segment?.binding.kind !== 'projection.parallel-segment' || line?.binding.kind !== 'projection.parallel-line') return null;
  const s = segment.binding,
    l = line.binding;
  const [P, Q] = s.first,
    [R, B] = s.second,
    [C, M] = s.reference,
    A = l.a,
    K = l.b,
    F = l.secondFoot;
  if (l.point !== P || l.foot !== R || l.firstFoot !== A || l.plane !== s.plane) return null;
  const projectB = apps.find(
    (app) => app.binding.kind === 'projection.parallel-division' && app.binding.foot === B && app.binding.firstFoot === C,
  );
  const projectF = apps.find(
    (app) => app.binding.kind === 'projection.parallel-division' && app.binding.foot === F && app.binding.firstFoot === B,
  );
  if (projectB?.binding.kind !== 'projection.parallel-division' || projectF?.binding.kind !== 'projection.parallel-division') return null;
  const E = projectB.binding.secondFoot,
    D = projectB.binding.b,
    L = projectB.binding.point;
  const lineKey = (line: readonly [string, string]) => factKey({ kind: 'on-line', point: '', line });
  if (
    projectB.binding.a !== C ||
    projectF.binding.a !== B ||
    projectF.binding.secondFoot !== E ||
    projectF.binding.point !== K ||
    projectF.binding.b !== D ||
    projectB.binding.plane !== s.plane ||
    projectF.binding.plane !== s.plane ||
    [l.direction, projectB.binding.direction, projectF.binding.direction].some((axis) => lineKey(axis) !== lineKey(s.direction)) ||
    lineKey(s.direction) !== lineKey([B, L])
  )
    return null;
  const meet = apps.find(
    (app) =>
      app.binding.kind === 'construction.line-intersection' &&
      factKey({ kind: 'on-line', point: '', line: app.binding.first }) === factKey({ kind: 'on-line', point: '', line: [A, F] }) &&
      factKey({ kind: 'on-line', point: '', line: app.binding.second }) === factKey({ kind: 'on-line', point: '', line: [C, M] }),
  );
  if (meet?.binding.kind !== 'construction.line-intersection') return null;
  const T = meet.binding.point,
    half = radDiv(RAD_ONE, radFromInt(2))!,
    third = radDiv(RAD_ONE, radFromInt(3))!;
  const has = (claim: Claim) => apps.some((app) => app.outputs.some((c) => factKey(c) === factKey(claim)));
  if (
    ![
      { kind: 'division', point: B, a: C, b: E, t: half },
      { kind: 'division', point: F, a: B, b: E, t: half },
      { kind: 'division', point: B, a: F, b: C, t: third },
      { kind: 'division', point: T, a: A, b: R, t: half },
      { kind: 'division', point: R, a: F, b: T, t: third },
    ].every((c) => has(c as Claim))
  )
    return null;
  const root = apps.find((app) => app.id === proof.root.app),
    answer = root?.outputs[proof.root.output];
  if (root?.binding.kind !== 'measure.ratio-scale' || answer?.kind !== 'length-ratio-sq') return null;
  const expected = radDiv(radFromInt(4), radFromInt(25))!,
    inverse = radDiv(radFromInt(25), radFromInt(4))!;
  const forward = lineKey(answer.numerator) === lineKey([P, Q]) && lineKey(answer.denominator) === lineKey([C, M]);
  const reverse = lineKey(answer.denominator) === lineKey([P, Q]) && lineKey(answer.numerator) === lineKey([C, M]);
  if ((!forward || !radEq(answer.value, expected)) && (!reverse || !radEq(answer.value, inverse))) return null;
  const archive = new Map(apps.map((app) => [app.id, app])),
    owners = new Map<string, number>();
  const visit = (app: Application, stage: number) => {
    if (owners.has(app.id)) return;
    owners.set(app.id, stage);
    app.premises.forEach((ref) => visit(archive.get(ref.app)!, stage));
  };
  visit(projectB, 0);
  visit(projectF, 1);
  for (const app of apps) if (app.binding.kind === 'section.division-solve') visit(app, 1);
  visit(line, 2);
  visit(segment, 2);
  visit(meet, 3);
  for (const app of apps) if (app.binding.kind === 'section.thales') visit(app, 4);
  visit(root, 5);
  if (owners.size !== apps.length) return null;
  const stages = Array.from({ length: 6 }, (_, i) => apps.filter((app) => owners.get(app.id) === i));
  if (stages.some((stage) => !stage.length)) return null;
  return { A, B, C, D, K, L, M, P, Q, E, F, R, T, plane: s.plane, answer, stages };
}
export function intersectionRatioRows(apps: readonly Application[], proof: ReplayedProof): number | null {
  const assembly = intersectionRatioAssembly(proof);
  if (!assembly) return null;
  const index = assembly.stages.findIndex((stage) => stage.length === apps.length && stage.every((app) => apps.includes(app)));
  return index < 0 ? null : [4, 5, 6, 3, 6, 6][index];
}
export function renderIntersectionRatioStage(proof: ReplayedProof, block: RenderPlan['blocks'][number], context: MathApplicationContext) {
  const a = intersectionRatioAssembly(proof);
  if (!a) return null;
  const index = a.stages.findIndex(
    (stage) => stage.length === block.applications.length && stage.every((app) => block.applications.includes(app)),
  );
  if (index < 0) return null;
  if (block.grouped)
    for (const app of block.applications) {
      const applicationNaming = context.naming.forApplication(app.id);
      app.introduces.forEach((point) => applicationNaming.point(point));
    }
  const g = createSectionGeometry(context),
    p = g.names.tex,
    seg = g.segment;
  const { A, B, C, D, K, L, M, P, Q, E, F, R, T } = a;
  const ratio = (first: readonly [string, string], second: readonly [string, string]) => `\\dfrac{${seg(first)}}{${seg(second)}}`;
  let title = '';
  switch (index) {
    case 0:
      title = tr('Проекция вершины {{0}}', [g.names.plain(D)]);
      g.add(`${p(E)}\\in(${g.plane(a.plane)}),\\quad ${seg([D, E])}\\parallel ${seg([B, L])}`);
      g.add(`${seg([C, L])}=${seg([L, D])}`);
      g.add(`${seg([C, B])}=${seg([B, E])}`);
      g.notes.push(
        tr(
          'Середина отрезка между точкой плоскости и внешней вершиной лежит вне плоскости. Направление проектирования пересекает плоскость; проекция середины — середина проекций концов.',
        ),
      );
      [
        [C, E],
        [C, D],
        [B, L],
        [D, E],
      ].forEach(([a, b]) => seg([a, b]));
      break;
    case 1:
      title = tr('Проекция середины {{0}}', [g.names.plain(K)]);
      g.add(`${p(F)}\\in(${g.plane(a.plane)}),\\quad ${seg([K, F])}\\parallel ${seg([B, L])}`);
      g.add(`${seg([B, K])}=${seg([K, D])}\\Rightarrow ${seg([B, F])}=${seg([F, E])}`);
      g.add(`${seg([F, C])}=${seg([F, B])}+${seg([B, C])}=3\\cdot ${seg([F, B])}`);
      g.add(`${ratio([F, B], [F, C])}=\\dfrac13`);
      g.add(`\\dfrac{\\overline{${seg([B, C])}}}{\\overline{${seg([B, F])}}}=-2`);
      g.notes.push(
        tr(
          'Проектируем середину второго отрезка. Два доказанных деления пополам задают порядок точек на прямой; складываем длины и учитываем противоположные направления.',
        ),
      );
      [
        [B, D],
        [K, F],
        [C, E],
        [B, L],
      ].forEach(([a, b]) => seg([a, b]));
      break;
    case 2:
      title = tr('Параллелограмм {{0}}', [[P, Q, B, R].map(g.names.plain).join('')]);
      g.add(`${p(R)}\\in(${g.plane(a.plane)}),\\quad ${seg([P, R])}\\parallel ${seg([B, L])}`);
      g.add(`${p(P)}\\in(${seg([A, K])})\\Rightarrow ${p(R)}\\in(${seg([A, F])})`);
      g.add(`${p(Q)}\\in(${seg([B, L])}),\\quad ${seg([P, Q])}\\parallel ${seg([C, M])}`);
      g.add(`${seg([P, R])}\\parallel ${seg([Q, B])}`);
      g.add(`${seg([P, Q])}=${seg([B, R])},\\quad ${seg([B, R])}\\parallel ${seg([C, M])}`);
      g.notes.push(
        tr(
          'Точки плоскости неподвижны, принадлежность прямой сохраняется. Плоскость отрезка и проектирующей прямой пересекает плоскость проектирования по параллели этому отрезку; с соединяющими параллелями получаем параллелограмм.',
        ),
      );
      [
        [P, Q],
        [Q, B],
        [B, R],
        [R, P],
        [A, K],
        [A, F],
        [C, M],
      ].forEach(([a, b]) => seg([a, b]));
      break;
    case 3:
      title = tr('Пересечение прямых {{0}} и {{1}}', [g.names.plainLine(A, F), g.names.plainLine(C, M)]);
      g.add(`\\dfrac{\\overline{${seg([B, C])}}}{\\overline{${seg([B, F])}}}=-2\\ne\\dfrac{${seg([B, M])}}{${seg([B, A])}}=\\dfrac12`);
      g.add(`${seg([C, M])}\\nparallel ${seg([A, F])}`);
      g.add(`${p(T)}=(${seg([A, F])})\\cap(${seg([C, M])})`);
      g.notes.push(
        tr(
          'В треугольнике точки делят прямые сторон в разных направленных долях. По теореме Фалеса эти направления непараллельны; их пересечение единственно.',
        ),
      );
      [
        [B, F],
        [F, A],
        [A, B],
        [C, M],
        [A, T],
      ].forEach(([a, b]) => seg([a, b]));
      break;
    case 4:
      title = tr('Два подобных треугольника');
      g.add(`${seg([A, M])}=${seg([M, B])},\\quad ${seg([M, T])}\\parallel ${seg([B, R])}`);
      g.add(`\\triangle ${g.polygon([A, M, T])}\\sim\\triangle ${g.polygon([A, B, R])}`);
      g.add(`${seg([M, T])}=\\dfrac{${seg([B, R])}}2`);
      g.add(`${seg([B, R])}\\parallel ${seg([C, T])}`);
      g.add(`\\triangle ${g.polygon([F, B, R])}\\sim\\triangle ${g.polygon([F, C, T])}`);
      g.add(`${ratio([B, R], [C, T])}=${ratio([F, B], [F, C])}=\\dfrac13`);
      g.notes.push(
        tr(
          'Середина стороны и параллель дают первое подобие с коэффициентом 1:2. Во втором треугольнике параллель даёт подобие с уже доказанным коэффициентом 1:3.',
        ),
      );
      [
        [A, M],
        [M, T],
        [A, T],
        [A, B],
        [B, R],
        [A, R],
        [F, B],
        [F, R],
        [F, C],
        [C, T],
        [F, T],
      ].forEach(([a, b]) => seg([a, b]));
      break;
    case 5:
      title = tr('Отношение длин');
      g.add(`${ratio([M, T], [C, T])}=\\dfrac12\\cdot\\dfrac13=\\dfrac16`);
      g.add(`${seg([C, T])}=${seg([C, M])}+${seg([M, T])}`);
      g.add(`3\\cdot ${seg([B, R])}=${seg([C, M])}+\\dfrac{${seg([B, R])}}2`);
      g.add(`${ratio([B, R], [C, M])}=\\dfrac25`);
      g.add(`${seg([P, Q])}=${seg([B, R])}`);
      g.add(ratioAnswerTex(seg(a.answer.numerator), seg(a.answer.denominator), rootValue(a.answer.value)));
      g.notes.push(
        tr(
          'Доказанная направленная доля 1:6 помещает точку внутри отрезка, поэтому складываем положительные длины. Подставляем два отношения подобия и равенство противоположных сторон параллелограмма.',
        ),
      );
      [
        [C, T],
        [C, M],
        [M, T],
        [B, R],
        [P, Q],
      ].forEach(([a, b]) => seg([a, b]));
      break;
  }
  return g.finish(title);
}
