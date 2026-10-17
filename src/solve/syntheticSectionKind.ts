import { tr } from '../i18n/messages';
import { classifyPolygon, polygonKindLabel } from '../geometry/polygonKind';
import { displayName, radToTex, rootValue } from '../math/format';
import { radAdd, radEq, radFromInt, radIsZero, radMulRat, radSub } from '../math/rad';
import { rat } from '../math/rational';
import { vEq, vLenSq, vParallel, vSub } from '../math/vec3';
import { abbreviatedLabel, relationChain } from './helpers';
import { parallelSegmentsReason } from './figureParallels';
import { otherMethodsTail } from './methodSupport';
import { midlineSegment, pointBodyContext, type MidlineFact, type PointBodyContext } from './pointBodySchool';
import { SchoolProof } from './schoolProof';
import { type LengthFact } from './schoolProofState';
import { combineSteps, segmentCue, texPoint, texSegment } from './schoolText';
import { SchoolProofError } from './schoolProofError';
import type { SectionKindSolution } from './sectionKind';

import type { Cue, Pt, SolutionStep, SolveInput } from './types';

const ONE = radFromInt(1);
const HALF = radMulRat(ONE, rat(1n, 2n));

interface Side extends LengthFact {
  over: [Pt, Pt];
  midline?: MidlineFact;
}

/** Reversing the arms may match a named plane; rotating them would change the vertex. */
function angleTex(proof: SchoolProof, a: Pt, origin: Pt, b: Pt): string {
  const written = proof.written([a, origin, b]);
  const points = written[1].id === origin.id ? written : [a, origin, b];
  return `\\angle ${points.map(texPoint).join('')}`;
}

/** Opposite cube/box faces have a prescribed vertex correspondence, including diagonals. */
function nativeParallelReason(context: PointBodyContext, first: [Pt, Pt], second: [Pt, Pt]): string | null {
  const { proof, figure } = context;
  if (first.every((point) => second.some((other) => point.id === other.id))) return '';
  if (!figure || ![...first, ...second].every((point) => proof.isNative(point))) return null;
  const index = (point: Pt): number => figure.vertices.findIndex((position) => vEq(point.position, position));
  const f = first.map(index),
    s = second.map(index);
  const reason = parallelSegmentsReason(figure, [f[0], f[1]], [s[0], s[1]], (vertex) =>
    displayName(proof.vertices.find((point) => vEq(point.position, figure.vertices[vertex]))!.name),
  );
  if (reason !== null) return reason;
  if (!['cube', 'box'].includes(proof.templateId)) return null;
  const oppositeFaces = [
    [
      [0, 1, 2, 3],
      [4, 5, 6, 7],
    ],
    [
      [0, 1, 5, 4],
      [3, 2, 6, 7],
    ],
    [
      [0, 3, 7, 4],
      [1, 2, 6, 5],
    ],
  ];
  for (const pair of oppositeFaces)
    for (const [one, other] of [pair, [pair[1], pair[0]]]) {
      const places = f.map((vertex) => one.indexOf(vertex));
      if (places.some((place) => place < 0)) continue;
      const mapped = places.map((place) => other[place]);
      if (mapped.every((vertex) => s.includes(vertex)))
        return tr('Соответственные диагонали противоположных граней параллельны при переносе одной грани в другую.');
    }
  return null;
}

/** Try the planar midline theorem before asking the general metric engine. */
function sideFact(context: PointBodyContext, a: Pt, b: Pt): Side {
  const { proof } = context;
  const midline = midlineSegment(context, a, b);
  if (midline) {
    // The trace lemma that placed the corner may have proved the similar triangles of this side already: the length cites it.
    if (proof.recordedSimilarity(a, b)) {
      proof.state.facts.delete(proof.key(a, b));
      const cited = proof.length(a, b);
      if (radEq(cited.sq, midline.sq))
        return { a, b, sq: midline.sq, over: midline.over, midline, steps: combineSteps(midline.placement, cited.steps) };
    }
    return { a, b, sq: midline.sq, over: midline.over, midline, steps: combineSteps(midline.placement, midline.premises, midline.lemma) };
  }
  return { ...proof.length(a, b), over: [a, b] };
}

/** A single homothety proves the whole polygon; its six side lengths need no separate work. */
function similarBase(proof: SchoolProof, points: readonly Pt[], cues: Cue[]): SolutionStep[] | null {
  const native = [...proof.vertices];
  const apexes = proof.templateId === 'pyramid' ? [native[native.length - 1]] : proof.templateId === 'tetrahedron' ? native : [];
  for (const apex of apexes) {
    const base = native.filter((point) => point.id !== apex.id);
    if (base.length !== points.length || ![3, 4, 6].includes(base.length)) continue;
    const readings = points.map((point) =>
      proof.divisionOptions(point).flatMap((division) => {
        if (division.a.id === apex.id && base.some((vertex) => vertex.id === division.b.id))
          return [{ base: division.b, t: division.t, steps: division.steps }];
        if (division.b.id === apex.id && base.some((vertex) => vertex.id === division.a.id))
          return [{ base: division.a, t: radSub(ONE, division.t), steps: division.steps }];
        return [];
      }),
    );
    const first = readings[0]?.[0];
    if (!first || radIsZero(first.t)) continue;
    const matched = readings.map((options) => options.find((option) => radEq(option.t, first.t)));
    if (matched.some((option) => !option) || new Set(matched.map((option) => option!.base.id)).size !== base.length) continue;
    const lines = matched.map(
      (option, index) => `\\dfrac{${texSegment(apex, points[index])}}{${texSegment(apex, option!.base)}}=${radToTex(first.t)}`,
    );
    const step = proof.step(
      tr('Сечение подобно правильному основанию'),
      lines.reduce<string[]>((out, line, index) => {
        if (index % 2 === 0) out.push(line);
        else out[out.length - 1] += `,\\quad ${line}`;
        return out;
      }, []),
      tr(
        'Все вершины сечения получены из вершин правильного основания гомотетией с одним центром и одним коэффициентом. Гомотетия сохраняет углы и отношения длин, поэтому сечение — такой же правильный многоугольник.',
      ),
      cues,
    );
    return combineSteps(...matched.map((option) => option!.steps), [step]);
  }
  return null;
}

/** Equal shares along the parallel lateral edges give a translated copy of a prism's base. */
function translatedBase(proof: SchoolProof, points: readonly Pt[], cues: Cue[]): SolutionStep[] | null {
  if (!['cube', 'box', 'prism'].includes(proof.templateId)) return null;
  const native = [...proof.vertices],
    n = native.length / 2;
  if (points.length !== n || ![3, 4, 6].includes(n)) return null;
  const readings = points.map((point) => {
    const vertex = native.findIndex((candidate) => candidate.id === point.id);
    if (vertex >= 0) return { index: vertex % n, t: vertex < n ? radFromInt(0) : ONE, steps: [] as SolutionStep[] };
    for (const division of proof.divisionOptions(point)) {
      const first = native.findIndex((candidate) => candidate.id === division.a.id),
        second = native.findIndex((candidate) => candidate.id === division.b.id);
      if (first < 0 || second < 0 || Math.abs(first - second) !== n) continue;
      return { index: first % n, t: first < n ? division.t : radSub(ONE, division.t), steps: division.steps };
    }
    return undefined;
  });
  const first = readings[0];
  if (
    !first ||
    readings.some((reading) => !reading || !radEq(reading.t, first.t)) ||
    new Set(readings.map((reading) => reading!.index)).size !== n
  )
    return null;
  const step = proof.step(
    tr('Сечение равно основанию призмы'),
    [],
    tr(
      'Вершины сечения делят параллельные равные боковые рёбра в одной и той же доле. Перенос на эту долю бокового ребра переводит основание в сечение и сохраняет длины и углы.',
    ),
    cues,
  );
  step.lines = points.map(
    (point, index) =>
      `${texPoint(point)}\\in ${texSegment(native[readings[index]!.index], native[readings[index]!.index + n])},\\quad t=${radToTex(first.t)}`,
  );
  return combineSteps(...readings.map((reading) => reading!.steps), [step]);
}

/** A cube midpoint hexagon uses face midlines and equilateral triangles, never six Stewart calculations. */
function cubeHexagonAngles(context: PointBodyContext, points: readonly Pt[], sides: readonly Side[], cues: Cue[]): SolutionStep[] | null {
  const { proof, figure } = context;
  if (
    proof.templateId !== 'cube' ||
    points.length !== 6 ||
    !figure ||
    sides.some((side) => !side.midline || !radEq(side.midline.factor, HALF))
  )
    return null;
  const native = [...proof.vertices];
  const witnesses: { a: Pt; b: Pt; c: Pt; facts: LengthFact[] }[] = [];
  for (let i = 0; i < 6; i += 1) {
    const first = sides[(i + 5) % 6].over,
      second = sides[i].over;
    let witness: { a: Pt; b: Pt; c: Pt; facts: LengthFact[] } | undefined;
    for (const a of native)
      for (const b of native)
        for (const c of native) {
          if (witness || new Set([a.id, b.id, c.id]).size !== 3) continue;
          if (
            !vParallel(vSub(b.position, a.position), vSub(first[1].position, first[0].position)) ||
            !vParallel(vSub(c.position, a.position), vSub(second[1].position, second[0].position))
          )
            continue;
          if (nativeParallelReason(context, [a, b], first) === null || nativeParallelReason(context, [a, c], second) === null) continue;
          const facts = [proof.length(a, b), proof.length(a, c), proof.length(b, c)];
          if (facts.every((fact) => radEq(fact.sq, facts[0].sq))) witness = { a, b, c, facts };
        }
    if (!witness) return null;
    witnesses.push(witness);
  }
  const triangles = [
    ...new Map(witnesses.map((witness) => [[witness.a.id, witness.b.id, witness.c.id].sort().join('|'), witness])).values(),
  ];
  const triangleCues = triangles.flatMap(({ a, b, c }) => [segmentCue(a, b), segmentCue(a, c), segmentCue(b, c)]);
  const equilateral = proof.step(
    tr('Равносторонние треугольники на диагоналях граней'),
    triangles.map(({ a, b, c, facts }) => `${texSegment(a, b)}=${texSegment(a, c)}=${texSegment(b, c)}=${rootValue(facts[0].sq).tex}`),
    tr(
      'Каждый выбранный треугольник составлен из трёх диагоналей квадратных граней куба. Все эти диагонали равны, поэтому треугольники равносторонние и их углы равны 60°.',
    ),
    triangleCues,
  );
  const directions = proof.step(
    tr('Направления сторон при каждой вершине сечения'),
    witnesses.map(
      ({ a, b, c }, index) =>
        `${texPoint(points[index])}:\\quad ${texSegment(points[(index + 5) % 6], points[index])}\\parallel ${texSegment(a, b)},\\quad ${texSegment(points[index], points[(index + 1) % 6])}\\parallel ${texSegment(a, c)}`,
    ),
    tr(
      'Средние линии параллельны диагоналям граней. Перенос между противоположными гранями сохраняет направления соответственных диагоналей. Для каждой вершины указаны две стороны равностороннего треугольника, параллельные её соседним сторонам сечения.',
    ),
    [...cues, ...triangleCues],
  );
  const angles = proof.step(
    tr('Все углы шестиугольника равны'),
    [
      `\\alpha_i\\in\\{60^\\circ,120^\\circ\\},\\quad i=1,\\ldots,6`,
      `\\sum_{i=1}^{6}\\alpha_i=(6-2)\\cdot180^\\circ=720^\\circ`,
      `\\alpha_1=\\ldots=\\alpha_6=120^\\circ`,
    ],
    tr(
      'Обозначим внутренние углы сечения по порядку α₁, …, α₆. Стороны каждого угла параллельны двум сторонам равностороннего треугольника, а углы с соответственно параллельными сторонами равны или в сумме дают 180°, поэтому каждый угол равен 60° или 120°. Сечение выпукло, сумма углов 720° — это возможно лишь при шести углах по 120°.',
    ),
    cues,
  );
  return combineSteps(...witnesses.flatMap((witness) => witness.facts.map((fact) => fact.steps)), [equilateral, directions, angles]);
}

/** A rectangle's school direction proof is shorter than deriving its two diagonals. */
function rectangleAngles(
  context: PointBodyContext,
  points: readonly Pt[],
  sides: readonly Side[],
  cues: Cue[],
): { steps: SolutionStep[]; angle: string; statesEqualities?: boolean } | null {
  const { proof } = context;
  if (radEq(sides[0].sq, sides[2].sq) && radEq(sides[1].sq, sides[3].sq)) {
    for (let index = 0; index < 4; index += 1) {
      const right =
        proof.templateRightInFace(points[index], points[(index + 3) % 4], points[(index + 1) % 4]) ??
        proof.templateRightInFace(points[index], points[(index + 1) % 4], points[(index + 3) % 4]);
      if (!right) continue;
      const angle = angleTex(proof, points[(index + 3) % 4], points[index], points[(index + 1) % 4]);
      const step = proof.step(
        tr('Параллельные стороны и прямой угол'),
        [
          `${texSegment(points[0], points[1])}=${texSegment(points[2], points[3])},\\quad ${texSegment(points[1], points[2])}=${texSegment(points[3], points[0])}`,
          `${texSegment(points[0], points[1])}\\parallel ${texSegment(points[2], points[3])},\\quad ${texSegment(points[1], points[2])}\\parallel ${texSegment(points[3], points[0])}`,
          `${angle}=90^\\circ`,
        ],
        tr(
          'Противоположные стороны плоского четырёхугольника попарно равны, значит, это параллелограмм. Один из его углов доказанно прямой, поэтому сечение — прямоугольник.',
        ),
        cues,
      );
      return { steps: combineSteps(right, [step]), angle, statesEqualities: true };
    }
  }
  if (
    nativeParallelReason(context, sides[0].over, sides[2].over) === null ||
    nativeParallelReason(context, sides[1].over, sides[3].over) === null
  )
    return null;
  const native = [...proof.vertices];
  for (const origin of native)
    for (const first of native)
      for (const second of native) {
        if (!proof.facts.rightNote(origin, first, second)) continue;
        if (
          !vParallel(vSub(first.position, origin.position), vSub(sides[0].over[1].position, sides[0].over[0].position)) ||
          !vParallel(vSub(second.position, origin.position), vSub(sides[3].over[1].position, sides[3].over[0].position))
        )
          continue;
        if (
          nativeParallelReason(context, [origin, first], sides[0].over) === null ||
          nativeParallelReason(context, [origin, second], sides[3].over) === null
        )
          continue;
        const perpendicular = proof.templateRight(origin, first, second)!;
        const step = proof.step(
          tr('Параллельные стороны и прямой угол'),
          [
            `${texSegment(points[0], points[1])}\\parallel ${texSegment(points[2], points[3])},\\quad ${texSegment(points[1], points[2])}\\parallel ${texSegment(points[3], points[0])}`,
            `${texSegment(points[0], points[1])}\\parallel ${texSegment(origin, first)},\\quad ${texSegment(points[3], points[0])}\\parallel ${texSegment(origin, second)}`,
            `${angleTex(proof, points[3], points[0], points[1])}=90^\\circ`,
          ],
          tr(
            'Стороны сечения параллельны рёбрам фигуры, выходящим из одной вершины (параллельность следует из определения фигуры), а эти рёбра перпендикулярны. Обе пары противоположных сторон параллельны и угол прямой: сечение — прямоугольник.',
          ),
          cues,
        );
        return { steps: [perpendicular, step], angle: angleTex(proof, points[3], points[0], points[1]) };
      }
  return null;
}

/**
 * Sides that are all midlines of triangles of the figure: one step states the theorem for every side, where six steps of the
 * same shape would say it six times. Null when a side is measured another way.
 */
function midlineSides(proof: SchoolProof, sides: readonly Side[], cues: Cue[], equal: string | null): SolutionStep[] | null {
  if (sides.length < 3 || sides.some((side) => !side.midline || !radEq(side.midline.factor, HALF) || side.midline.lemma.length !== 1))
    return null;
  const step = proof.step(
    tr('Стороны сечения — средние линии'),
    sides
      .map(
        (side) =>
          `${texSegment(side.a, side.b)}\\parallel ${texSegment(side.over[0], side.over[1])},\\quad ${texSegment(side.a, side.b)}=\\dfrac12\\,${texSegment(side.over[0], side.over[1])}=\\dfrac12\\cdot ${rootValue(radMulRat(side.sq, rat(4n, 1n))).tex}=${rootValue(side.sq).tex}`,
      )
      .concat(equal ? [equal] : []),
    tr(
      'Каждая сторона сечения соединяет середины двух сторон треугольника, лежащего в грани фигуры. По теореме о средней линии она параллельна третьей стороне треугольника и равна её половине.',
    ),
    cues,
  );
  return combineSteps(...sides.map((side) => combineSteps(side.midline!.placement, side.midline!.premises)), [step]);
}

/** Classify only polygons for which every displayed fact has a bounded school derivation. */
export function syntheticSectionKind(proof: SchoolProof, points: readonly Pt[], input: SolveInput): SectionKindSolution {
  const polygon = points.map((point) => point.position),
    n = points.length;
  const kind = classifyPolygon(polygon);
  if (!['square', 'rectangle', 'equilateral-triangle'].includes(kind.code) && !(kind.code === 'regular-polygon' && n === 6)) {
    throw new SchoolProofError(
      `${tr('Геометрическое доказательство вида сечения на площадке построено для квадрата, прямоугольника, равностороннего треугольника и правильного шестиугольника; это сечение — {{0}}.', [polygonKindLabel(kind)])} ${otherMethodsTail('section-kind', 'synthetic')}`,
    );
  }
  const cues: Cue[] = [
    { kind: 'polygon', points: polygon, color: 'result', filled: true },
    ...points.map((point): Cue => ({ kind: 'point', at: point.position, label: displayName(point.name), color: 'result' })),
  ];
  const sideName = (index: number): string => texSegment(points[(index + n) % n], points[(index + n + 1) % n]);
  const angleName = (index: number): string => angleTex(proof, points[(index + n - 1) % n], points[index], points[(index + 1) % n]);
  let steps = similarBase(proof, points, cues) ?? translatedBase(proof, points, cues);
  // The right angle the answer names is the one the argument proved.
  let provedAngle: string | null = null;
  if (!steps) {
    const context = pointBodyContext(proof, input);
    const sides = points.map((point, index) => sideFact(context, point, points[(index + 1) % n]));
    // The classifier proposes a name; the school facts certify the proposal independently.
    if (sides.some((side, index) => !radEq(side.sq, vLenSq(vSub(polygon[(index + 1) % n], polygon[index])))))
      throw new SchoolProofError(tr('Школьный вывод сторон сечения не подтвердился в точной модели.'));
    const allEqual = sides.every((side) => radEq(side.sq, sides[0].sq));
    const chain = `${relationChain(
      points.map((_, index) => sideName(index)),
      '=',
    )}=${rootValue(sides[0].sq).tex}`;
    // Sides that are all midlines are measured by one step, which also states that they are equal.
    const midlines = midlineSides(proof, sides, cues, allEqual ? chain : null);
    steps = midlines ?? combineSteps(...sides.map((side) => side.steps));
    // A rectangle's argument states the equal opposite sides itself, beside the parallels and the right angle.
    const directionProof = n === 4 ? rectangleAngles(context, points, sides, cues) : null;
    if (!directionProof?.statesEqualities && !(midlines && allEqual)) {
      steps.push(
        proof.step(
          tr('Равенства сторон сечения'),
          kind.code === 'rectangle'
            ? [`${sideName(0)}=${sideName(2)}=${rootValue(sides[0].sq).tex}`, `${sideName(1)}=${sideName(3)}=${rootValue(sides[1].sq).tex}`]
            : [
                `${relationChain(
                  points.map((_, index) => sideName(index)),
                  '=',
                )}=${rootValue(sides[0].sq).tex}`,
              ],
          tr('Длины сторон найдены выше из размеров фигуры. Сравниваем их, чтобы определить вид сечения.'),
          cues,
        ),
      );
    }
    if (n === 4) {
      if (directionProof) {
        steps = combineSteps(steps, directionProof.steps);
        provedAngle = directionProof.angle;
      } else {
        const diagonals = [proof.length(points[0], points[2]), proof.length(points[1], points[3])];
        const sum = radAdd(sides[0].sq, sides[1].sq);
        if (!radEq(sides[0].sq, sides[2].sq) || !radEq(sides[1].sq, sides[3].sq) || diagonals.some((diagonal) => !radEq(diagonal.sq, sum)))
          throw new SchoolProofError(tr('Прямые углы сечения не подтвердились школьными теоремами.'));
        steps = combineSteps(steps, ...diagonals.map((diagonal) => diagonal.steps));
        steps.push(
          proof.step(
            tr('Прямые углы сечения'),
            [
              `${texSegment(points[0], points[2])}^2=${texSegment(points[1], points[3])}^2=${radToTex(sum)}`,
              `${sideName(0)}^2+${sideName(1)}^2=${radToTex(sides[0].sq)}+${radToTex(sides[1].sq)}=${radToTex(sum)}`,
              `${relationChain(
                points.map((_, index) => angleName(index)),
                '=',
              )}=90^\\circ`,
            ],
            tr(
              'Противоположные стороны попарно равны. Каждая диагональ имеет квадрат, равный сумме квадратов двух соседних сторон. По обратной теореме Пифагора все четыре угла прямые.',
            ),
            cues,
          ),
        );
      }
    } else if (n === 6) {
      const angles = cubeHexagonAngles(context, points, sides, cues);
      if (!angles)
        throw new SchoolProofError(
          `${tr('Углы этого шестиугольника геометрическое решение площадки пока не выводит.')} ${otherMethodsTail('section-kind', 'synthetic')}`,
        );
      steps = combineSteps(steps, angles);
    }
  }
  const label = polygonKindLabel(kind),
    name = abbreviatedLabel(points.map((point) => displayName(point.name)));
  const answerText = tr('Сечение {{0}} — {{1}}', [name, label]);
  const answerTex =
    n === 3
      ? `${sideName(0)}=${sideName(1)}=${sideName(2)}`
      : n === 6
        ? `${relationChain(
            points.map((_, index) => sideName(index)),
            '=',
          )},\\ ${relationChain(
            points.map((_, index) => angleName(index)),
            '=',
          )}=120^\\circ`
        : `${sideName(0)}\\parallel ${sideName(2)},\\ ${sideName(1)}\\parallel ${sideName(3)}${kind.code === 'square' ? `,\\ ${sideName(0)}=${sideName(1)}` : ''},\\ ${provedAngle ?? angleName(0)}=90^\\circ`;
  // The verdict restates the facts the steps before it proved: it is the section-kind step, which the repeated-line rule leaves out.
  const conclusion = { ...proof.step(tr('Вид сечения'), answerTex.split(',\\ '), answerText + '.', cues), id: 'section-kind' };
  return { steps: combineSteps(steps, [conclusion]), answerText, answerTex, cues };
}
