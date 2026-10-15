import { tr } from '../i18n/messages';
/**
 * The ratio of two parallel segments by parallel projection, in the geometric method (§8, example 5).
 *
 * PQ ∥ CM, with P on a line AK and Q on a line BL, both points built by a construction. Neither
 * length is given and the segments share no end, so neither the length route nor the meeting of
 * lines (`meetingRatioSchool.ts`) reaches them. The textbook projects along Q's line BL onto the
 * face that holds CM:
 * - Q goes to the end B of its line that lies in the face;
 * - a vertex D off the face goes to D′ on a line of the face, placed by Thales in a face through D
 *   and BL (L the midpoint of CD gives CB = BD′);
 * - a point K the statement puts on an edge goes to the point of the edge's image with the same
 *   share (parallel projection keeps the ratio of segments of one line);
 * - P goes to P′ on the image AK′ of its line, and since PQ is parallel to the face, PQBP′ is a
 *   parallelogram: P′B ∥ CM and P′B = PQ.
 * The ratio P′B : CM is then planar (`planarRatio.ts`, which owns the lemmas): the continuation of
 * CM to AK′, a midline, “pyramid” and the equation 3x = y + x/2.
 *
 * Only that configuration is claimed — Q built by the parallel to the other segment through P,
 * P on a line through two points. Anything else returns null and the caller keeps its refusal.
 * Coordinates only choose and certify (D-069, D-091): every image is compared with the exact
 * projection before it is printed, and the ratio with the exact one.
 */

import { displayName, plainName, radToTex } from '../math/format';
import { parseExact } from '../math/parse';
import { type Rad, radAbs, radAdd, radAsRat, radDiv, radEq, radIsZero, radSign, radSub, radToNumber } from '../math/rad';
import { type V3, insideConvex, vAdd, vCross, vDot, vEq, vIsZero, vLenSq, vParallel, vScale, vSub } from '../math/vec3';
import type { PointDef } from '../model/types';
import { readFigure } from './figureParallels';
import { freshPointName, ratioAnswerTex } from './helpers';
import { planesOf } from './meetingRatioSchool';
import { otherMethodsTail } from './methodSupport';
import { carrierName, carrierView, planarRatio, type CarrierRef, type KnownPoint } from './planarRatio';
import { chooseRoute, routeCost, routeLabels, type RouteOption, type StepKind } from './routes';
import { type SchoolProof } from './schoolProof';
import { combineSteps, segmentCue, texPoint, texSegment } from './schoolText';
import { SchoolProofError } from './schoolProofError';

import { getTaskSpec, type Cue, type Pt, type Solution, type SolutionStep, type SolveInput, fitNote } from './types';

/** The textbook primes its images (D′, K′); the platform names them with free capitals, as the projection of `segmentPlaneSchool.ts` does. */
const IMAGE_LETTERS = ['E', 'F', 'G', 'H', 'R', 'T', 'U', 'V', 'W'];

const name = (p: Pt): string => displayName(p.name);
const label = (points: readonly Pt[]): string => points.map(name).join('');

function planeNormal(carrier: CarrierRef): V3 {
  const [p, q, r] = carrier.points.map((point) => point.position);
  return vCross(vSub(q, p), vSub(r, p));
}
const inPlaneOf = (carrier: CarrierRef, at: V3): boolean => radIsZero(vDot(vSub(at, carrier.points[0].position), planeNormal(carrier)));

/** Inside the face or on its border: a point outside is read off the drawing beyond the figure. */
const insideFace = (face: CarrierRef, at: V3): boolean =>
  insideConvex(
    face.points.map((p) => p.position),
    planeNormal(face),
    at,
  );

/** A point the statement puts on the segment `on` with `X = on₀ + share · (on₁ − on₀)`. */
function shareOf(def: PointDef | undefined): { on: [string, string]; share: Rad } | null {
  if (!def) return null;
  if (def.kind === 'midpoint') return { on: [def.a, def.b], share: parseExact('1/2') };
  if (def.kind === 'ratio') {
    const share = radDiv(parseExact(def.m), radAdd(parseExact(def.m), parseExact(def.n)));
    return share ? { on: [def.a, def.b], share } : null;
  }
  if (def.kind === 'on-line') return { on: [def.a, def.b], share: parseExact(def.t) };
  return null;
}

/** `m : n` for a share m / (m + n) on the segment, read from its first end. */
function partsTex(share: Rad): string {
  const ratio = radDiv(share, radSub(parseExact('1'), share));
  const rational = ratio && radAsRat(ratio);
  return rational ? `${rational.n}:${rational.d}` : `${radToTex(share)}:${radToTex(radSub(parseExact('1'), share))}`;
}
/** `r : 1` substituted into `QP′ : (QP′ + P′V)`: «\\dfrac{2}{2+3}» for r = 2/3. */
function partsSum(r: Rad): string {
  const rational = radAsRat(r);
  return rational ? `\\dfrac{${rational.n}}{${rational.n}+${rational.d}}` : `\\dfrac{${radToTex(r)}}{${radToTex(r)}+1}`;
}
const partsPlain = (share: Rad): string => partsTex(share).replace(':', ' : ');

/** A point on the face π: its known provenance there, the steps that placed it, and their shape. */
interface Image {
  point: Pt;
  known: KnownPoint | null;
  steps: SolutionStep[];
  shape: StepKind[];
}

/**
 * The school solution of `first : second` by projection, a `SchoolProofError` naming what the
 * argument lacked, or null when the segments are not the configuration of §8 пр. 5.
 */
export function projectionRatio(proof: SchoolProof, input: SolveInput, first: [Pt, Pt], second: [Pt, Pt]): Solution | null {
  const options = projectionRoutes(proof, input, first, second);
  return options && chooseRoute(options);
}

/**
 * The projection routes, one per face that holds the second segment and answers — two only when
 * that segment is an edge — or null as `projectionRatio`.
 */
export function projectionRoutes(proof: SchoolProof, input: SolveInput, first: [Pt, Pt], second: [Pt, Pt]): RouteOption[] | null {
  const scene = input.scene;
  if (!scene) return null;
  const at = (id: string): Pt => input.allPoints?.find((p) => p.id === id) ?? proof.point(id);
  const defOf = (p: Pt): PointDef | undefined => scene.points.find((point) => point.id === p.id)?.def;
  const sameSegment = (ids: readonly string[], segment: readonly Pt[]): boolean =>
    ids.length === 2 && segment.every((p) => ids.includes(p.id));
  // Q is built by the parallel to the second segment through P — the statement's «PQ ∥ CM» — on the line cd.
  let found: { p: Pt; q: Pt; line: [Pt, Pt]; pLine: [Pt, Pt] } | null = null;
  for (const [p, q] of [first, [first[1], first[0]]] as [Pt, Pt][]) {
    const def = defOf(q);
    if (def?.kind !== 'cross-lines' || def.a !== p.id || !def.along || !sameSegment(def.along, second)) continue;
    const own = defOf(p);
    if ((own?.kind !== 'cross-plane' && own?.kind !== 'cross-lines') || own.b === undefined) continue;
    found = { p, q, line: [at(def.c), at(def.d)], pLine: [at(own.a), at(own.b)] };
  }
  if (!found) return null;
  const { p, q, line, pLine } = found;
  const refuse = (reason: string): never => {
    throw new SchoolProofError(`${reason} ${otherMethodsTail('segment-ratio', 'synthetic')}`);
  };
  const direction = vSub(line[1].position, line[0].position);
  const secondDirection = vSub(second[1].position, second[0].position);
  const exact = radDiv(vDot(vSub(q.position, p.position), secondDirection), vDot(secondDirection, secondDirection));
  if (!exact || vIsZero(direction)) return refuse(tr('Отношение параллельных отрезков не удаётся записать точно.'));
  const truth = radAbs(exact);

  const faces = planesOf(proof, input, proof.vertices, null)
    .filter((plane) => plane.carrier.kind === 'face')
    .map((plane) => plane.carrier);
  const failures: string[] = [];
  const options: RouteOption[] = [];
  for (const face of faces) {
    if (!second.every((end) => inPlaneOf(face, end.position)) || radIsZero(vDot(planeNormal(face), direction))) continue;
    const attempt = projectOnto({ proof, input, face, faces, asked: first, first: [p, q], second, line, pLine, truth, at, defOf });
    if (typeof attempt === 'string') failures.push(attempt);
    else options.push(attempt);
  }
  if (options.length > 0) return options;
  return refuse(
    failures[0] ?? tr('Отрезок {{0}} не лежит в грани, на которую можно спроектировать вдоль {{1}}.', [label(second), label(line)]),
  );
}

interface Task {
  proof: SchoolProof;
  input: SolveInput;
  face: CarrierRef;
  faces: CarrierRef[];
  /** The first segment as the question writes it, and as `[P, Q]`: Q built on `line` by the parallel to `second` through P, P on `pLine`. */
  asked: [Pt, Pt];
  first: [Pt, Pt];
  second: [Pt, Pt];
  line: [Pt, Pt];
  pLine: [Pt, Pt];
  truth: Rad;
  at: (id: string) => Pt;
  defOf: (p: Pt) => PointDef | undefined;
}

/** The route onto one face, or the reason it fails. */
function projectOnto(task: Task): RouteOption | string {
  const {
    proof,
    input,
    face,
    first: [p, q],
    second,
    line,
    pLine,
    truth,
  } = task;
  const faceName = carrierName(face);
  const faceTex = `(${face.points.map(texPoint).join('')})`;
  const lineName = label(line);
  const direction = vSub(line[1].position, line[0].position);
  const normal = planeNormal(face);
  // The exact image of any point: the reference every printed image is compared with (D-069).
  const projected = (x: V3): V3 =>
    vAdd(x, vScale(direction, radDiv(vDot(normal, vSub(face.points[0].position, x)), vDot(normal, direction))!));
  const qImage = line.find((end) => inPlaneOf(face, end.position));
  if (!qImage)
    return tr('Прямая {{0}} пересекает грань {{1}} не в известной точке, и проекция точки {{2}} на чертеже не задана.', [
      lineName,
      faceName,
      name(q),
    ]);
  const faceCue: Cue = { kind: 'polygon', points: face.points.map((point) => point.position), color: 'aux' };
  const taken: Pt[] = [...proof.points, ...(input.allPoints ?? [])];
  const images = new Map<string, Image>();

  const imageOf = (x: Pt): Image | string => {
    const memo = images.get(x.id);
    if (memo) return memo;
    const made = placeImage(x);
    if (typeof made !== 'string') {
      images.set(x.id, made);
      if (!taken.some((point) => point.id === made.point.id)) taken.push(made.point);
    }
    return made;
  };

  const placeImage = (x: Pt): Image | string => {
    const given = shareOf(task.defOf(x));
    if (inPlaneOf(face, x.position)) {
      const known: KnownPoint | null = given
        ? { point: x, how: { kind: 'given', on: [task.at(given.on[0]), task.at(given.on[1])], share: given.share } }
        : null;
      return { point: x, known, steps: [], shape: [] };
    }
    const target = projected(x.position);
    const named = (): Pt => ({ id: `projection-ratio-${x.id}`, name: freshPointName(taken, IMAGE_LETTERS), position: target });
    if (given) {
      // A point on a segment goes to the point of the segment's image with the same share.
      const [u, w] = given.on.map(task.at);
      const [iu, iw] = [imageOf(u), imageOf(w)];
      if (typeof iu === 'string') return iu;
      if (typeof iw === 'string') return iw;
      const position = vAdd(iu.point.position, vScale(vSub(iw.point.position, iu.point.position), given.share));
      if (!vEq(position, target)) return tr('Проекция точки не совпала с точной геометрией.');
      const point = named();
      const parts = partsTex(given.share);
      const middle = radEq(given.share, parseExact('1/2'));
      return {
        point,
        known: { point, how: { kind: 'given', on: [iu.point, iw.point], share: given.share } },
        steps: [
          ...iu.steps,
          ...iw.steps,
          {
            id: `projection-ratio-image-${plainName(x.name)}`,
            title: tr('Проекция точки {{0}} — точка {{1}}', [name(x), name(point)]),
            lines: [
              `${texPoint(x)}${texPoint(point)}\\parallel ${texSegment(line[0], line[1])},\\ ${texPoint(point)}\\in ${texSegment(iu.point, iw.point)}`,
              `${texSegment(iu.point, point)}:${texSegment(point, iw.point)}=${texSegment(u, x)}:${texSegment(x, w)}=${parts}`,
            ],
            note: fitNote(
              tr('Параллельное проектирование сохраняет отношение отрезков одной прямой: {{0}}.', [
                middle
                  ? tr('{{0}} — середина {{1}}, поэтому её проекция {{2}} — середина {{3}}', [
                      name(x),
                      label([u, w]),
                      name(point),
                      label([iu.point, iw.point]),
                    ])
                  : tr('{{0}} : {{1}} = {{2}}, поэтому и {{3}} : {{4}} = {{5}}', [
                      label([u, x]),
                      label([x, w]),
                      partsPlain(given.share),
                      label([iu.point, point]),
                      label([point, iw.point]),
                      partsPlain(given.share),
                    ]),
              ]),
            ),
            cues: [
              faceCue,
              segmentCue(x, point, 'a'),
              segmentCue(iu.point, iw.point, 'b'),
              { kind: 'point', at: target, label: name(point), color: 'result' },
            ],
            // A spatial step: the projecting line leaves the face, so the step is seen in the figure, not face-on.
            defines: name(point),
          },
        ],
        shape: insideFace(face, target) ? ['trace'] : ['trace', 'outside-point'],
      };
    }
    if (!proof.vertices.some((vertex) => vertex.id === x.id))
      return tr('Точка {{0}} не вершина и не точка ребра, и её проекция на грань {{1}} не построена.', [name(x), faceName]);
    // A vertex off the face: Thales in a face σ through it and the direction's line, at the vertex Y of σ on π.
    const [o, l] = inPlaneOf(face, line[0].position) ? line : [line[1], line[0]];
    const onLine = shareOf(task.defOf(l));
    for (const sigma of task.faces) {
      if (![x, ...line].every((point) => inPlaneOf(sigma, point.position)) || !onLine) continue;
      const ends = onLine.on.map(task.at);
      const y = ends.find((end) => end.id !== x.id);
      if (!y || !ends.some((end) => end.id === x.id) || !inPlaneOf(face, y.position) || y.id === o.id) continue;
      // L = Y + s·(X − Y): the share from Y.
      const s = ends[0].id === y.id ? onLine.share : radSub(parseExact('1'), onLine.share);
      const back = radDiv(parseExact('1'), s);
      if (!back || radSign(s) <= 0) continue;
      const position = vAdd(y.position, vScale(vSub(o.position, y.position), back));
      if (!vEq(position, target)) return tr('Проекция вершины не совпала с точной геометрией.');
      const point = named();
      const middle = radEq(s, parseExact('1/2'));
      const sTex = radToTex(s);
      return {
        point,
        known: { point, how: { kind: 'given', on: [y, o], share: back } },
        steps: [
          {
            id: `projection-ratio-image-${plainName(x.name)}`,
            title: tr('Проекция точки {{0}} — точка {{1}}', [name(x), name(point)]),
            lines: [
              `${texPoint(x)}${texPoint(point)}\\parallel ${texSegment(o, l)},\\ ${texPoint(point)}\\in ${texSegment(y, o)}`,
              `\\dfrac{${texSegment(y, o)}}{${texSegment(y, point)}}=\\dfrac{${texSegment(y, l)}}{${texSegment(y, x)}}=${sTex}`,
              ...(middle ? [`${texSegment(y, o)}=${texSegment(o, point)}`] : []),
            ],
            note: fitNote(
              tr(
                'В грани {{0}} проводим через {{1}} прямую, параллельную {{2}}, до прямой {{3}} — точка {{4}}. {{5}} ∥ {{6}}, поэтому {{7}} : {{8}} = {{9}} : {{10}} (теорема о пропорциональных отрезках){{11}}.',
                [
                  carrierName(sigma),
                  name(x),
                  label([o, l]),
                  label([y, o]),
                  name(point),
                  label([o, l]),
                  label([x, point]),
                  label([y, o]),
                  label([y, point]),
                  label([y, l]),
                  label([y, x]),
                  middle ? tr(': {{0}} — середина {{1}}', [name(o), label([y, point])]) : '',
                ],
              ),
            ),
            cues: [
              { kind: 'polygon', points: sigma.points.map((c) => c.position), color: 'aux' },
              segmentCue(o, l, 'b'),
              segmentCue(x, point, 'a'),
              { kind: 'segment', from: o.position, to: target, color: 'aux', dashed: true },
              { kind: 'point', at: target, label: name(point), color: 'result' },
            ],
            view: carrierView(sigma),
            defines: name(point),
          },
        ],
        shape: insideFace(face, target) ? ['trace', 'lemma'] : ['trace', 'lemma', 'outside-point'],
      };
    }
    return tr(
      'Вершину {{0}} не удаётся спроектировать на грань {{1}} вдоль {{2}}: нет грани через неё и прямую {{3}}, где бы её проекцию дала теорема о пропорциональных отрезках.',
      [name(x), faceName, lineName, lineName],
    );
  };

  const ends = pLine.map(imageOf);
  for (const end of ends) if (typeof end === 'string') return end;
  const [ia, ib] = ends as Image[];
  if (vEq(ia.point.position, ib.point.position))
    return tr('Прямая {{0}} параллельна {{1}} и проектируется в точку.', [label(pLine), lineName]);
  // P′: on the image of P's line and on the parallel to the second segment through Q′ — or on that segment's own line.
  const pTarget = projected(p.position);
  // Q′ an end of the second segment (exercise 8.2): P′ lies on that segment itself, where the image of P's line cuts it.
  const onSecond = second.some((end) => end.id === qImage.id);
  const far = second.find((end) => end.id !== qImage.id)!;
  if (!onSecond && vParallel(vSub(qImage.position, second[0].position), vSub(second[1].position, second[0].position))) {
    return tr('Проекция {{0}} легла на прямую {{1}} вне её концов; такой вывод метод не строит.', [name(q), label(second)]);
  }
  const pPoint: Pt = { id: `projection-ratio-${p.id}`, name: freshPointName(taken, IMAGE_LETTERS), position: pTarget };
  taken.push(pPoint);
  if (
    !vParallel(vSub(pTarget, ia.point.position), vSub(ib.point.position, ia.point.position)) ||
    !vParallel(vSub(pTarget, qImage.position), vSub(second[1].position, second[0].position)) ||
    !radEq(vLenSq(vSub(pTarget, qImage.position)), vLenSq(vSub(q.position, p.position)))
  )
    return tr('Проекция отрезка не совпала с точной геометрией.');
  const imageSegment: [Pt, Pt] = [pPoint, qImage];
  const secondTex = texSegment(second[0], second[1]);
  const setup: SolutionStep = {
    id: `projection-ratio-setup-${plainName(faceName)}`,
    title: tr('Проектируем на грань {{0}} вдоль {{1}}', [faceName, lineName]),
    lines: [
      `${texSegment(line[0], line[1])}\\not\\parallel${faceTex},\\ ${secondTex}\\subset${faceTex}`,
      `${texPoint(q)}\\in ${texSegment(line[0], line[1])}\\ \\Rightarrow\\ ${texPoint(q)}\\to ${texPoint(qImage)}`,
    ],
    note: fitNote(
      tr(
        'Проектируем параллельно {{0}} на плоскость грани {{1}}, в которой лежит {{2}}: {{3}} ей не параллельна. {{4}} лежит на {{5}}, поэтому её проекция — точка {{6}}. Отношение отрезков одной прямой при проектировании сохраняется.',
        [lineName, faceName, label(second), lineName, name(q), lineName, name(qImage)],
      ),
    ),
    cues: [
      faceCue,
      segmentCue(line[0], line[1], 'a'),
      segmentCue(second[0], second[1], 'b'),
      { kind: 'point', at: qImage.position, label: name(qImage), color: 'result' },
    ],
  };
  const pStep: SolutionStep = {
    id: `projection-ratio-image-${plainName(p.name)}`,
    title: tr('Проекция отрезка {{0}} — отрезок {{1}}', [label([p, q]), label(imageSegment)]),
    lines: [
      onSecond
        ? `${texPoint(pPoint)}=${texSegment(ia.point, ib.point)}\\cap ${secondTex}`
        : `${texPoint(pPoint)}\\in ${texSegment(ia.point, ib.point)},\\ ${texSegment(pPoint, qImage)}\\parallel ${secondTex}`,
      `${texSegment(p, q)}\\parallel ${secondTex}\\subset${faceTex}\\ \\Rightarrow\\ ${texSegment(p, q)}\\parallel${faceTex}`,
      `${texSegment(pPoint, qImage)}=${texSegment(p, q)}`,
    ],
    note: fitNote(
      tr(
        '{{0}} лежит на {{1}}, поэтому её проекция {{2}} — на {{3}}. {{4}} ∥ {{5}} по условию, а {{6}} лежит в плоскости грани, значит, {{7}} параллельна этой плоскости и {{8}} — параллелограмм ({{9}} ∥ {{10}} — прямые проектирования): {{11}} = {{12}}{{13}}.',
        [
          name(p),
          label(pLine),
          name(pPoint),
          label([ia.point, ib.point]),
          label([p, q]),
          label(second),
          label(second),
          label([p, q]),
          label([p, q, qImage, pPoint]),
          label([p, pPoint]),
          label([q, qImage]),
          label(imageSegment),
          label([p, q]),
          onSecond
            ? tr(', а {{0}} лежит на прямой {{1}}', [label(imageSegment), label(second)])
            : tr(' и {{0}} ∥ {{1}}', [label(imageSegment), label(second)]),
        ],
      ),
    ),
    cues: [
      faceCue,
      segmentCue(p, q, 'a'),
      segmentCue(pPoint, qImage, 'a'),
      segmentCue(p, pPoint, 'aux'),
      segmentCue(ia.point, ib.point, 'b'),
      { kind: 'point', at: pTarget, label: name(pPoint), color: 'result' },
    ],
    defines: name(pPoint),
  };

  // The planar argument: the figure's vertices, the images, the second segment's ends, then the other points the
  // statement puts on edges of the face. A point on the place of one already known is that point under a second
  // name: the argument keeps the first.
  const known = new Map<string, KnownPoint>();
  const add = (entry: KnownPoint): void => {
    if (![...known.values()].some((other) => vEq(other.point.position, entry.point.position))) known.set(entry.point.id, entry);
  };
  for (const vertex of proof.vertices) add({ point: vertex, how: { kind: 'vertex' } });
  for (const image of images.values()) if (image.known) add(image.known);
  for (const point of [...second, ...(input.allPoints ?? [])]) {
    const given = shareOf(task.defOf(point));
    if (!given || known.has(point.id) || !inPlaneOf(face, point.position) || !given.on.every((id) => known.has(id))) continue;
    add({ point, how: { kind: 'given', on: [task.at(given.on[0]), task.at(given.on[1])], share: given.share } });
  }
  add(
    onSecond
      ? { point: pPoint, how: { kind: 'join', through: [ia.point, ib.point], on: second, carrier: face } }
      : { point: pPoint, how: { kind: 'parallel', through: qImage, along: second, on: [ia.point, ib.point], carrier: face } },
  );
  if (!known.has(pPoint.id))
    return tr('Проекция {{0}} совпала с известной точкой грани {{1}}; такой вывод метод не строит.', [name(p), faceName]);
  if (second.some((end) => !known.has(end.id)))
    return tr('Точки отрезка {{0}} не заданы на рёбрах грани {{1}}.', [label(second), faceName]);
  const result = planarRatio({
    carrier: face,
    points: [...known.values()],
    figure: readFigure(input.scene, input.faces ?? []),
    names: taken,
    target: onSecond
      ? { kind: 'division', from: qImage, point: pPoint, to: far }
      : { kind: 'parallel-segments', first: imageSegment, second },
    equation: true,
  });
  if (!result.ok) return tr('После проектирования на грань {{0}} вдоль {{1}}: {{2}}', [faceName, lineName, result.error]);
  const derivation = result.derivations[0];
  // The exact geometry has the last word (D-069).
  // On the segment's own line the parts add up: Q′P′ : Q′V = r : (r + 1) for Q′P′ : P′V = r.
  const between = radSign(vDot(vSub(pTarget, qImage.position), vSub(far.position, pTarget))) > 0;
  const value = onSecond ? (between ? radDiv(derivation.value, radAdd(derivation.value, parseExact('1'))) : null) : derivation.value;
  // The exact geometry has the last word (D-069).
  if (!value || !radEq(value, truth)) return tr('Школьный вывод отношения не подтвердился в точной модели.');

  const imageSteps = [...images.values()].flatMap((image) => image.steps);
  const imageShape = [...images.values()].flatMap((image) => image.shape);
  const ratioTex = `\\dfrac{${texSegment(p, q)}}{${secondTex}}=\\dfrac{${texSegment(pPoint, qImage)}}{${secondTex}}=${radToTex(truth)}`;
  const closing: SolutionStep = {
    id: 'projection-ratio-result',
    title: derivation.equation
      ? tr('Уравнение для {{0}} : {{1}}', [label([p, q]), label(second)])
      : tr('Отношение {{0}} : {{1}}', [label([p, q]), label(second)]),
    lines: onSecond
      ? [
          ...derivation.closing,
          `${secondTex}=${texSegment(qImage, pPoint)}+${texSegment(pPoint, far)}`,
          `\\dfrac{${texSegment(p, q)}}{${secondTex}}=\\dfrac{${texSegment(qImage, pPoint)}}{${texSegment(qImage, pPoint)}+${texSegment(pPoint, far)}}=${partsSum(derivation.value)}=${radToTex(truth)}`,
        ]
      : [...derivation.closing.slice(0, -1), ratioTex],
    note: fitNote(
      derivation.equation
        ? tr(
            'Обозначим {{0}} = x, {{1}} = y и выразим через них отрезки одной прямой — получается линейное уравнение. {{2}} = {{3}}, поэтому {{4}} : {{5}} = x : y.',
            [label(imageSegment), label(second), label(imageSegment), label([p, q]), label([p, q]), label(second)],
          )
        : onSecond
          ? tr('{{0}} = {{1}}, а {{2}} лежит между {{3}} и {{4}}: {{5}} = {{6}} + {{7}}.', [
              label(imageSegment),
              label([p, q]),
              name(pPoint),
              name(qImage),
              name(far),
              label(second),
              label([qImage, pPoint]),
              label([pPoint, far]),
            ])
          : tr('{{0}} = {{1}}, поэтому {{2}} : {{3}} = {{4}} : {{5}}.', [
              label(imageSegment),
              label([p, q]),
              label([p, q]),
              label(second),
              label(imageSegment),
              label(second),
            ]),
    ),
    cues: [faceCue, segmentCue(pPoint, qImage, 'a'), segmentCue(second[0], second[1], 'b')],
    view: carrierView(face),
  };
  const steps = combineSteps([setup], imageSteps, [pStep], derivation.steps, [closing]);
  const shape: StepKind[] = [
    'projection',
    ...imageShape,
    'trace',
    'lemma',
    ...derivation.shape,
    derivation.equation ? 'linear-equation' : 'closing',
  ];
  const answer = { exact: truth, tex: radToTex(truth), approx: radToNumber(truth) };
  const option: RouteOption = {
    code: { kind: 'projection', points: face.points.map((point) => point.id), along: [line[0].id, line[1].id] },
    label: routeLabels.projection(faceName, lineName),
    cost: routeCost(shape),
    shape,
    solution: {
      question: getTaskSpec('segment-ratio').title,
      steps,
      answerTex: ratioAnswerTex(texSegment(task.asked[0], task.asked[1]), secondTex, answer),
      cues: [segmentCue(task.asked[0], task.asked[1], 'a'), segmentCue(second[0], second[1], 'b')],
      warnings: [],
    },
  };
  return option;
}
