import { tr } from '../i18n/messages';
import { displayName, radToTex, rootValue, valueInContextTex } from '../math/format';
import { quotientSubstitutionTex, ratioSubstitutionTex, signedSumTex, substitutedTerm, substitutionLines } from './helpers';
import {
  RAD_ZERO,
  type Rad,
  radAdd,
  radDiv,
  radEq,
  radFromInt,
  radIsZero,
  radMul,
  radNeg,
  radSign,
  radSub,
  RAD_ONE,
  radSquare,
} from '../math/rad';
import { vEq } from '../math/vec3';
import { SchoolProofError } from './schoolProofError';
import { combineSteps, segmentCue, segmentTitle, texPoint, texSegment } from './schoolText';
import { type Cue, type Pt, type SolutionStep, fitsNote } from './types';
import type { SchoolProof } from './schoolProof';
import { LengthFact, HALF, QUARTER, MINUS_ONE, radRatio } from './schoolProofState';
import { parseExact } from '../math/parse';
import { vLenSq, vMid, vSub } from '../math/vec3';

/**
 * The foot of the perpendicular from a point to a line and the distance, with the construction steps
 * that place the foot on the line and prove the height. Used by every argument about a distance to a line.
 */

export function footLine(
  proof: SchoolProof,
  point: Pt,
  a: Pt,
  b: Pt,
): { foot: Pt; height: LengthFact; steps: SolutionStep[]; positionSteps?: SolutionStep[] } {
  /*
   * Whether `a`–`b` already has a proven length before this call, resolved through
   * aliases the same way `length` itself resolves them. The "hypotenuse through area"
   * branch below reads this: a caller sometimes takes only the foot from one `footLine`
   * call and feeds it into a second one on the same segment — the segment is then
   * already proven, and re-deriving its square from `pa`/`pb` would restate a value the
   * class has already seen, under the letters swapped.
   */
  const baseKnown = proof.state.facts.has(proof.key(proof.canonicalPoint(a).point, proof.canonicalPoint(b).point));
  const base = proof.length(a, b);
  if (radIsZero(base.sq)) throw new SchoolProofError(tr('Точки прямой совпадают.'));
  if (point.id === a.id) return { foot: a, height: { a: point, b: a, sq: RAD_ZERO, steps: [] }, steps: base.steps };
  if (point.id === b.id) return { foot: b, height: { a: point, b: b, sq: RAD_ZERO, steps: [] }, steps: base.steps };
  /*
   * The apothem of a pyramid given by it is a given: the altitude of the lateral face is
   * not measured again through the lateral edges, which were never needed.
   */
  const apothemSq = givenApothemSq(proof, point, a, b);
  if (apothemSq) {
    const foot = proof.divide(a, b, HALF, 'H');
    const step = proof.step(
      tr('Апофема {{0}}', [segmentTitle(point, foot)]),
      [
        `${texSegment(point, a)}=${texSegment(point, b)},\\qquad ${texSegment(a, foot)}=${texSegment(foot, b)}=\\dfrac12 ${texSegment(a, b)}`,
        `${texSegment(point, foot)}\\perp ${texSegment(a, b)},\\qquad ${texSegment(point, foot)}=${rootValue(apothemSq).tex}`,
      ],
      tr(
        'Апофема {{0}} — высота боковой грани {{1}}, проведённая из вершины пирамиды. Боковые рёбра правильной пирамиды равны, поэтому грань равнобедренная, и эта высота делит основание {{2}} пополам. Длина апофемы задана условием.',
        [
          segmentTitle(point, foot),
          proof
            .written([point, a, b])
            .map((p) => displayName(p.name))
            .join(''),
          segmentTitle(a, b),
        ],
      ),
      [segmentCue(a, b), segmentCue(point, a), segmentCue(point, b), segmentCue(point, foot, 'result')],
      { defines: foot },
    );
    const steps = combineSteps(base.steps, [step]);
    proof.registerDivision(foot, a, b, HALF, undefined, steps, step);
    return { foot, height: proof.addFact(point, foot, apothemSq, steps), steps };
  }
  /*
   * The foot is an end of the line and the figure already gives the angle there.
   *
   * Reaching that conclusion through the converse Pythagorean theorem costs a
   * hypotenuse — a face or space diagonal derived for no other purpose — to reprove
   * what the template states. Asking before `pb` is derived is what keeps that step
   * out of the solution.
   */
  for (const [foot, other] of [
    [a, b],
    [b, a],
  ] as [Pt, Pt][]) {
    const rightAt = (lines: string[]): SolutionStep[] | null => proof.figureRightOnEdges(foot, point, other, lines);
    if (!rightAt([])) continue;
    const height = proof.length(point, foot);
    const premise = rightAt([`${texSegment(foot, point)}=${rootValue(height.sq).tex}`])!;
    const steps = combineSteps(height.steps, premise);
    return { foot, height: { a: point, b: foot, sq: height.sq, steps }, steps };
  }
  const pa = proof.length(point, a),
    pb = proof.length(point, b);
  const numerator = radSub(radAdd(pa.sq, base.sq), pb.sq);
  const t = radDiv(numerator, radMul(radFromInt(2), base.sq));
  if (!t) throw new SchoolProofError(tr('Основание перпендикуляра не выражается в поддерживаемых точных числах.'));
  const sq = radSub(pa.sq, radMul(radSquare(t), base.sq));
  if (radIsZero(sq)) {
    const step = proof.step(
      tr('Точка {{0}} на прямой {{1}}', [displayName(point.name), segmentTitle(a, b)]),
      [
        `${texSegment(point, a)}=${rootValue(pa.sq).tex},\\quad ${texSegment(point, b)}=${rootValue(pb.sq).tex},\\quad ${texSegment(a, b)}=${rootValue(base.sq).tex}`,
        `${texPoint(point)}\\in ${texSegment(a, b)}`,
      ],
      tr(
        'Из найденных длин следует, что сумма двух расстояний равна третьему. Значит, точка лежит на прямой и расстояние до неё равно нулю.',
      ),
      [segmentCue(a, b), { kind: 'point', at: point.position, label: displayName(point.name), color: 'result' }],
    );
    const steps = combineSteps(pa.steps, pb.steps, base.steps, [step]);
    return { foot: point, height: { a: point, b: point, sq, steps }, steps };
  }
  // A foot already on the page: another perpendicular onto this line lands at the same point.
  const again =
    !radIsZero(t) &&
    !radEq(t, RAD_ONE) &&
    proof.state.points.some((p) => {
      const d = proof.state.divisions.get(p.id);
      return (
        d &&
        ((d.a.id === a.id && d.b.id === b.id && radEq(d.t, t)) || (d.a.id === b.id && d.b.id === a.id && radEq(d.t, radSub(RAD_ONE, t))))
      );
    });
  const foot = radIsZero(t) ? a : radEq(t, RAD_ONE) ? b : proof.divide(a, b, t, 'H');
  const cues: Cue[] = [segmentCue(a, b), segmentCue(point, a), segmentCue(point, b), segmentCue(point, foot, 'result')];
  if (radEq(pa.sq, pb.sq)) {
    const step = proof.step(
      tr('Высота равнобедренного треугольника'),
      [
        `${texSegment(point, a)}=${texSegment(point, b)},\\qquad ${texSegment(a, foot)}=${texSegment(foot, b)}=\\dfrac12 ${texSegment(a, b)}`,
        `${texSegment(point, foot)}^2=${texSegment(point, a)}^2-\\dfrac14${texSegment(a, b)}^2`,
        ...substitutionLines(
          `${texSegment(point, foot)}^2`,
          [substitutedTerm(pa.sq), substitutedTerm(base.sq, radNeg(QUARTER))],
          radToTex(sq),
        ),
        `${texSegment(point, foot)}=${rootValue(sq).tex}`,
      ],
      tr(
        'В равнобедренном треугольнике медиана к основанию является высотой. Делим основание пополам и применяем теорему Пифагора: подставляем квадрат боковой стороны и четверть квадрата основания.',
      ),
      cues,
      {
        defines: foot,
        group: {
          code: 'isosceles-altitude',
          plural: tr('Высоты равнобедренных треугольников'),
          computation: `${foot.id}|${radToTex(pa.sq)}|${radToTex(base.sq)}`,
        },
      },
    );
    const steps = combineSteps(pa.steps, pb.steps, base.steps, [step]);
    proof.registerDivision(foot, a, b, HALF, undefined, steps, step);
    proof.state.rightStated.push({ at: foot, rays: [point, a], step });
    return { foot, height: proof.addFact(point, foot, sq, steps), steps };
  }
  if (radIsZero(t) || radEq(t, RAD_ONE)) {
    /*
     * The angle at the foot was already stated by the step that found a length (the median of an isosceles
     * triangle is its altitude; a leg of a right triangle the figure gives): the converse Pythagorean theorem
     * would prove the angle from a side that was computed with it. That step, with what it stands on, is the
     * whole argument.
     */
    const stated = proof.statedRight(foot, point, radIsZero(t) ? b : a);
    const holder = stated ? [pa, pb, base].find((fact) => fact.steps.some((item) => item.id === stated.id)) : undefined;
    if (holder) {
      const own = radIsZero(t) ? pa : pb;
      return { foot, height: own, steps: combineSteps(own.steps, holder.steps) };
    }
    const step = proof.step(
      tr('{{0}} ⊥ {{1}}', [segmentTitle(point, foot), segmentTitle(a, b)]),
      [`${texSegment(point, foot)}\\perp ${texSegment(a, b)},\\qquad ${texSegment(point, foot)}=${rootValue(sq).tex}`],
      tr(
        'Из трёх найденных сторон по обратной теореме Пифагора следует, что угол у основания прямой. Нужный перпендикуляр уже является стороной треугольника.',
      ),
      cues,
    );
    const steps = combineSteps(pa.steps, pb.steps, base.steps, [step]);
    return { foot, height: proof.addFact(point, foot, sq, steps), steps };
  }
  if (radEq(radAdd(pa.sq, pb.sq), base.sq)) {
    /*
     * When the figure already gives the right angle at `point`, the sum of squares is the
     * Pythagorean theorem and not a test of anything: the hypotenuse was derived with that
     * angle in hand, so the converse would prove the premise from its own consequence.
     */
    const right = proof.figureRight(point, a, b);
    // The premise is said inside this step when it fits the note budget; otherwise it stays a step of its own.
    const premise = right?.at(-1);
    const foldedNote = premise
      ? tr(
          '{{0}} Поэтому треугольник {{1}} прямоугольный: выражаем его площадь двумя способами — через катеты и через гипотенузу {{2}} с искомой высотой.',
          [
            premise.note,
            proof
              .written([point, a, b])
              .map((p) => displayName(p.name))
              .join(''),
            segmentTitle(a, b),
          ],
        )
      : '';
    const folded = Boolean(premise) && fitsNote(foldedNote);
    const given = right;
    const step = proof.step(
      tr('Высота {{0}} к гипотенузе {{1}} через площадь', [segmentTitle(point, foot), segmentTitle(a, b)]),
      [
        // The premise carries its numbers, like every other converse-Pythagorean step: the
        // two squares stood in letters and the hypotenuse then appeared as a radical in the
        // denominator below, with nothing in between saying what it was. The named square
        // leads so the rule, the substitution and the value take a line each — the shape
        // every other formula of the platform is written in, and each line fits the column.
        //
        // When the hypotenuse is already a proven length (`baseKnown`), that derivation
        // already stands as its own step elsewhere in the solution — under the same two
        // points, only spelled in the other order. Restating it here would prove the same
        // square a second time by a second route; the line below reads it as a check
        // against the known value instead of solving for it again.
        ...(folded ? premise!.lines : []),
        // With the right angle given the sum of squares is the Pythagorean theorem and finds the hypotenuse; without it the
        // hypotenuse was found independently and the sum is a check against it (the converse must not prove its own premise).
        ...(given && baseKnown
          ? []
          : given
            ? [
                `${texSegment(a, b)}^2=${texSegment(point, a)}^2+${texSegment(point, b)}^2`,
                ...substitutionLines(`${texSegment(a, b)}^2`, [substitutedTerm(pa.sq), substitutedTerm(pb.sq)], radToTex(base.sq)),
                `${texSegment(a, b)}=${rootValue(base.sq).tex}`,
              ]
            : [
                `${texSegment(point, a)}^2+${texSegment(point, b)}^2=${texSegment(a, b)}^2`,
                // The check closes on its own line: four equalities in one — the named sum, the
                // substitution, the value and the known square — ran past the 309 px column.
                ...substitutionLines(
                  `${texSegment(point, a)}^2+${texSegment(point, b)}^2`,
                  [substitutedTerm(pa.sq), substitutedTerm(pb.sq)],
                  radToTex(base.sq),
                ),
                `${radToTex(base.sq)}=${texSegment(a, b)}^2`,
              ]),
        `\\dfrac12${texSegment(point, a)}\\cdot ${texSegment(point, b)}=\\dfrac12${texSegment(a, b)}\\cdot ${texSegment(point, foot)}`,
        `${texSegment(point, foot)}=${ratioSubstitutionTex([rootValue(pa.sq), rootValue(pb.sq)], rootValue(base.sq))}=${rootValue(sq).tex}`,
      ],
      given
        ? folded
          ? foldedNote
          : tr(
              'Угол при вершине {{0}} прямой, поэтому треугольник {{1}} прямоугольный. Выражаем его площадь двумя способами: через катеты и через гипотенузу {{2}} с искомой высотой.',
              [
                displayName(point.name),
                proof
                  .written([point, a, b])
                  .map((p) => displayName(p.name))
                  .join(''),
                segmentTitle(a, b),
              ],
            )
        : tr(
            'Сумма квадратов двух других сторон равна квадрату уже найденной стороны {{0}}, значит, угол при вершине {{1}} прямой. Выражаем площадь этого прямоугольного треугольника двумя способами: через катеты и через гипотенузу с искомой высотой.',
            [segmentTitle(a, b), displayName(point.name)],
          ),
      cues,
    );
    const steps = combineSteps(pa.steps, pb.steps, base.steps, folded ? right!.slice(0, -1) : (given ?? []), [step]);
    const position = footPosition(
      proof,
      point,
      a,
      b,
      foot,
      t,
      footRatioLines(a, b, foot, point, t, pa, base),
      tr(
        'В прямоугольном треугольнике квадрат катета равен произведению гипотенузы на проекцию катета. Это следует из подобия треугольников, полученных высотой.',
      ),
      cues,
      again,
    );
    proof.registerDivision(foot, a, b, t, undefined, combineSteps(steps, [position]), position);
    const positionSteps = combineSteps(pa.steps, pb.steps, base.steps, [position]);
    return { foot, height: proof.addFact(point, foot, sq, combineSteps(positionSteps, steps)), steps, positionSteps };
  }
  if (radEq(pa.sq, base.sq) || radEq(pb.sq, base.sq)) {
    const equalAtA = radEq(pa.sq, base.sq),
      other = equalAtA ? b : a,
      apex = equalAtA ? a : b;
    const short = equalAtA ? pb : pa,
      middle = proof.divide(point, other, HALF, 'M');
    const altitudeSq = radSub(base.sq, radMul(radRatio(1, 4), short.sq));
    // The base midpoint and a segment label occupy the same place. Its named
    // endpoints already identify the base; reserve that location for the midpoint.
    const areaCues: Cue[] = [
      ...cues.map((cue) =>
        cue.kind === 'segment' &&
        ((vEq(cue.from, point.position) && vEq(cue.to, other.position)) || (vEq(cue.to, point.position) && vEq(cue.from, other.position)))
          ? { ...cue, label: undefined }
          : cue,
      ),
      segmentCue(apex, middle),
      { kind: 'point', at: middle.position, label: displayName(middle.name), color: 'aux' },
    ];
    const step = proof.step(
      tr('Высота через площадь равнобедренного треугольника'),
      [
        `${texSegment(apex, point)}=${texSegment(apex, other)},\\qquad ${texSegment(point, middle)}=${texSegment(middle, other)}=\\dfrac12${texSegment(point, other)}`,
        // Same rule as everywhere: the two squares are substituted before the altitude is
        // answered, because they were derived several steps back and stand nowhere near.
        `${texSegment(apex, middle)}^2=${texSegment(apex, point)}^2-\\dfrac14${texSegment(point, other)}^2`,
        ...substitutionLines(
          `${texSegment(apex, middle)}^2`,
          [substitutedTerm(base.sq), substitutedTerm(short.sq, radNeg(QUARTER))],
          radToTex(altitudeSq),
        ),
        `S=\\dfrac12${texSegment(point, other)}\\cdot ${texSegment(apex, middle)}=\\dfrac12${texSegment(a, b)}\\cdot ${texSegment(point, foot)}`,
        `${texSegment(point, foot)}=${ratioSubstitutionTex([rootValue(short.sq), rootValue(altitudeSq)], rootValue(base.sq))}=${rootValue(sq).tex}`,
      ],
      tr(
        'Сначала проводим медиану к основанию равнобедренного треугольника: она является высотой. По теореме Пифагора находим её длину. Затем выражаем площадь через эту высоту и через искомую высоту к другой стороне.',
      ),
      areaCues,
    );
    const steps = combineSteps(pa.steps, pb.steps, base.steps, [step]);
    const position = footPosition(
      proof,
      point,
      a,
      b,
      foot,
      t,
      footProjectionLines(a, b, foot, point, t, pa, pb, base),
      tr('Проекцию {{0}} на прямую {{1}} находим по теореме косинусов в треугольнике {{2}}.', [
        segmentTitle(point, a),
        segmentTitle(a, b),
        proof
          .written([point, a, b])
          .map((p) => displayName(p.name))
          .join(''),
      ]),
      cues,
      again,
    );
    const positionSteps = combineSteps(pa.steps, pb.steps, base.steps, [position]);
    proof.registerDivision(foot, a, b, t, undefined, positionSteps, position);
    return { foot, height: proof.addFact(point, foot, sq, combineSteps(positionSteps, steps)), steps, positionSteps };
  }
  const step = footPosition(
    proof,
    point,
    a,
    b,
    foot,
    t,
    footProjectionLines(a, b, foot, point, t, pa, pb, base),
    tr('Проекцию {{0}} на прямую {{1}} находим по теореме косинусов в треугольнике {{2}}.', [
      segmentTitle(point, a),
      segmentTitle(a, b),
      proof
        .written([point, a, b])
        .map((p) => displayName(p.name))
        .join(''),
    ]),
    cues,
    again,
  );
  const premises = combineSteps(pa.steps, pb.steps, base.steps, [step]);
  proof.registerDivision(foot, a, b, t, undefined, premises, step);
  const heightStep = proof.step(
    tr('Теорема Пифагора'),
    [
      `${texSegment(point, foot)}^2=${texSegment(point, a)}^2-${texSegment(a, foot)}^2`,
      ...substitutionLines(
        `${texSegment(point, foot)}^2`,
        [substitutedTerm(pa.sq), substitutedTerm(radMul(radSquare(t), base.sq), MINUS_ONE)],
        radToTex(sq),
      ),
      `${texSegment(point, foot)}=${rootValue(sq).tex}`,
    ],
    tr('Перпендикуляр и проекция образуют катеты прямоугольного треугольника.'),
    [segmentCue(point, a), segmentCue(a, foot), segmentCue(point, foot, 'result')],
  );
  const height = proof.addFact(point, foot, sq, combineSteps(premises, [heightStep]));
  return { foot, height, steps: height.steps };
}

/**
 * The position of a foot as a share of its line, from the right triangle on the perpendicular:
 * `AH/AB = PA²/AB²` (the leg squared is the hypotenuse times its projection).
 */
function footRatioLines(a: Pt, b: Pt, foot: Pt, point: Pt, t: Rad, pa: LengthFact, base: LengthFact): string[] {
  const ratio = `\\dfrac{${texSegment(a, foot)}}{${texSegment(a, b)}}`;
  const substituted = quotientSubstitutionTex([substitutedTerm(pa.sq)], [radToTex(base.sq)]);
  // A quotient of two lengths already found substitutes into a number outright, and the number is the share itself.
  return substituted === radToTex(t)
    ? [`${ratio}=\\dfrac{${texSegment(point, a)}^2}{${texSegment(a, b)}^2}=${radToTex(t)}`]
    : [`${ratio}=\\dfrac{${texSegment(point, a)}^2}{${texSegment(a, b)}^2}`, `${ratio}=${substituted}=${radToTex(t)}`];
}

/**
 * The projection of `PA` on the line `AB`: `AH = |PA² + AB² − PB²| / (2·AB)`, the cosine rule
 * in the triangle `PAB` times `PA`. The sign of the numerator says on which side of `A` the
 * foot lies, and the note then names that side in words; no parameter is introduced.
 */
function footProjectionLines(a: Pt, b: Pt, foot: Pt, point: Pt, t: Rad, pa: LengthFact, pb: LengthFact, base: LengthFact): string[] {
  const head = texSegment(a, foot);
  const terms = [substitutedTerm(pa.sq), substitutedTerm(base.sq), substitutedTerm(pb.sq, MINUS_ONE)];
  const length = rootValue(radMul(radSquare(t), base.sq));
  return [
    `${head}=\\dfrac{\\left|${texSegment(point, a)}^2+${texSegment(a, b)}^2-${texSegment(point, b)}^2\\right|}{2\\,${texSegment(a, b)}}`,
    `${head}=${quotientSubstitutionTex([{ tex: `\\left|${signedSumTex(terms)}\\right|` }], ['2', valueInContextTex(rootValue(base.sq), 'factor')])}=${length.tex}`,
  ];
}

function footPosition(
  proof: SchoolProof,
  point: Pt,
  a: Pt,
  b: Pt,
  foot: Pt,
  t: Rad,
  lines: string[],
  note: string,
  cues: Cue[],
  again = false,
): SolutionStep {
  // Where the foot lies, with the reason the numerator of the projection and the lengths give.
  const triangle = proof
    .written([point, a, b])
    .map((p) => displayName(p.name))
    .join('');
  const names = [displayName(foot.name), displayName(a.name), displayName(b.name), triangle];
  const location =
    radSign(t) < 0
      ? tr('Числитель отрицателен — угол {{1}} треугольника {{3}} тупой, поэтому {{0}} лежит на продолжении {{1}}{{2}} за {{1}}.', names)
      : radSign(radSub(t, RAD_ONE)) > 0
        ? tr(
            'Угол {{1}} треугольника {{3}} острый, но {{1}}{{0}} больше {{1}}{{2}}, поэтому {{0}} лежит на продолжении {{1}}{{2}} за {{2}}.',
            names,
          )
        : tr(
            'Числитель положителен — угол {{1}} треугольника {{3}} острый, и {{1}}{{0}} меньше {{1}}{{2}}: {{0}} лежит между {{1}} и {{2}}.',
            names,
          );
  /*
   * Another perpendicular onto the same line lands at a foot that is already on the page: the
   * dihedral angle of two faces drops one perpendicular from each, and both reach the same
   * point of the edge. The second position is a fact of its own — «CH ⊥ AM» is what the right
   * triangle on it stands on — and `dropRepeatedSteps` removed it as a repeat of the first one
   * because the last lines agree, so it is stated under a title that says what it adds.
   */
  return proof.step(
    again
      ? tr('Перпендикуляр из {{0}} на {{1}} тоже попадает в {{2}}', [displayName(point.name), segmentTitle(a, b), displayName(foot.name)])
      : tr('Основание перпендикуляра из {{0}} на {{1}}', [displayName(point.name), segmentTitle(a, b)]),
    [...lines],
    again
      ? tr(
          '{{0}} Получаем то же положение, что и для первого перпендикуляра, поэтому {{1}} — основание и этого перпендикуляра: {{2}} ⊥ {{3}}.',
          [note, displayName(foot.name), segmentTitle(point, foot), segmentTitle(a, b)],
        )
      : tr('{{0}} {{1}} — основание перпендикуляра из {{2}} на прямую {{3}}. {{4}}', [
          note,
          displayName(foot.name),
          displayName(point.name),
          segmentTitle(a, b),
          location,
        ]),
    [{ kind: 'point', at: foot.position, label: displayName(foot.name), color: 'result' }, ...cues, segmentCue(a, foot, 'result')],
    { defines: foot },
  );
}

/** The squared apothem when the task gives it and `point`–`a`/`b` are the apex and a side of the base. */
function givenApothemSq(proof: SchoolProof, point: Pt, a: Pt, b: Pt): Rad | null {
  const template = proof.state.source.template!;
  if (template.id !== 'pyramid' || template.params.heightMode !== 'apothem' || !template.params.apothem) return null;
  const n = Number(template.params.n),
    apex = proof.nativeVertices[n];
  const first = proof.nativeVertices.findIndex((p) => p.id === a.id),
    second = proof.nativeVertices.findIndex((p) => p.id === b.id);
  if (
    !apex ||
    apex.id !== point.id ||
    first < 0 ||
    second < 0 ||
    first >= n ||
    second >= n ||
    ((first - second + n) % n !== 1 && (second - first + n) % n !== 1)
  )
    return null;
  const value = parseExact(template.params.apothem);
  if (!value) return null;
  const sq = radMul(value, value);
  return radEq(sq, vLenSq(vSub(point.position, vMid(a.position, b.position)))) ? sq : null;
}
