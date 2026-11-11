/** Trace teaching events are emitted after geometric recognition; templates never inspect a walk or infer incidence. */
import { tr } from '../../i18n/messages';
import { type PolygonLabel } from '../helpers';
import { NOTE_BUDGET, fitNote, fitsNote, type Cue, type SolutionStep, type StepView } from '../types';
import {
  renderCarrierWords,
  renderEdgeMembership,
  renderExtension,
  renderMeeting,
  renderMeetingLine,
  renderMembership,
  renderMembershipReason,
  renderTraceLanding,
  renderTracePremise,
  type TraceCarrierRole,
  type TraceEdgePlaceEvent,
  type TraceLandingEvent,
  type TraceMembershipEvent,
  type TracePremiseEvent,
  type TraceSegmentRole,
} from './traceRelations';

interface TraceDrawing {
  readonly id: string;
  readonly contextCues: readonly Cue[];
  readonly contentCues: readonly Cue[];
  readonly view: StepView;
  readonly defines?: string;
}
function drawing(event: TraceDrawing, text: { title: string; lines: string[]; note: string }, extra: readonly Cue[] = []): SolutionStep {
  return {
    ...text,
    id: event.id,
    cues: [...event.contextCues, ...extra, ...event.contentCues],
    view: event.view,
    ...(event.defines ? { defines: event.defines } : {}),
  };
}
export interface TraceFoldEvent {
  readonly kind: 'fold-crossing';
  readonly trace: PolygonLabel;
  readonly edge: PolygonLabel;
  readonly point: PolygonLabel;
  readonly inside: boolean;
}
function renderTraceFold(event: TraceFoldEvent): { line: string; clause: string } {
  return {
    line: renderMeetingLine(event.trace.tex, event.edge, event.point),
    clause: event.inside
      ? tr(' След пересекает {{0}} в точке {{1}}.', [event.edge.display, event.point.display])
      : tr(' Продолжим {{0}} до пересечения со следом — точка {{1}}.', [event.edge.display, event.point.display]),
  };
}
/** Folding checks wording before the engine mutates its board, so a rejected fold has no partial text writes. */
export function foldTraceText(event: TraceFoldEvent, note: string): { line: string; note: string } | null {
  const fragment = renderTraceFold(event),
    combined = note + fragment.clause;
  return fitsNote(combined) ? { line: fragment.line, note: combined } : null;
}
export type TraceCrossingEvent = TraceDrawing & {
  readonly trace: PolygonLabel;
  readonly source: TraceCarrierRole;
  readonly edge: TraceEdgePlaceEvent;
  readonly point: PolygonLabel;
} & (
    | { readonly kind: 'through-vertex' }
    | { readonly kind: 'continue-edge'; readonly other: TraceCarrierRole; readonly inside: boolean; readonly nearer: PolygonLabel }
  );
export function renderTraceCrossing(event: TraceCrossingEvent): SolutionStep {
  const { trace, source, edge, point } = event;
  if (event.kind === 'through-vertex')
    return drawing(event, {
      title: tr('След {{0}} проходит через вершину {{1}}', [trace.display, point.display]),
      lines: [renderMeetingLine(trace.tex, edge.edge, point), `${point.tex}\\in\\alpha`],
      note: tr(
        'Прямая {{0}} — след секущей плоскости на плоскости {{1}}, все её точки лежат в α. Она проходит через вершину {{2}} на {{3}} {{4}}, поэтому {{5}} принадлежит секущей плоскости.',
        [
          trace.display,
          renderCarrierWords(source),
          point.display,
          edge.diagonal ? tr('диагонали') : tr('ребре'),
          edge.edge.display,
          point.display,
        ],
      ),
    });
  const line = edge.diagonal ? tr('диагональ') : tr('ребро');
  const meeting = event.inside
    ? tr('пересекаются в точке {{0}}', [point.display])
    : tr('пересекаются: продолжаем {{0}} {{1}} за {{2}} до точки {{3}}', [line, edge.edge.display, event.nearer.display, point.display]);
  return drawing(event, {
    title: event.inside
      ? tr('След {{0}} пересекает {{1}}', [trace.display, edge.edge.display])
      : tr('Продолжаем {{0}} {{1}}', [line, edge.edge.display]),
    lines: [renderMeetingLine(trace.tex, edge.edge, point), `${renderEdgeMembership(edge)}\\subset(${event.other.name.tex})`],
    note: tr(
      'Прямые {{0}} и {{1}} лежат в плоскости {{2}} и не параллельны, поэтому {{3}}. Прямая {{4}} лежит и в плоскости {{5}}, значит, {{6}} — точка секущей плоскости в плоскости {{7}}.',
      [
        trace.display,
        edge.edge.display,
        renderCarrierWords(source),
        meeting,
        edge.edge.display,
        renderCarrierWords(event.other),
        point.display,
        event.other.section ? tr('этого сечения') : tr('этой грани'),
      ],
    ),
  });
}
interface TraceSectionHit {
  readonly point: PolygonLabel;
  readonly edge: PolygonLabel;
  readonly inside: boolean;
}
type TraceSectionReason =
  | { readonly kind: 'join'; readonly second: TraceMembershipEvent }
  | {
      readonly kind: 'parallel';
      readonly premise: TraceSegmentRole & { readonly plane?: PolygonLabel };
      readonly along: TraceSegmentRole | null;
      readonly reference: PolygonLabel;
      readonly reason: string | null;
    };
export interface TraceSectionEvent extends TraceDrawing {
  readonly kind: 'diagonal-trace';
  readonly section: PolygonLabel;
  readonly alpha?: string;
  readonly first: TraceMembershipEvent;
  readonly trace: PolygonLabel;
  readonly hits: readonly TraceSectionHit[];
  readonly reason: TraceSectionReason;
  readonly evidence: { readonly reason: string; readonly fact: string; readonly auxiliary?: true; readonly incidence?: readonly string[] };
  readonly planeId: string;
}
export function renderTraceSection(event: TraceSectionEvent): { step: SolutionStep; plane?: SolutionStep } {
  const { section: name, first: a, trace, hits, reason } = event;
  const marks = hits.map((hit) => renderMeetingLine(trace.tex, hit.edge, hit.point));
  const where = hits.map((hit) => `${hit.inside ? '' : tr('прямой ')}${hit.edge.display}`),
    letters = hits.map((hit) => hit.point.display);
  const reach =
    hits.length === 0
      ? ''
      : hits.length === 1
        ? tr(' до {{0}} — точка {{1}}', [where[0], letters[0]])
        : tr(' до {{0}} — точки {{1}}', [where.join(tr(' и до ')), letters.join(tr(' и '))]);
  const lines = [...(event.alpha ? [`\\alpha=${event.alpha}`] : []), renderMembership(a)];
  let reference: PolygonLabel | null = null,
    body: string;
  if (reason.kind === 'join') {
    const b = reason.second;
    lines.push(renderMembership(b!));
    body = tr('{{0}}, {{1}}: обе точки лежат в секущей плоскости α и в плоскости ({{4}}), поэтому прямая {{2}} — след α на ней{{3}}.', [
      renderMembershipReason(a),
      renderMembershipReason(b!),
      trace.display,
      hits.length ? tr('; продолжаем её{{0}}', [reach]) : '',
      name.display,
    ]);
  } else {
    const { premise, along } = reason;
    const premiseName = premise.name,
      beta = premise.plane;
    reference = reason.reference;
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
      const plain = tr(
        '{{0}}, а {{1}} ∥ {{2}} ({{3}}), поэтому след α на плоскости ({{7}}) параллелен {{4}}; проводим его через {{5}}{{6}}.',
        [words, premiseName.display, along.name.display, reason.reason, reference.display, a.point.display, reach, name.display],
      );
      const theorem = tr(
        '{{0}}, а {{1}} ∥ {{2}} ({{3}}), то есть {{1}} параллельна и плоскости ({{7}}). Прямая, параллельная двум пересекающимся плоскостям, параллельна линии их пересечения: след α на этой плоскости параллелен {{4}}; проводим его через {{5}}{{6}}.',
        [words, premiseName.display, along.name.display, reason.reason, reference.display, a.point.display, reach, name.display],
      );
      body = fitNote(theorem, plain);
    } else if (beta) {
      lines.push(`\\alpha\\parallel(${beta.tex}),\\ (${name.tex})\\cap(${beta.tex})=${premiseName.tex}`);
      body = tr(
        'Плоскости α и ({{0}}) параллельны по условию, а плоскость ({{6}}) пересекает ({{1}}) по прямой {{2}}, значит, α — по прямой, параллельной {{3}}; проводим её через {{4}}{{5}}.',
        [beta.display, beta.display, premiseName.display, premiseName.display, a.point.display, reach, name.display],
      );
    } else {
      lines.push(`${premiseName.tex}\\subset(${name.tex}),\\ \\alpha\\parallel ${premiseName.tex}`);
      body = tr(
        'α ∥ {{0}}, а {{1}} лежит в плоскости ({{5}}), поэтому α пересекает её по прямой, параллельной {{2}}; проводим её через {{3}}{{4}}.',
        [premiseName.display, premiseName.display, premiseName.display, a.point.display, reach, name.display],
      );
    }
  }
  lines.push(`\\alpha\\cap(${name.tex})=${trace.tex}${reference ? `\\parallel ${reference.tex}` : ''}`);
  if (marks.length) lines.push(marks.join(',\\ '));
  const whole = `${event.evidence.reason} ${body}`;
  const step = drawing(event, {
    title: tr(event.evidence.auxiliary ? 'След на вспомогательной плоскости {{0}}{{1}}' : 'След на диагональном сечении {{0}}{{1}}', [
      name.display,
      reference ? tr(' параллелен {{0}}', [reference.display]) : '',
    ]),
    lines,
    note: event.evidence.auxiliary ? body : fitNote(whole, body),
  });
  return {
    step,
    ...(event.evidence.auxiliary || !fitsNote(whole)
      ? {
          plane: {
            id: event.planeId,
            title: tr(event.evidence.auxiliary ? 'Вспомогательная плоскость {{0}}' : 'Диагональное сечение {{0}}', [name.display]),
            lines: [event.evidence.fact, ...(event.evidence.incidence ?? [])],
            note: event.evidence.reason,
            cues: [...event.contextCues],
            view: event.view,
          },
        }
      : {}),
  };
}
export type TraceFaceReason =
  | { readonly kind: 'shared-edge'; readonly edge: PolygonLabel }
  | { readonly kind: 'join' }
  | { readonly kind: 'premise'; readonly event: TracePremiseEvent }
  | {
      readonly kind: 'parallel-line';
      readonly edge: TraceSegmentRole;
      readonly along: TraceSegmentRole;
      readonly reference: PolygonLabel;
      readonly reason: string;
    }
  | {
      readonly kind: 'parallel-faces';
      readonly carrier: PolygonLabel;
      readonly shown: {
        readonly from: TraceSegmentRole['from'];
        readonly to: TraceSegmentRole['to'];
        readonly tex: string;
        readonly display: string;
      };
      readonly reference: PolygonLabel;
      readonly reason: string;
    };
export interface TraceFaceEvent extends TraceDrawing {
  readonly kind: 'face-trace';
  readonly face: PolygonLabel;
  readonly alpha?: string;
  readonly first: TraceMembershipEvent;
  readonly second: TraceMembershipEvent | null;
  readonly trace: PolygonLabel;
  readonly side: string | null;
  readonly fresh: readonly TraceMembershipEvent[];
  readonly reason: TraceFaceReason;
  readonly landing: TraceLandingEvent | null;
  readonly marked: TraceEdgePlaceEvent | null;
}
export function renderTraceFace(event: TraceFaceEvent): SolutionStep {
  const { face, first: a, second: b, trace, reason, fresh } = event;
  if (!b && (reason.kind === 'join' || reason.kind === 'shared-edge'))
    throw new Error('A join trace requires its two established point memberships');
  const vertexEnds = fresh.filter((p) => p.place.kind === 'vertex').map((p) => p.point.display);
  const ends = [
    vertexEnds.length === 0
      ? ''
      : vertexEnds.length === 1
        ? tr('{{0}} — вершина грани {{1}}', [vertexEnds[0], face.display])
        : tr('{{0}} — вершины грани {{1}}', [vertexEnds.join(tr(' и ')), face.display]),
    ...fresh
      .filter((p) => p.place.kind !== 'vertex')
      .map((p) => {
        if (!('edge' in p.place)) throw new Error('Fresh trace corner requires an edge');
        return tr('{{0}} — пересечение следа с ребром {{1}}', [p.point.display, p.place.edge.display]);
      }),
  ]
    .filter(Boolean)
    .join(', ');
  const sideText = event.side
    ? tr(' Внутри грани след — сторона сечения {{0}}.{{1}}', [event.side, ends ? tr(' Её концы — вершины сечения: {{0}}.', [ends]) : ''])
    : '';
  const shortSideText = event.side ? tr(' Сторона сечения — {{0}}{{1}}.', [event.side, ends ? `; ${ends}` : '']) : '';
  const opening = event.alpha ? [`\\alpha=${event.alpha}`] : [];
  const meetings = fresh
    .filter((p) => p.place.kind !== 'vertex')
    .map((p) => {
      if (!('edge' in p.place)) throw new Error('Fresh trace corner requires an edge');
      return renderMeetingLine(trace.tex, p.place.edge, p.point);
    });
  const landing = event.landing ? renderTraceLanding(event.landing) : null;
  const cues: Cue[] = [];
  let title: string, lines: string[], note: string;
  if (reason.kind === 'shared-edge') {
    title = tr('След на грани {{0}}', [face.display]);
    lines = [
      ...opening,
      `${a.point.tex},${b!.point.tex}\\in ${reason.edge.tex}`,
      `${reason.edge.tex}\\subset\\alpha`,
      `\\alpha\\cap(${face.tex})=${reason.edge.tex}`,
    ];
    note =
      tr('{{0}} и {{1}} лежат на ребре {{2}} и в секущей плоскости, поэтому всё ребро {{2}} лежит в α и есть след α на грани {{3}}.', [
        a.point.display,
        b!.point.display,
        reason.edge.display,
        face.display,
      ]) + shortSideText;
  } else if (reason.kind === 'join') {
    title = event.side ? tr('След на грани {{0}}', [face.display]) : tr('След на плоскости грани {{0}}', [face.display]);
    lines = [
      ...opening,
      renderMembership(a),
      renderMembership(b!),
      `\\alpha\\cap(${face.tex})=${trace.tex}`,
      ...fresh.map((p) =>
        p.place.kind === 'vertex'
          ? `${p.point.tex}\\in ${trace.tex}`
          : (() => {
              if (!('edge' in p.place)) throw new Error('Fresh trace corner requires an edge');
              return renderMeetingLine(trace.tex, p.place.edge, p.point);
            })(),
      ),
    ];
    note =
      tr('{{0}}, {{1}}: обе точки лежат в секущей плоскости и в плоскости грани {{2}}, поэтому прямая {{3}} — след α на этой грани.', [
        renderMembershipReason(a),
        renderMembershipReason(b!),
        face.display,
        trace.display,
      ]) + (event.side ? sideText : tr(' Саму грань секущая плоскость не задевает: след на её плоскости нужен для соседних граней.'));
  } else if (reason.kind === 'premise') {
    const premised = renderTracePremise(reason.event);
    title = tr('{{0}} {{1}} параллелен {{2}}', [
      event.side ? tr('След на грани') : tr('След на плоскости грани'),
      face.display,
      premised.reference.display,
    ]);
    lines = [...opening, renderMembership(a), ...premised.lines, ...(landing?.lines ?? []), ...meetings];
    const tail = (room: number) => (event.side ? shortSideText : renderMeeting(event.marked!, room));
    note = fitNote(
      premised.note + tail(NOTE_BUDGET - premised.note.length),
      premised.note,
      premised.fallback + tail(NOTE_BUDGET - premised.fallback.length),
      premised.fallback,
    );
    cues.push(...premised.cues);
  } else {
    title = tr('След на грани {{0}} параллелен {{1}}', [face.display, reason.reference.display]);
    lines = [
      ...opening,
      renderMembership(a),
      ...(reason.kind === 'parallel-line'
        ? [`${reason.edge.name.tex}\\subset\\alpha`, `${reason.edge.name.tex}\\parallel ${reason.along.name.tex}`]
        : [`(${reason.carrier.tex})\\parallel(${face.tex})`, `\\alpha\\cap(${reason.carrier.tex})=${reason.shown.tex}`]),
      `\\alpha\\cap(${face.tex})=${trace.tex}\\parallel ${reason.reference.tex}`,
      ...(landing?.lines ?? []),
      ...meetings,
    ];
    note =
      (reason.kind === 'parallel-line'
        ? tr(
            'Плоскость сечения проходит через прямую {{0}}, параллельную {{1}} ({{2}}), поэтому она пересекает плоскость грани {{3}} по прямой, параллельной {{4}}, — проводим её через {{5}}.',
            [reason.edge.name.display, reason.along.name.display, reason.reason, face.display, reason.reference.display, a.point.display],
          )
        : tr(
            'Грани {{0}} и {{1}} параллельны ({{2}}), а две параллельные плоскости третья пересекает по параллельным прямым: проводим след через {{3}} параллельно {{4}}.',
            [reason.carrier.display, face.display, reason.reason, a.point.display, reason.reference.display],
          )) + shortSideText;
    if (reason.kind === 'parallel-line')
      cues.push(
        { kind: 'segment', from: reason.edge.from, to: reason.edge.to, color: 'b' },
        { kind: 'segment', from: reason.along.from, to: reason.along.to, color: 'b' },
      );
    else cues.push({ kind: 'segment', from: reason.shown.from, to: reason.shown.to, color: 'b', label: reason.shown.display });
  }
  if (event.marked && !(reason.kind === 'premise' && !event.side)) note += renderExtension(event.marked, NOTE_BUDGET - note.length);
  if (landing) note = fitNote(`${note} ${landing.note}`, note);
  return drawing(event, { title, lines, note }, cues);
}
