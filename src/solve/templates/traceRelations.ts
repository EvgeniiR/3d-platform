/** Pure trace relation templates consume selected teaching roles, never a construction state or geometric predicates. */
import { tr } from '../../i18n/messages';
import type { V3 } from '../../math/vec3';
import type { PolygonLabel } from '../helpers';
import type { Cue, StepView } from '../types';
import { faceView, lookAcross } from '../stepViews';

export interface TraceSegmentRole {
  readonly from: V3;
  readonly to: V3;
  readonly name: PolygonLabel;
}
export interface TraceCarrierRole {
  readonly name: PolygonLabel;
  readonly section: boolean;
  readonly auxiliary?: true;
}
export type TraceMembershipEvent = {
  readonly point: PolygonLabel;
  readonly carrier: TraceCarrierRole;
  readonly place:
    | { readonly kind: 'vertex' }
    | { readonly kind: 'face' }
    | { readonly kind: 'edge' | 'edge-line'; readonly edge: PolygonLabel; readonly diagonal: boolean };
};
export interface TraceEdgePlaceEvent {
  readonly point: PolygonLabel;
  readonly edge: PolygonLabel;
  readonly diagonal: boolean;
  readonly beyond: PolygonLabel | null;
}
export interface TriangleTraceExit {
  readonly outside: PolygonLabel;
  readonly inside: PolygonLabel;
  readonly entrySide: PolygonLabel;
  readonly exteriorSide: PolygonLabel;
  readonly exitSide: PolygonLabel;
  readonly point: PolygonLabel;
  readonly entersFromOutside: boolean;
}

/** The two named points have checked placements on distinct side lines of the triangle. */
export function renderTriangleTraceExit(event: TriangleTraceExit): string {
  const { outside, inside, entrySide, exteriorSide, exitSide, point } = event;
  const values = [outside.display, inside.display, entrySide.display, exteriorSide.display, exitSide.display, point.display];
  return event.entersFromOutside
    ? tr(
        'Луч из {{0}} через {{1}} входит в треугольник во внутренней точке стороны {{2}}. Он встречает прямую {{3}} только вне стороны, поэтому выходит через внутреннюю точку {{5}} ребра {{4}}.',
        values,
      )
    : tr(
        'Прямая {{0}}{{1}} пересекает треугольник во внутренней точке стороны {{2}}. Она встречает прямую {{3}} вне стороны, поэтому вторая граничная точка {{5}} лежит внутри стороны {{4}}.',
        values,
      );
}

export interface TracePremiseEvent {
  readonly kind: 'premise-trace';
  readonly premise: TraceSegmentRole & { readonly plane?: PolygonLabel };
  readonly face: { readonly name: PolygonLabel };
  readonly a: { readonly label: PolygonLabel };
  readonly trace: string;
  readonly reference: PolygonLabel;
  readonly segment: { readonly from: V3; readonly to: V3 };
  readonly support:
    | { readonly kind: 'along-edge'; readonly along: TraceSegmentRole; readonly reason: string | null }
    | {
        readonly kind: 'parallel-face';
        readonly face: { readonly name: PolygonLabel; readonly vertices: V3[] };
        readonly reason: string | null;
      }
    | { readonly kind: 'plane-intersection' }
    | { readonly kind: 'contained-line' };
}
export interface TraceLandingEvent {
  readonly fact: string;
  readonly section: PolygonLabel;
  readonly other: PolygonLabel;
  readonly given: PolygonLabel;
}
export function renderTracePremise(event: TracePremiseEvent): {
  lines: string[];
  note: string;
  fallback: string;
  cues: Cue[];
  reference: PolygonLabel;
  segment: { from: V3; to: V3 };
} {
  const { premise, face, a, trace, reference, segment, support } = event;
  const along = support.kind === 'along-edge' ? support.along : null;
  const parallelFace = support.kind === 'parallel-face' ? support.face : null;
  const reason = 'reason' in support ? support.reason : null;
  const line = premise.name;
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
  return { lines, note, fallback: fallback ?? note, cues, reference, segment };
}

export function renderTraceLanding(event: TraceLandingEvent): { lines: string[]; note: string } {
  return {
    lines: [`${event.fact}\\ \\Rightarrow\\ ${event.other.tex}\\parallel ${event.given.tex}`],
    note: tr('{{0}} ∥ {{1}}: {{2}} — параллелограмм.', [event.other.display, event.given.display, event.section.display]),
  };
}
export function renderCarrierWords(carrier: TraceCarrierRole): string {
  return `${carrier.auxiliary ? tr('вспомогательного сечения') : carrier.section ? tr('сечения') : tr('грани')} ${carrier.name.display}`;
}
export function renderEdgeMembership(event: TraceEdgePlaceEvent): string {
  return event.beyond ? `${event.point.tex}\\in\\overleftrightarrow{${event.edge.tex}}` : `${event.point.tex}\\in ${event.edge.tex}`;
}
export function renderMembership(event: TraceMembershipEvent): string {
  const place = event.place;
  return place.kind === 'edge' || place.kind === 'edge-line'
    ? `${renderEdgeMembership({ point: event.point, edge: place.edge, diagonal: place.diagonal, beyond: place.kind === 'edge-line' ? event.point : null })}\\subset(${event.carrier.name.tex})`
    : `${event.point.tex}\\in(${event.carrier.name.tex})`;
}
export function renderMembershipReason(event: TraceMembershipEvent): string {
  const name = event.point.display,
    face = event.carrier,
    place = event.place;
  if (place.kind === 'vertex')
    return face.section
      ? tr('{{0}} — вершина сечения {{1}}', [name, face.name.display])
      : tr('{{0}} — вершина грани {{1}}', [name, face.name.display]);
  if (place.kind === 'face') return tr('{{0}} лежит на грани {{1}}', [name, face.name.display]);
  return place.kind === 'edge'
    ? tr('{{0}} лежит на {{1}} {{2}}', [name, place.diagonal ? tr('диагонали') : tr('ребре'), place.edge.display])
    : tr('{{0}} лежит на прямой {{1}}', [name, place.edge.display]);
}
export function renderMeetingLine(trace: string, edge: PolygonLabel, point: PolygonLabel, exterior = false): string {
  const carrier = exterior ? `\\overleftrightarrow{${edge.tex}}` : edge.tex;
  return `${trace}\\cap ${carrier}=${point.tex}`;
}
export function renderExtension(event: TraceEdgePlaceEvent | null, room: number): string {
  if (!event?.beyond) return '';
  const full = event.diagonal
    ? tr(' {{0}} лежит на продолжении диагонали {{1}} за точкой {{2}}.', [event.point.display, event.edge.display, event.beyond.display])
    : tr(' {{0}} лежит на продолжении ребра {{1}} за точкой {{2}}.', [event.point.display, event.edge.display, event.beyond.display]);
  return full.length <= room
    ? full
    : tr(' {{0}} — на продолжении {{1}} за {{2}}.', [event.point.display, event.edge.display, event.beyond.display]);
}
export function renderMeeting(event: TraceEdgePlaceEvent, room: number): string {
  if (!event.beyond)
    return tr(' Стороны сечения этот след не даёт; он пересекает прямую {{0}} в точке {{1}}.', [event.edge.display, event.point.display]);
  const full = tr(' Стороны сечения этот след не даёт; он пересекает продолжение {{0}} {{1}} за точкой {{2}} в точке {{3}}.', [
    event.diagonal ? tr('диагонали') : tr('ребра'),
    event.edge.display,
    event.beyond.display,
    event.point.display,
  ]);
  return full.length <= room
    ? full
    : tr(' Стороны сечения этот след не даёт; он пересекает продолжение {{0}} за {{1}} в точке {{2}}.', [
        event.edge.display,
        event.beyond.display,
        event.point.display,
      ]);
}
export function renderMissingStart(names: readonly string[], onSurface: boolean): string {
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

export function renderTraceView(event: TraceCarrierRole & { readonly normal: V3; readonly anchor: V3 }): StepView {
  if (event.section)
    return lookAcross(event.normal, tr('на плоскость сечения {{0}}', [event.name.display]), event.anchor, {
      full: event.auxiliary
        ? tr('вспомогательная плоскость {{0}}', [event.name.display])
        : tr('диагональное сечение {{0}}', [event.name.display]),
      short: event.name.display,
    });
  return faceView(event.normal, event.name.display, event.anchor);
}
