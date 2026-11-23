import { add, scale, type Vec } from '../../../geometry/vec';
import type { State } from '../../engine/timeline';
import {
  rightAngle,
  type DiagramFace,
  type DiagramFrame,
  type DiagramHandle,
  type DiagramText,
  type DiagramView,
} from '../../stage/diagram';
import { viewCamera } from '../../stage/diagramGeometry';
import { cm, dashed, label, line, point, profile } from './drawing';
import { dragLower, dragUpper, HEIGHT, lower, LOWER, M, N, project, trackPair, upper, UPPER } from './model';
import { segmentPlan } from './segmentPlan';

const RAIL = 6.55;
const ALPHA: readonly Vec[] = [
  [-5.4, -4.4, 0],
  [5.4, -4.4, 0],
  [5.4, 4.4, 0],
  [-5.4, 4.4, 0],
];
const LOWER_LEVEL: readonly Vec[] = [
  [-4.5, -3, 0],
  [4.5, -3, 0],
  [4.5, 3, 0],
  [-4.5, 3, 0],
];
const UPPER_LEVEL = LOWER_LEVEL.map((p) => add(p, N));

/** Place the two labels outward from their own points even when the teacher reverses their screen order. */
function outwardOffset(eye: Vec, p: Vec, foot: Vec): readonly [number, number] {
  const camera = viewCamera({ x: 0, y: 0, width: 2, height: 2 }, { eye, radius: 1 });
  const [px, py] = camera.project(p),
    [fx, fy] = camera.project(foot);
  const dx = px - fx,
    dy = py - fy;
  const length = Math.hypot(dx, dy);
  return [(32 * dx - 12 * dy) / length, (32 * dy + 19 * dx) / length];
}

function response(state: State) {
  const pair = trackPair(state);
  const held = { s: pair.s, t: pair.t };
  if (pair.squareP && pair.squareQ) return { held, answer: 'PQ перпендикулярен обеим прямым. Его длина равна 3 см.' };
  if (state.lockP === 1)
    return { held, answer: 'Условие PQ ⟂ a сохраняется. Передвигайте Q вдоль b, пока PQ не станет перпендикулярен и b.' };
  if (pair.squareP) return { held, answer: 'При закреплённой точке Q выбран ближайший конец P. Точку Q ещё можно приблизить к прямой a.' };
  if (pair.squareQ) return { held, answer: 'При закреплённой точке P выбран ближайший конец Q. Точку P ещё можно приблизить к прямой b.' };
  return { held, answer: 'Попробуйте передвинуть один конец, удерживая другой на месте. Сравните длины.' };
}

function handles(state: State, step: string): DiagramHandle[] {
  const { p, q } = trackPair(state);
  const upperGrip: DiagramHandle = {
    at: q,
    tone: 'copper',
    move: (hand, initial) => ({
      t: dragUpper(initial.t + hand.deltaAlong(upper(0), upper(1)), initial.s, initial.lockP === 1),
    }),
    settle: response,
  };
  if (step === 'one-right') return [upperGrip];
  return [
    {
      at: p,
      tone: 'teal',
      move: (hand, initial) => ({ s: dragLower(initial.s + hand.deltaAlong(lower(0), lower(1)), initial.t) }),
      settle: response,
    },
    upperGrip,
  ];
}

export function tracks(state: State, step: string): DiagramFrame {
  const pair = trackPair(state);
  const { s, t, p, q, foot, squareP, squareQ, shadow } = pair;
  const partial = state.segments > 0;
  const plane = state.plane;
  const trace = state.trace;
  const witness = state.witness;
  const gap = state.common;
  const showPair = state.pairVisible;
  const eye: Vec = [5.2, -7.6, 3.2 + state.plan * 8];
  const outward = gap && (partial || witness) && shadow > 1e-9 ? outwardOffset(eye, p, foot) : null;
  const levels = 1 - Math.max(plane, state.parallel, trace);
  const inset = state.profile > 0.5 || state.segments > 0.5;
  const opacity = partial ? 0.3 : 1;
  const connector = squareP && squareQ ? 'gold' : 'red';
  const lines = [
    line(lower(-RAIL), lower(RAIL), 'teal', 4, opacity),
    line(upper(-RAIL), upper(RAIL), 'copper', 4, opacity),
    line(p, q, connector, 4, showPair),
  ];
  const points = [point(p, 'teal', 6, showPair), point(q, 'copper', 6, showPair)];
  const faces: DiagramFace[] = [];
  if (levels > 0) {
    faces.push(
      { points: LOWER_LEVEL, tone: 'teal', opacity: 0.115 * levels, outline: true },
      { points: UPPER_LEVEL, tone: 'copper', opacity: 0.1 * levels, outline: true },
    );
    for (const i of [2, 3]) lines.push(dashed(LOWER_LEVEL[i], UPPER_LEVEL[i], 0.42 * levels));
  }
  if (plane > 0) faces.push({ points: ALPHA, tone: 'teal', opacity: 0.13 * plane, outline: true });
  if (witness > 0 && shadow > 1e-9) faces.push({ points: [p, foot, q], tone: 'red', opacity: 0.1 * witness });
  const labels = [
    label(lower(-RAIL), 'a', 'teal', -12, -10),
    label(upper(RAIL), 'b', 'copper', 12, -12),
    label(p, gap && s === 0 ? 'P = M' : 'P', 'teal', outward?.[0] ?? (gap ? -30 : -12), outward?.[1] ?? (gap ? -36 : 23), showPair),
    label(q, gap && t === 0 ? 'Q = N' : 'Q', 'copper', -11, -23, showPair),
  ];
  if (plane > 0) labels.push(label(ALPHA[0], 'α', 'muted', -2, -12, plane));
  if (state.parallel > 0) {
    const r = lower(-1.5),
      onC = (k: number) => add(r, scale(UPPER, k));
    lines.push(
      line(onC(-4.25), onC(4.6), 'copper', 2.5, state.parallel),
      { ...line(onC(3.2), onC(4.15), 'copper', 4.3, state.parallel), arrow: true },
      { ...line(upper(3.2), upper(4.15), 'copper', 4.3, state.parallel), arrow: true },
    );
    points.push(point(r, 'gold', 4.3, state.parallel));
    labels.push(label(r, 'R', 'gold', -8, 19, state.parallel), label(onC(4.6), 'c', 'copper', 11, 8, state.parallel));
  }
  if (trace > 0) {
    lines.push(dashed(project(upper(-RAIL)), project(upper(RAIL)), trace, 'copper'));
    if (step === 'construct') {
      for (const k of [-3.5, 3.5]) lines.push(dashed(upper(k), project(upper(k)), trace * 0.62, 'copper'));
    }
    labels.push(label(project(upper(RAIL)), 'b′', 'copper', 14, 5, trace));
  }
  if (gap > 0) {
    lines.push(line(M, scale(N, gap), 'gold', partial ? 2.2 : 4.3, partial ? 0.48 : 1));
    if (!showPair || Math.abs(s) > 1e-9) {
      points.push(point(M, 'gold', 4.8, gap));
      labels.push(label(M, 'M', 'gold', -12, 16, gap));
    }
    if (gap === 1 && (!showPair || Math.abs(t) > 1e-9)) {
      points.push(point(N, 'gold', 4, gap));
      labels.push(label(N, 'N', 'gold', -10, -17, gap));
    }
    lines.push({ ...rightAngle(M, lower(-1), N, Math.min(0.47, (HEIGHT * gap) / 2), 'gold'), opacity: gap });
    if (gap === 1) lines.push(rightAngle(N, upper(-1), M, 0.47, 'gold'));
  }
  if (witness > 0 && shadow > 1e-9) {
    lines.push(dashed(q, foot, witness, 'copper'), line(p, foot, 'teal', 2.7, witness));
    if (step !== 'one-right') {
      lines.push({ ...rightAngle(foot, q, p, Math.min(shadow / 3, 0.38), 'ink'), opacity: witness * (step === 'fixed-q' ? 0.58 : 1) });
    }
    points.push(point(foot, 'copper', 3.5, witness));
    if (Math.abs(t) > 1e-9) labels.push(label(foot, 'Q′', 'copper', outward ? -outward[0] : 17, outward ? -outward[1] : 10, witness));
    else if (Math.abs(s) > 1e-9) {
      const atM = labels.findIndex((mark) => mark.text === 'M');
      if (atM >= 0) labels[atM] = label(M, 'M = Q′', 'gold', -10, 16, witness);
    }
  }
  if (state.testAngles > 0 && squareP && !(gap && s === 0)) {
    const ray = step === 'fixed-q' ? lower(-2.35) : add(p, LOWER);
    lines.push({ ...rightAngle(p, ray, q, 0.6, 'teal'), width: 3.5, opacity: state.testAngles });
    if (step === 'fixed-q') {
      lines.push({ ...dashed(ray, q, state.testAngles * 0.8, 'ink'), width: 2.8 });
      faces.push({ points: [p, q, ray], tone: 'teal', opacity: 0.085 * state.testAngles });
      points.push(point(ray, 'teal', 4.8, state.testAngles));
      labels.push(label(ray, 'T', 'teal', -11, 19, state.testAngles));
    }
  }
  if (step === 'one-right') lines.push(line(upper(t - 0.52), upper(t + 0.52), 'copper', 5.6, showPair));
  if (state.testAngles > 0 && squareQ && !(gap && t === 0)) {
    lines.push({ ...rightAngle(q, add(q, UPPER), p, 0.55, 'copper'), opacity: state.testAngles });
  }
  if (partial) {
    lines.push(line(lower(2), lower(5), 'teal', 6, state.segments), line(upper(-1), upper(4), 'copper', 6, state.segments));
    for (const position of [2, 5]) points.push(point(lower(position), 'teal', 5, state.segments));
    for (const position of [-1, 4]) points.push(point(upper(position), 'copper', 5, state.segments));
  }
  const main: DiagramView = {
    rect: partial ? [0, 0, 0.51, 1] : inset ? [0, 0, 0.69, 1] : undefined,
    eye,
    target: [0, 0, 1.45],
    radius: inset ? 5.8 : 4.55,
    faces,
    lines,
    points,
    labels,
    handles: partial || showPair < 1 ? [] : handles(state, step),
  };
  const measuring = showPair > 0.5 && step !== 'plane-through-a' && step !== 'construct';
  const rows: Record<string, DiagramText> = measuring ? { chosen: cm(pair.length) } : {};
  if (measuring && witness > 0.5) rows.shadow = cm(shadow);
  if (partial && state.segmentFoot > 0.5) rows.height = cm(HEIGHT);
  if (state.bound > 0.5 && (!partial || state.segmentDone > 0.5)) rows.bound = cm(partial ? 17 / 5 : HEIGHT);
  if (state.bound > 0.5 && !partial) rows.identity = 'PQ² = MN² + PQ′²';
  return {
    views: inset ? [main, partial ? segmentPlan(state) : profile(HEIGHT, shadow, ['Q', 'Q′', 'P'])] : [main],
    rows,
    instruction:
      step === 'one-right'
        ? 'Двигайте Q по прямой b. Точка P следует за основанием перпендикуляра.'
        : 'Двигайте P по бирюзовой прямой a и Q по медной прямой b.',
  };
}
