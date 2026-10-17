import { tr } from '../i18n/messages';
import { displayName } from '../math/format';
import { radIsZero, radSign } from '../math/rad';
import { type V3, vDot, vEq, vSub } from '../math/vec3';
import { type PolygonLabel } from './helpers';
import { type CarrierRef } from './planarRatio';
import { faceView, lookAcross } from './stepViews';
import { type Cue, type GivenPlane, type StepView } from './types';
import { Face, FaceEdge, Introduced, PremiseDirection, TraceContext } from './traceTypes';
import { onLine, withinSegment } from './traceFaces';

/**
 * The sentences and the premise argument that several trace steps share: how a point is said to belong
 * to a face, a plane or the line of an edge, and the argument of a trace whose direction the
 * definition fixes (a parallel to a given line).
 */

/**
 * The argument of a trace whose direction the definition fixes (D1, D2): its lines after
 * the known point's membership, its sentence, the premise drawn beside it, and the line
 * the title calls it parallel to. When the figure's edge the premise is parallel to passes
 * through the point, the trace is that edge, and the title names the premise instead.
 */
export function premiseStep(
  direction: PremiseDirection,
  face: Face,
  a: Introduced,
  trace: string,
): { lines: string[]; note: string; fallback: string; cues: Cue[]; reference: PolygonLabel; segment: { from: V3; to: V3 } } {
  const { premise, along, parallelFace, reason } = direction;
  const line = premise.name;
  const reference = along && !onLine(along, a.at) ? along.name : line;
  const f = face.name;
  const beta = premise.plane;
  // Why the premise is parallel to α: the statement says so, or it lies in the plane β α is parallel to.
  const premiseLines = beta ? [`\\alpha\\parallel(${beta.tex})`] : [`${line.tex}\\parallel\\alpha`];
  const premiseWords = beta
    ? tr('Плоскости α и ({{0}}) параллельны по условию, прямая {{1}} лежит в ({{2}})', [beta.display, line.display, beta.display])
    : tr('Плоскость α параллельна {{0}} по условию', [line.display]);
  const through = tr('— проводим её через {{0}}.', [a.label.display]);
  const carried = tr('— проводим его через {{0}}.', [a.label.display]);
  let lines: string[];
  let note: string;
  // The theorem the trace rests on when the premise line is parallel to α and to the face's plane, not lying in it.
  let fallback: string | null = null;
  if (along) {
    lines = [
      ...premiseLines,
      ...(beta ? [`${line.tex}\\subset(${beta.tex})`] : []),
      `${line.tex}\\parallel ${along.name.tex}\\subset(${f.tex})\\ \\Rightarrow\\ ${line.tex}\\parallel(${f.tex})`,
    ];
    note = beta
      ? tr(
          'Прямая {{0}} лежит в плоскости ({{1}}), параллельной α, и {{0}} ∥ {{2}} ({{3}}), то есть параллельна и плоскости грани {{4}}. Прямая, параллельная двум пересекающимся плоскостям, параллельна линии их пересечения: след α на этой плоскости параллелен {{5}} {{6}}',
          [line.display, beta.display, along.name.display, reason, f.display, reference.display, carried],
        )
      : tr(
          '{{0}}, а {{1}} ∥ {{2}} ({{3}}), то есть {{1}} параллельна и плоскости грани {{4}}. Прямая, параллельная двум пересекающимся плоскостям, параллельна линии их пересечения: след α на этой плоскости параллелен {{5}} {{6}}',
          [premiseWords, line.display, along.name.display, reason, f.display, reference.display, carried],
        );
    fallback = tr('{{0}}, а {{1}} ∥ {{2}} ({{3}}), поэтому след α на плоскости грани {{4}} параллелен {{5}} {{6}}', [
      premiseWords,
      line.display,
      along.name.display,
      reason,
      f.display,
      reference.display,
      carried,
    ]);
  } else if (parallelFace) {
    lines = [
      ...premiseLines,
      `${line.tex}\\subset(${parallelFace.name.tex})\\parallel(${f.tex})\\ \\Rightarrow\\ ${line.tex}\\parallel(${f.tex})`,
    ];
    const lies = beta ? tr('{{0}} и', [premiseWords]) : tr('{{0}}, а {{1}} лежит', [premiseWords, line.display]);
    note = beta
      ? tr(
          'Прямая {{0}} лежит в плоскости ({{1}}), параллельной α, и в грани {{2}}, параллельной грани {{3}} ({{4}}), поэтому она параллельна обеим плоскостям. Прямая, параллельная двум пересекающимся плоскостям, параллельна линии их пересечения: след α на плоскости грани {{3}} параллелен {{0}} {{5}}',
          [line.display, beta.display, parallelFace.name.display, f.display, reason, carried],
        )
      : tr(
          '{{0}} в плоскости грани {{1}}, параллельной грани {{2}} ({{3}}), то есть {{4}} параллельна и плоскости грани {{2}}. Прямая, параллельная двум пересекающимся плоскостям, параллельна линии их пересечения: след α на этой плоскости параллелен {{4}} {{5}}',
          [lies, parallelFace.name.display, f.display, reason, line.display, carried],
        );
    fallback = tr(
      '{{0}} в плоскости грани {{1}}, параллельной грани {{2}} ({{3}}), поэтому след α на плоскости грани {{4}} параллелен {{5}} {{6}}',
      [lies, parallelFace.name.display, f.display, reason, f.display, line.display, carried],
    );
  } else if (beta) {
    lines = [...premiseLines, `(${f.tex})\\cap(${beta.tex})=${line.tex}`];
    note = tr(
      'Плоскости α и ({{0}}) параллельны по условию, а плоскость грани {{1}} пересекает ({{2}}) по прямой {{3}}, значит, α — по прямой, параллельной {{4}}, {{5}}',
      [beta.display, f.display, beta.display, line.display, line.display, through],
    );
  } else {
    lines = [...premiseLines, `${line.tex}\\subset(${f.tex})`];
    note = tr(
      'Плоскость α параллельна {{0}} по условию, а {{1}} лежит в плоскости грани {{2}}, поэтому α пересекает её по прямой, параллельной {{3}}, {{4}}',
      [line.display, line.display, f.display, line.display, through],
    );
  }
  lines.push(`\\alpha\\cap(${f.tex})=${trace}\\parallel ${reference.tex}`);
  const cues: Cue[] = [{ kind: 'segment', from: premise.from, to: premise.to, color: 'b', label: line.display }];
  if (along) cues.push({ kind: 'segment', from: along.from, to: along.to, color: 'b' });
  if (parallelFace) cues.push({ kind: 'polygon', points: parallelFace.vertices, color: 'aux' });
  return { lines, note, fallback: fallback ?? note, cues, reference, segment: along && !onLine(along, a.at) ? along : premise };
}

/**
 * Why a trace drawn parallel to `reference` lands where it does, when the figure's own
 * parallelograms say so.
 *
 * A section through two parallel and equal edges is a parallelogram (`standardSections`), so
 * its two diagonal sides are parallel: the reference is one of them, and the other one,
 * lying in the plane the trace is drawn in, has the trace's direction. If the trace ends at
 * a vertex it is that other diagonal, and the sentence is all the landing needs. A trace that
 * ends at a point `X` on the line of an edge says nothing more here: where `X` lies is the
 * similarity of the triangles of the trace (`traceSimilarity.ts`), argued once, where the point
 * is placed. Null when the figure offers no such section.
 */
export function parallelogramLanding(
  ctx: TraceContext,
  face: Face,
  a: Introduced,
  reference: { from: V3; to: V3 },
  end: Introduced | null,
): { lines: string[]; note: string } | null {
  const same = (p: V3, q: V3, r: V3, s: V3): boolean => (vEq(p, r) && vEq(q, s)) || (vEq(p, s) && vEq(q, r));
  const inFace = (at: V3): boolean => radIsZero(vDot(face.plane.normal, vSub(at, face.vertices[0])));
  for (const section of [...ctx.sections, ...ctx.alphaSections]) {
    if (section === face || !section.section?.parallelogram) continue;
    const diagonals = section.edges.filter((edge) => edge.diagonal);
    const given = diagonals.find((edge) => same(edge.from, edge.to, reference.from, reference.to));
    const other = diagonals.find((edge) => edge !== given);
    if (diagonals.length !== 2 || !given || !other || !inFace(other.from) || !inFace(other.to)) continue;
    const parallelism = `${section.section.fact}\\ \\Rightarrow\\ ${other.name.tex}\\parallel ${given.name.tex}`;
    const note = tr('{{0}} ∥ {{1}}: {{2}} — параллелограмм.', [other.name.display, given.name.display, section.name.display]);
    if (!end) continue;
    // The trace is the diagonal itself.
    if ((vEq(other.from, a.at) && vEq(other.to, end.at)) || (vEq(other.to, a.at) && vEq(other.from, end.at)))
      return { lines: [parallelism], note };
  }
  return null;
}

/**
 * What a plane given by parallelism lacks for a first trace, in the words of its own
 * definition: no two of its points in one face, and no premise line in the plane of a face
 * holding one of them, nor parallel by the figure to such a face's edge.
 */
export function missingStart(field: GivenPlane, onSurface: boolean): string {
  const names = field.through.map((point) => displayName(point.name));
  if (!onSurface) {
    return names.length === 1
      ? tr('точка {{0}} не лежит ни на одной грани', [names[0]])
      : tr('ни точка {{0}}, ни точка {{1}} не лежит ни на одной грани', [names[0], names[1]]);
  }
  return names.length === 1
    ? tr('на гранях с точкой {{0}} нет прямой из условия, по которой можно провести первый след', [names[0]])
    : tr(
        'точки {{0}} и {{1}} не лежат на одной грани, а на гранях с одной из них нет прямой из условия, по которой можно провести первый след',
        [names[0], names[1]],
      );
}

/**
 * Each step of the walk stands on one face plane — the trace is argued inside it — so the
 * step is read face on: the face in true shape, its trace a line of it (D-060).
 */
export function onFace(face: Face): StepView {
  if (face.section) {
    const name = face.name.display;
    // «диагональное сечение», not «сечение»: a drawing of the section α is named that way.
    return lookAcross(face.plane.normal, tr('на плоскость сечения {{0}}', [name]), face.vertices[0], {
      full: tr('диагональное сечение {{0}}', [name]),
      short: name,
    });
  }
  return faceView(face.plane.normal, face.name.display, face.vertices[0]);
}

/** The plane in a sentence, after «в плоскости»: «грани BCC₁B₁», «сечения BDD₁B₁». */
export function carrierWords(face: Face): string {
  return `${face.section ? tr('сечения') : tr('грани')} ${face.name.display}`;
}

/** The plane as the planar ratio engine takes it; a diagonal section of a prism is a parallelogram by definition. */
export function carrierRef(face: Face): CarrierRef {
  return {
    kind: face.section ? 'section' : 'face',
    points: face.refs,
    ...(face.section ? { diagonal: true as const } : {}),
    ...(face.section?.parallelogram ? { parallelogram: face.section.parallelogram } : {}),
  };
}

/**
 * The edge of `face` whose line carries the point, or null for a vertex and for a given
 * point lying on the face itself. A point found on the line of one edge may be offered to
 * a face through another edge of that face whose line also passes through it, so the
 * edge is looked up on the face being argued about rather than copied from the point.
 */
export function edgeIn(intro: Introduced, face: Face): FaceEdge | null {
  if (intro.vertex) return null;
  const where = intro.given?.memberships.get(face.index);
  if (where) return where.kind === 'edge' || where.kind === 'edge-line' ? where.edge : null;
  const own =
    face.edges.find((candidate) => intro.onEdge?.key === candidate.key) ?? face.edges.find((candidate) => onLine(candidate, intro.at));
  if (own) return own;
  // A point a diagonal section found on a diagonal of this face.
  const diagonal = intro.onEdge?.diagonal ? intro.onEdge : null;
  return diagonal && face.vertices.some((v) => vEq(v, diagonal.from)) && face.vertices.some((v) => vEq(v, diagonal.to)) ? diagonal : null;
}

/**
 * Where a point found on the line of an edge lies outside the edge itself, the text says so: the
 * formula `X ∈ AB` is about the line, and the point is on its extension, beyond one end.
 */
export function extensionSentence(intro: Introduced, face: Face, room: number): string {
  const edge = edgeIn(intro, face);
  if (!edge || withinSegment(edge, intro.at)) return '';
  const beyond = radSign(vDot(vSub(intro.at, edge.from), vSub(edge.to, edge.from))) < 0 ? edge.fromName : edge.toName;
  const full = edge.diagonal
    ? tr(' {{0}} лежит на продолжении диагонали {{1}} за точкой {{2}}.', [intro.label.display, edge.name.display, beyond.display])
    : tr(' {{0}} лежит на продолжении ребра {{1}} за точкой {{2}}.', [intro.label.display, edge.name.display, beyond.display]);
  // The notes of these steps are the longest of the method: where the full sentence does not fit, the short one says the same.
  return full.length <= room
    ? full
    : tr(' {{0}} — на продолжении {{1}} за {{2}}.', [intro.label.display, edge.name.display, beyond.display]);
}

/** A trace that gives no side of the section meets the line of an edge; off the edge, the meeting is on its extension. */
export function meetingSentence(intro: Introduced, face: Face, room: number): string {
  const edge = edgeIn(intro, face)!;
  if (withinSegment(edge, intro.at))
    return tr(' Стороны сечения этот след не даёт; он пересекает прямую {{0}} в точке {{1}}.', [edge.name.display, intro.label.display]);
  // One sentence for both facts: the note of this step is the longest of the trace method, so
  // where the sentence naming the kind of line does not fit, the shorter one is written.
  const beyond = radSign(vDot(vSub(intro.at, edge.from), vSub(edge.to, edge.from))) < 0 ? edge.fromName : edge.toName;
  const full = tr(' Стороны сечения этот след не даёт; он пересекает продолжение {{0}} {{1}} за точкой {{2}} в точке {{3}}.', [
    edge.diagonal ? tr('диагонали') : tr('ребра'),
    edge.name.display,
    beyond.display,
    intro.label.display,
  ]);
  return full.length <= room
    ? full
    : tr(' Стороны сечения этот след не даёт; он пересекает продолжение {{0}} за {{1}} в точке {{2}}.', [
        edge.name.display,
        beyond.display,
        intro.label.display,
      ]);
}

/** `M ∈ AB ⊂ (ABCD)`: why this point lies in the plane of this face, as a formula. */
export function membershipLine(intro: Introduced, face: Face): string {
  const edge = edgeIn(intro, face);
  if (!edge) return `${intro.label.tex}\\in(${face.name.tex})`;
  return `${edgeMembership(edge, intro.label, intro.at)}\\subset(${face.name.tex})`;
}

/**
 * Where a point of the line of an edge stands, as a formula. On the edge it is `X ∈ AB`. A point beyond an
 * end lies on the line and not on the segment, which `X ∈ AB` would claim, so the formula says the line:
 * `X ∈ line AB`. That the point lies on the line of the edge is what the face argument needs; which side of
 * the end it is on is the business of the sentence beside it.
 */
export function edgeMembership(edge: FaceEdge, label: PolygonLabel, at: V3): string {
  if (withinSegment(edge, at)) return `${label.tex}\\in ${edge.name.tex}`;
  return `${label.tex}\\in\\overleftrightarrow{${edge.name.tex}}`;
}

/** The meeting of a trace with the line of an edge, as a formula: the point that is both on the trace and on the edge. */
export function meetingLine(trace: string, edge: FaceEdge, label: PolygonLabel): string {
  return `${trace}\\cap ${edge.name.tex}=${label.tex}`;
}

/** The same fact in words, for the note. */
export function reasonText(intro: Introduced, face: Face): string {
  const name = intro.label.display;
  if (intro.vertex)
    return face.section
      ? tr('{{0}} — вершина сечения {{1}}', [name, face.name.display])
      : tr('{{0}} — вершина грани {{1}}', [name, face.name.display]);
  const edge = edgeIn(intro, face);
  if (!edge) return tr('{{0}} лежит на грани {{1}}', [name, face.name.display]);
  return withinSegment(edge, intro.at)
    ? tr('{{0}} лежит на {{1}} {{2}}', [name, edge.diagonal ? tr('диагонали') : tr('ребре'), edge.name.display])
    : tr('{{0}} лежит на прямой {{1}}', [name, edge.name.display]);
}
