import { tr } from '../i18n/messages';
import { displayName, escapeName, plainName, radToTex } from '../math/format';
import { RAD_ONE, radDiv, radMul, radSign, radSub } from '../math/rad';
import { vAdd, vEq, vScale, vSub } from '../math/vec3';
import { divisionParameterReading } from './constructedPoints';
import { nameLabel } from './helpers';
import { renderTriangleTraceExit } from './templates/traceRelations';
import { physicalRows, STEP_ROW_LIMIT } from './claim/stepRows';
import type { ConstructionRoute } from './sectionVertexRatios';
import { NAME_ORDER } from './traceTypes';
import { fitsNote, type Pt, type SolutionStep, type SolveInput } from './types';

const same = (a: Pt, b: Pt) => vEq(a.position, b.position);
const names = (...points: Pt[]) => points.map(({ name }) => displayName(name)).join('');
const tex = (...points: Pt[]) => points.map(({ name }) => escapeName(name)).join('');
const ratio = (a: Pt, p: Pt, b: Pt) => `\\dfrac{${tex(a, p)}}{${tex(a, b)}}`;

/** Read a side fraction only from a point's retained definition. */
export function authoredShare(input: SolveInput, p: Pt, a: Pt, b: Pt) {
  const def = input.scene?.points.find(({ id }) => id === p.id)?.def;
  if (!def || (def.kind !== 'ratio' && def.kind !== 'midpoint' && (def.kind !== 'on-line' || def.axis !== undefined))) return;
  if (!(def.a === a.id && def.b === b.id) && !(def.a === b.id && def.b === a.id)) return;
  const t = divisionParameterReading(def, def.b === a.id)?.t;
  if (!t || radSign(t) <= 0 || radSign(radSub(RAD_ONE, t)) <= 0) return;
  if (vEq(p.position, vAdd(a.position, vScale(vSub(b.position, a.position), t)))) return t;
}

/** Name the supporting line when a native trace is used in an intersection. */
function explicitTraceLines(step: SolutionStep, through: readonly [Pt, Pt], edge?: readonly [Pt, Pt]): string[] {
  const [a, b] = through;
  const names = [tex(a, b), tex(b, a)];
  return step.lines.map((row) => {
    for (const name of names) {
      const line = `\\overleftrightarrow{${name}}`;
      if (row.startsWith(`${name}\\cap `)) {
        const remainder = row.slice(name.length);
        if (edge) {
          const [u, v] = edge;
          const segment = [tex(u, v), tex(v, u)].find((value) => remainder.startsWith(`\\cap ${value}=`));
          if (segment) return `${line}\\cap [${segment}]${remainder.slice('\\cap '.length + segment.length)}`;
        }
        return line + remainder;
      }
      if (row.startsWith('\\alpha\\cap(') && row.endsWith(`=${name}`)) {
        return row.slice(0, -name.length) + line;
      }
    }
    return row;
  });
}

/** Prove which continuation of a triangular face is reached, and where the next trace leaves its face. */
export function withTriangleTraceLandings(input: SolveInput, route: ConstructionRoute, steps: SolutionStep[]) {
  const changes = new Map<string, SolutionStep>();
  const retain = (step: SolutionStep) => {
    if (!fitsNote(step.note!) || physicalRows(step.lines) > STEP_ROW_LIMIT) return false;
    changes.set(step.id, step);
    return true;
  };
  for (const built of route.built) {
    const h = built.how;
    if (built.kind !== 'aux' || h.kind !== 'join' || h.carrier.kind !== 'face' || h.carrier.points.length !== 3) continue;
    const start = steps.find(({ id }) => id === built.stepId);
    const X = route.known.find(({ point }) => vEq(point.position, built.at))?.point;
    const A = h.carrier.points.find((p) => h.on.every((end) => !same(end, p)));
    if (!start || !A || !X || changes.has(start.id)) continue;

    const place = h.on
      .flatMap((end) => {
        for (const point of h.through) {
          const t = authoredShare(input, point, A, end);
          if (t) return [{ end, point, t }];
        }
        return [];
      })
      .sort((a, b) => radSign(radSub(b.t, a.t)));
    if (place.length !== 2) continue;
    const [{ end: S, point: K, t: p }, { end: C, point: M, t: q }] = place;
    if (radSign(radSub(p, q)) <= 0) continue;
    const r = radDiv(radMul(radSub(RAD_ONE, p), q), radMul(p, radSub(RAD_ONE, q)));
    const extension = r && radDiv(r, radSub(RAD_ONE, r));
    if (!r || !extension || !vEq(X.position, vAdd(S.position, vScale(vSub(S.position, C.position), extension)))) continue;

    if (
      !retain({
        ...start,
        lines: [
          ...explicitTraceLines(start, h.through),
          `${ratio(A, K, S)}=${radToTex(p)} > ${ratio(A, M, C)}=${radToTex(q)}`,
          `${ratio(X, S, C)}=${ratio(K, S, A)}\\cdot${ratio(M, A, C)}=${radToTex(r)}<1`,
        ],
        note: tr(
          'При параллельности {{0}} и {{1}} доли на сторонах из {{2}} были бы равны. Прямые пересекаются вне ребра {{1}}, так как {{0}} пересекает две другие стороны. По теореме Менелая {{3}} < {{4}}, поэтому {{5}} лежит на продолжении {{1}} за {{6}}.',
          [names(K, M), names(C, S), names(A), names(S, X), names(C, X), names(X), names(S)],
        ),
      })
    )
      continue;

    for (const next of route.built) {
      const trace = next.how;
      if (next.kind !== 'corner' || trace.kind !== 'join' || trace.carrier.kind !== 'face' || trace.carrier.points.length !== 3) continue;
      const L = trace.through.find((point) => !same(point, X));
      const B = trace.carrier.points.find((point) => !same(point, C) && !same(point, S));
      const on = trace.on.find((point) => same(point, C) || same(point, S));
      const other = on && (same(on, C) ? S : C);
      const finish = steps.find(({ id }) => id === next.stepId);
      const P = route.known.find(({ point }) => vEq(point.position, next.at))?.point;
      if (
        !B ||
        !L ||
        !P ||
        !on ||
        !other ||
        !finish ||
        changes.has(finish.id) ||
        !trace.through.some((point) => same(point, X)) ||
        !trace.carrier.points.some((point) => same(point, C)) ||
        !trace.carrier.points.some((point) => same(point, S)) ||
        !trace.on.some((point) => same(point, B)) ||
        !authoredShare(input, L, other, B)
      )
        continue;
      retain({
        ...finish,
        lines: [
          ...explicitTraceLines(finish, trace.through, trace.on).filter(
            (row) => !row.startsWith(`${tex(P)}\\in[`) && !row.endsWith(`=${tex(P)}`),
          ),
          `\\overleftrightarrow{${tex(...trace.through)}}\\cap [${tex(...[...trace.on].sort((a, b) => NAME_ORDER.compare(plainName(a.name), plainName(b.name))))}]=${tex(P)}`,
        ],
        note: renderTriangleTraceExit({
          outside: nameLabel(X.name),
          inside: nameLabel(L.name),
          entrySide: { tex: tex(other, B), display: names(other, B) },
          exteriorSide: { tex: tex(C, S), display: names(C, S) },
          exitSide: { tex: tex(B, on), display: names(B, on) },
          point: nameLabel(P.name),
          entersFromOutside: same(S, other),
        }),
      });
    }
  }
  const proved = steps.map((step) => changes.get(step.id) ?? step);
  if (changes.size < 2) return { steps: proved, mergedContour: false };
  const face = proved.at(-2);
  const closing = proved.at(-1);
  if (!face?.id.startsWith('traces-face-') || !face.note || face.defines || closing?.id !== 'traces-close') {
    return { steps: proved, mergedContour: false };
  }
  const note = face.note + ' ' + tr('Последняя сторона замыкает контур, который у выпуклого многогранника даёт всё сечение.');
  const lines = [...face.lines, ...closing.lines];
  // The final caller appends the ordered corner list to this step.
  if (!fitsNote(note) || physicalRows(lines) >= STEP_ROW_LIMIT) return { steps: proved, mergedContour: false };
  const faceCues = face.cues.filter(
    (cue) => (cue.kind === 'polygon' && cue.color === 'aux') || (cue.kind === 'segment' && cue.color === 'result' && cue.label),
  );
  return { steps: [...proved.slice(0, -2), { ...closing, lines, note, cues: [...closing.cues, ...faceCues] }], mergedContour: true };
}
