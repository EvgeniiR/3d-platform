import { tr } from '../i18n/messages';
import { plainName, radToTex } from '../math/format';
import { radAbs, radEq, radFromInt, radMulRat } from '../math/rad';
import { rat } from '../math/rational';
import { vCross, vIsZero, vParallel, vSub } from '../math/vec3';
import { parallelFaceIndices } from './figureParallels';
import { SchoolProof } from './schoolProof';
import { type Pt, type SolutionStep } from './types';
import { planeCue, combineSteps, segmentCue, segmentTitle, texPoint, texSegment } from './schoolText';

/** What the figure itself says about parallel lines and planes: pairs of parallel faces, edges of a prism, the homothety of a pyramid. */

const LETTER_ORDER = new Intl.Collator('ru-RU', { numeric: true, sensitivity: 'base' });
/** The pairs of parallel faces the figure's own definition gives (`parallelFaceIndices`), as points. */
export function parallelFacePairs(proof: SchoolProof, lateral = false): Pt[][][] {
  return parallelFaceIndices(proof.templateId, proof.vertices.length, lateral).map((pair) =>
    pair.map((face) => face.map((index) => proof.vertices[index])),
  );
}
/*
 * Two parallel planes cut by a third meet it in two parallel lines.
 *
 * This is how a section is built at the board, and it is the one route to the parallel
 * trace that costs no lengths at all. Without it the proof of `P₁P₂ ∥ AE₁` ran through
 * `lineAngle`: the median-length formula for every segment from a vertex to a constructed
 * point, the cosine rule on top of them, and a collinearity read off the angle — eighteen
 * such steps in the section of a hexagonal prism through `A`, `D₁` and the midpoint of
 * `AB`, which is why that solution reached sixty-nine steps.
 */
export function parallelByFaces(proof: SchoolProof, ...given: [Pt, Pt, Pt, Pt]): SolutionStep[] | null {
  // One fact, one wording: each segment is written in the order of its letters, so the
  // trace step and the area step that both need «A₁P₁ ∥ D₁K» say it once, not also as «P₁A₁ ∥ D₁K».
  const drawn = proof.constructedParallel(...given);
  if (drawn) return [drawn];
  const letters = (p: Pt, q: Pt): [Pt, Pt] => (LETTER_ORDER.compare(plainName(p.name), plainName(q.name)) <= 0 ? [p, q] : [q, p]);
  const [a, b] = letters(given[0], given[1]),
    [c, d] = letters(given[2], given[3]);
  for (const pair of parallelFacePairs(proof, true))
    for (const [first, second] of [pair, [pair[1], pair[0]]]) {
      const near = [a, b].map((point) => proof.planeMembership(point, first.slice(0, 3)));
      if (near.some((witness) => witness === null)) continue;
      const far = [c, d].map((point) => proof.planeMembership(point, second.slice(0, 3)));
      if (far.some((witness) => witness === null)) continue;
      const step = proof.step(
        tr('{{0}} ∥ {{1}} по параллельным граням', [segmentTitle(a, b), segmentTitle(c, d)]),
        [`(${first.map(texPoint).join('')})\\parallel (${second.map(texPoint).join('')})`, lineRelation(a, b, c, d)],
        tr('{{0}} Секущая плоскость пересекает две параллельные плоскости по параллельным прямым.', [
          proof.facts.parallelFacesSentence(first),
        ]),
        [planeCue(proof, first.slice(0, 3), 'a'), planeCue(proof, second.slice(0, 3), 'b'), segmentCue(a, b), segmentCue(c, d, 'result')],
      );
      return combineSteps(...(near as SolutionStep[][]), ...(far as SolutionStep[][]), [step]);
    }
  return null;
}

export function homothetyDirection(proof: SchoolProof, p: Pt, q: Pt): { a: Pt; b: Pt; steps: SolutionStep[] } | null {
  const drawn = proof.constructedDirection(p, q);
  if (drawn) return { a: drawn.a, b: drawn.b, steps: [drawn.step] };
  const witness = proof.similarityOf(p, q);
  if (!witness) return null;
  const length = proof.length(p, q);
  if (
    length.steps.some((step) =>
      step.lines.some((line) => line.includes(`${texSegment(p, q)}\\parallel ${texSegment(witness.a, witness.b)}`)),
    )
  )
    return { a: witness.a, b: witness.b, steps: length.steps };
  const step = proof.step(
    tr('Параллельность по подобию'),
    [
      `\\dfrac{${texSegment(witness.origin, p)}}{${texSegment(witness.origin, witness.a)}}=\\dfrac{${texSegment(witness.origin, q)}}{${texSegment(witness.origin, witness.b)}}=${radToTex(radAbs(witness.t))},\\qquad ${texSegment(p, q)}\\parallel ${texSegment(witness.a, witness.b)}`,
    ],
    radEq(witness.t, radMulRat(radFromInt(1), rat(1n, 2n)))
      ? tr('По теореме о средней линии отрезок, соединяющий середины двух сторон треугольника, параллелен третьей стороне.')
      : tr(
          'Равные ненулевые коэффициенты на двух лучах дают подобные треугольники и параллельные третьи стороны. Отношения длин положительны; при отрицательном коэффициенте оба луча обращены.',
        ),
    [segmentCue(witness.a, witness.b), segmentCue(p, q, 'result')],
  );
  return { a: witness.a, b: witness.b, steps: combineSteps(witness.steps, [step]) };
}

export function sameLine(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const direction = vSub(b.position, a.position);
  return vParallel(direction, vSub(d.position, c.position)) && vIsZero(vCross(direction, vSub(c.position, a.position)));
}
export function lineRelation(a: Pt, b: Pt, c: Pt, d: Pt): string {
  return sameLine(a, b, c, d)
    ? `${[...new Map([a, b, c, d].map((p) => [p.id, p])).values()].map(texPoint).join(',')}\\in\\ell`
    : `${texSegment(a, b)}\\parallel ${texSegment(c, d)}`;
}
export function nativeParallel(proof: SchoolProof, a: Pt, b: Pt, c: Pt, d: Pt): SolutionStep[] | null {
  const drawn = proof.constructedParallel(a, b, c, d);
  if (drawn) return [drawn];
  if (![a, b, c, d].every((p) => proof.isNative(p)) || !vParallel(vSub(b.position, a.position), vSub(d.position, c.position))) return null;
  if ((a.id === c.id && b.id === d.id) || (a.id === d.id && b.id === c.id)) return [];
  const id = proof.templateId;
  const premise = proof.facts.parallel(a, b, c, d);
  if (premise) {
    const [first, second] = [segmentTitle(a, b), segmentTitle(c, d)];
    const note =
      id === 'octahedron'
        ? tr(
            'Диагонали между двумя парами противоположных вершин правильного октаэдра проходят через его центр и задают одну плоскость. Их концы образуют квадрат; его противоположные стороны параллельны.',
          )
        : premise.kind === 'mixed-bases'
          ? tr(
              'Хорда {{1}} параллельна соответственной хорде другого основания (основания призмы совмещаются параллельным переносом). Концы этой хорды и хорды {{0}} симметричны относительно одной оси симметрии основания, поэтому обе перпендикулярны этой оси и параллельны.',
              [first, second],
            )
          : premise.kind === 'same-polygon'
            ? tr(
                'Концы каждой из хорд {{0}} и {{1}} симметричны относительно одной и той же оси симметрии правильного многоугольника, поэтому обе хорды перпендикулярны этой оси, а значит, параллельны.',
                [first, second],
              )
            : premise.kind === 'corresponding-bases'
              ? tr('{{0}} ∥ {{1}}: это {{2}}; параллельный перенос, совмещающий основания, переводит один из них в другой.', [
                  first,
                  second,
                  premise.text,
                ])
              : tr('{{0}} ∥ {{1}}: {{2}}.', [first, second, premise.text]);
    // The title states the relation only; the polygon's symmetry axis that gives it is in the note.
    const title = tr('{{0}} ∥ {{1}}', [segmentTitle(a, b), segmentTitle(c, d)]);
    return [proof.step(title, [lineRelation(a, b, c, d)], note, [segmentCue(a, b), segmentCue(c, d)])];
  }
  // Corresponding diagonals of translated box faces are also parallel; the shared
  // premise registry intentionally lists edges only for general proof searches.
  if (id === 'cube' || id === 'box')
    return [
      proof.step(
        tr('{{0}} ∥ {{1}}', [segmentTitle(a, b), segmentTitle(c, d)]),
        [lineRelation(a, b, c, d)],
        tr(
          'Соответствующие рёбра прямоугольного параллелепипеда параллельны. Параллельный перенос между равными гранями переводит также их соответствующие диагонали друг в друга.',
        ),
        [segmentCue(a, b), segmentCue(c, d)],
      ),
    ];
  return null;
}
