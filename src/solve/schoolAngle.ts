import { tr } from '../i18n/messages';
import { footOnLine } from '../geometry/section';
import { displayName, preferredAngle, radToTex, rootValue, valueInContextTex } from '../math/format';
import {
  type Rad,
  radAbs,
  radAdd,
  radDiv,
  radEq,
  radFromInt,
  radIsZero,
  radMul,
  radMulRat,
  radSign,
  radSub,
  radSquare as square,
} from '../math/rad';
import { rat } from '../math/rational';
import { vCross, vEq, vIsZero, vParallel, vSub } from '../math/vec3';
import { angleFromValue, tangentLines, tangentNote, divideByRoot, divideRoots, quotientSubstitutionTex, substitutedTerm } from './helpers';
import { SchoolProof } from './schoolProof';
import { type LengthFact } from './schoolProofState';
import { SchoolProofError } from './schoolProofError';
import { printedShape } from './schoolFinish';
import { type Cue, type Pt, type SolutionStep } from './types';
import { polygonTitle, polygonPlain, combineSteps, segmentCue, segmentTitle, texPoint, texSegment } from './schoolText';
import { parallelByFaces, homothetyDirection, sameLine, nativeParallel } from './schoolParallel';
import { verticalHeight, basePerpendicular } from './schoolProjection';
import { Candidates } from './schoolChoose';

/**
 * The angle between lines of the figure: a triangle's angle by its sides, two lines realised at a common point, and
 * parallelism established as an angle of zero when the figure does not give it (`schoolParallel.ts`).
 */

/**
 * The letter an angle is called by. The angle the task asks for is φ; an argument that needs a
 * second angle on the way (the angle of a line with the normal of a plane, whose complement is
 * the one asked for) calls that one θ, so the two never share a symbol in one solution.
 */
export interface AngleName {
  tex: string;
  plain: string;
}
const PHI: AngleName = { tex: '\\varphi', plain: 'φ' };
export const THETA: AngleName = { tex: '\\theta', plain: 'θ' };

const ZERO = radFromInt(0);
const TWO = radFromInt(2);
const MINUS_ONE = radFromInt(-1);
interface AngleResult {
  answer: string;
  steps: SolutionStep[];
  cosSq: Rad | null;
  cues: Cue[];
  setupSteps?: SolutionStep[];
  supplementary?: boolean;
  rays?: [Pt, Pt];
}

/*
 * The angle at `origin` when the figure gives a right angle at one of the other two
 * vertices: a ratio of two sides instead of the cosine rule over three.
 *
 * «Двугранный угол при основании правильной пирамиды» ended on
 * `cos φ = (OH² + SH² − OS²)/(2·OH·SH)` although the same solution had already stated
 * `SO ⊥ (ABC)` — and in a right triangle a teacher writes `cos φ = OH/SH`. The third side
 * is not merely redundant there: it is the one length the shorter argument never needs, so
 * it is asked for only after this route has been refused. The leg written out follows
 * «Угол прямой с её проекцией» — the substitution is shown unless one of the two lengths
 * is a fraction of its own, which would stack one bar over another, or unless it already
 * coincides with the answer and has nothing to show between the letters and it.
 */
function rightTriangleAngle(
  proof: SchoolProof,
  origin: Pt,
  a: Pt,
  b: Pt,
  first: LengthFact,
  second: LengthFact,
  name: AngleName = PHI,
): AngleResult | null {
  for (const [vertex, adjacent, hypotenuse, far] of [
    [a, first, second, b],
    [b, second, first, a],
  ] as const) {
    // The hypotenuse is the longest side: a premise that says otherwise is about another
    // configuration than the one these three lengths describe.
    if (radSign(radSub(hypotenuse.sq, adjacent.sq)) <= 0) continue;
    const stated = proof.statedRight(vertex, origin, far);
    const premise = stated ? [stated] : proof.figureRight(vertex, origin, far);
    if (!premise) continue;
    const leg = rootValue(adjacent.sq),
      hypotenuseValue = rootValue(hypotenuse.sq);
    const cosine = divideRoots(leg, hypotenuseValue);
    const ratio = `\\dfrac{${leg.tex}}{${hypotenuseValue.tex}}`;
    const written = [leg.tex, hypotenuseValue.tex].every((part) => !part.includes('\\dfrac')) && ratio !== cosine.tex;
    /*
     * A hypotenuse that is only the diagonal of a prism or of its lateral face, found for this
     * angle and for nothing else, is written in the cosine itself: `cos φ = DB/√(DB²+BB₁²)`.
     * The leg and the other leg are the two sides of the right angle, so the Pythagorean theorem
     * the diagonal's own step would print is said in the line that uses it.
     */
    const prismDiagonal = ['prism-diagonal', 'lateral-face-diagonal'].includes(hypotenuse.steps.at(-1)?.group?.code ?? '');
    const opposite = prismDiagonal ? proof.length(vertex, far) : null;
    const inline = opposite && radEq(hypotenuse.sq, radAdd(adjacent.sq, opposite.sq)) ? opposite : null;
    const cues: Cue[] = [
      segmentCue(origin, a, 'a'),
      segmentCue(origin, b, 'b'),
      { kind: 'point', at: origin.position, label: displayName(origin.name), color: 'aux' },
      { kind: 'angle', at: origin.position, toward1: a.position, toward2: b.position, color: 'result', label: name.plain },
    ];
    const adjacentTex = texSegment(origin, vertex),
      hypotenuseTex = texSegment(origin, far);
    const step = proof.step(
      tr('Косинус угла в прямоугольном треугольнике {{0}}', [polygonTitle([a, origin, b])]),
      [
        `${name.tex}=\\angle ${texPoint(a)}${texPoint(origin)}${texPoint(b)}`,
        ...(inline
          ? [
              `\\cos${name.tex}=\\dfrac{${adjacentTex}}{${hypotenuseTex}}=\\dfrac{${adjacentTex}}{\\sqrt{${adjacentTex}^2+${texSegment(vertex, far)}^2}}`,
              `\\cos${name.tex}=\\dfrac{${leg.tex}}{\\sqrt{${radToTex(adjacent.sq)}+${radToTex(inline.sq)}}}=\\dfrac{${leg.tex}}{${hypotenuseValue.tex}}${ratio === cosine.tex ? '' : `=${cosine.tex}`}`,
            ]
          : [`\\cos${name.tex}=\\dfrac{${adjacentTex}}{${hypotenuseTex}}${written ? `=${ratio}` : ''}=${cosine.tex}`]),
        ...(name === PHI ? tangentLines('arccos', cosine) : []),
      ],
      (inline
        ? tr(
            'Прямой угол стоит при вершине {{0}}, поэтому треугольник прямоугольный, а его гипотенуза по теореме Пифагора равна √({{1}}² + {{2}}²). Косинус острого угла в нём — отношение прилежащего катета к гипотенузе.',
            [displayName(vertex.name), segmentTitle(origin, vertex), segmentTitle(vertex, far)],
          )
        : tr(
            'Прямой угол стоит при вершине {{0}}, поэтому треугольник прямоугольный. Косинус острого угла в нём — отношение прилежащего катета к гипотенузе.',
            [displayName(vertex.name)],
          )) + (name === PHI ? tangentNote('arccos', cosine) : ''),
      cues,
    );
    const viaCosine: AngleResult = {
      answer: `${name.tex} = ${angleFromValue('arccos', cosine).tex}`,
      cosSq: radDiv(adjacent.sq, hypotenuse.sq),
      cues,
      steps: inline
        ? combineSteps(adjacent.steps, inline.steps, premise, [step])
        : combineSteps(first.steps, second.steps, premise, [step]),
    };
    /*
     * An answer written with arctg (`preferredAngle`) is argued by the tangent of the same right
     * triangle when the second leg is shorter to find than the cosine route plus its bridge to the
     * tangent: tg = opposite leg : adjacent leg. The cosine route, closed by `tangentLines`, stays
     * when it prints fewer steps.
     */
    if (name !== PHI || !cosine.exact || preferredAngle('arccos', cosine.exact).fn !== 'arctg') return viaCosine;
    try {
      const opposite = proof.length(vertex, far);
      const rise = rootValue(opposite.sq),
        tangent = divideRoots(rise, leg);
      const tangentRatio = `\\dfrac{${rise.tex}}{${leg.tex}}`;
      const tangentWritten = [rise.tex, leg.tex].every((part) => !part.includes('\\dfrac')) && tangentRatio !== tangent.tex;
      const tangentStep = proof.step(
        tr('Тангенс угла в прямоугольном треугольнике {{0}}', [polygonTitle([a, origin, b])]),
        [
          `${name.tex}=\\angle ${texPoint(a)}${texPoint(origin)}${texPoint(b)}`,
          `\\operatorname{tg}${name.tex}=\\dfrac{${texSegment(vertex, far)}}{${texSegment(origin, vertex)}}${tangentWritten ? `=${tangentRatio}` : ''}=${tangent.tex}`,
        ],
        tr(
          'Прямой угол стоит при вершине {{0}}, поэтому треугольник прямоугольный. Тангенс острого угла в нём — отношение противолежащего катета к прилежащему.',
          [displayName(vertex.name)],
        ),
        cues,
      );
      const viaTangent: AngleResult = { ...viaCosine, steps: combineSteps(first.steps, opposite.steps, premise, [tangentStep]) };
      const tangentCost = printedShape(proof, viaTangent.steps),
        cosineCost = printedShape(proof, viaCosine.steps);
      return tangentCost.steps < cosineCost.steps ||
        (tangentCost.steps === cosineCost.steps && tangentCost.constructed <= cosineCost.constructed)
        ? viaTangent
        : viaCosine;
    } catch (error) {
      if (!(error instanceof SchoolProofError)) throw error;
      return viaCosine;
    }
  }
  return null;
}
export function triangleAngle(proof: SchoolProof, origin: Pt, a: Pt, b: Pt, acute: boolean, name: AngleName = PHI): AngleResult {
  if ((a.id === b.id || proof.canonicalPoint(a).point.id === proof.canonicalPoint(b).point.id) && !vEq(origin.position, a.position)) {
    const alias = a.id === b.id ? [] : combineSteps(proof.canonicalPoint(a).steps, proof.canonicalPoint(b).steps);
    return {
      answer: `${name.tex} = 0^\\circ`,
      steps: alias,
      cosSq: radFromInt(1),
      cues: [segmentCue(origin, a, 'result')],
      setupSteps: [],
      supplementary: false,
      rays: [a, b],
    };
  }
  const first = proof.length(origin, a),
    second = proof.length(origin, b);
  if (radIsZero(first.sq) || radIsZero(second.sq)) throw new SchoolProofError(tr('Одна из сторон угла выродилась в точку.'));
  const right = rightTriangleAngle(proof, origin, a, b, first, second, name);
  if (right) return right;
  const opposite = proof.length(a, b);
  const raw = radSub(radAdd(first.sq, second.sq), opposite.sq);
  const denominator = radMul(radFromInt(4), radMul(first.sq, second.sq));
  const cosine = divideByRoot(acute ? radAbs(raw) : raw, rootValue(denominator));
  const originalCosine = divideByRoot(raw, rootValue(denominator));
  const collinear = radEq(square(raw), denominator);
  /*
   * Collinear rays make no angle to mark and no acute angle to look for: the lines are
   * parallel or one line, whichever way the rays point. The opposite ray of a straight
   * angle is the first ray itself — built, it landed on a vertex under a second name and
   * «the acute angle» between a ray and itself was labelled φ on the drawing.
   */
  const supplementary = acute && radSign(raw) < 0 && !collinear;
  // The angle between the rays is θ wherever it is not the answer φ itself.
  if (name !== PHI && supplementary) throw new SchoolProofError(tr('Угол с нормалью оказался тупым: берётся смежный угол.'));
  const angleName = supplementary || (acute && radSign(raw) < 0) ? '\\theta' : name.tex;
  const originalCues: Cue[] = [
    segmentCue(origin, a, 'a'),
    segmentCue(origin, b, 'b'),
    { kind: 'point', at: origin.position, label: displayName(origin.name), color: 'aux' },
    ...(collinear
      ? []
      : [
          {
            kind: 'angle',
            at: origin.position,
            toward1: a.position,
            toward2: b.position,
            color: 'result',
            label: supplementary ? 'θ' : name.plain,
          } as Cue,
        ]),
  ];
  const step = proof.step(
    collinear
      ? tr('Коллинеарные лучи {{0}} и {{1}}', [segmentTitle(origin, a), segmentTitle(origin, b)])
      : tr('Теорема косинусов в треугольнике {{0}}', [polygonTitle([a, origin, b])]),
    [
      // The angle of the triangle is named first: it is the angle the lines make, or its supplement when `angleName` is θ.
      ...(collinear ? [] : [`${angleName}=\\angle ${texPoint(a)}${texPoint(origin)}${texPoint(b)}`]),
      `\\cos${angleName}=\\dfrac{${texSegment(origin, a)}^2+${texSegment(origin, b)}^2-${texSegment(a, b)}^2}{2\\,${texSegment(origin, a)}\\cdot ${texSegment(origin, b)}}`,
      `\\cos${angleName}=${quotientSubstitutionTex(
        [substitutedTerm(first.sq), substitutedTerm(second.sq), substitutedTerm(opposite.sq, MINUS_ONE)],
        ['2', valueInContextTex(rootValue(first.sq), 'factor'), valueInContextTex(rootValue(second.sq), 'factor')],
      )}`,
      `\\cos${angleName}=${originalCosine.tex}`,
      ...(supplementary || name !== PHI ? [] : tangentLines('arccos', cosine)),
    ],
    (collinear
      ? tr(
          'Найденные длины дают равенство в неравенстве треугольника, поэтому лучи лежат на одной прямой. Угол между лучами равен нулю или 180°, а прямые, на которых они лежат, параллельны или совпадают: угол между ними равен нулю.',
        )
      : tr(
          'По теореме косинусов находим косинус угла между двумя сторонами треугольника. Положительный косинус означает острый угол, нулевой — прямой, отрицательный — тупой.',
        )) + (supplementary || name !== PHI ? '' : tangentNote('arccos', cosine)),
    originalCues,
  );
  let rays: [Pt, Pt] = [a, b],
    cues = originalCues,
    setupSteps: SolutionStep[] = [],
    conclusion: SolutionStep[] = [];
  if (supplementary) {
    const other = proof.divide(b, origin, TWO, 'K');
    rays = [a, other];
    const setup = proof.step(
      tr('Противоположный луч'),
      [`${texPoint(b)},${texPoint(origin)},${texPoint(other)}\\in\\ell,\\qquad ${texSegment(origin, other)}=${texSegment(origin, b)}`],
      tr('Продолжаем второй луч за общую вершину и откладываем на противоположном луче равный отрезок. Полученные углы смежные.'),
      [segmentCue(b, other, 'b'), { kind: 'point', at: other.position, label: displayName(other.name), color: 'aux' }],
    );
    setupSteps = [setup];
    cues = [
      segmentCue(origin, a, 'a'),
      segmentCue(origin, other, 'b'),
      { kind: 'point', at: origin.position, label: displayName(origin.name), color: 'aux' },
      { kind: 'angle', at: origin.position, toward1: a.position, toward2: other.position, color: 'result', label: name.plain },
    ];
    conclusion = [
      proof.step(
        tr('Острый угол между {{0}} и {{1}}', [segmentTitle(origin, a), segmentTitle(origin, other)]),
        [
          `${name.tex}=\\angle ${texPoint(a)}${texPoint(origin)}${texPoint(other)}=180^\\circ-\\theta`,
          `\\cos${name.tex}=-\\cos\\theta=${cosine.tex}`,
          ...tangentLines('arccos', cosine),
        ],
        tr(
          'Угол между прямыми или плоскостями выбирают не больше 90°. Найденный линейный угол тупой, поэтому берём смежный угол на построенном противоположном луче. Именно он отмечен на чертеже буквой φ.',
        ) + tangentNote('arccos', cosine),
        cues,
      ),
    ];
  }
  return {
    answer: `${name.tex} = ${angleFromValue('arccos', cosine).tex}`,
    steps: combineSteps(first.steps, second.steps, opposite.steps, [step], setupSteps, conclusion),
    cosSq: radDiv(square(raw), denominator),
    cues,
    setupSteps,
    supplementary,
    rays,
  };
}

function equilateralMedianAngle(
  proof: SchoolProof,
  origin: Pt,
  first: Pt,
  second: Pt,
  name: AngleName = PHI,
): { answer: string; steps: SolutionStep[]; cosSq: Rad; cues: Cue[] } | null {
  for (const [middle, endpoint] of [
    [first, second],
    [second, first],
  ])
    for (const division of proof.divisionOptions(middle)) {
      if (!radEq(division.t, radMulRat(radFromInt(1), rat(1n, 2n)))) continue;
      const a = proof.canonicalPoint(division.a),
        b = proof.canonicalPoint(division.b);
      if (a.point.id !== endpoint.id && b.point.id !== endpoint.id) continue;
      if (new Set([origin, a.point, b.point].map((p) => p.id)).size !== 3) continue;
      try {
        const oa = proof.length(origin, a.point),
          ob = proof.length(origin, b.point),
          ab = proof.length(a.point, b.point);
        if (radIsZero(ab.sq) || !radEq(oa.sq, ob.sq) || !radEq(oa.sq, ab.sq)) continue;
        const cues: Cue[] = [
          segmentCue(origin, first, 'a'),
          segmentCue(origin, second, 'b'),
          segmentCue(a.point, b.point),
          { kind: 'point', at: middle.position, label: displayName(middle.name), color: 'aux' },
          { kind: 'angle', at: origin.position, toward1: first.position, toward2: second.position, color: 'result', label: name.plain },
        ];
        const step = proof.step(
          tr('Медиана, высота и биссектриса'),
          [
            `${texSegment(origin, a.point)}=${texSegment(origin, b.point)}=${texSegment(a.point, b.point)},\\qquad ${texSegment(a.point, middle)}=${texSegment(middle, b.point)}`,
            `${texSegment(origin, middle)}\\perp ${texSegment(a.point, b.point)},\\qquad${name.tex}=\\angle ${texPoint(endpoint)}${texPoint(origin)}${texPoint(middle)}=\\dfrac{60^\\circ}2=30^\\circ`,
          ],
          tr(
            'Треугольник равносторонний: все его углы равны 60°. Его медиана одновременно является высотой и биссектрисой: два треугольника по сторонам медианы равны по трём сторонам. Поэтому она делит угол при вершине пополам.',
          ),
          cues,
        );
        return {
          answer: `${name.tex} = 30^\\circ`,
          cosSq: radMulRat(radFromInt(3), rat(1n, 4n)),
          cues,
          steps: combineSteps(a.steps, b.steps, oa.steps, ob.steps, ab.steps, division.steps, [step]),
        };
      } catch (error) {
        if (!(error instanceof SchoolProofError)) throw error;
      }
    }
  return null;
}

export function lineAngle(
  proof: SchoolProof,
  first: Pt[],
  second: Pt[],
  name: AngleName = PHI,
): { answer: string; steps: SolutionStep[]; cosSq: Rad | null; cues: Cue[] } {
  const canonical = [...first, ...second].map((p) => proof.canonicalPoint(p));
  if (canonical.some((p, i) => p.point.id !== [...first, ...second][i].id)) {
    const result = lineAngle(
      proof,
      canonical.slice(0, 2).map((p) => p.point),
      canonical.slice(2).map((p) => p.point),
      name,
    );
    return { ...result, steps: combineSteps(...canonical.map((p) => p.steps), result.steps) };
  }
  let [a, b] = first;
  let [c, d] = second;
  if (vIsZero(vSub(a.position, b.position)) || vIsZero(vSub(c.position, d.position)))
    throw new SchoolProofError(tr('Точки прямой совпадают.'));
  if (b.id === c.id || b.id === d.id) [a, b] = [b, a];
  if (a.id === d.id) [c, d] = [d, c];
  if (a.id === c.id) {
    const median = equilateralMedianAngle(proof, a, b, d, name);
    if (median) return median;
  }
  if (a.id !== c.id) {
    for (const point of proof.points) {
      const firstWitness = proof.lineMembership(point, a, b),
        secondWitness = proof.lineMembership(point, c, d);
      if (!firstWitness || !secondWitness || vEq(point.position, a.position) || vEq(point.position, c.position)) continue;
      const angle = triangleAngle(proof, point, a, c, true, name);
      // Two lines that meet at a figure point: the point is named as their intersection before the angle at it is read.
      const meeting = proof.step(
        tr('Точка пересечения прямых {{0}} и {{1}}', [segmentTitle(a, b), segmentTitle(c, d)]),
        [`${texPoint(point)}=${texSegment(a, b)}\\cap ${texSegment(c, d)}`],
        tr('Точка {{0}} лежит и на прямой {{1}}, и на прямой {{2}}, поэтому угол между этими прямыми — угол при {{0}}.', [
          displayName(point.name),
          segmentTitle(a, b),
          segmentTitle(c, d),
        ]),
        [segmentCue(a, b, 'a'), segmentCue(c, d, 'b'), { kind: 'point', at: point.position, label: displayName(point.name), color: 'aux' }],
      );
      return { ...angle, steps: combineSteps(firstWitness, secondWitness, [meeting], angle.steps) };
    }
    const firstFoot = footOnLine(c.position, a.position, b.position),
      secondFoot = footOnLine(d.position, a.position, b.position);
    if (
      firstFoot &&
      secondFoot &&
      vEq(firstFoot, secondFoot) &&
      !vIsZero(vCross(vSub(c.position, firstFoot), vSub(d.position, firstFoot)))
    ) {
      const p = proof.footLine(c, a, b),
        q = proof.footLine(d, a, b);
      const cues = [segmentCue(a, b, 'a'), segmentCue(c, d, 'b'), segmentCue(p.foot, c), segmentCue(p.foot, d)];
      const plane = polygonPlain(proof, [p.foot, c, d]);
      const step = proof.step(
        tr('{{0}} ⊥ ({{1}})', [segmentTitle(a, b), plane]),
        [
          `${texSegment(p.foot, c)}\\perp ${texSegment(a, b)},\\qquad ${texSegment(p.foot, d)}\\perp ${texSegment(a, b)}`,
          `${name.tex}=90^\\circ`,
        ],
        tr(
          'Прямая {{0}} перпендикулярна прямым {{1}} и {{2}} плоскости {{3}}, которые пересекаются в точке {{4}}, поэтому {{0}} ⊥ ({{3}}) и {{0}} перпендикулярна прямой {{5}} этой плоскости.',
          [segmentTitle(a, b), segmentTitle(p.foot, c), segmentTitle(p.foot, d), plane, displayName(p.foot.name), segmentTitle(c, d)],
        ),
        cues,
      );
      return {
        answer: `${name.tex} = 90^\\circ`,
        steps: combineSteps(p.positionSteps ?? [], p.steps, q.positionSteps ?? [], q.steps, [step]),
        cosSq: ZERO,
        cues,
      };
    }
  }
  if (a.id === c.id)
    for (const [top, basePoint] of [
      [b, d],
      [d, b],
    ]) {
      const vertical = verticalHeight(proof, top);
      if (!vertical) continue;
      // The theorem speaks about a line of the base plane: it concludes nothing about a line
      // that leaves it. Without this the lateral edge AA₁ and the face diagonal AB₁ came out
      // perpendicular — AA₁⊥AB is true, AA₁⊥AB₁ is false, and the angle is 45°.
      if (![a, basePoint].every((p) => proof.planeMembership(p, vertical.base.slice(0, 3)) !== null)) continue;
      const perpendicular = basePerpendicular(proof, a, vertical.foot, basePoint);
      if (!perpendicular) continue;
      const cues: Cue[] = [
        segmentCue(a, top, 'a'),
        segmentCue(a, basePoint, 'b'),
        segmentCue(top, vertical.foot),
        segmentCue(a, vertical.foot),
        { kind: 'angle', at: a.position, toward1: top.position, toward2: basePoint.position, color: 'result', label: 'φ' },
      ];
      const step = proof.step(
        tr('Теорема о трёх перпендикулярах'),
        [
          `${texSegment(a, basePoint)}\\perp ${texSegment(a, vertical.foot)},\\qquad ${texSegment(a, basePoint)}\\perp ${texSegment(a, top)}`,
          '\\varphi=90^\\circ',
        ],
        tr(
          'Прямая в плоскости основания перпендикулярна проекции наклонной. По теореме о трёх перпендикулярах она перпендикулярна и самой наклонной.',
        ),
        cues,
      );
      return { answer: '\\varphi = 90^\\circ', cosSq: ZERO, cues, steps: combineSteps(vertical.steps, perpendicular, [step]) };
    }
  /*
   * A parallel of the second line that the figure already draws through a point of the
   * first: the angle is realised there, and nothing is carried anywhere.
   *
   * Over `AM` and `BB₁` of a cube, with `M` the midpoint of `CC₁`, the translation put an
   * auxiliary `K` beside `A` and then measured the triangle `ABK` with the median-length
   * formula twice. But `BB₁ ∥ CC₁` is the figure's own definition and `M` lies on `CC₁`,
   * so the angle stands at `M` between `MA` and `MC` with no construction at all. The
   * search runs over the figure's own segments — the direction is checked first, which is
   * cheap, and only a parallel that survives that is asked to prove itself.
   */
  type Realisation = { answer: string; steps: SolutionStep[]; cosSq: Rad | null; cues: Cue[] };
  // The shortest of the realisations wins (by the steps as built, the way `volume` chooses its base): which vertex of the first line the
  // parallel happens to pass through decides whether the triangle is right or needs the median-length formula twice.
  // Each is built on a fork of the proof, so the points and facts of the ones that lose are not left in it.
  const realisations = new Candidates<Realisation>(proof);
  // Only for lines that do not already meet: where they share a vertex the angle is
  // realised there by the branches above, and there is nothing to carry anywhere.
  if (a.id !== c.id)
    for (const vertex of [a, b]) {
      const other = vertex.id === a.id ? b : a;
      for (const p of proof.vertices)
        for (const q of proof.vertices) {
          if (p.id === q.id || !vParallel(vSub(q.position, p.position), vSub(d.position, c.position))) continue;
          const toward = vertex.id === p.id ? q : p;
          if (vEq(toward.position, vertex.position) || vEq(toward.position, other.position)) continue;
          realisations.attempt((proof) => {
            const on = vertex.id === p.id || vertex.id === q.id ? [] : proof.lineMembership(vertex, p, q);
            if (!on) return null;
            const parallel = nativeParallel(proof, p, q, c, d);
            if (!parallel) return null;
            const angle = triangleAngle(proof, vertex, other, toward, true, name);
            return sameAngleAs({ ...angle, steps: combineSteps(parallel, on, angle.steps) }, [a, b], [c, d], [vertex, toward]);
          });
        }
    }
  const realisation = realisations.best();
  if (realisation) return realisation;
  let transfer: SolutionStep[] = [];
  let translated = d;
  if (a.id !== c.id) {
    translated = proof.translate(a, c, d, 'K');
    transfer = proof.translationStep(a, c, d, translated);
  }
  const result = triangleAngle(proof, a, b, translated, true, name);
  const carried = { ...result, steps: combineSteps(transfer, result.steps) };
  return a.id !== c.id ? sameAngleAs(carried, [a, b], [c, d], [a, translated]) : carried;
}

/*
 * The angle asked for between two lines is read between a given line and a parallel to the
 * other one, and the last step of the argument — the one that states the angle — says why
 * that is the same angle before it measures it.
 */
function sameAngleAs<T extends { steps: SolutionStep[] }>(result: T, [a, b]: Pt[], [c, d]: Pt[], [p, q]: Pt[]): T {
  const last = result.steps.at(-1);
  if (!last) return result;
  // The carried line may be the second line itself (a point of it was found): then nothing is parallel, the segment lies on the line.
  const sentence = sameLine(p, q, c, d)
    ? tr('{{0}} лежит на прямой {{1}}, поэтому угол между прямыми {{2}} и {{1}} — это угол между {{2}} и {{0}}. ', [
        segmentTitle(p, q),
        segmentTitle(c, d),
        segmentTitle(a, b),
      ])
    : tr('{{0}} ∥ {{1}}, поэтому угол между прямыми {{2}} и {{1}} равен углу между {{2}} и {{0}}. ', [
        segmentTitle(p, q),
        segmentTitle(c, d),
        segmentTitle(a, b),
      ]);
  // What the sentence names, the drawing beside it shows.
  const drawn = (x: Pt, y: Pt): boolean =>
    last.cues.some(
      (cue) =>
        cue.kind === 'segment' &&
        ((vEq(cue.from, x.position) && vEq(cue.to, y.position)) || (vEq(cue.from, y.position) && vEq(cue.to, x.position))),
    );
  const missing = [
    [a, b, 'a'],
    [c, d, 'b'],
    [p, q, 'aux'],
  ]
    .filter(([x, y]) => !drawn(x as Pt, y as Pt))
    .map(([x, y, color]) => segmentCue(x as Pt, y as Pt, color as Cue['color']));
  return {
    ...result,
    steps: [...result.steps.slice(0, -1), { ...last, note: sentence + (last.note ?? ''), cues: [...last.cues, ...missing] }],
  };
}

export function parallelProof(proof: SchoolProof, a: Pt, b: Pt, c: Pt, d: Pt, coplanar = true): SolutionStep[] {
  const drawn = proof.constructedParallel(a, b, c, d);
  if (drawn) return [drawn];
  const first = homothetyDirection(proof, a, b),
    second = homothetyDirection(proof, c, d);
  const u = first ?? { a, b, steps: [] },
    v = second ?? { a: c, b: d, steps: [] };
  if ((u.a.id === v.a.id && u.b.id === v.b.id) || (u.a.id === v.b.id && u.b.id === v.a.id)) return combineSteps(u.steps, v.steps);
  const native = nativeParallel(proof, u.a, u.b, v.a, v.b);
  if (native) return combineSteps(u.steps, v.steps, native);
  // Two traces of one plane on two parallel faces: the theorem gives the parallelism with no
  // length at all, where the metric route below translates a segment, measures it and reads
  // a straight angle off the cosine rule.
  const byFaces = coplanar ? parallelByFaces(proof, a, b, c, d) : null;
  if (byFaces) return byFaces;
  const angle = lineAngle(proof, [u.a, u.b], [v.a, v.b]);
  if (!angle.cosSq || !radEq(angle.cosSq, radFromInt(1))) throw new SchoolProofError(tr('Параллельность следов сечения не подтвердилась.'));
  return combineSteps(u.steps, v.steps, angle.steps);
}
