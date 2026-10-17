import { tr } from '../i18n/messages';
import { crossLines } from '../geometry/cross';
import { plainName } from '../math/format';
import { radIsZero, radSign } from '../math/rad';
import { type V3, vDot, vEq, vSub } from '../math/vec3';
import { type PolygonLabel } from './helpers';
import { type StepKind } from './routes';
import { NOTE_BUDGET, type Cue, type SolutionStep, fitNote, fitsNote } from './types';
import { Face, FaceEdge, Introduced, PremiseDirection, Trace, TraceLine, WalkState } from './traceTypes';
import { onLine, pointKey, withinSegment } from './traceFaces';
import { carrierWords, edgeMembership, meetingLine, membershipLine, onFace, reasonText } from './traceSentences';
import { inAlpha } from './traceDirections';
import { faceOf } from './traceReach';
import { extremes, introduce, outline, pointCue, previousSides, stamp } from './traceBoard';
import { Direction } from './traceTypes';
import { edgeIn, extensionSentence, meetingSentence, parallelogramLanding, premiseStep } from './traceSentences';

/**
 * The steps a walk writes once it knows what to draw: continuing an edge to meet a trace, and the trace
 * on a diagonal section. Each step's note is fitted to the reading budget (`NOTE_BUDGET`).
 */

/** The most continuations of edges one drawn trace's step marks beside its own (`mergeInto`). */
const MAX_MERGES = 2;

/**
 * Marks the continuation of `edge` to the point `point` of a drawn trace in the step that
 * drew it, instead of a step of its own: one more formula, one clause, the two dashed
 * continuations and the point. Only while that step's sentence stays within the reading
 * budget and holds at most `MAX_MERGES` such points; otherwise the continuation is a step.
 * The point is not declared by the step (`defines` names what the step itself built),
 * since it is marked where it is first shown.
 */
function mergeInto(
  w: WalkState,
  recipe: Trace,
  edge: FaceEdge,
  point: Introduced,
  nearerEnd: { at: V3; name: PolygonLabel },
  inside = false,
): boolean {
  const { board } = recipe;
  // A diagonal crossed inside the face needs no continuation, only its meeting with the trace.
  const clause = inside
    ? tr(' След пересекает {{0}} в точке {{1}}.', [edge.name.display, point.label.display])
    : tr(' Продолжим {{0}} до пересечения со следом — точка {{1}}.', [edge.name.display, point.label.display]);
  const note = board.step.note ?? '';
  if (board.merged >= MAX_MERGES || !fitsNote(note + clause)) return false;
  const [lo, hi] = extremes(board.shown, recipe.direction);
  const nearest = radSign(vDot(vSub(point.at, lo.at), recipe.direction)) < 0 ? lo : hi;
  board.step.lines.push(`${recipe.tex}\\cap ${edge.name.tex}=${point.label.tex}`);
  board.step.note = note + clause;
  board.step.cues.push(
    { kind: 'segment', from: nearest.at, to: point.at, color: 'a', dashed: true },
    inside
      ? { kind: 'segment', from: edge.from, to: edge.to, color: 'b', label: edge.name.display }
      : {
          kind: 'segment',
          from: nearerEnd.at,
          to: point.at,
          color: 'b',
          dashed: true,
          label: `${nearerEnd.name.display}${point.label.display}`,
        },
    pointCue(point, 'result'),
  );
  for (const entry of w.built) if (entry.intro === point) entry.point.stepId = board.step.id;
  board.merged += 1;
  w.merges += 1;
  if (!inside) w.shape.push('outside-point');
  board.shown.push(point);
  return true;
}

/**
 * The step that continues an edge of `source` to where its trace meets the edge's line —
 * the line reaching `into`, the neighbour across the edge unless a caller names it. The
 * line may be a side of a diagonal section: a face diagonal, which a trace may also cross
 * inside the face, with nothing to continue.
 */
export function continueEdge(w: WalkState, source: Face, edge: FaceEdge, at: V3, into?: Face): Introduced | null {
  const recipe = w.emitted.get(source.index)!;
  const direction = recipe.direction;
  const meet = crossLines(recipe.at, direction, edge.from, vSub(edge.to, edge.from));
  if (!meet.ok || !vEq(meet.at, at)) return null;
  // A point inside the edge is a vertex of the section, named by the step of the face
  // whose side ends there; reaching this line with one is a defect, not a construction.
  const inside = !w.ctx.vertexKeys.has(pointKey(at)) && withinSegment(edge, at);
  if (inside && !edge.diagonal) return null;
  const point = introduce(w, at, edge, { carrier: source, on: edge, line: recipe.line });
  const other = into ?? faceOf(w.rc, edge.other);
  const trace = recipe.tex;
  const traceDisplay = recipe.display;
  const [lo, hi] = extremes(recipe.extent, direction);
  const nearestOnTrace = radSign(vDot(vSub(at, lo.at), direction)) < 0 ? lo : hi;
  const beyondTo = radSign(vDot(vSub(at, edge.to), vSub(edge.to, edge.from))) > 0;
  const nearerEnd = beyondTo ? { at: edge.to, name: edge.toName } : { at: edge.from, name: edge.fromName };
  const side = w.ctx.sideOf.get(source.index);
  recipe.extent.push(point);
  if (!point.vertex && mergeInto(w, recipe, edge, point, nearerEnd, inside)) return point;
  if (point.vertex) {
    w.shape.push('listing');
    const through: SolutionStep = {
      id: `traces-through-${plainName(point.label.display)}`,
      title: tr('След {{0}} проходит через вершину {{1}}', [traceDisplay, point.label.display]),
      lines: [`${trace}\\cap ${edge.name.tex}=${point.label.tex}`, `${point.label.tex}\\in\\alpha`],
      note: tr(
        'Прямая {{0}} — след секущей плоскости на плоскости {{1}}, все её точки лежат в α. Она проходит через вершину {{2}} на {{3}} {{4}}, поэтому {{5}} принадлежит секущей плоскости.',
        [
          traceDisplay,
          carrierWords(source),
          point.label.display,
          edge.diagonal ? tr('диагонали') : tr('ребре'),
          edge.name.display,
          point.label.display,
        ],
      ),
      cues: [
        outline(source),
        ...previousSides(w),
        { kind: 'segment', from: lo.at, to: hi.at, color: 'a', dashed: true },
        pointCue(point, 'result'),
      ],
      defines: point.label.display,
      view: onFace(source),
    };
    w.steps.push(through);
    stamp(w, through);
    return point;
  }
  w.shape.push(inside ? 'listing' : 'outside-point');
  const line = edge.diagonal ? tr('диагональ') : tr('ребро');
  const meeting = inside
    ? tr('пересекаются в точке {{0}}', [point.label.display])
    : tr('пересекаются: продолжаем {{0}} {{1}} за {{2}} до точки {{3}}', [
        line,
        edge.name.display,
        nearerEnd.name.display,
        point.label.display,
      ]);
  const continued: SolutionStep = {
    id: `traces-continue-${plainName(edge.fromName.display)}-${plainName(edge.toName.display)}`,
    title: inside
      ? tr('След {{0}} пересекает {{1}}', [traceDisplay, edge.name.display])
      : tr('Продолжаем {{0}} {{1}}', [line, edge.name.display]),
    lines: [meetingLine(trace, edge, point.label), `${edgeMembership(edge, point.label, at)}\\subset(${other.name.tex})`],
    note: tr(
      'Прямые {{0}} и {{1}} лежат в плоскости {{2}} и не параллельны, поэтому {{3}}. Прямая {{4}} лежит и в плоскости {{5}}, значит {{6}} — точка секущей плоскости в плоскости {{7}}.',
      [
        traceDisplay,
        edge.name.display,
        carrierWords(source),
        meeting,
        edge.name.display,
        carrierWords(other),
        point.label.display,
        other.section ? tr('этого сечения') : tr('этой грани'),
      ],
    ),
    cues: [
      outline(source),
      ...previousSides(w),
      ...(side
        ? [{ kind: 'segment', from: side[0], to: side[1], color: 'result' } as Cue]
        : [{ kind: 'segment', from: lo.at, to: hi.at, color: 'a', dashed: true } as Cue]),
      { kind: 'segment', from: nearestOnTrace.at, to: at, color: 'a', dashed: true },
      inside
        ? { kind: 'segment', from: edge.from, to: edge.to, color: 'b', label: edge.name.display }
        : {
            kind: 'segment',
            from: nearerEnd.at,
            to: at,
            color: 'b',
            dashed: true,
            label: `${nearerEnd.name.display}${point.label.display}`,
          },
      pointCue(point, 'result'),
    ],
    defines: point.label.display,
    view: onFace(source),
  };
  w.steps.push(continued);
  stamp(w, continued);
  return point;
}

/**
 * The trace on a diagonal section: through its two known points, or through one along a
 * premise, cut on the lines of its sides — every meeting inside the section, and the one a
 * caller needs (`wanted`) beyond it. The section is new to the class, so the step first
 * says why the plane is one, in a step of its own when one sentence would be too long.
 */
export function drawSection(
  w: WalkState,
  section: Face,
  ready: Introduced[],
  parallel: PremiseDirection | null,
  direction: V3,
  line: TraceLine,
  wanted?: FaceEdge,
): void {
  const [a, b] = ready;
  // The trace lies in α: α holds the known points, and the premise is parallel to α.
  if (!radIsZero(vDot(w.ctx.alpha.normal, direction)) || !ready.every((point) => inAlpha(w.ctx, point.at))) {
    w.failure = w.ctx.mismatch;
    return;
  }
  const hits: { point: Introduced; edge: FaceEdge; inside: boolean }[] = [];
  const mark = (edge: FaceEdge): void => {
    const at = w.ctx.edgePoints.get(edge.key);
    if (!at || ready.some((point) => vEq(point.at, at)) || hits.some((hit) => vEq(hit.point.at, at))) return;
    hits.push({ point: introduce(w, at, edge, { carrier: section, on: edge, line }), edge, inside: withinSegment(edge, at) });
  };
  for (const edge of section.edges) {
    const at = w.ctx.edgePoints.get(edge.key);
    if (at && withinSegment(edge, at)) mark(edge);
  }
  const needed = wanted && section.edges.find((edge) => edge.key === wanted.key);
  if (needed) mark(needed);
  // A trace along a premise is named by the known point and a point it is cut in.
  if (parallel && hits.length === 0) for (const edge of section.edges) if (hits.length === 0) mark(edge);
  if (parallel && hits.length === 0) {
    w.failure = w.ctx.mismatch;
    return;
  }
  const ends: [Introduced, Introduced] = parallel ? [a, hits[0].point] : [a, b];
  const trace = `${ends[0].label.tex}${ends[1].label.tex}`;
  const traceDisplay = `${ends[0].label.display}${ends[1].label.display}`;
  const name = section.name;
  const marks = hits.map((hit) => meetingLine(trace, hit.edge, hit.point.label));
  const where = hits.map((hit) => `${hit.inside ? '' : tr('прямой ')}${hit.edge.name.display}`);
  const letters = hits.map((hit) => hit.point.label.display);
  const reach =
    hits.length === 0
      ? ''
      : hits.length === 1
        ? tr(' до {{0}} — точка {{1}}', [where[0], letters[0]])
        : tr(' до {{0}} — точки {{1}}', [where.join(tr(' и до ')), letters.join(tr(' и '))]);
  const lines = [...(w.first ? [`\\alpha=${w.ctx.alphaTex}`] : []), membershipLine(a, section)];
  let reference: PolygonLabel | null = null;
  let body: string;
  const cues: Cue[] = [outline(section), ...previousSides(w)];
  if (!parallel) {
    lines.push(membershipLine(b, section));
    body = tr('{{0}}, {{1}}: обе точки лежат в секущей плоскости и в плоскости сечения, поэтому прямая {{2}} — след α на ней{{3}}.', [
      reasonText(a, section),
      reasonText(b, section),
      traceDisplay,
      hits.length ? tr('; продолжаем её{{0}}', [reach]) : '',
    ]);
  } else {
    const { premise, along, reason } = parallel;
    const premiseName = premise.name;
    const beta = premise.plane;
    reference = along && !onLine(along, a.at) ? along.name : premiseName;
    if (along) {
      lines.push(
        ...(beta ? [`\\alpha\\parallel(${beta.tex})`, `${premiseName.tex}\\subset(${beta.tex})`] : [`${premiseName.tex}\\parallel\\alpha`]),
        `${premiseName.tex}\\parallel ${along.name.tex}\\subset(${name.tex})\\ \\Rightarrow\\ ${premiseName.tex}\\parallel(${name.tex})`,
      );
      const words = beta
        ? tr('Плоскости α и ({{0}}) параллельны по условию, прямая {{1}} лежит в ({{2}})', [
            beta.display,
            premiseName.display,
            beta.display,
          ])
        : tr('Плоскость α параллельна {{0}} по условию', [premiseName.display]);
      // ℓ ∥ α and ℓ ∥ an edge of the section: ℓ is parallel to the section's plane too, and then to the line where α meets it.
      const plain = tr(
        '{{0}}, а {{1}} ∥ {{2}} ({{3}}), поэтому след α на плоскости сечения параллелен {{4}}; проводим его через {{5}}{{6}}.',
        [words, premiseName.display, along.name.display, reason, reference.display, a.label.display, reach],
      );
      const theorem = tr(
        '{{0}}, а {{1}} ∥ {{2}} ({{3}}), то есть {{1}} параллельна и плоскости сечения. Прямая, параллельная двум пересекающимся плоскостям, параллельна линии их пересечения: след α на этой плоскости параллелен {{4}}; проводим его через {{5}}{{6}}.',
        [words, premiseName.display, along.name.display, reason, reference.display, a.label.display, reach],
      );
      body = fitNote(theorem, plain);
      cues.push({ kind: 'segment', from: along.from, to: along.to, color: 'b' });
    } else if (beta) {
      lines.push(`\\alpha\\parallel(${beta.tex}),\\ (${name.tex})\\cap(${beta.tex})=${premiseName.tex}`);
      body = tr(
        'Плоскости α и ({{0}}) параллельны по условию, а плоскость сечения пересекает ({{1}}) по прямой {{2}}, значит, α — по прямой, параллельной {{3}}; проводим её через {{4}}{{5}}.',
        [beta.display, beta.display, premiseName.display, premiseName.display, a.label.display, reach],
      );
    } else {
      lines.push(`${premiseName.tex}\\subset(${name.tex}),\\ \\alpha\\parallel ${premiseName.tex}`);
      body = tr(
        'α ∥ {{0}} и {{1}} лежит в его плоскости, поэтому α пересекает её по прямой, параллельной {{2}}; проводим её через {{3}}{{4}}.',
        [premiseName.display, premiseName.display, premiseName.display, a.label.display, reach],
      );
    }
    cues.push({ kind: 'segment', from: premise.from, to: premise.to, color: 'b', label: premiseName.display });
  }
  // The points on a line of their own: with them, the trace's line overflows a phone's column.
  lines.push(`\\alpha\\cap(${name.tex})=${trace}${reference ? `\\parallel ${reference.tex}` : ''}`);
  if (marks.length > 0) lines.push(marks.join(',\\ '));
  const extent = [...ready, ...hits.map((hit) => hit.point)];
  const [lo, hi] = extremes(extent, direction);
  cues.push(
    { kind: 'segment', from: lo.at, to: hi.at, color: 'a', dashed: true },
    ...ready.map((point) => pointCue(point, 'a')),
    ...hits.map((hit) => pointCue(hit.point, 'result')),
  );
  const { reason, fact } = section.section!;
  const whole = `${reason} ${body}`;
  if (!fitsNote(whole)) {
    w.steps.push({
      id: `traces-section-${plainName(name.display)}-plane`,
      title: tr('Диагональное сечение {{0}}', [name.display]),
      lines: [fact],
      note: reason,
      cues: [outline(section), ...previousSides(w)],
      view: onFace(section),
    });
  }
  const step: SolutionStep = {
    id: `traces-section-${plainName(name.display)}`,
    title: tr('След на диагональном сечении {{0}}{{1}}', [name.display, reference ? tr(' параллелен {{0}}', [reference.display]) : '']),
    lines,
    note: fitNote(whole, body),
    cues,
    view: onFace(section),
    ...(hits.length > 0 && !w.ctx.known.some((point) => vEq(point.position, hits[0].point.at))
      ? { defines: hits[0].point.label.display }
      : {}),
  };
  w.steps.push(step);
  stamp(w, step);
  w.shape.push('diagonal-section', 'trace', ...hits.filter((hit) => !hit.inside).map((): StepKind => 'outside-point'));
  w.first = false;
  w.emitted.set(section.index, {
    at: a.at,
    direction,
    tex: trace,
    display: traceDisplay,
    extent,
    board: { step, merged: 0, shown: [...extent] },
    shown: { tex: trace, display: traceDisplay, from: lo.at, to: hi.at },
    line,
    ends,
  });
}

/** What the walk has settled about one trace on a face, ready to be worded and recorded as a step. */
export interface FaceTrace {
  face: Face;
  /** The points the trace passes through that were on the board already (one with a parallel, two otherwise). */
  a: Introduced;
  b: Introduced;
  ready: Introduced[];
  /** The direction the definition or a drawn trace fixes, when the trace is not a join of two points. */
  parallel: Direction | null;
  /** The drawn trace a parallel comes from. */
  carrier: Trace | null;
  direction: V3;
  line: TraceLine;
  /** The side of the section the trace gives inside the face; none on a face plane the section does not cross. */
  side: [V3, V3] | undefined;
  /** The ends of that side, as points of the board. */
  endpoints: Introduced[];
  /** The meeting with an edge's line that names a parallel on a face the section does not cross. */
  marked: Introduced | null;
}

/**
 * Words the trace on a face: its title, formulas and sentence, within the reading budget, and
 * records it on the board for the steps that follow.
 */
export function writeFaceTrace(w: WalkState, drawn: FaceTrace): void {
  const { face, a, b, ready, parallel, carrier, direction, line, side, endpoints, marked } = drawn;
  // The side is named from the trace's own points outward: the trace MN gives the side
  // MN, and the side found from M and an auxiliary X is «MP₁», not «P₁M».
  endpoints.sort((left, right) => {
    const own = (p: Introduced) => (p === a ? 0 : p === b ? 1 : 2);
    return own(left) - own(right) || radSign(vDot(vSub(left.at, right.at), direction));
  });
  const extent = [...ready, ...endpoints, ...(marked ? [marked] : [])];
  const [lo, hi] = extremes(extent, direction);
  const sideName = side ? `${endpoints[0].label.display}${endpoints[1].label.display}` : '';
  // A parallel trace on a crossed face is named by the side's ends, elsewhere by its point and its meeting.
  const [traceFrom, traceTo] = !parallel ? [a, b] : side ? endpoints : [a, marked!];
  const trace = `${traceFrom.label.tex}${traceTo.label.tex}`;
  const traceDisplay = `${traceFrom.label.display}${traceTo.label.display}`;
  const fresh = marked ? [marked] : endpoints.filter((p) => !ready.includes(p));
  // The ends that are vertices share one clause naming the face they belong to; the others lie on its edges.
  const vertexEnds = fresh.filter((p) => p.vertex).map((p) => p.label.display);
  const ends = [
    vertexEnds.length === 0
      ? ''
      : vertexEnds.length === 1
        ? tr('{{0}} — вершина грани {{1}}', [vertexEnds[0], face.name.display])
        : tr('{{0}} — вершины грани {{1}}', [vertexEnds.join(tr(' и ')), face.name.display]),
    ...fresh
      .filter((p) => !p.vertex)
      .map((p) => tr('{{0}} — пересечение следа с ребром {{1}}', [p.label.display, edgeIn(p, face)!.name.display])),
  ]
    .filter(Boolean)
    .join(', ');
  const sideText = side
    ? tr(' Внутри грани след — сторона сечения {{0}}.{{1}}', [sideName, ends ? tr(' Её концы — вершины сечения: {{0}}.', [ends]) : ''])
    : '';
  const shortSideText = side ? tr(' Сторона сечения — {{0}}{{1}}.', [sideName, ends ? `; ${ends}` : '']) : '';
  const cues: Cue[] = [outline(face), ...previousSides(w)];
  let title: string;
  let lines: string[];
  let note: string;
  // The figure's parallelogram behind a parallel trace's landing, when it has one.
  let landing: { lines: string[]; note: string } | null = null;
  const landedOn = marked ?? fresh.find((p) => p.vertex && !vEq(p.at, a.at)) ?? null;
  // Two points of the plane on the line of one edge put the whole edge in the plane: the trace is the edge.
  const shared = parallel ? undefined : face.edges.find((edge) => onLine(edge, a.at) && onLine(edge, b.at));
  if (!parallel && shared && side) {
    title = tr('След на грани {{0}}', [face.name.display]);
    lines = [
      ...(w.first ? [`\\alpha=${w.ctx.alphaTex}`] : []),
      `${a.label.tex},${b.label.tex}\\in ${shared.name.tex}`,
      `${shared.name.tex}\\subset\\alpha`,
      `\\alpha\\cap(${face.name.tex})=${shared.name.tex}`,
    ];
    note =
      tr('{{0}} и {{1}} лежат на ребре {{2}} и в секущей плоскости, поэтому всё ребро {{2}} лежит в α и есть след α на грани {{3}}.', [
        a.label.display,
        b.label.display,
        shared.name.display,
        face.name.display,
      ]) + shortSideText;
  } else if (!parallel) {
    title = side ? tr('След на грани {{0}}', [face.name.display]) : tr('След на плоскости грани {{0}}', [face.name.display]);
    lines = [
      ...(w.first ? [`\\alpha=${w.ctx.alphaTex}`] : []),
      membershipLine(a, face),
      membershipLine(b, face),
      `\\alpha\\cap(${face.name.tex})=${trace}`,
      ...fresh.map((p) => (p.vertex ? `${p.label.tex}\\in ${trace}` : meetingLine(trace, edgeIn(p, face)!, p.label))),
    ];
    note =
      tr('{{0}}, {{1}}: обе точки лежат в секущей плоскости и в плоскости грани {{2}}, поэтому прямая {{3}} — след α на этой грани.', [
        reasonText(a, face),
        reasonText(b, face),
        face.name.display,
        traceDisplay,
      ]) + (side ? sideText : tr(' Саму грань секущая плоскость не задевает: след на её плоскости нужен для соседних граней.'));
  } else if (parallel.kind === 'premise') {
    const premised = premiseStep(parallel, face, a, trace);
    landing = parallelogramLanding(w.ctx, face, a, premised.segment, landedOn);
    title = tr('{{0}} {{1}} параллелен {{2}}', [
      side ? tr('След на грани') : tr('След на плоскости грани'),
      face.name.display,
      premised.reference.display,
    ]);
    lines = [
      ...(w.first ? [`\\alpha=${w.ctx.alphaTex}`] : []),
      membershipLine(a, face),
      ...premised.lines,
      ...(landing?.lines ?? []),
      ...fresh.filter((p) => !p.vertex).map((p) => meetingLine(trace, edgeIn(p, face)!, p.label)),
    ];
    // The theorem sentence goes first; the side's own sentence yields to it when the two do not fit.
    const tail = (room: number) => (side ? shortSideText : meetingSentence(marked!, face, room));
    note = fitNote(
      premised.note + tail(NOTE_BUDGET - premised.note.length),
      premised.note,
      premised.fallback + tail(NOTE_BUDGET - premised.fallback.length),
      premised.fallback,
    );
    cues.push(...premised.cues);
  } else {
    // The line through the known point parallel to an edge through that point is the edge
    // itself; the trace is then drawn parallel to the plane's own edge instead.
    const reference = parallel.kind === 'faces' ? carrier!.shown : onLine(parallel.along, a.at) ? parallel.edge.name : parallel.along.name;
    title = tr('След на грани {{0}} параллелен {{1}}', [face.name.display, reference.display]);
    const segment = parallel.kind === 'faces' ? carrier!.shown : onLine(parallel.along, a.at) ? parallel.edge : parallel.along;
    landing = parallelogramLanding(w.ctx, face, a, segment, landedOn);
    lines = [
      ...(w.first ? [`\\alpha=${w.ctx.alphaTex}`] : []),
      membershipLine(a, face),
      // Each statement on its own line: joined by a comma they overflow the narrow column.
      ...(parallel.kind === 'line'
        ? [`${parallel.edge.name.tex}\\subset\\alpha`, `${parallel.edge.name.tex}\\parallel ${parallel.along.name.tex}`]
        : [
            `(${parallel.carrier.name.tex})\\parallel(${face.name.tex})`,
            `\\alpha\\cap(${parallel.carrier.name.tex})=${carrier!.shown.tex}`,
          ]),
      `\\alpha\\cap(${face.name.tex})=${trace}\\parallel ${reference.tex}`,
      ...(landing?.lines ?? []),
      ...fresh.filter((p) => !p.vertex).map((p) => meetingLine(trace, edgeIn(p, face)!, p.label)),
    ];
    note =
      (parallel.kind === 'line'
        ? tr(
            'Плоскость сечения проходит через прямую {{0}}, параллельную {{1}} ({{2}}), поэтому она пересекает плоскость грани {{3}} по прямой, параллельной {{4}}, — проводим её через {{5}}.',
            [
              parallel.edge.name.display,
              parallel.along.name.display,
              parallel.reason,
              face.name.display,
              reference.display,
              a.label.display,
            ],
          )
        : tr(
            'Грани {{0}} и {{1}} параллельны ({{2}}), а две параллельные плоскости третья пересекает по параллельным прямым: проводим след через {{3}} параллельно {{4}}.',
            [parallel.carrier.name.display, face.name.display, parallel.reason, a.label.display, reference.display],
          )) + shortSideText;
    if (parallel.kind === 'line') {
      cues.push(
        { kind: 'segment', from: parallel.edge.from, to: parallel.edge.to, color: 'b' },
        { kind: 'segment', from: parallel.along.from, to: parallel.along.to, color: 'b' },
      );
    } else {
      cues.push({ kind: 'segment', from: carrier!.shown.from, to: carrier!.shown.to, color: 'b', label: carrier!.shown.display });
    }
  }
  // The meeting with an edge's line, when it is off the edge, is on its extension.
  if (marked && !(parallel && parallel.kind === 'premise' && !side)) note += extensionSentence(marked, face, NOTE_BUDGET - note.length);
  // The notes of these steps are the longest of the method: the parallelogram is named where the sentence fits, and always in the formulas.
  if (landing) note = fitNote(`${note} ${landing.note}`, note);
  const spans = side && ((vEq(lo.at, side[0]) && vEq(hi.at, side[1])) || (vEq(lo.at, side[1]) && vEq(hi.at, side[0])));
  if (!spans) cues.push({ kind: 'segment', from: lo.at, to: hi.at, color: 'a', dashed: true });
  if (side) cues.push({ kind: 'segment', from: side[0], to: side[1], color: 'result', label: sideName });
  cues.push(...ready.map((p) => pointCue(p, 'a')), ...fresh.map((p) => pointCue(p, 'result')));
  const step: SolutionStep = {
    id: `traces-face-${plainName(face.name.display)}`,
    title,
    lines,
    note,
    cues,
    view: onFace(face),
    ...(fresh.length > 0 && !fresh[0].given && !w.ctx.known.some((point) => vEq(point.position, fresh[0].at))
      ? { defines: fresh[0].label.display }
      : {}),
  };
  w.steps.push(step);
  stamp(w, step);
  w.shape.push('trace');
  w.first = false;
  w.emitted.set(face.index, {
    at: a.at,
    direction,
    tex: trace,
    display: traceDisplay,
    extent,
    board: { step, merged: 0, shown: [...extent] },
    line,
    ends: [traceFrom, traceTo],
    shown: side
      ? { tex: `${endpoints[0].label.tex}${endpoints[1].label.tex}`, display: sideName, from: endpoints[0].at, to: endpoints[1].at }
      : { tex: trace, display: traceDisplay, from: lo.at, to: hi.at },
  });
  if (side) w.foundSides.push(side);
}
