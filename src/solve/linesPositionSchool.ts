import { tr } from '../i18n/messages';
/**
 * “Relative positions of lines” in the geometric method.
 *
 * The relation is decided exactly first (`relateLines`, the one place the coordinate solution
 * reads too), then each verdict is proved by the school criterion that fits it, from the
 * parallel engine the proofs of parallelism and skewness already use (D-091):
 *
 * - parallel: the `prove-lines-parallel` chain, then “the lines do not coincide”;
 * - skew: the skew criterion (`prove-lines-skew`);
 * - coincident: the second line's two points lie on the first, and two points fix one line;
 * - intersecting: the lines lie in one plane — a face or a diagonal section — and are not parallel,
 *   because they have a common point. The point is a point the task already has, or, for the two
 *   diagonals of a parallelogram, their middle (they bisect each other).
 *
 * Coordinates only choose the candidates and certify; every fact printed is checked exactly before
 * it is written, and a verdict the engine cannot reach is a refusal, never a step (D-069). The
 * answer is `positionAnswer`, so it equals the coordinate solution's word for word.
 */

import { displayName, escapeName } from '../math/format';
import { type V3, vCross, vEq, vIsZero, vMid, vSub } from '../math/vec3';
import { namedPlane } from './planeNames';
import { type Derivation, linesParallel, linesSkew, ParallelEngine, type PlaneRef, planeCue } from './parallelProof';
import { type PositionAnswer, positionAnswer, relateLines } from './lineMeeting';
import { type Cue, type Pt, type Solution, type SolutionStep, type SolveInput, fitNote } from './types';
import { type SchoolProof } from './schoolProof';
import { combineSteps, segmentCue, texPoint } from './schoolText';
import { SchoolProofError } from './schoolProofError';
import { otherMethodsTail } from './methodSupport';

const label = (points: readonly Pt[]): string => points.map((p) => displayName(p.name)).join('');
const tex = (points: readonly Pt[]): string => points.map(texPoint).join('');
const distinctPoints = (points: readonly Pt[]): Pt[] => points.filter((p, i) => points.findIndex((q) => q.id === p.id) === i);
const between = (steps: readonly Derivation[]): SolutionStep[] => combineSteps(...steps.map((d) => d.steps));
const shortest = <T extends { proof: Derivation }>(engine: ParallelEngine, options: readonly T[]): T | null =>
  engine.cheapest(options, (option) => option.proof.steps);

/** `x` lies on the line `AB` in the exact model. */
const collinearWith = (x: Pt, a: Pt, b: Pt): boolean => vIsZero(vCross(vSub(x.position, a.position), vSub(b.position, a.position)));

function refuse(sentence: string): never {
  throw new SchoolProofError(`${sentence} ${otherMethodsTail('lines-position', 'synthetic')}`);
}

/** A plane the two lines lie in, with the words that say what it is. */
interface Carrier {
  plane: PlaneRef;
  /** «грани ABCD» or «диагональном сечении ABC₁D₁», for a sentence after «лежат в». */
  where: string;
  /** What makes this plane a face or a diagonal section of the figure. */
  reason: string | null;
  proof: Derivation;
}

/** Every face and diagonal section that holds all four points, each with the proof that it does. */
function carriers(engine: ParallelEngine, proof: SchoolProof, input: SolveInput, [a, b, c, d]: Pt[]): Carrier[] {
  const points = distinctPoints([a, b, c, d]);
  const found: Carrier[] = [];
  const consider = (plane: PlaneRef, where: string, reason: string | null): void => {
    const memberships = points.map((p) => engine.inPlane(p, plane));
    if (memberships.some((m) => m === null)) return;
    found.push({ plane, where, reason, proof: { steps: between(memberships as Derivation[]), facts: [] } });
  };
  for (const face of engine.facesContaining(a, b)) consider(face, tr('грани {{0}}', [label(face.pts)]), null);
  for (const section of engine.diagonalSections()) {
    // A section the task names keeps the order the task writes it in.
    const named = namedPlane(
      section.plane.pts.map((p) => p.position),
      input.planeNames,
    );
    const plane = named ? engine.plane(named.map((p) => proof.point(p.id))) : section.plane;
    consider(plane, tr('диагональном сечении {{0}}', [label(plane.pts)]), section.reason);
  }
  return found;
}

function coplanarStep(proof: SchoolProof, carrier: Carrier, l1: Pt[], l2: Pt[]): SolutionStep {
  const { plane } = carrier;
  const first = label(l1);
  const second = label(l2);
  const listed = distinctPoints([...l1, ...l2]);
  const inside = `(${tex(plane.pts)})`;
  return {
    ...proof.step(
      tr('Прямые {{0}} и {{1}} лежат в одной плоскости — {{2}}', [first, second, carrier.where]),
      [`${tex(l1)}\\subset${inside},\\quad ${tex(l2)}\\subset${inside}`],
      fitNote(
        tr('{{0}}Точки {{1}} лежат в плоскости {{2}}, поэтому обе прямые лежат в этой плоскости.', [
          carrier.reason ? `${carrier.reason} ` : '',
          listed.map((p) => displayName(p.name)).join(', '),
          label(plane.pts),
        ]),
      ),
      [planeCue(plane), segmentCue(l1[0], l1[1], 'a'), segmentCue(l2[0], l2[1], 'b')],
    ),
    id: 'lines-coplanar',
  };
}

function conclusion(proof: SchoolProof, id: string, title: string, lines: string[], note: string, cues: Cue[]): SolutionStep {
  return { ...proof.step(title, lines, note, cues), id };
}

// ─── the four verdicts ───

function coincident(engine: ParallelEngine, proof: SchoolProof, [a, b]: Pt[], [c, d]: Pt[]): SolutionStep[] {
  const options = (
    [
      [
        [c, d],
        [a, b],
      ],
      [
        [a, b],
        [c, d],
      ],
    ] as [Pt[], Pt[]][]
  ).flatMap(([pair, line]) => {
    const each = pair.map((p) => engine.onLine(p, line[0], line[1]));
    return each.every((d) => d !== null) ? [{ pair, line, proof: { steps: between(each as Derivation[]), facts: [] } as Derivation }] : [];
  });
  const best = shortest(engine, options);
  if (!best)
    refuse(
      tr(
        'Геометрический метод не доказывает, что прямые {{0}} и {{1}} совпадают: он не нашёл, по какому условию точки одной прямой лежат на другой.',
        [label([a, b]), label([c, d])],
      ),
    );
  const { pair, line } = best;
  const first = label([a, b]);
  const second = label([c, d]);
  const last = conclusion(
    proof,
    'lines-coincide',
    tr('Прямые {{0}} и {{1}} совпадают', [first, second]),
    [`${pair.map(texPoint).join(',\\ ')}\\in ${tex(line)}`, `${tex([a, b])}=${tex([c, d])}`],
    tr(
      'Точки {{0}} лежат на прямой {{1}} (по доказанному выше); через две точки проходит единственная прямая — прямые {{2}} и {{3}} совпадают.',
      [pair.map((p) => displayName(p.name)).join(tr(' и ')), label(line), first, second],
    ),
    [segmentCue(a, b, 'a'), segmentCue(c, d, 'b')],
  );
  return [...best.proof.steps, last];
}

function parallel(engine: ParallelEngine, proof: SchoolProof, l1: Pt[], l2: Pt[]): SolutionStep[] {
  const [a, b] = l1;
  const [c, d] = l2;
  const claim = linesParallel(engine, l1, l2);
  const options = (
    [
      [c, a, b],
      [d, a, b],
      [a, c, d],
      [b, c, d],
    ] as [Pt, Pt, Pt][]
  ).flatMap(([x, p, q]) => {
    const off = engine.notOnLine(x, p, q);
    return off ? [{ x, line: [p, q], proof: off }] : [];
  });
  const apart = shortest(engine, options);
  if (!apart)
    refuse(
      tr(
        'Геометрический метод не доказывает, что прямые {{0}} и {{1}} различны: точки, которой одна из них не лежала бы на другой, он не нашёл.',
        [label(l1), label(l2)],
      ),
    );
  const last = conclusion(
    proof,
    'lines-distinct',
    tr('Прямые {{0}} и {{1}} не совпадают', [label(l1), label(l2)]),
    [`${tex(l1)}\\parallel ${tex(l2)},\\quad ${texPoint(apart.x)}\\notin ${tex(apart.line)}`],
    tr('Точка {{0}} не лежит на прямой {{1}}, поэтому прямые {{2}} и {{3}} различны. Они параллельны и не совпадают.', [
      displayName(apart.x.name),
      label(apart.line),
      label(l1),
      label(l2),
    ]),
    [segmentCue(a, b, 'a'), segmentCue(c, d, 'b')],
  );
  return [...claim.solution.steps, ...apart.proof.steps, last];
}

/** The steps and the certificate of the skew criterion the proof printed: the mixed product is the coordinate argument's, not this one's. */
function skew(engine: ParallelEngine, l1: Pt[], l2: Pt[]): { steps: SolutionStep[]; tex: string } {
  const { solution } = linesSkew(engine, l1, l2);
  return { steps: solution.steps, tex: solution.answerTex };
}

/** The common point is a point the task has: on both lines, and the lines differ. */
function sharedPoint(
  engine: ParallelEngine,
  [a, b]: Pt[],
  [c, d]: Pt[],
  at: V3,
  name: string,
): { point: Pt; proof: Derivation; apart: { x: Pt; line: Pt[] } } | null {
  const options: { point: Pt; proof: Derivation; apart: { x: Pt; line: Pt[] } }[] = [];
  for (const point of engine.known) {
    if (!vEq(point.position, at) || point.name !== name) continue;
    const onFirst = engine.onLine(point, a, b);
    const onSecond = engine.onLine(point, c, d);
    if (!onFirst || !onSecond) continue;
    // The lines differ: a point of one off the other, proved by a lemma.
    for (const [x, p, q] of [
      [c, a, b],
      [d, a, b],
      [a, c, d],
      [b, c, d],
    ] as [Pt, Pt, Pt][]) {
      if (collinearWith(x, p, q)) continue;
      const off = engine.notOnLine(x, p, q);
      if (off) options.push({ point, apart: { x, line: [p, q] }, proof: { steps: between([onFirst, onSecond, off]), facts: [] } });
    }
  }
  return shortest(engine, options);
}

function intersecting(
  engine: ParallelEngine,
  proof: SchoolProof,
  input: SolveInput,
  l1: Pt[],
  l2: Pt[],
  relation: { point: V3 },
  meeting: NonNullable<PositionAnswer['meeting']>,
): SolutionStep[] {
  const [a, b] = l1;
  const [c, d] = l2;
  const first = label(l1);
  const second = label(l2);
  const all = carriers(engine, proof, input, [a, b, c, d]);
  const name = displayName(meeting.name);
  const nameTex = escapeName(meeting.name);
  const common = sharedPoint(engine, l1, l2, relation.point, meeting.name);
  const cuesOf = (extra: Cue[] = []): Cue[] => [segmentCue(a, b, 'a'), segmentCue(c, d, 'b'), ...extra];

  // Through a point the task has: the lines share it and differ, so they are not parallel.
  if (common) {
    const carrier = shortest(engine, all);
    const plane = carrier
      ? [...carrier.proof.steps, coplanarStep(proof, carrier, l1, l2)]
      : [
          conclusion(
            proof,
            'lines-coplanar',
            tr('Прямые {{0}} и {{1}} лежат в одной плоскости', [first, second]),
            [`${tex(l1)}\\cap ${tex(l2)}=${texPoint(common.point)}`],
            tr('У прямых {{0}} и {{1}} есть общая точка {{2}}, а через две пересекающиеся прямые проходит плоскость, и притом одна.', [
              first,
              second,
              displayName(common.point.name),
            ]),
            cuesOf([{ kind: 'point', at: common.point.position, label: displayName(common.point.name), color: 'result' }]),
          ),
        ];
    const notParallel = conclusion(
      proof,
      'lines-not-parallel',
      tr('Прямые {{0}} и {{1}} не параллельны', [first, second]),
      [
        `${texPoint(common.point)}\\in ${tex(l1)},\\quad ${texPoint(common.point)}\\in ${tex(l2)}`,
        `${texPoint(common.apart.x)}\\notin ${tex(common.apart.line)}`,
      ],
      fitNote(
        tr(
          'Прямые различны ({{0}} не лежит на {{1}}) и имеют общую точку {{2}}. У параллельных прямых общих точек нет, поэтому {{3}} и {{4}} не параллельны.',
          [displayName(common.apart.x.name), label(common.apart.line), displayName(common.point.name), first, second],
        ),
      ),
      cuesOf([{ kind: 'point', at: common.point.position, label: displayName(common.point.name), color: 'result' }]),
    );
    const last = conclusion(
      proof,
      'lines-meet',
      tr('Прямые {{0}} и {{1}} пересекаются в точке {{2}}', [first, second, displayName(common.point.name)]),
      [`${tex(l1)}\\cap ${tex(l2)}=${texPoint(common.point)}`],
      tr('Прямые лежат в одной плоскости и не параллельны, поэтому пересекаются; их общая точка — {{0}}.', [
        displayName(common.point.name),
      ]),
      cuesOf([{ kind: 'point', at: common.point.position, label: displayName(common.point.name), color: 'result' }]),
    );
    return [...plane, ...common.proof.steps, notParallel, last];
  }

  // Two diagonals of a parallelogram of the figure: they bisect each other.
  const options: { carrier: Carrier; parallelogram: Derivation; proof: Derivation }[] = [];
  for (const carrier of all) {
    const corners = carrier.plane.pts;
    if (corners.length !== 4) continue;
    const diagonals = [
      [corners[0], corners[2]],
      [corners[1], corners[3]],
    ];
    const matches = (line: Pt[], diagonal: Pt[]): boolean => line.every((p) => diagonal.some((q) => q.id === p.id));
    const fits = (matches(l1, diagonals[0]) && matches(l2, diagonals[1])) || (matches(l1, diagonals[1]) && matches(l2, diagonals[0]));
    if (!fits) continue;
    const parallelogram = engine.parallelogram(corners);
    if (parallelogram)
      options.push({ carrier, parallelogram, proof: { steps: [...carrier.proof.steps, ...parallelogram.steps], facts: [] } });
  }
  const chosen = shortest(engine, options);
  if (!chosen) {
    refuse(
      tr(
        'Геометрический метод не доказывает, что прямые {{0}} и {{1}} пересекаются: общей точки задачи на обеих прямых и параллелограмма, диагоналями которого они были бы, он не нашёл.',
        [first, second],
      ),
    );
  }
  const { carrier, parallelogram } = chosen;
  const corners = carrier.plane.pts;
  const centre = vMid(a.position, b.position);
  // Certified, not printed from: both lines are bisected at the point the answer names.
  if (!vEq(centre, vMid(c.position, d.position)) || !vEq(centre, relation.point))
    throw new SchoolProofError(tr('Школьный вывод пересечения диагоналей не подтвердился в точной модели.'));
  const k: Pt = { id: 'lines-meeting-point', name: meeting.name, position: centre };
  const cycle = label(corners);
  const plane = coplanarStep(proof, carrier, l1, l2);
  const bisect: SolutionStep = {
    ...proof.step(
      tr('Диагонали {{0}} пересекаются в точке {{1}}', [cycle, name]),
      [`${tex(l1)}\\cap ${tex(l2)}=${nameTex}`, `${tex([a, k])}=${tex([k, b])},\\quad ${tex([c, k])}=${tex([k, d])}`],
      fitNote(
        tr(
          '{{0}} и {{1}} — диагонали параллелограмма {{2}}. Диагонали параллелограмма пересекаются и точкой пересечения делятся пополам: {{3}} — середина каждой из них.',
          [first, second, cycle, name],
        ),
      ),
      cuesOf([
        { kind: 'point', at: centre, label: name, color: 'result' },
        { kind: 'polygon', points: corners.map((p) => p.position), color: 'aux' },
      ]),
      meeting.sceneName === null ? { defines: k } : {},
    ),
    id: 'lines-bisect',
  };
  const last = conclusion(
    proof,
    'lines-meet',
    tr('Прямые {{0}} и {{1}} пересекаются в точке {{2}}', [first, second, name]),
    [`${tex(l1)}\\cap ${tex(l2)}=${nameTex}`],
    tr('Прямые {{0}} и {{1}} пересекаются в точке {{2}}, поэтому они не параллельны.', [first, second, name]),
    cuesOf([{ kind: 'point', at: centre, label: name, color: 'result' }]),
  );
  return [...carrier.proof.steps, plane, ...parallelogram.steps, bisect, last];
}

/**
 * The school solution of the mutual position of the task's two lines, or a `SchoolProofError`
 * naming what the argument could not find.
 */
export function linesPositionSolution(proof: SchoolProof, input: SolveInput): Solution {
  const engine = new ParallelEngine(
    proof,
    new Set(
      Object.values(input.slots)
        .flat()
        .map((p) => p.id),
    ),
  );
  const [s1, s2] = [input.slots.l1, input.slots.l2];
  const l1 = s1.map((p) => proof.point(p.id));
  const l2 = s2.map((p) => proof.point(p.id));
  const relation = relateLines(s1[0].position, vSub(s1[1].position, s1[0].position), s2[0].position, vSub(s2[1].position, s2[0].position));
  if (relation.kind === 'inexpressible') throw new SchoolProofError(tr('Точку пересечения этих прямых не удаётся записать точно.'));
  const known = [...(input.allPoints ?? []), ...Object.values(input.slots).flat()];
  const answer = positionAnswer(s1[0], s1[1], s2[0], s2[1], relation, known);
  let steps: SolutionStep[];
  let certificate = answer.tex;
  switch (relation.kind) {
    case 'coincident':
      steps = coincident(engine, proof, l1, l2);
      break;
    case 'parallel':
      steps = parallel(engine, proof, l1, l2);
      break;
    case 'skew': {
      const skewed = skew(engine, l1, l2);
      steps = skewed.steps;
      certificate = skewed.tex;
      break;
    }
    case 'intersect':
      steps = intersecting(engine, proof, input, l1, l2, relation, answer.meeting!);
      break;
  }
  const cues: Cue[] = [
    { kind: 'line', through: s1[0].position, direction: vSub(s1[1].position, s1[0].position), color: 'a', label: label(s1) },
    { kind: 'line', through: s2[0].position, direction: vSub(s2[1].position, s2[0].position), color: 'b', label: label(s2) },
    ...(relation.kind === 'intersect'
      ? [{ kind: 'point', at: relation.point, label: displayName(answer.meeting!.name), color: 'result' } as Cue]
      : []),
  ];
  return {
    question: tr('Взаимное расположение прямых {{0}} и {{1}}', [label(s1), label(s2)]),
    steps: combineSteps(steps),
    answerText: answer.text,
    answerTex: certificate,
    cues,
    warnings: [],
  };
}
