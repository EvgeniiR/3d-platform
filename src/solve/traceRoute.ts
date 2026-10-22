import { tr } from '../i18n/messages';
import { compare, stableKey } from './claim/identity';
import { compareShapes } from './routes';
import { constructionRatios } from './sectionVertexRatios';
import { polygonName } from '../geometry/polygonKind';
import { vEq } from '../math/vec3';
import { type Cue } from './types';
import {
  Face,
  FaceEdge,
  INEXPRESSIBLE,
  RouteRun,
  RouteState,
  TRACE_NO_PARALLEL_START,
  TRACE_NO_START,
  TRACE_STUCK,
  TraceContext,
  Walk,
} from './traceTypes';
import { pointKey } from './traceFaces';
import { carrierWords, missingStart } from './traceSentences';
import { cutLine } from './traceContext';
import { faceOf, knownIn, parallelReady } from './traceReach';
import { walk } from './traceWalk';

/**
 * One route of the trace method — the faces, plus the diagonal sections the walk may draw in — run
 * forward and backward round the section; mathematical event work chooses the walk, and its polygon is checked against
 * the exact section (D-069).
 */

/**
 * One route: the faces, and the diagonal sections `route` lets the walk draw a trace in.
 * With `target`, only the trace on that plane is drawn, with what it needs before it.
 */
export function runRoute(
  ctx: TraceContext,
  route: readonly Face[],
  target: Face | null,
): { ok: true; run: RouteRun } | { ok: false; error: string } {
  const rc = { ctx, route, target } as RouteState;
  const incomplete = ctx.carrierGeneration?.capHit
    ? tr('Платформа проверила не все вспомогательные плоскости: поиск построения этого сечения не завершён. {{0}}', [ctx.chooseOther])
    : null;

  const carriers = new Map([...rc.ctx.read.faces, ...route].map((carrier) => [carrier.index, carrier]));
  rc.carriers = carriers;
  const lines = new Map<string, Map<number, FaceEdge>>();
  rc.lines = lines;
  for (const section of route) {
    for (const edge of section.edges) {
      const owners = lines.get(edge.key) ?? new Map<number, FaceEdge>();
      owners.set(section.index, edge);
      for (const face of rc.ctx.read.faces) {
        const own = face.edges.find((candidate) => candidate.key === edge.key);
        if (own) owners.set(face.index, own);
        else if (edge.diagonal && face.vertices.some((v) => vEq(v, edge.from)) && face.vertices.some((v) => vEq(v, edge.to)))
          owners.set(face.index, edge);
      }
      lines.set(edge.key, owners);
    }
  }

  // ─── the closure: which face planes the trace method can reach ───
  const traceRound = new Map<number, number>();
  rc.traceRound = traceRound;
  for (let round = 0; ; round += 1) {
    const fresh = [...carriers.values()].filter(
      (face) => !traceRound.has(face.index) && (knownIn(rc, face).length >= 2 || parallelReady(rc, face)),
    );
    if (fresh.length === 0) break;
    for (const face of fresh) traceRound.set(face.index, round);
  }

  // ─── refusals the closure decides ───
  if (![...traceRound.values()].some((round) => round === 0)) {
    if (rc.ctx.byParallel)
      return {
        ok: false,
        error: `${TRACE_NO_PARALLEL_START}: ${missingStart(
          rc.ctx.field,
          rc.ctx.givenIntro.some((intro) => [...intro.given!.memberships.keys()].some((index) => index < rc.ctx.read.faces.length)),
        )}. ${rc.ctx.chooseOther}`,
      };
    return {
      ok: false,
      error:
        incomplete ??
        tr(
          '{{0}} {{1}} не лежит в одной грани многогранника. По одним граням первый след не определяется, а доступные вспомогательные плоскости не завершают построение. Для этих данных нужно дополнительное вспомогательное построение, которое платформа пока не поддерживает. {{2}}',
          [TRACE_NO_START, rc.ctx.alphaDisplay, rc.ctx.chooseOther],
        ),
    };
  }
  // A section the closure never reaches cannot be drawn in, and one that brings no face plane
  // within reach sooner than the faces alone do adds nothing to argue with: either way the
  // route is the face route again, and its walks are not worth drawing.
  if (route.length === 0) rc.ctx.faceRounds = new Map(traceRound);
  else if (
    route.some((section) => !traceRound.has(section.index)) ||
    (!target &&
      rc.ctx.faceRounds &&
      rc.ctx.read.faces.every((face) => (traceRound.get(face.index) ?? Infinity) >= (rc.ctx.faceRounds!.get(face.index) ?? Infinity)))
  ) {
    return { ok: false, error: rc.ctx.mismatch };
  }
  if (target && !traceRound.has(target.index)) {
    return {
      ok: false,
      error: tr('След секущей плоскости на плоскости {{0}} методом следов не строится. {{1}}', [carrierWords(target), rc.ctx.chooseOther]),
    };
  }
  if (!rc.ctx.chained) return { ok: false, error: rc.ctx.mismatch };
  const cycle = rc.ctx.chained;
  rc.cycle = cycle;
  const unreachable = target ? undefined : cycle.find((side) => !side.faces.some((index) => traceRound.has(index)));
  if (unreachable) {
    const face = faceOf(rc, unreachable.faces[0]);
    const have = knownIn(rc, face);
    if (rc.ctx.inexpressible) return { ok: false, error: INEXPRESSIBLE };
    const lacking = tr('{{0}} {{1}} не строится: в плоскости этой грани', [TRACE_STUCK, face.name.display]);
    const beyond =
      incomplete ??
      (rc.ctx.sections.length === 0
        ? tr(
            'Для продолжения нужно отдельно доказать новое направление или добавить вспомогательное построение, которое платформа для этих данных пока не поддерживает.',
          )
        : tr(
            'Доступные вспомогательные плоскости не завершают построение. Для продолжения нужно отдельно доказать новое направление или добавить вспомогательное построение, которое платформа для этих данных пока не поддерживает.',
          ));
    if (have.length === 0)
      return {
        ok: false,
        error: tr('{{0}} не найдено ни одной точки секущей плоскости: построенные следы до неё не доходят. {{1}} {{2}}', [
          lacking,
          beyond,
          rc.ctx.chooseOther,
        ]),
      };
    const point = have[0].label.display || tr('точка на прямой {{0}}', [have[0].onEdge?.name.display ?? '']).trim();
    const noDirection = rc.ctx.byParallel
      ? tr('ни одна прямая из условия не лежит в этой грани и не параллельна её ребру, и следа на параллельной грани тоже нет')
      : tr('в секущей плоскости не найдено ни ребра, параллельного ребру этой грани, ни следа на грани, параллельной этой');
    return {
      ok: false,
      error: tr(
        '{{0}} известна только одна точка секущей плоскости — {{1}}; второй точки или направления следа на этой грани построение пока не находит: {{2}}. {{3}} {{4}}',
        [lacking, point, noDirection, beyond, rc.ctx.chooseOther],
      ),
    };
  }

  // ─── the walk ───
  const pairs: [number, number][] = (
    [
      [0, 1],
      [0, 2],
      [1, 2],
    ] as [number, number][]
  ).filter(([, j]) => j < rc.ctx.givenIntro.length);
  const startIndex =
    pairs
      .map(([i, j]) =>
        cycle.findIndex((side) =>
          side.faces.some((f) => rc.ctx.givenIntro[i].given!.memberships.has(f) && rc.ctx.givenIntro[j].given!.memberships.has(f)),
        ),
      )
      .find((index) => index >= 0) ??
    Math.max(
      0,
      cycle.findIndex((side) => side.faces.some((f) => traceRound.get(f) === 0)),
    );
  rc.startIndex = startIndex;
  if (target) {
    const only = walk(rc, true);
    if (only.failure) return { ok: false, error: only.failure };
    return {
      ok: true,
      run: { steps: only.steps, built: only.built, known: only.known, shape: only.shape, used: only.used, plane: only.plane },
    };
  }
  const walks = [walk(rc, true), walk(rc, false)];
  // Semantic events and construction provenance choose the walk before presentation grouping.
  const wiring = (candidate: Walk) =>
    stableKey(
      candidate.known
        .map(({ point, how }) => [
          pointKey(point.position),
          how.kind,
          'on' in how ? how.on.map((point) => pointKey(point.position)) : [],
          how.kind === 'join' ? how.through.map((point) => pointKey(point.position)) : [],
          how.kind === 'parallel' ? [pointKey(how.through.position), how.along.map((point) => pointKey(point.position))] : [],
          'carrier' in how ? how.carrier.points.map((point) => point.id) : [],
        ])
        .sort((a, b) => compare(stableKey(a), stableKey(b))),
    );
  // Equal work is told apart by completeness: a walk after which the ratio engine derives every corner's share on its edge
  // beats one that leaves a corner underived. The count is asked only when the shapes tie, once per walk.
  const gapCounts = new Map<Walk, number>();
  const gaps = (candidate: Walk) => {
    let count = gapCounts.get(candidate);
    if (count === undefined) {
      count = constructionRatios(
        ctx.input,
        { steps: candidate.steps, known: candidate.known, built: candidate.built },
        { figure: ctx.figure, names: [], quick: true },
      ).missing.length;
      gapCounts.set(candidate, count);
    }
    return count;
  };
  const chosenWalk = walks
    .filter((candidate) => !candidate.failure)
    .sort(
      (left, right) =>
        compareShapes(left.shape, right.shape) ||
        gaps(left) - gaps(right) ||
        compare(wiring(left), wiring(right)) ||
        left.outOfTurn - right.outOfTurn,
    )[0];
  if (!chosenWalk) return { ok: false, error: walks[0].failure! };
  const { steps, built, shape, used, known: boardKnown } = chosenWalk;

  // ─── the polygon the construction reached, checked against the exact section ───
  const corners = cycle.map((side, index) => {
    const next = cycle[(index + 1) % cycle.length];
    return vEq(side.a, next.a) || vEq(side.a, next.b) ? side.a : side.b;
  });
  const sameSet =
    corners.length === rc.ctx.polygon.length &&
    corners.every((c) => rc.ctx.polygon.some((p) => vEq(p, c))) &&
    rc.ctx.polygon.every((p) => corners.some((c) => vEq(p, c)));
  if (!sameSet) return { ok: false, error: rc.ctx.mismatch };
  const name = rc.ctx.sectionLabels.map((label) => label.display).join('');
  steps.push({
    id: 'traces-close',
    title: tr('Замыкаем многоугольник сечения'),
    lines: [cutLine(rc.ctx, rc.ctx.sectionLabels.map((label) => label.tex).join(''))],
    // Without the figure's letters the line has only the section; the sentence names it as the section of the polyhedron.
    note: rc.ctx.figureName
      ? tr(
          'На каждой грани, которую пересекает плоскость, найдена сторона сечения: она лежит и на поверхности многогранника, и в секущей плоскости. У выпуклого многогранника замкнутый контур этих сторон и есть всё сечение — {{0}} {{1}}.',
          [polygonName(rc.ctx.polygon.length), name],
        )
      : tr(
          'На каждой грани, которую пересекает плоскость, найдена сторона сечения: она лежит и на поверхности многогранника, и в секущей плоскости. У выпуклого многогранника замкнутый контур этих сторон и есть всё сечение. Сечение многогранника плоскостью α — {{0}} {{1}}.',
          [polygonName(rc.ctx.polygon.length), name],
        ),
    cues: [
      { kind: 'polygon', points: [...rc.ctx.polygon], color: 'result', filled: true },
      ...rc.ctx.polygon.map((at, index): Cue => ({ kind: 'point', at, label: rc.ctx.sectionLabels[index].display, color: 'result' })),
    ],
  });
  return { ok: true, run: { steps, built, known: boardKnown, shape: [...shape, 'closing'], used, plane: null } };
}
