import { ratioAnswerTex } from './helpers';
/** Complete dependency partitions for a bounded chain of retained planar trace intersections. */
import { tr } from '../i18n/messages';
import { lengthAnswer, radToTex, rootValue, valueInContextTex } from '../math/format';
import { RAD_ONE, radAbs, radAsRat, radDiv, radEq, radMul, radNeg, radSign, radSub } from '../math/rad';
import { factKey } from './claim/identity';
import type { Application, Claim, LineRef, ProofSnapshot, RenderPolicy, ReplayedProof } from './claim/types';
import type { MathApplicationContext } from './templates/math';
import { createSectionGeometry } from './templates/sectionIncidence';
const division = (apps: readonly Application[], point: string) =>
  apps.flatMap((a) => a.outputs).find((c): c is Extract<Claim, { kind: 'division' }> => c.kind === 'division' && c.point === point);
/** Up to three retained intersections; an earlier similarity pair precedes the two-meeting reading when required. */
function traceMeasureAssembly(proof: ReplayedProof) {
  const apps = proof.applications,
    root = apps.find((a) => a.id === proof.root.app);
  if (root?.binding.kind !== 'measure.trace-meeting') return null;
  const K = root.binding.point;
  const meetK = apps.find((a) => a.introduces.includes(K));
  if (meetK?.binding.kind !== 'construction.line-intersection' && meetK?.binding.kind !== 'construction.parallel-intersection') return null;
  const before = meetK.binding.kind === 'construction.line-intersection' ? meetK.binding.first : [meetK.binding.through];
  const introduced = apps.flatMap((a) => a.introduces).length;
  const X = [...before].reverse().find((p) => p !== K && apps.some((a) => a.introduces.includes(p)));
  const prefix = introduced === 3 ? apps.flatMap((a) => a.introduces).find((p) => p !== K && p !== X) : undefined;
  if ((introduced !== 2 || !X) && (introduced !== 1 || X) && (introduced !== 3 || !X || !prefix)) return null;
  const meetX = X ? apps.find((a) => a.introduces.includes(X)) : undefined;
  const shareX = X ? apps.find((a) => a.outputs.some((c) => c.kind === 'division' && c.point === X)) : undefined;
  const shareK = apps.find((a) => a.outputs.some((c) => c.kind === 'division' && c.point === K));
  const dx = division(shareX ? [shareX] : [], X ?? ''),
    dk = division(shareK ? [shareK] : [], K);
  const archive = new Map(apps.map((app) => [app.id, app]));
  const similarityForShare = (point: string | undefined, share: Application | undefined) => {
    if (!point || !share) return undefined;
    const ancestors = new Set<string>();
    const visit = (app: Application) => {
      if (ancestors.has(app.id)) return;
      ancestors.add(app.id);
      app.premises.forEach((ref) => visit(archive.get(ref.app)!));
    };
    visit(share);
    return [...apps]
      .reverse()
      .find(
        (app) =>
          ancestors.has(app.id) && app.outputs.some((c) => c.kind === 'parallel-triangles' && [...c.first, ...c.second].includes(point)),
      );
  };
  const similar = similarityForShare(X, shareX);
  if (
    (X && (!meetX || !shareX || !dx || !similar)) ||
    !shareK ||
    !dk ||
    !['section.menelaus', 'section.thales', 'section.division-solve', 'section.scale-as-division'].includes(shareK.binding.kind)
  )
    return null;
  if (meetX && meetX.binding.kind !== 'construction.line-intersection' && meetX.binding.kind !== 'construction.parallel-intersection')
    return null;
  // The earlier point's share is the one read before the next meeting: a later theorem may restate it over that meeting.
  const precedesMeeting = (app: Application, seen = new Set<string>()): boolean =>
    seen.has(app.id) || (app.id !== meetX?.id && !!seen.add(app.id) && app.premises.every((r) => precedesMeeting(archive.get(r.app)!, seen)));
  const prefixMeet = prefix ? apps.find((a) => a.introduces.includes(prefix)) : undefined,
    prefixShare = prefix ? apps.find((a) => a.outputs.some((c) => c.kind === 'division' && c.point === prefix) && precedesMeeting(a)) : undefined,
    prefixDivision = division(prefixShare ? [prefixShare] : [], prefix ?? ''),
    prefixSimilar = similarityForShare(prefix, prefixShare);
  if (prefix && (!prefixMeet || !prefixShare || !prefixDivision)) return null;
  const owners = new Map<string, number>();
  const visit = (a: Application, stage: number) => {
    if (owners.has(a.id)) return;
    owners.set(a.id, stage);
    a.premises.forEach((r) => visit(archive.get(r.app)!, stage));
  };
  if (prefixMeet && prefixShare) {
    visit(prefixMeet, 5);
    visit(prefixShare, 6);
  }
  if (meetX && shareX) {
    visit(meetX, 0);
    visit(shareX, 1);
  }
  const memberK = apps.find((app) =>
    app.outputs.some(
      (c) =>
        c.kind === 'in-plane' &&
        c.point === K &&
        c.plane === (root.binding as Extract<typeof root.binding, { kind: 'measure.trace-meeting' }>).plane,
    ),
  );
  if (memberK) visit(memberK, 2);
  visit(meetK, 2);
  visit(shareK, 3);
  visit(root, 4);
  if (owners.size !== apps.length) return null;
  const roles = prefix ? [5, 6, 0, 1, 2, 3, 4] : X ? [0, 1, 2, 3, 4] : [2, 3, 4];
  const stages = roles.map((role) => ({ role, apps: apps.filter((a) => owners.get(a.id) === role) }));
  if (stages.some((s) => !s.apps.length)) return null;
  const at = (role: number) => stages.find((s) => s.role === role)!.apps;
  return {
    root,
    meetX,
    shareX,
    meetK,
    shareK,
    dx,
    dk,
    similar,
    X,
    K,
    stages,
    at,
    prefix,
    prefixMeet,
    prefixShare,
    prefixDivision,
    prefixSimilar,
  };
}
export const TRACE_MEASURE_RENDER_POLICY: RenderPolicy = {
  id: 'retained-trace-measure-v1',
  partition: (proof) => traceMeasureAssembly(proof)?.stages.map((s) => s.apps.map((a) => a.id)) ?? null,
  split: (block) => [block.applications.map((a) => a.id)],
};
export function renderTraceMeasureStage(snapshot: ProofSnapshot, proof: ReplayedProof, context: MathApplicationContext) {
  const assembly = traceMeasureAssembly(proof);
  if (!assembly) return null;
  const found = assembly.stages.find(
    (s) => s.apps.length === context.block.applications.length && s.apps.every((app) => context.block.applications.includes(app)),
  );
  if (!found) return null;
  const prefixStage = found.role === 5 || found.role === 6;
  const a = prefixStage
    ? {
        ...assembly,
        X: assembly.prefix,
        meetX: assembly.prefixMeet,
        shareX: assembly.prefixShare,
        dx: assembly.prefixDivision,
        similar: assembly.prefixSimilar,
        at: (role: number) => assembly.at(role === 0 ? 5 : role === 1 ? 6 : role),
      }
    : assembly;
  const stage = prefixStage ? found.role - 5 : found.role;
  if (context.block.grouped)
    for (const app of context.block.applications) {
      const naming = context.naming.forApplication(app.id);
      app.introduces.forEach((id) => naming.point(id));
    }
  const g = createSectionGeometry(context),
    seg = g.segment,
    p = g.names.tex;
  const source = (apps: readonly Application[]) =>
    apps.flatMap((app) => app.outputs).filter((c) => c.kind === 'division' && snapshot.points[c.point]?.origin === 'given');
  const define = (app: Application) => {
    const b = app.binding;
    if (b.kind === 'construction.line-intersection') {
      if (assembly.prefix) {
        g.claim({ kind: 'line-in-plane', line: b.first, plane: b.plane });
        g.claim({ kind: 'line-in-plane', line: b.second, plane: b.plane });
      }
      g.add(`${p(b.point)}=${seg(b.first)}\\cap ${seg(b.second)}`);
      g.contour([...b.first, b.point]);
      g.contour([...b.second, b.point]);
    } else if (b.kind === 'construction.parallel-intersection') {
      g.add(`${p(b.point)}\\in ${seg(b.carrier)},\\quad ${seg([b.through, b.point])}\\parallel ${seg(b.direction)}`);
      g.contour([b.through, b.point]);
      g.contour(b.carrier);
      g.contour(b.direction);
    }
  };
  /** The plane given by a line parallel to it keeps that premise on the first meeting's step. */
  const planeLines = (): boolean => {
    const b = a.root.binding;
    if (b.kind !== 'measure.trace-meeting') return false;
    const plane = snapshot.planes[b.plane];
    if ('definition' in plane && plane.definition.form === 'parallel-line') {
      const d = plane.definition;
      g.add(`${seg(d.points)}\\subset\\alpha,\\quad ${seg(d.line)}\\parallel\\alpha`);
      g.contour(d.points);
      g.contour(d.line);
    }
    return true;
  };
  let title: string;
  switch (stage) {
    case 0: {
      if (!a.X || !a.meetX) return null;
      title = tr('Точка пересечения: {{0}}', [g.names.plain(a.X)]);
      if (!planeLines()) return null;
      source(a.at(0)).forEach(g.claim);
      const scale = a
        .at(0)
        .flatMap((app) => app.outputs)
        .filter((c) => c.kind === 'directed-scale');
      if (scale.length) g.claim(scale.at(-1)!);
      define(a.meetX);
      g.notes.push(tr('Построим {{0}} — точку пересечения указанных непараллельных прямых.', [g.names.plain(a.X)]));
      break;
    }
    case 1: {
      if (!a.X || !a.similar || !a.dx) return null;
      title = tr('Доля точки {{0}} из подобия', [g.names.plain(a.X)]);
      const parallel = a.similar.outputs.find((c) => c.kind === 'parallel-triangles');
      if (parallel) g.claim(parallel);
      g.claim(a.dx);
      const rest = radSub(RAD_ONE, a.dx.t);
      if (radSign(a.dx.t) > 0 && radSign(rest) > 0) {
        // A ratio of parts is written in whole numbers when it is rational: 1:2, not ½:1.
        const parts = radAsRat(radDiv(a.dx.t, rest)!);
        g.add(
          `${seg([a.dx.a, a.X])}:${seg([a.X, a.dx.b])}=${parts ? `${parts.n}:${parts.d}` : `${radToTex(radAbs(radDiv(a.dx.t, rest)!))}:1`}`,
        );
      } else if (radSign(rest) < 0) {
        const extra = radSub(a.dx.t, RAD_ONE);
        g.add(`${p(a.X)}\\in\\overleftrightarrow{${seg([a.dx.a, a.dx.b])}}`);
        g.add(`${seg([a.dx.b, a.X])}=${radToTex(extra)}\\,${seg([a.dx.a, a.dx.b])}`);
      } else if (radSign(a.dx.t) < 0) {
        g.add(`${p(a.X)}\\in\\overleftrightarrow{${seg([a.dx.a, a.dx.b])}}`);
        g.add(`${seg([a.dx.a, a.X])}=${radToTex(radAbs(a.dx.t))}\\,${seg([a.dx.a, a.dx.b])}`);
      }
      g.notes.push(
        tr(
          'Параллельные стороны дают подобные треугольники. Из их направленного коэффициента находим долю точки пересечения и порядок точек на прямой.',
        ),
      );
      break;
    }
    case 2:
      title = tr('Точка пересечения: {{0}}', [g.names.plain(a.K)]);
      // A single retained meeting states the plane's own parallelism where the first meeting would have.
      if (!a.X && !planeLines()) return null;
      source(a.at(2)).forEach(g.claim);
      define(a.meetK);
      g.add(`${p(a.K)}\\in\\alpha`);
      g.notes.push(
        tr('Продолжаем тот же след через уже построенную точку. Его пересечение с прямой заданного отрезка принадлежит секущей плоскости.'),
      );
      break;
    case 3: {
      const b = a.shareK.binding;
      if (b.kind === 'section.menelaus') {
        title = tr('Теорема Менелая');
        const [u, v, w] = b.triangle,
          first = division(proof.applications, b.first)!,
          second = division(proof.applications, b.second)!;
        const m = first.a === u ? first.t : radSub(RAD_ONE, first.t),
          n = second.a === v ? second.t : radSub(RAD_ONE, second.t);
        const ratio = (l: LineRef, r: LineRef) => `\\dfrac{\\overline{${seg(l)}}}{\\overline{${seg(r)}}}`;
        g.add(
          `${ratio([u, b.first], [b.first, v])}\\cdot ${ratio([v, b.second], [b.second, w])}\\cdot ${ratio([w, b.target], [b.target, u])}=-1`,
        );
        const known = [radDiv(m, radSub(RAD_ONE, m))!, radDiv(n, radSub(RAD_ONE, n))!];
        const sought = ratio([w, b.target], [b.target, u]);
        // A ratio equal to one is not written as a factor.
        const factors = known.filter((ratio) => !radEq(ratio, RAD_ONE)).map((ratio) => valueInContextTex(ratio, 'factor'));
        g.add(`${[...factors, sought].join('\\cdot ')}=-1`);
        // The unknown ratio is solved on its own row, so the share printed below follows from a visible division.
        const solved = radDiv(radNeg(RAD_ONE), radMul(known[0], known[1]));
        if (solved) g.add(`${sought}=\\dfrac{-1}{${factors.length ? factors.join('\\cdot ') : '1'}}=${radToTex(solved)}`);
        g.claim(a.dk);
        g.contour(b.triangle);
        g.contour([b.first, b.second, b.target]);
      } else if (b.kind === 'section.division-solve' || b.kind === 'section.scale-as-division') {
        title = tr('Доля точки {{0}} из подобия', [g.names.plain(a.K)]);
        for (const app of a.at(3)) for (const claim of app.outputs) if (claim.kind === 'parallel-triangles') g.claim(claim);
        if (b.kind === 'section.division-solve') {
          const equations = b.equations.map((ref) => division(proof.applications, ref.point)).filter((d) => !!d);
          equations.forEach(g.claim);
        }
        g.claim(a.dk);
      } else {
        title = tr('Теорема Фалеса');
        const similar = a.shareK.outputs.find((c) => c.kind === 'parallel-triangles');
        if (similar) g.claim(similar);
        g.claim(a.dk);
      }
      g.notes.push(
        b.kind === 'section.menelaus'
          ? tr('По теореме Менелая произведение трёх направленных отношений на прямых сторон равно −1. Внешние точки учитываем со знаком.')
          : b.kind === 'section.thales'
            ? tr('Параллельный отрезок отсекает на двух сторонах треугольника одинаковые направленные доли.')
            : tr(
                'Параллельные стороны дают подобные треугольники. Из их направленного коэффициента находим долю точки пересечения и порядок точек на прямой.',
              ),
      );
      break;
    }
    default: {
      title = tr('Ответ');
      const b = a.root.binding;
      if (b.kind !== 'measure.trace-meeting') return null;
      const t = a.dk.a === b.a ? a.dk.t : radSub(RAD_ONE, a.dk.t),
        output = a.root.outputs[proof.root.output];
      if (output.kind === 'length-ratio-sq')
        g.add(`${seg([b.a, b.point])}:${seg([b.point, b.b])}=${radToTex(t)}:${radToTex(radSub(RAD_ONE, t))}`);
      else if (output.kind === 'length-sq') {
        const length = proof.applications
          .flatMap((app) => app.outputs)
          .find(
            (c) =>
              c.kind === 'length-sq' &&
              factKey({ ...c, value: RAD_ONE }) === factKey({ kind: 'length-sq', segment: [b.a, b.b], value: RAD_ONE }),
          );
        if (length?.kind !== 'length-sq') return null;
        const whole = lengthAnswer(rootValue(length.value));
        g.add(`${seg([b.a, b.b])}=${whole}`);
        // The bars are the absolute value of a directed share; a positive share needs none.
        const share = radSign(t) < 0 ? `\\left|${radToTex(t)}\\right|` : radToTex(t);
        g.add(`${seg([b.a, b.point])}=${share}\\cdot ${seg([b.a, b.b])}=${share}\\cdot ${whole}=${lengthAnswer(rootValue(output.value))}`);
      }
      if (output.kind === 'length-ratio-sq') g.add(ratioAnswerTex(seg([b.a, b.point]), seg([b.point, b.b]), rootValue(output.value)));
      g.contour([b.a, b.point, b.b]);
      g.notes.push(
        tr(
          'Построенная точка лежит в секущей плоскости и на прямой заданного отрезка. Направленную долю читаем как отношение частей или длину отрезка.',
        ),
      );
    }
  }
  return g.finish(title);
}
