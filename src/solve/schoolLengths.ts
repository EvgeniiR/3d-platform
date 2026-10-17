import { tr } from '../i18n/messages';
import { displayName, radToPlain, radToTex, rootValue, valueInContextTex } from '../math/format';
import { productSubstitutionTex, quotientSubstitutionTex, substitutedTerm, substitutionLines } from './helpers';
import {
  RAD_ZERO,
  type Rad,
  radAbs,
  radAdd,
  radDiv,
  radEq,
  radFromInt,
  radIsOne,
  radIsZero,
  radMul,
  radMulRat,
  radNeg,
  radSign,
  radSqrt,
  radSub,
  RAD_ONE,
  radSquare,
} from '../math/rad';
import { rat } from '../math/rational';
import { vCross, vDot, vIsZero, vLenSq, vSub } from '../math/vec3';
import { SchoolProofError } from './schoolProofError';
import { combineSteps, segmentCue, segmentTitle, texPoint, texSegment } from './schoolText';
import { type Pt, type SolutionStep, fitsNote } from './types';
import type { SchoolProof } from './schoolProof';
import { Division, LengthFact, HALF, QUARTER, MINUS_ONE, ZERO } from './schoolProofState';

/**
 * The length of any segment of a proof, derived from the figure's definition and the theorems a class knows
 * (equal triangles, similarity, shares of a segment, Pythagoras, medians, the cosine rule). A length
 * enters the proof's facts only here or through the figure's own seed (`schoolSeed.ts`).
 */

/*
 * The sentence of a segment `ab` found parallel to `a'b'` because both points divide the sides
 * `Oa'` and `Ob'` of one triangle in one ratio: the ratio, the angle at `O`, the criterion of
 * similarity by two sides and the angle between them, and the parallelism. Where the ratio is a
 * half the segment is a midline of the triangle. On opposite rays the angle at `O` is the same
 * as a vertical angle.
 */
function similarityNote(similarity: { origin: Pt; a: Pt; b: Pt; t: Rad }, a: Pt, b: Pt): string {
  const { origin: o, a: x, b: y, t } = similarity;
  const triangles = [
    displayName(o.name) + displayName(a.name) + displayName(b.name),
    displayName(o.name) + displayName(x.name) + displayName(y.name),
  ];
  if (radSign(t) > 0 && radEq(t, HALF)) {
    return tr('{{0}} и {{1}} — середины сторон {{2}} и {{3}} треугольника {{4}}, поэтому {{5}} — его средняя линия и {{5}} ∥ {{6}}.', [
      displayName(a.name),
      displayName(b.name),
      segmentTitle(o, x),
      segmentTitle(o, y),
      triangles[1],
      segmentTitle(a, b),
      segmentTitle(x, y),
    ]);
  }
  const ratio = radToPlain(radAbs(t));
  const angle =
    radSign(t) < 0
      ? tr('углы при вершине {{0}} равны как вертикальные', [displayName(o.name)])
      : tr('угол {{0}} общий', [displayName(o.name)]);
  return tr(
    '{{0}} : {{1}} = {{2}} : {{3}} = {{4}}, {{5}}, поэтому треугольники {{6}} и {{7}} подобны по двум сторонам и углу между ними, и {{8}} ∥ {{9}}.',
    [
      segmentTitle(o, a),
      segmentTitle(o, x),
      segmentTitle(o, b),
      segmentTitle(o, y),
      ratio,
      angle,
      triangles[0],
      triangles[1],
      segmentTitle(a, b),
      segmentTitle(x, y),
    ],
  );
}
export function lengthBetween(proof: SchoolProof, a: Pt, b: Pt): LengthFact {
  if (a.id === b.id) return { a, b, sq: RAD_ZERO, steps: [] };
  for (const [point, other] of [
    [a, b],
    [b, a],
  ]) {
    const alias = proof.state.aliases.get(point.id);
    if (alias) {
      const length = lengthBetween(proof, alias.point, other);
      return { a, b, sq: length.sq, steps: combineSteps(alias.steps, length.steps) };
    }
  }
  const key = proof.key(a, b),
    cached = proof.state.facts.get(key);
  if (cached) return cached;
  if (proof.visiting.has(key)) throw new SchoolProofError(tr('Для этой длины пока нет независимой цепочки школьных теорем.'));
  proof.visiting.add(key);
  try {
    const transfer = proof.state.transferredLengths.get(key);
    if (transfer) {
      const base = lengthBetween(proof, transfer.a, transfer.b);
      return proof.addFact(a, b, base.sq, combineSteps(transfer.steps, base.steps));
    }
    const proved = proof.recordedSimilarity(a, b);
    if (proved) {
      const [c, d] = proved.other.map((position) => proof.candidatesAt(position)[0]);
      // The other side of a similarity is no premise while it is itself being measured by this one.
      if (c && d && !proof.visiting.has(proof.key(c, d))) {
        const base = lengthBetween(proof, c, d),
          factor = radAbs(proved.k),
          sq = radMul(radSquare(factor), base.sq);
        const half = proved.entry.shared && proved.small && radEq(factor, HALF);
        const equal = radEq(factor, RAD_ONE);
        const step = equal
          ? proof.step(
              tr('Длина {{0}} из равенства треугольников', [segmentTitle(a, b)]),
              [`${texSegment(a, b)}=${texSegment(c, d)}=${rootValue(sq).tex}`],
              tr('Треугольники {{0}} и {{1}} равны (доказано выше), поэтому {{2}} = {{3}}.', [
                proved.entry.triangles[0],
                proved.entry.triangles[1],
                segmentTitle(a, b),
                segmentTitle(c, d),
              ]),
              [segmentCue(c, d), segmentCue(a, b, 'result')],
              { dependsOn: [proved.entry.step.id] },
            )
          : proof.step(
              tr('Длина {{0}} из подобия', [segmentTitle(a, b)]),
              [
                `${texSegment(a, b)}=${valueInContextTex(factor, 'factor')}\\,${texSegment(c, d)}=${productSubstitutionTex([factor, rootValue(base.sq)])}=${rootValue(sq).tex}`,
              ],
              half
                ? tr('{{0}} — средняя линия треугольника {{1}} (доказано выше), она равна половине {{2}}.', [
                    segmentTitle(a, b),
                    proved.entry.triangles[1],
                    segmentTitle(c, d),
                  ])
                : tr('Треугольники {{0}} и {{1}} подобны с коэффициентом {{2}} (доказано выше), поэтому {{3}} = {{2}}·{{4}}.', [
                    proved.entry.triangles[0],
                    proved.entry.triangles[1],
                    radToPlain(factor),
                    segmentTitle(a, b),
                    segmentTitle(c, d),
                  ]),
              [segmentCue(c, d), segmentCue(a, b, 'result')],
              { dependsOn: [proved.entry.step.id] },
            );
        return proof.addFact(a, b, sq, combineSteps(base.steps, [proved.entry.step], [step]));
      }
    }
    const similarity = proof.similarityOf(a, b);
    if (similarity) {
      const base = lengthBetween(proof, similarity.a, similarity.b),
        sq = radMul(radSquare(similarity.t), base.sq);
      const midline = radSign(similarity.t) > 0 && radEq(similarity.t, HALF);
      const o = similarity.origin,
        x = similarity.a,
        y = similarity.b;
      const ratioLine = `\\dfrac{${texSegment(o, a)}}{${texSegment(o, x)}}=\\dfrac{${texSegment(o, b)}}{${texSegment(o, y)}}=${radToTex(radAbs(similarity.t))}`;
      const lengthLine = `${texSegment(a, b)}=${valueInContextTex(radAbs(similarity.t), 'factor')}\\,${texSegment(x, y)}=${productSubstitutionTex([radAbs(similarity.t), rootValue(base.sq)])}=${rootValue(sq).tex}`;
      // A midline is cited by its theorem: the similarity of the triangles is not proved again for it.
      const step = midline
        ? proof.step(
            tr('Длина средней линии {{0}}', [segmentTitle(a, b)]),
            [ratioLine, lengthLine, `${texSegment(a, b)}\\parallel ${texSegment(x, y)}`],
            tr(
              '{{0}} и {{1}} — середины сторон {{2}} и {{3}} треугольника {{4}}. По теореме о средней линии {{5}} ∥ {{6}} и {{5}} равна половине {{6}}.',
              [
                displayName(a.name),
                displayName(b.name),
                segmentTitle(o, x),
                segmentTitle(o, y),
                `${displayName(o.name)}${displayName(x.name)}${displayName(y.name)}`,
                segmentTitle(a, b),
                segmentTitle(x, y),
              ],
            ),
            [segmentCue(x, y), segmentCue(a, b, 'result')],
          )
        : proof.step(
            tr('Длина {{0}} из подобия', [segmentTitle(a, b)]),
            [ratioLine, lengthLine, `${texSegment(a, b)}\\parallel ${texSegment(x, y)}`],
            similarityNote(similarity, a, b),
            [segmentCue(x, y), segmentCue(a, b, 'result')],
          );
      return proof.addFact(a, b, sq, combineSteps(base.steps, similarity.steps, [step]));
    }
    for (const [point, other] of [
      [a, b],
      [b, a],
    ])
      for (const division of [...proof.divisionOptions(point)].sort(
        (one, two) => Number(two.a.id === other.id || two.b.id === other.id) - Number(one.a.id === other.id || one.b.id === other.id),
      )) {
        // A division that ends at `other` comes first: a point halving two diagonals measures
        // `BO` as half of `BD₁`, not as a median of the triangle on the other diagonal.
        try {
          const endpoint = other.id === division.a.id ? ZERO : other.id === division.b.id ? RAD_ONE : null;
          const otherDivision = proof.state.divisions.get(other.id);
          const share =
            endpoint ??
            (otherDivision && otherDivision.a.id === division.a.id && otherDivision.b.id === division.b.id
              ? otherDivision.t
              : otherDivision && otherDivision.a.id === division.b.id && otherDivision.b.id === division.a.id
                ? radSub(RAD_ONE, otherDivision.t)
                : null);
          if (share !== null) {
            const base = lengthBetween(proof, division.a, division.b),
              factor = radAbs(radSub(division.t, share)),
              sq = radMul(radSquare(factor), base.sq);
            // The title names the segment it measures: a solution can state several such
            // lengths and «Длина части отрезка» tells the class which one about none of them.
            const step = proof.step(
              tr('Длина {{0}} на отрезке {{1}}', [segmentTitle(other, point), segmentTitle(division.a, division.b)]),
              [
                `${texSegment(other, point)}=${valueInContextTex(factor, 'factor')}\\,${texSegment(division.a, division.b)}=${productSubstitutionTex([factor, rootValue(base.sq)])}=${rootValue(sq).tex}`,
              ],
              endpoint !== null
                ? radEq(division.t, HALF)
                  ? tr('{{0}} — середина {{1}}{{2}}{{3}}, поэтому {{4}} равна половине {{1}}{{2}}.', [
                      displayName(point.name),
                      displayName(division.a.name),
                      displayName(division.b.name),
                      proof.state.givenPoints.has(point.id) ? tr(' по условию') : '',
                      segmentTitle(other, point),
                    ])
                  : tr('{{0}} — часть отрезка {{1}}: её длина равна произведению доли и длины всего отрезка.', [
                      segmentTitle(other, point),
                      segmentTitle(division.a, division.b),
                    ])
                : tr(
                    'Точки {{0}} и {{1}} лежат на отрезке {{2}}: расстояние между ними равно разности их расстояний от одного конца, то есть части длины {{2}}.',
                    [displayName(other.name), displayName(point.name), segmentTitle(division.a, division.b)],
                  ),
              [segmentCue(division.a, division.b), segmentCue(other, point, 'result')],
            );
            proof.state.shareSteps.add(step.id);
            return proof.addFact(a, b, sq, combineSteps(base.steps, division.steps, otherDivision?.steps ?? [], [step]));
          }
          /*
           * A right angle at an end of the segment the point divides: Pythagoras, not a
           * median formula.
           *
           * `AN` for `N` the midpoint of `CC₁` is the hypotenuse of the triangle `ACN`, and the
           * figure already says `CC₁ ⊥ CA`. The median-length formula is not in the programme
           * and needs the diagonal `AC₁` and the length `CC₁` beside the two legs — one more
           * derived length and a theorem the class has not been taught, to reach a number the
           * two legs give directly. It is asked before the three lengths of the general route
           * are, because those lengths are exactly what the shorter argument never needs.
           */
          const pythagorean = pythagoreanLength(proof, other, point, division);
          if (pythagorean) return proof.addFact(a, b, pythagorean.sq, pythagorean.steps);
          const direct = boxDiagonal(proof, a, b);
          if (direct) return proof.addFact(a, b, direct.sq, direct.steps);
          const first = lengthBetween(proof, other, division.a),
            second = lengthBetween(proof, other, division.b),
            base = lengthBetween(proof, division.a, division.b);
          if (vIsZero(vCross(vSub(other.position, division.a.position), vSub(division.b.position, division.a.position)))) {
            const share = radDiv(vDot(vSub(other.position, division.a.position), vSub(division.b.position, division.a.position)), base.sq);
            if (!share) throw new SchoolProofError(tr('Долю на прямой не удаётся выразить точно.'));
            const factor = radAbs(radSub(division.t, share)),
              sq = radMul(radSquare(factor), base.sq);
            // The positions on the line are the distances from `division.a` to the two points: on one side of it they subtract, on the two sides they add.
            const from = (p: Pt) => texSegment(division.a, p),
              whole = texSegment(division.a, division.b);
            const ofPoint = radAbs(division.t),
              ofOther = radAbs(share),
              opposite = radSign(division.t) * radSign(share) < 0,
              pointFarther = radSign(radSub(ofPoint, ofOther)) >= 0;
            const combined = opposite
              ? `${from(point)}+${from(other)}`
              : pointFarther
                ? `${from(point)}-${from(other)}`
                : `${from(other)}-${from(point)}`;
            const step = proof.step(
              tr('Длина {{0}} на прямой {{1}}', [segmentTitle(other, point), segmentTitle(division.a, division.b)]),
              [
                `${from(point)}=${valueInContextTex(ofPoint, 'factor')}\\,${whole},\\quad ${from(other)}=${valueInContextTex(ofOther, 'factor')}\\,${whole}`,
                `${texSegment(other, point)}=${combined}=${valueInContextTex(factor, 'factor')}\\,${whole}=${productSubstitutionTex([factor, rootValue(base.sq)])}=${rootValue(sq).tex}`,
              ],
              opposite
                ? tr(
                    'Точки {{0}} и {{1}} лежат на прямой {{2}} по разные стороны от {{3}}: расстояние между ними равно сумме расстояний от {{3}}.',
                    [displayName(point.name), displayName(other.name), segmentTitle(division.a, division.b), displayName(division.a.name)],
                  )
                : tr(
                    'Точки {{0}} и {{1}} лежат на прямой {{2}} по одну сторону от {{3}}: расстояние между ними равно разности расстояний от {{3}}.',
                    [displayName(point.name), displayName(other.name), segmentTitle(division.a, division.b), displayName(division.a.name)],
                  ),
              [segmentCue(division.a, division.b), segmentCue(other, point, 'result')],
            );
            return proof.addFact(a, b, sq, combineSteps(first.steps, second.steps, base.steps, division.steps, [step]));
          }
          const complement = radSub(RAD_ONE, division.t);
          /*
           * The median to the base of an isosceles triangle is its altitude, so the
           * Pythagorean theorem gives its length. The median-length formula is not in the
           * programme and is kept for the triangles that have no such shortcut; the
           * figures a regular polyhedron is made of (equilateral faces, isosceles sections)
           * all take this branch.
           */
          if (radEq(division.t, HALF) && radEq(first.sq, second.sq)) {
            const sq = radSub(first.sq, radMul(QUARTER, base.sq));
            const step = proof.step(
              tr('Высота равнобедренного треугольника'),
              [
                `${texSegment(other, division.a)}=${texSegment(other, division.b)},\\qquad ${texSegment(division.a, point)}=${texSegment(point, division.b)}=\\dfrac12 ${texSegment(division.a, division.b)}`,
                `${texSegment(other, point)}^2=${texSegment(other, division.a)}^2-\\dfrac14${texSegment(division.a, division.b)}^2`,
                ...substitutionLines(
                  `${texSegment(other, point)}^2`,
                  [substitutedTerm(first.sq), substitutedTerm(base.sq, radNeg(QUARTER))],
                  radToTex(sq),
                ),
                `${texSegment(other, point)}=${rootValue(sq).tex}`,
              ],
              tr(
                'В равнобедренном треугольнике медиана к основанию является высотой. Делим основание пополам и применяем теорему Пифагора: подставляем квадрат боковой стороны и четверть квадрата основания.',
              ),
              [
                segmentCue(other, division.a),
                segmentCue(other, division.b),
                segmentCue(division.a, division.b),
                segmentCue(other, point, 'result'),
              ],
              {
                group: {
                  code: 'isosceles-altitude',
                  plural: tr('Высоты равнобедренных треугольников'),
                  computation: `${point.id}|${radToTex(first.sq)}|${radToTex(base.sq)}`,
                },
              },
            );
            // The median is the altitude: this step also states the right angle at its foot, so a distance to the base reads it from here and does not prove it again from the lengths.
            proof.state.rightStated.push({ at: point, rays: [other, division.a], step });
            return proof.addFact(a, b, sq, combineSteps(first.steps, second.steps, base.steps, division.steps, [step]));
          }
          const equilateral = equilateralAngleLength(proof, other, point, division);
          if (equilateral) return proof.addFact(a, b, equilateral.sq, equilateral.steps);
          const sq = radSub(
            radAdd(radMul(complement, first.sq), radMul(division.t, second.sq)),
            radMul(radMul(division.t, complement), base.sq),
          );
          const name = texSegment(other, point);
          if (radEq(division.t, HALF)) {
            /*
             * The median-length formula stays for the triangles without a right angle or equal
             * sides: it is the cosine rule written twice over the shared side, and the note says so.
             */
            const step = proof.step(
              tr('Длина медианы {{0}}', [segmentTitle(other, point)]),
              [
                `${name}^{2}=\\dfrac{${texSegment(other, division.a)}^2+${texSegment(other, division.b)}^2}{2}-\\dfrac{${texSegment(division.a, division.b)}^2}{4}`,
                /*
                 * Each half of the substitution divides without stacking one bar over
                 * another: `first.sq` or `second.sq` coming out as a fraction (a ratio
                 * point with denominator 3 does this routinely) used to sit inside the
                 * outer `/2`, and `base.sq` inside the `/4`, three storeys of fraction
                 * either way. `quotientSubstitutionTex` (`./helpers`) makes the same
                 * `\\dfrac`-or-colon choice `ratioSubstitutionTex` already makes elsewhere.
                 */
                ...substitutionLines(
                  `${name}^{2}`,
                  [
                    { tex: quotientSubstitutionTex([substitutedTerm(first.sq), substitutedTerm(second.sq)], ['2']) },
                    { tex: quotientSubstitutionTex([{ tex: radToTex(base.sq) }], ['4']), negative: true },
                  ],
                  radToTex(sq),
                ),
                `${name}=${rootValue(sq).tex}`,
              ],
              tr(
                '{{0}} — середина {{1}}{{2}}{{3}}, поэтому {{4}} — медиана. Её длина: квадрат медианы равен половине суммы квадратов двух сторон минус четверть квадрата третьей. Эта формула следует из теоремы косинусов в двух треугольниках с общей стороной {{4}}: косинусы смежных углов при {{0}} противоположны.',
                [
                  displayName(point.name),
                  displayName(division.a.name),
                  displayName(division.b.name),
                  proof.state.givenPoints.has(point.id) ? tr(' по условию') : '',
                  segmentTitle(other, point),
                ],
              ),
              [
                segmentCue(other, division.a),
                segmentCue(other, division.b),
                segmentCue(division.a, division.b),
                segmentCue(other, point, 'result'),
              ],
            );
            return proof.addFact(a, b, sq, combineSteps(first.steps, second.steps, base.steps, division.steps, [step]));
          }
          /*
           * Any other point of the line: two cosine-rule steps, the way a class writes them.
           * The first finds the cosine of the angle at the end `division.a` from the big
           * triangle (all three sides are known). The second applies the cosine rule in the
           * small triangle, whose angle at `division.a` is that angle (the point lies on the
           * ray) or its supplement (the point lies beyond `division.a`). No parameter is
           * introduced: the share of the segment is written as the ratio of the division.
           */
          const oa = rootValue(first.sq),
            ab = rootValue(base.sq);
          const cosine =
            oa.exact && ab.exact
              ? radDiv(radMulRat(radSub(radAdd(first.sq, base.sq), second.sq), rat(1n, 2n)), radMul(oa.exact, ab.exact))
              : null;
          if (!cosine) throw new SchoolProofError(tr('Косинус угла не выражается в поддерживаемых точных числах.'));
          const behind = radSign(division.t) < 0,
            fraction = radAbs(division.t);
          const ak = rootValue(radMul(radSquare(fraction), base.sq));
          const cosineK = behind ? radNeg(cosine) : cosine;
          const big = [other, division.a, division.b].map((p) => displayName(p.name)).join(''),
            small = [other, division.a, point].map((p) => displayName(p.name)).join('');
          const bigTex = [other, division.a, division.b].map(texPoint).join('');
          const smallTex = [other, division.a, point].map(texPoint).join('');
          const oaTex = texSegment(other, division.a),
            abTex = texSegment(division.a, division.b),
            obTex = texSegment(other, division.b),
            akTex = texSegment(division.a, point);
          const cosineStep = proof.step(
            tr('Косинус угла {{0}} в треугольнике {{1}}', [displayName(division.a.name), big]),
            [
              `\\cos\\angle ${bigTex}=\\dfrac{${oaTex}^2+${abTex}^2-${obTex}^2}{2\\,${oaTex}\\cdot ${abTex}}`,
              `\\cos\\angle ${bigTex}=${quotientSubstitutionTex([substitutedTerm(first.sq), substitutedTerm(base.sq), substitutedTerm(second.sq, MINUS_ONE)], ['2', valueInContextTex(oa, 'factor'), valueInContextTex(ab, 'factor')])}=${radToTex(cosine)}`,
            ],
            tr('Теорема косинусов в треугольнике {{0}}: все три его стороны уже найдены.', [big]),
            [
              segmentCue(other, division.a),
              segmentCue(other, division.b),
              segmentCue(division.a, division.b),
              { kind: 'polygon', points: [other, division.a, division.b].map((p) => p.position), color: 'aux' },
            ],
          );
          const step = proof.step(
            tr('Длина {{0}} по теореме косинусов', [segmentTitle(other, point)]),
            [
              radIsOne(fraction)
                ? `${akTex}=${abTex}=${ak.tex}`
                : `${akTex}=${radToTex(fraction)}\\cdot ${abTex}=${productSubstitutionTex([fraction, ab])}=${ak.tex}`,
              `${name}^{2}=${oaTex}^2+${akTex}^2-2\\,${oaTex}\\cdot ${akTex}\\cdot\\cos\\angle ${smallTex}`,
              ...substitutionLines(
                `${name}^{2}`,
                [
                  substitutedTerm(first.sq),
                  substitutedTerm(radMul(radSquare(fraction), base.sq)),
                  { tex: productSubstitutionTex([radFromInt(2), oa, ak, cosineK]), negative: true },
                ],
                radToTex(sq),
              ),
              `${name}=${rootValue(sq).tex}`,
            ],
            behind
              ? tr(
                  'Теорема косинусов в треугольнике {{0}}. Точка {{1}} лежит на продолжении {{2}}{{3}} за {{3}}, поэтому углы {{4}} и {{5}} смежные и cos∠{{4}} = −cos∠{{5}}.',
                  [small, displayName(point.name), displayName(division.b.name), displayName(division.a.name), small, big],
                )
              : tr('Теорема косинусов в треугольнике {{0}}. Точка {{1}} лежит на луче {{2}}{{3}}, поэтому ∠{{4}} = ∠{{5}}.', [
                  small,
                  displayName(point.name),
                  displayName(division.a.name),
                  displayName(division.b.name),
                  small,
                  big,
                ]),
            [
              segmentCue(division.a, division.b),
              segmentCue(other, division.a),
              segmentCue(division.a, point),
              segmentCue(other, point, 'result'),
              { kind: 'polygon', points: [other, division.a, point].map((p) => p.position), color: 'aux' },
            ],
          );
          return proof.addFact(a, b, sq, combineSteps(first.steps, second.steps, base.steps, division.steps, [cosineStep, step]));
        } catch (error) {
          if (!(error instanceof SchoolProofError)) throw error;
        }
      }
    throw new SchoolProofError(
      tr(
        'Одну из необходимых вспомогательных длин пока не удалось вывести из размеров фигуры и заданных отношений. Уточните определение точек или выберите другой метод.',
      ),
    );
  } finally {
    proof.visiting.delete(key);
  }
}

/**
 * The length of a segment between two points of a cube or a box as the diagonal of the
 * rectangular box built on it, whose edges are parallel to the figure's: `KM² = x² + y² + z²`
 * with each dimension a share of an edge, the difference of the shares at which the two points
 * stand from one face. Both ends are vertices or points that divide a segment between vertices.
 * It stands for a chain of median lengths and cosine rules over lines through the two points.
 */
function boxDiagonal(proof: SchoolProof, a: Pt, b: Pt): { sq: Rad; steps: SolutionStep[] } | null {
  if (proof.templateId !== 'cube' && proof.templateId !== 'box') return null;
  const premises: SolutionStep[][] = [];
  for (const p of [a, b]) {
    if (proof.isNative(p)) continue;
    const division = proof.divisionOf(p);
    if (!division || !proof.isNative(division.a) || !proof.isNative(division.b)) return null;
    premises.push(division.steps);
  }
  const vertices = proof.nativeVertices,
    legs: { edge: [Pt, Pt]; share: [Rad, Rad]; ratio: Rad; length: LengthFact }[] = [];
  let flat: [Pt, Pt] | null = null;
  for (const axis of ['x', 'y', 'z'] as const) {
    const coordinates = vertices.map((v) => v.position[axis]);
    const low = coordinates.reduce((m, c) => (radSign(radSub(c, m)) < 0 ? c : m)),
      high = coordinates.reduce((m, c) => (radSign(radSub(c, m)) > 0 ? c : m));
    const span = radSub(high, low);
    const share = (p: Pt) => radDiv(radSub(p.position[axis], low), span);
    const [first, second] = [share(a), share(b)];
    if (!first || !second) return null;
    const ratio = radAbs(radSub(first, second));
    const edge = vertices.flatMap((u, i) =>
      vertices
        .slice(i + 1)
        .filter((w) =>
          (['x', 'y', 'z'] as const).every((k) =>
            k === axis ? !radEq(u.position[k], w.position[k]) : radEq(u.position[k], w.position[k]),
          ),
        )
        .map((w): [Pt, Pt] => [u, w]),
    )[0];
    if (!edge) return null;
    // Equal shares along one edge: both points lie in a plane parallel to a face and the box is a rectangle.
    if (radIsZero(ratio)) {
      flat = edge;
      continue;
    }
    legs.push({ edge, share: [first, second], ratio, length: lengthBetween(proof, edge[0], edge[1]) });
  }
  // A single dimension is a segment along an edge, which the shares of that edge measure without a diagonal.
  if (legs.length < 2) return null;
  const rectangle = legs.length === 2;
  const squares = legs.map((leg) => radMul(radSquare(leg.ratio), leg.length.sq));
  const sq = squares.reduce((sum, term) => radAdd(sum, term));
  const name = texSegment(a, b);
  const leg = (item: (typeof legs)[number]) => {
    const edge = texSegment(...item.edge);
    return radIsOne(item.ratio) ? edge : `\\left(${radToTex(item.ratio)}\\,${edge}\\right)`;
  };
  const solid = proof.templateId === 'cube' ? tr('куба') : tr('прямоугольного параллелепипеда');
  /*
   * The dimensions are not printed as lines of their own: the formula names each one as a
   * part of an edge, and the note says why that part is the dimension — the projections of
   * the two points on the edge divide it in the ratios the points were defined by.
   */
  const step = proof.step(
    rectangle
      ? tr('Длина {{0}} как диагонали прямоугольника', [segmentTitle(a, b)])
      : tr('Длина {{0}} как диагонали параллелепипеда', [segmentTitle(a, b)]),
    [
      `${name}^2=${legs.map((item) => `${leg(item)}^2`).join('+')}`,
      `${name}^2=${squares.map((term) => `\\left(${rootValue(term).tex}\\right)^2`).join('+')}=${radToTex(sq)}`,
      `${name}=${rootValue(sq).tex}`,
    ],
    rectangle
      ? tr(
          'Проекции {{0}} и {{1}} на ребро {{2}} совпадают, поэтому {{3}} — диагональ прямоугольника в плоскости, параллельной грани; его стороны параллельны рёбрам {{4}}. Квадрат диагонали равен сумме квадратов сторон. Сторона вдоль ребра — расстояние между проекциями точек на него: они делят ребро в известных отношениях.',
          [displayName(a.name), displayName(b.name), segmentTitle(...flat!), segmentTitle(a, b), solid],
        )
      : tr(
          '{{0}} — диагональ прямоугольного параллелепипеда, рёбра которого параллельны рёбрам {{1}}: квадрат диагонали равен сумме квадратов трёх измерений. Измерение вдоль ребра — расстояние между проекциями точек на него: они делят ребро в известных отношениях.',
          [segmentTitle(a, b), solid],
        ),
    [segmentCue(a, b, 'result'), ...legs.map((item) => segmentCue(item.edge[0], item.edge[1]))],
  );
  return { sq, steps: combineSteps(...premises, ...legs.map((item) => item.length.steps), [step]) };
}

/**
 * The lengths a step measures with, the shares of a segment among them (`CN = ½·CC₁`) folded
 * into the step: their lines open it and their sentences open its note, while the note keeps
 * within the budget. What does not fit stays a step of its own, as before.
 */
export function foldShares(
  proof: SchoolProof,
  facts: readonly LengthFact[],
  tail: string,
  /** Only the lines are folded, the sentences are left out: the formula of a share explains itself. */
  linesOnly = false,
): { lines: string[]; note: string; steps: SolutionStep[][]; folded: NonNullable<SolutionStep['folded']> } {
  const lines: string[] = [],
    leads: string[] = [],
    steps: SolutionStep[][] = [],
    folded: NonNullable<SolutionStep['folded']> = [];
  for (const fact of facts) {
    const share = fact.steps.at(-1),
      text = share && proof.state.shareSteps.has(share.id) && share.lines.length === 1 ? (share.note ?? '') : '';
    if (share && text && !linesOnly && fitsNote([...leads, text, tail].join(' '))) {
      lines.push(...share.lines);
      leads.push(text);
      steps.push(fact.steps.slice(0, -1));
      folded.push({ id: share.id, line: share.lines[0], sentence: text });
    } else if (share && text && linesOnly) {
      lines.push(...share.lines);
      steps.push(fact.steps.slice(0, -1));
      folded.push({ id: share.id, line: share.lines[0], sentence: '' });
    } else steps.push(fact.steps);
  }
  return { lines, note: [...leads, tail].join(' '), steps, folded };
}

/**
 * `other`–`point` by the cosine rule at a corner of an equilateral triangle of the figure,
 * the angle of which is 60° and not worked out from the sides.
 *
 * `point` divides a segment one end of which is `end`, and `other` is a vertex or divides a
 * segment from `end` too; both lie on the rays of the equilateral triangle's two sides out
 * of `end` (`L` on `CD` and `P₁` on `CB` of the face `BCD`), so `∠LCP₁` is the angle of the
 * face. The general cosine route finds that angle from three sides first — a step, a
 * length on the way and a cosine of `√3/2` or `1/2` at the end of them — to arrive at a
 * number the face already states.
 */
function equilateralAngleLength(proof: SchoolProof, other: Pt, point: Pt, division: Division): { sq: Rad; steps: SolutionStep[] } | null {
  for (const [end, far] of [
    [division.a, division.b],
    [division.b, division.a],
  ] as [Pt, Pt][]) {
    if (end.id === other.id || !proof.isNative(end) || !proof.isNative(far)) continue;
    // Where `other` stands on a ray out of `end`: a vertex of the figure, or a point dividing a segment from `end`.
    const rays: { far: Pt; steps: SolutionStep[] }[] = [];
    if (proof.isNative(other)) rays.push({ far: other, steps: [] });
    for (const option of proof.divisionOptions(other)) {
      const outward = option.a.id === end.id ? option.t : option.b.id === end.id ? radSub(RAD_ONE, option.t) : null;
      const edge = option.a.id === end.id ? option.b : option.b.id === end.id ? option.a : null;
      if (outward !== null && edge && proof.isNative(edge) && radSign(outward) > 0) rays.push({ far: edge, steps: option.steps });
    }
    const share = division.a.id === end.id ? division.t : radSub(RAD_ONE, division.t);
    if (radSign(share) <= 0) continue;
    for (const ray of rays) {
      if (ray.far.id === far.id) continue;
      try {
        const sides = [lengthBetween(proof, end, ray.far), lengthBetween(proof, end, far), lengthBetween(proof, ray.far, far)];
        if (!radEq(sides[0].sq, sides[1].sq) || !radEq(sides[1].sq, sides[2].sq)) continue;
        const near = lengthBetween(proof, other, end),
          along = lengthBetween(proof, end, point);
        const product = radSqrt(radMul(near.sq, along.sq));
        if (!product) continue;
        const sq = radSub(radAdd(near.sq, along.sq), product);
        // The coordinates certify the school derivation, they never replace it.
        if (!radEq(sq, vLenSq(vSub(other.position, point.position)))) continue;
        const hypotenuse = texSegment(other, point),
          face = [ray.far, end, far].map((p) => displayName(p.name)).join(''),
          corner = [other, end, point].map(texPoint).join('');
        const first = rootValue(near.sq),
          second = rootValue(along.sq);
        const note = tr(
          'Стороны треугольника {{0}} равны, поэтому он равносторонний и его углы равны 60°. Точка {{1}} лежит на {{2}}, точка {{3}} — на {{4}}, поэтому ∠{{5}} = ∠{{0}}. Теорема косинусов в треугольнике {{5}}.',
          [
            face,
            displayName(other.name),
            segmentTitle(end, ray.far),
            displayName(point.name),
            segmentTitle(end, far),
            [other, end, point].map((p) => displayName(p.name)).join(''),
          ],
        );
        const shares = foldShares(proof, [near, along], note);
        const step = proof.step(
          tr('Теорема косинусов в треугольнике {{0}}', [[other, end, point].map((p) => displayName(p.name)).join('')]),
          [
            ...shares.lines,
            `\\angle ${corner}=\\angle ${[ray.far, end, far].map(texPoint).join('')}=60^\\circ`,
            `${hypotenuse}^{2}=${texSegment(other, end)}^2+${texSegment(end, point)}^2-2\\,${texSegment(other, end)}\\cdot ${texSegment(end, point)}\\cdot\\cos 60^\\circ`,
            ...substitutionLines(
              `${hypotenuse}^{2}`,
              [
                substitutedTerm(near.sq),
                substitutedTerm(along.sq),
                { tex: productSubstitutionTex([radFromInt(2), first, second, HALF]), negative: true },
              ],
              radToTex(sq),
            ),
            `${hypotenuse}=${rootValue(sq).tex}`,
          ],
          shares.note,
          [
            segmentCue(end, other),
            segmentCue(end, point),
            segmentCue(other, point, 'result'),
            { kind: 'polygon', points: [ray.far, end, far].map((p) => p.position), color: 'aux' },
          ],
        );
        if (shares.folded.length > 0) step.folded = shares.folded;
        return {
          sq,
          steps: combineSteps(sides[0].steps, sides[1].steps, sides[2].steps, ray.steps, division.steps, ...shares.steps, [step]),
        };
      } catch (error) {
        if (!(error instanceof SchoolProofError)) throw error;
      }
    }
  }
  return null;
}

/**
 * The right angle at `end` between the edge `end`–`far` and the edge of the figure that
 * `other` lies on (`other` divides a segment one end of which is `end`): the angle of two
 * edges the figure itself makes perpendicular.
 */
function edgeRight(proof: SchoolProof, end: Pt, other: Pt, far: Pt): { steps: SolutionStep[]; edge: Pt } | null {
  for (const division of proof.divisionOptions(other)) {
    const edge = division.a.id === end.id ? division.b : division.b.id === end.id ? division.a : null;
    if (!edge || edge.id === far.id || !proof.isNative(edge)) continue;
    const right = proof.figureRight(end, edge, far);
    if (right) return { steps: combineSteps(division.steps, right), edge };
  }
  return null;
}

/**
 * `other`–`point` as the hypotenuse of a right triangle whose right angle is at an end of
 * the segment `point` divides, when the figure itself gives that angle (`figureRight`).
 * The premise is said inside the step when the note stays within the budget; otherwise it
 * keeps a step of its own, the way `footLine` does it.
 */
function pythagoreanLength(proof: SchoolProof, other: Pt, point: Pt, division: Division): { sq: Rad; steps: SolutionStep[] } | null {
  for (const [end, far] of [
    [division.a, division.b],
    [division.b, division.a],
  ] as [Pt, Pt][]) {
    if (end.id === other.id || far.id === other.id) continue;
    /*
     * `other` may itself stand on an edge out of `end`: the right angle between the two
     * edges is then the angle of the triangle, whichever points of them the legs end at
     * (`P₁` on `DA` and `M` on `DC` make the right triangle `P₁DM` out of the right
     * angle `ADC` of the face). Two lines perpendicular, so the angle is right on either
     * side of `end`, and no sign of a share matters.
     */
    const own = proof.figureRight(end, other, far);
    const along = own || proof.isNative(other) ? null : edgeRight(proof, end, other, far);
    const right = own ?? along?.steps;
    if (!right) continue;
    try {
      const leg = lengthBetween(proof, other, end),
        part = lengthBetween(proof, end, point);
      const sq = radAdd(leg.sq, part.sq);
      const hypotenuse = texSegment(other, point),
        triangle = [other, end, point].map((p) => displayName(p.name)).join('');
      const premise = right.at(-1)!;
      const lying = along
        ? tr('Точка {{0}} лежит на {{1}}, точка {{2}} — на {{3}}.', [
            displayName(other.name),
            segmentTitle(end, along.edge),
            displayName(point.name),
            segmentTitle(end, far),
          ]) + ' '
        : '';
      const note =
        lying +
        tr(
          '{{0}} Поэтому треугольник {{1}} прямоугольный с прямым углом при {{2}}: квадрат гипотенузы {{3}} равен сумме квадратов катетов.',
          [premise.note, triangle, displayName(end.name), segmentTitle(other, point)],
        );
      const folded = fitsNote(note);
      // A leg that is a share of a segment (`CN = ½·CC₁`) is said in this step's lines when the sentence still fits.
      const shares = folded ? foldShares(proof, [leg, part], note) : null;
      const step = proof.step(
        tr('Теорема Пифагора в треугольнике {{0}}', [triangle]),
        [
          ...(shares?.lines ?? []),
          ...(folded ? premise.lines : []),
          `${hypotenuse}^{2}=${texSegment(other, end)}^{2}+${texSegment(end, point)}^{2}`,
          ...substitutionLines(`${hypotenuse}^{2}`, [substitutedTerm(leg.sq), substitutedTerm(part.sq)], radToTex(sq)),
          `${hypotenuse}=${rootValue(sq).tex}`,
        ],
        shares?.note ??
          tr('Треугольник {{0}} прямоугольный с прямым углом при {{1}}: квадрат гипотенузы {{2}} равен сумме квадратов катетов.', [
            triangle,
            displayName(end.name),
            segmentTitle(other, point),
          ]),
        [
          { kind: 'polygon', points: [other, end, point].map((p) => p.position), color: 'aux' },
          segmentCue(other, end),
          segmentCue(end, point),
          segmentCue(other, point, 'result'),
        ],
      );
      if (shares && shares.folded.length > 0) step.folded = shares.folded;
      if (folded) proof.state.rightStated.push({ at: end, rays: [other, far], step });
      return { sq, steps: combineSteps(folded ? right.slice(0, -1) : right, ...(shares?.steps ?? [leg.steps, part.steps]), [step]) };
    } catch (error) {
      if (!(error instanceof SchoolProofError)) throw error;
    }
  }
  return null;
}
