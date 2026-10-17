import { tr } from '../i18n/messages';
import { polygonArea } from '../geometry/section';
import { displayName, radToTex, rootValue, valueInContextTex } from '../math/format';
import {
  type Rad,
  radAdd,
  radEq,
  radFromInt,
  radIsZero,
  radMul,
  radMulRat,
  radNeg,
  radSqrt,
  radSub,
  radSquare as square,
} from '../math/rad';
import { rat } from '../math/rational';
import { sinDeg } from '../math/parse';
import { vCross, vDot, vEq, vIsZero, vMid, vParallel, vSub } from '../math/vec3';
import { equalityChainTex, productSubstitutionTex, substitutedTerm, substitutionLines } from './helpers';
import { SchoolProof } from './schoolProof';
import { type LengthFact } from './schoolProofState';
import { SchoolProofError } from './schoolProofError';
import { type Cue, type Pt, type SolutionStep, fitsNote } from './types';
import {
  polygonTitle,
  type AreaSubject,
  SECTION,
  polygonName,
  polygonCue,
  combineSteps,
  segmentCue,
  segmentTitle,
  texPoint,
  texSegment,
} from './schoolText';
import { homothetyDirection } from './schoolParallel';
import { lineAngle, parallelProof } from './schoolAngle';
import { Candidates } from './schoolChoose';

/** The area of a triangle, a quadrilateral or a polygon of the figure, by the school formula that fits it. */

const ZERO = radFromInt(0);
const TWO = radFromInt(2);
const QUARTER = rat(1n, 4n);
const HALF_RAD = radMulRat(radFromInt(1), rat(1n, 2n));
const QUARTER_RAD = radMulRat(radFromInt(1), QUARTER);
export interface Area {
  sq: Rad;
  steps: SolutionStep[];
  cues: Cue[];
}

export function pyramidTriangleArea(proof: SchoolProof, triangle: Pt[]): Area | null {
  if (proof.templateId !== 'pyramid') return null;
  const apex = proof.vertices.at(-1)!,
    base = proof.regularBase;
  if (!base || !triangle.some((p) => p.id === apex.id)) return null;
  const ends = triangle.filter((p) => p.id !== apex.id);
  if (ends.length !== 2) return null;
  const membership = proof.lineMembership(base.center, ends[0], ends[1]);
  if (!membership) return null;
  if (!ends.every((p) => proof.planeMembership(p, base.vertices.slice(0, 3)) !== null)) return null;
  const length = proof.length(ends[0], ends[1]),
    height = proof.length(apex, base.center),
    sq = radMulRat(radMul(length.sq, height.sq), rat(1n, 4n));
  const cues: Cue[] = [
    { kind: 'polygon', points: triangle.map((p) => p.position), color: 'result', filled: true },
    segmentCue(apex, base.center, 'result'),
    segmentCue(ends[0], ends[1]),
  ];
  const step = proof.step(
    tr('Площадь через высоту пирамиды'),
    [
      `${texSegment(apex, base.center)}\\perp ${texSegment(ends[0], ends[1])},\\qquad S=\\dfrac12${texSegment(ends[0], ends[1])}\\cdot ${texSegment(apex, base.center)}`,
      `S=${productSubstitutionTex([HALF_RAD, rootValue(length.sq), rootValue(height.sq)])}=${rootValue(sq).tex}`,
    ],
    tr(
      'Прямая основания проходит через основание высоты пирамиды. Высота перпендикулярна всей плоскости основания, поэтому является высотой данного треугольника; применяем формулу S=bh/2.',
    ),
    cues,
  );
  return { sq, steps: combineSteps(base.steps, membership, length.steps, height.steps, [step]), cues };
}

/**
 * Heron's four factors, multiplied out in pairs, so that the substitution is two numbers.
 *
 * `p(p−x)` is `((y+z)²−x²)/4` and `(p−y)(p−z)` is `(x²−(y−z)²)/4`, so both follow from the
 * three squared sides and one product of two of them: they are `(2yz ± (y²+z²−x²))/4`.
 * Writing the four factors themselves would spread three half-sums of radicals across the
 * explanation column and give the class nothing to check; two numbers whose product is the
 * area squared is the multiplication a person actually carries out.
 *
 * The pair taken is the first whose side product is an exact number — with all three sides
 * exact that is always the first, which keeps the written order of the two factors the same
 * as the order the formula above them named the sides in. A triangle whose sides multiply
 * into a root that does not come out gets no substituted line rather than an inexact one.
 */
interface HeronPairs {
  factors: [Rad, Rad];
  apart: number;
  together: [number, number];
}
function heronFactors(squares: readonly Rad[], areaSq: Rad): HeronPairs | null {
  for (const [x, y, z] of [
    [0, 1, 2],
    [1, 2, 0],
    [2, 0, 1],
  ]) {
    const product = rootValue(radMul(squares[y], squares[z]));
    if (!product.exact) continue;
    const twice = radMul(TWO, product.exact),
      difference = radSub(radAdd(squares[y], squares[z]), squares[x]);
    const first = radMulRat(radAdd(twice, difference), QUARTER),
      second = radMulRat(radSub(twice, difference), QUARTER);
    if (radEq(radMul(first, second), areaSq)) return { factors: [first, second], apart: x, together: [y, z] };
  }
  return null;
}
export function triangleArea(proof: SchoolProof, written: Pt[]): Area {
  const triangle = proof.written(written);
  const axial = pyramidTriangleArea(proof, triangle);
  if (axial) return axial;
  const [a, b, c] = triangle,
    named = polygonTitle(triangle);
  const cues: Cue[] = [{ kind: 'polygon', points: triangle.map((p) => p.position), color: 'result', filled: true }];
  for (let i = 0; i < 3; i++) {
    const origin = triangle[i],
      u = triangle[(i + 1) % 3],
      v = triangle[(i + 2) % 3];
    if (!proof.facts.isRight(origin, u, v)) continue;
    const first = proof.length(origin, u),
      second = proof.length(origin, v),
      sq = radMulRat(radMul(first.sq, second.sq), rat(1n, 4n));
    const step = proof.step(
      tr('Площадь прямоугольного треугольника {{0}}', [named]),
      [
        `S_{${triangle.map(texPoint).join('')}}=\\dfrac12 ${texSegment(origin, u)}\\cdot ${texSegment(origin, v)}`,
        `S_{${triangle.map(texPoint).join('')}}=\\dfrac12\\cdot ${valueInContextTex(rootValue(first.sq), 'factor')}\\cdot ${valueInContextTex(rootValue(second.sq), 'factor')}=${rootValue(sq).tex}`,
      ],
      tr('{{0}} Площадь прямоугольного треугольника равна половине произведения катетов.', [proof.facts.rightNote(origin, u, v)]),
      cues,
    );
    return { sq, steps: combineSteps(first.steps, second.steps, [step]), cues };
  }
  const ab = proof.length(a, b),
    bc = proof.length(b, c),
    ca = proof.length(c, a),
    facts = [ab, bc, ca];
  if (vIsZero(vCross(vSub(b.position, a.position), vSub(c.position, a.position)))) {
    const step = proof.step(
      tr('Вырожденный треугольник {{0}}', [named]),
      [`S=0`],
      tr(
        'Одна из сторон равна нулю либо сумма двух найденных длин равна третьей. Точки совпадают или лежат на одной прямой; площадь равна нулю.',
      ),
      cues,
    );
    return { sq: ZERO, steps: combineSteps(...facts.map((f) => f.steps), [step]), cues };
  }
  for (const [first, second, hypotenuse, origin, u, v] of [
    [ab, ca, bc, a, b, c],
    [ab, bc, ca, b, a, c],
    [ca, bc, ab, c, a, b],
  ] as [LengthFact, LengthFact, LengthFact, Pt, Pt, Pt][]) {
    if (!radEq(radAdd(first.sq, second.sq), hypotenuse.sq)) continue;
    const sq = radMulRat(radMul(first.sq, second.sq), rat(1n, 4n));
    const right = proof.step(
      tr('Обратная теорема Пифагора'),
      [
        `${texSegment(origin, u)}^2+${texSegment(origin, v)}^2=${radToTex(first.sq)}+${radToTex(second.sq)}=${radToTex(hypotenuse.sq)}=${texSegment(u, v)}^2`,
        `${texSegment(origin, u)}\\perp ${texSegment(origin, v)}`,
        `S=\\dfrac12${texSegment(origin, u)}\\cdot ${texSegment(origin, v)}=${rootValue(sq).tex}`,
      ],
      tr(
        'Сумма квадратов двух сторон равна квадрату третьей, поэтому по обратной теореме Пифагора угол между первыми двумя сторонами прямой. Площадь равна половине произведения катетов.',
      ),
      [...cues, segmentCue(origin, u), segmentCue(origin, v)],
    );
    return { sq, steps: combineSteps(...facts.map((f) => f.steps), [right]), cues: right.cues };
  }
  if (radEq(ab.sq, bc.sq) && radEq(bc.sq, ca.sq)) {
    const sq = radMulRat(square(ab.sq), rat(3n, 16n));
    const step = proof.step(
      tr('Площадь равностороннего треугольника {{0}}', [named]),
      [
        `S_{${triangle.map(texPoint).join('')}}=\\dfrac{\\sqrt3}{4}\\,${texSegment(a, b)}^2=\\dfrac{\\sqrt3}{4}\\cdot ${valueInContextTex(ab.sq, 'factor')}=${rootValue(sq).tex}`,
      ],
      tr(
        'Все три найденные стороны равны. Высота равностороннего треугольника равна половине стороны, умноженной на √3; отсюда формула площади.',
      ),
      cues,
    );
    return { sq, steps: combineSteps(...facts.map((f) => f.steps), [step]), cues };
  }
  /*
   * Two equal sides: the median to the base is the altitude.
   *
   * A lateral face of a regular pyramid is isosceles always, and so is most of what a
   * section or a fan of radii cuts out of a regular figure. Heron's formula answers such
   * a triangle with a semiperimeter of three radicals where the school move is one
   * altitude, so the isosceles case is taken before it — and after the equilateral case,
   * which is its own special case and reads better as one.
   */
  for (const [apex, left, right, leg, other, base] of [
    [a, b, c, ab, ca, bc],
    [b, c, a, bc, ab, ca],
    [c, a, b, ca, bc, ab],
  ] as [Pt, Pt, Pt, LengthFact, LengthFact, LengthFact][]) {
    if (!radEq(leg.sq, other.sq)) continue;
    const altitudeSq = radSub(leg.sq, radMulRat(base.sq, rat(1n, 4n)));
    const sq = radMulRat(radMul(base.sq, altitudeSq), rat(1n, 4n));
    // The altitude of the triangle is `h` of the vertex it comes from: a pyramid or a prism in the same solution has its own height `h`.
    const altitude = `h_{${texPoint(apex)}}`;
    const step = proof.step(
      tr('Площадь равнобедренного треугольника {{0}}', [named]),
      [
        `${texSegment(apex, left)}=${texSegment(apex, right)},\\qquad ${altitude}^2=${texSegment(apex, left)}^2-\\dfrac14${texSegment(left, right)}^2`,
        `${substitutionLines(`${altitude}^2`, [substitutedTerm(leg.sq), substitutedTerm(base.sq, radNeg(QUARTER_RAD))], radToTex(altitudeSq))[0]},\\qquad ${altitude}=${rootValue(altitudeSq).tex}`,
        `S_{${triangle.map(texPoint).join('')}}=\\dfrac12\\,${texSegment(left, right)}\\cdot ${altitude}`,
        `S_{${triangle.map(texPoint).join('')}}=${productSubstitutionTex([HALF_RAD, rootValue(base.sq), rootValue(altitudeSq)])}=${rootValue(sq).tex}`,
      ],
      tr(
        'Две стороны треугольника равны, поэтому он равнобедренный с основанием {{0}}. Медиана к основанию равнобедренного треугольника является его высотой: она делит основание пополам, и теорема Пифагора даёт её длину. Площадь равна половине произведения основания на высоту.',
        [segmentTitle(left, right)],
      ),
      [...cues, segmentCue(left, right)],
    );
    return { sq, steps: combineSteps(...facts.map((f) => f.steps), [step]), cues: step.cues };
  }
  const sum = radAdd(radAdd(radMul(ab.sq, bc.sq), radMul(bc.sq, ca.sq)), radMul(ca.sq, ab.sq));
  const sq = radMulRat(radSub(radMul(TWO, sum), radAdd(radAdd(square(ab.sq), square(bc.sq)), square(ca.sq))), rat(1n, 16n));
  const sides = [rootValue(ab.sq), rootValue(bc.sq), rootValue(ca.sq)];
  /*
   * The semiperimeter is written as the number it is whenever the three sides have one.
   *
   * `radToTex` puts a sum of radicals over its own common denominator, so a triangle of
   * radical sides keeps the very same half-sum the letters would have produced, while
   * rational sides collapse to `p = 6` instead of standing as `(3+4+5)/2` above a formula
   * the class then has to substitute into twice.
   */
  const exactPerimeter = sides.every((side) => side.exact)
    ? radMulRat(radAdd(radAdd(sides[0].exact!, sides[1].exact!), sides[2].exact!), rat(1n, 2n))
    : null;
  const perimeterTex = exactPerimeter ? radToTex(exactPerimeter) : `\\dfrac{${sides.map((side) => side.tex).join('+')}}{2}`;
  const heronSides: [Pt, Pt][] = [
      [a, b],
      [b, c],
      [c, a],
    ],
    heronName = (at: number): string => segmentTitle(...heronSides[at]);
  const heronSubstitution = heronFactors([ab.sq, bc.sq, ca.sq], sq);
  const underRoot = `\\sqrt{${radToTex(sq)}}`,
    areaTex = rootValue(sq).tex;
  const step = proof.step(
    tr('Площадь треугольника {{0}} по формуле Герона', [named]),
    [
      `p=${perimeterTex}`,
      `S=\\sqrt{p(p-${texSegment(a, b)})(p-${texSegment(b, c)})(p-${texSegment(c, a)})}`,
      ...(heronSubstitution
        ? [`S=\\sqrt{${heronSubstitution.factors.map((factor) => valueInContextTex(factor, 'factor')).join('\\cdot ')}}`]
        : []),
      `S_{${triangle.map(texPoint).join('')}}=${underRoot}${areaTex === underRoot ? '' : `=${areaTex}`}`,
    ],
    tr(
      'Три стороны уже найдены из размеров фигуры и школьных теорем. Полупериметр и формула Герона дают площадь без введения координат.{{0}}',
      [
        heronSubstitution
          ? tr(
              ' Четыре множителя перемножаем попарно: p(p−{{0}}) и (p−{{1}})(p−{{2}}) — два числа, произведение которых и стоит под корнем.',
              [heronName(heronSubstitution.apart), heronName(heronSubstitution.together[0]), heronName(heronSubstitution.together[1])],
            )
          : '',
      ],
    ),
    cues,
  );
  return { sq, steps: combineSteps(ab.steps, bc.steps, ca.steps, [step]), cues };
}

/*
 * A face the figure's own definition already hands over as a rectangle.
 *
 * Read through the general machinery, such a face costs a chain of premises before its
 * one multiplication: the opposite sides proved parallel, the second pair of sides
 * measured to match, and the corner proved right — three or four steps to reach what a
 * teacher states in one sentence, «грани прямоугольного параллелепипеда —
 * прямоугольники». The same order as the right angle before it: the derivation first,
 * then the premise that made the derivation unnecessary. So the question is asked once,
 * up front, and only for the faces `templateRectangleNote` recognizes; everything else —
 * a diagonal section, a base of three, six, eight or twelve sides, any constructed
 * quadrilateral — falls through to the parallelogram and trapezoid branches, where the
 * derivation is the proof.
 */
function templateRectangleArea(proof: SchoolProof, points: Pt[], named: string): { value: Rad; steps: SolutionStep[]; cues: Cue[] } | null {
  const note = proof.facts.rectangleNote(points);
  if (!note) return null;
  /*
   * Either corner of the rectangle measures it; the cheaper one is taken.
   *
   * A face is named by the cycle the whole platform names it by, and for a lateral face
   * of a prism that cycle opens `AA₁B₁B`. Measuring the first two sides of it then asks
   * for the side of the *upper* base and drags in a step equating the two bases, where
   * the neighbouring corner gives the same rectangle out of an edge and a base side the
   * figure has already stated. The sides are the same four either way — only which pair
   * the formula names differs, and with it the length of the argument. All four corners
   * are tried because two adjacent ones share a side: only the opposite pair can differ
   * in both of their lengths.
   */
  const corner = (start: number) => {
    const [a, b, c, d] = [0, 1, 2, 3].map((i) => points[(start + i) % 4]);
    // A corner whose sides this proof cannot reach is simply not a candidate: asking for
    // all four may not turn a rectangle it could measure from one of them into a refusal.
    try {
      const ab = proof.length(a, b),
        bc = proof.length(b, c);
      return { a, b, c, d, ab, bc, cost: combineSteps(ab.steps, bc.steps).length };
    } catch (error) {
      if (!(error instanceof SchoolProofError)) throw error;
      return null;
    }
  };
  const corners = [0, 1, 2, 3].map(corner).filter((one) => one !== null);
  if (corners.length === 0) return null;
  const { a, b, c, d, ab, bc } = corners.reduce((best, one) => (one.cost < best.cost ? one : best));
  const value = radSqrt(radMul(ab.sq, bc.sq));
  if (!value) return null;
  const isSquare = radEq(ab.sq, bc.sq);
  const outline: Cue = { kind: 'polygon', points: points.map((p) => p.position), color: 'result', filled: true };
  const given = proof.step(
    tr('{{0}} — {{1}}', [named, isSquare ? tr('квадрат') : tr('прямоугольник')]),
    [`${texSegment(a, b)}\\parallel ${texSegment(d, c)},\\qquad ${texSegment(a, b)}\\perp ${texSegment(b, c)}`],
    note,
    [outline, segmentCue(a, b), segmentCue(b, c)],
  );
  const step = proof.step(
    tr('Площадь {{0}} {{1}}', [isSquare ? tr('квадрата') : tr('прямоугольника'), named]),
    [
      `S_{${polygonName(proof, points)}}=${isSquare ? `${texSegment(a, b)}^2` : `${texSegment(a, b)}\\cdot ${texSegment(b, c)}`}`,
      `S_{${polygonName(proof, points)}}=${isSquare ? `${valueInContextTex(rootValue(ab.sq), 'power-base')}^2` : productSubstitutionTex([rootValue(ab.sq), rootValue(bc.sq)])}=${radToTex(value)}`,
    ],
    isSquare ? tr('Площадь квадрата равна квадрату его стороны.') : tr('Площадь прямоугольника равна произведению соседних сторон.'),
    [outline],
  );
  return { value, steps: combineSteps(ab.steps, bc.steps, [given, step]), cues: step.cues };
}

/** The right angle between two segments of the figure that share an end, when the figure's definition gives it. */
function rightBetweenEdges(proof: SchoolProof, first: [Pt, Pt], second: [Pt, Pt]): SolutionStep[] | null {
  for (const [at, x] of [first, [first[1], first[0]] as [Pt, Pt]])
    for (const [corner, y] of [second, [second[1], second[0]] as [Pt, Pt]]) {
      if (at.id !== corner.id || x.id === y.id) continue;
      const right = proof.figureRightOnEdges(at, x, y);
      if (right) return right;
    }
  return null;
}

/**
 * A rhombus by its diagonals: a parallelogram with equal adjacent sides, whose diagonals are perpendicular, has the area
 * half their product. Where both diagonals are cheap to find this is shorter than the sine of an angle that has to be
 * worked out and, for an obtuse one, taken on an opposite ray.
 */
function rhombusByDiagonals(
  proof: SchoolProof,
  points: Pt[],
  [a, b, c, d]: Pt[],
  named: string,
  subject: AreaSubject,
  sides: SolutionStep[],
): { value: Rad; steps: SolutionStep[]; cues: Cue[] } | null {
  const first = proof.length(a, c),
    second = proof.length(b, d);
  const value = radSqrt(radMulRat(radMul(first.sq, second.sq), QUARTER));
  if (!value) return null;
  const step = proof.step(
    tr('Площадь ромба {{0}}', [named]),
    [
      `S_{${polygonName(proof, points)}}=\\dfrac12\\,${texSegment(a, c)}\\cdot ${texSegment(b, d)}`,
      `S_{${polygonName(proof, points)}}=${productSubstitutionTex([HALF_RAD, rootValue(first.sq), rootValue(second.sq)])}=${radToTex(value)}`,
    ],
    tr(
      'Две противоположные стороны равны и параллельны, поэтому {{0}} — параллелограмм, а равные соседние стороны {{1}} и {{2}} делают его ромбом. Диагонали ромба перпендикулярны, и его площадь равна половине их произведения.',
      [subject.nominative, segmentTitle(a, b), segmentTitle(b, c)],
    ),
    [{ kind: 'polygon', points: points.map((p) => p.position), color: 'result', filled: true }, segmentCue(a, c), segmentCue(b, d)],
  );
  return { value, steps: combineSteps(sides, first.steps, second.steps, [step]), cues: step.cues };
}

function quadrilateralArea(
  proof: SchoolProof,
  points: Pt[],
  subject: AreaSubject = SECTION,
): { value: Rad; steps: SolutionStep[]; cues: Cue[] } | null {
  if (points.length !== 4) return null;
  const named = polygonTitle(points);
  const rectangle = templateRectangleArea(proof, points, named);
  if (rectangle) return rectangle;
  for (let start = 0; start < 2; start++) {
    const [a, b, c, d] = [0, 1, 2, 3].map((i) => points[(start + i) % 4]);
    if (!vParallel(vSub(b.position, a.position), vSub(d.position, c.position))) continue;
    const ab = proof.length(a, b),
      cd = proof.length(c, d);
    const parallels = parallelProof(proof, a, b, c, d);
    if (radEq(ab.sq, cd.sq)) {
      const bc = proof.length(b, c);
      /*
       * The angle at B, from the figure when the figure gives it.
       *
       * A face of a cube or a right prism carries its right angle by definition, and
       * asking `lineAngle` for it built a diagonal and applied the cosine rule to
       * rediscover a premise the step above had already stated in words.
       */
      const premise = proof.templateRight(b, a, c);
      const given = premise ? [premise] : proof.templateRightInFace(b, a, c);
      const result = (p: SchoolProof) => {
        const first = given ? null : homothetyDirection(p, a, b),
          second = given ? null : homothetyDirection(p, b, c);
        // Two sides parallel to two edges of the figure that meet at a right angle there are perpendicular: no cosine rule is needed for what the figure gives.
        const byFigure = first && second ? rightBetweenEdges(p, [first.a, first.b], [second.a, second.b]) : null;
        const angle = given || byFigure ? null : lineAngle(p, first ? [first.a, first.b] : [a, b], second ? [second.a, second.b] : [b, c]);
        const cosSq = given || byFigure ? ZERO : angle!.cosSq;
        if (!cosSq) return null;
        const sq = radMul(radMul(ab.sq, bc.sq), radSub(radFromInt(1), cosSq)),
          value = radSqrt(sq);
        if (!value) return null;
        const right = radIsZero(cosSq),
          isSquare = right && radEq(ab.sq, bc.sq);
        const step = p.step(
          tr('Площадь {{0}} {{1}}', [isSquare ? tr('квадрата') : right ? tr('прямоугольника') : tr('параллелограмма'), named]),
          [
            `S_{${polygonName(p, points)}}=${isSquare ? `${texSegment(a, b)}^2` : `${texSegment(a, b)}\\cdot ${texSegment(b, c)}${right ? '' : '\\sin\\varphi'}`}`,
            `S_{${polygonName(p, points)}}=${isSquare ? `${valueInContextTex(rootValue(ab.sq), 'power-base')}^2` : productSubstitutionTex([rootValue(ab.sq), rootValue(bc.sq), ...(right ? [] : [rootValue(radSub(radFromInt(1), cosSq))])])}=${radToTex(value)}`,
          ],
          tr('Две противоположные стороны равны и параллельны, поэтому {{0}} — параллелограмм. ', [subject.nominative]) +
            (isSquare
              ? tr('Соседние стороны равны, а доказанный угол прямой: это квадрат, и площадь равна квадрату стороны.')
              : right
                ? tr('Доказанный прямой угол делает его прямоугольником; площадь равна произведению соседних сторон.')
                : tr('Площадь параллелограмма равна произведению соседних сторон на синус угла между ними.')),
          [{ kind: 'polygon', points: points.map((p) => p.position), color: 'result', filled: true }],
        );
        return {
          value,
          steps: combineSteps(
            parallels,
            ab.steps,
            cd.steps,
            bc.steps,
            first?.steps ?? [],
            second?.steps ?? [],
            angle?.steps ?? [],
            byFigure ?? [],
            given ?? [],
            [step],
          ),
          cues: step.cues,
        };
      };
      // A rhombus (equal adjacent sides, no right angle from the figure) has a second area: half the product of its diagonals.
      if (!given && radEq(ab.sq, bc.sq)) {
        const ways = new Candidates<{ value: Rad; steps: SolutionStep[]; cues: Cue[] }>(proof);
        ways.attempt(result);
        ways.attempt((p) =>
          rhombusByDiagonals(p, points, [a, b, c, d], named, subject, combineSteps(parallels, ab.steps, cd.steps, bc.steps)),
        );
        // Counted as built: a candidate's printed length alone depends on which steps its own group merges, and the whole solution merges others.
        const best = ways.best('raw');
        if (!best) continue;
        return best;
      }
      const found = result(proof);
      if (!found) continue;
      return found;
    }
    const ad = proof.length(a, d),
      bc = proof.length(b, c);
    if (!radEq(ad.sq, bc.sq)) continue;
    const first = radSqrt(ab.sq),
      second = radSqrt(cd.sq);
    if (!first || !second) continue;
    const difference = radSub(first, second),
      heightSq = radSub(ad.sq, radMulRat(square(difference), rat(1n, 4n)));
    const areaSq = radMulRat(radMul(square(radAdd(first, second)), heightSq), rat(1n, 4n)),
      value = radSqrt(areaSq);
    if (!value) continue;
    const step = proof.step(
      tr('Площадь равнобедренной трапеции {{0}}', [named]),
      [
        `h^2=${texSegment(a, d)}^2-\\left(\\dfrac{${texSegment(a, b)}-${texSegment(c, d)}}2\\right)^2`,
        substitutionLines('h^2', [substitutedTerm(ad.sq), substitutedTerm(square(difference), radNeg(QUARTER_RAD))], radToTex(heightSq))[0],
        `S_{${polygonName(proof, points)}}=\\dfrac{${texSegment(a, b)}+${texSegment(c, d)}}2\\,h`,
        `S_{${polygonName(proof, points)}}=${productSubstitutionTex([radMulRat(radAdd(first, second), rat(1n, 2n)), rootValue(heightSq)])}=${radToTex(value)}`,
      ],
      tr(
        'Основания параллельны, а найденные боковые стороны равны: {{0}} — равнобедренная трапеция. Высоты от концов меньшего основания отсекают равные прямоугольные треугольники. Их горизонтальный катет равен половине разности оснований; по теореме Пифагора находим высоту и применяем формулу площади трапеции.',
        [subject.nominative],
      ),
      [{ kind: 'polygon', points: points.map((p) => p.position), color: 'result', filled: true }],
    );
    return { value, steps: combineSteps(parallels, ab.steps, cd.steps, ad.steps, bc.steps, [step]), cues: step.cues };
  }
  return null;
}

/** Reflection needs vertex opposites or matching proven shares on opposite supports. */
function reflectedPoint(proof: SchoolProof, first: Pt, second: Pt, center: Pt): SolutionStep[] | null {
  const a = proof.canonicalPoint(first),
    b = proof.canonicalPoint(second);
  const opposite = (p: Pt, q: Pt) => proof.isNative(p) && proof.isNative(q) && vEq(vMid(p.position, q.position), center.position);
  if (opposite(a.point, b.point)) return combineSteps(a.steps, b.steps);
  for (const one of proof.divisionOptions(a.point))
    for (const two of proof.divisionOptions(b.point)) {
      const same = opposite(one.a, two.a) && opposite(one.b, two.b) && radEq(one.t, two.t);
      const reversed = opposite(one.a, two.b) && opposite(one.b, two.a) && radEq(one.t, radSub(radFromInt(1), two.t));
      if (!same && !reversed) continue;
      return combineSteps(a.steps, b.steps, one.steps, two.steps);
    }
  return null;
}

export function polygonByTriangles(
  proof: SchoolProof,
  points: Pt[],
  center?: Pt,
  subject: AreaSubject = SECTION,
): { value: Rad; steps: SolutionStep[]; cues: Cue[] } {
  const base = proof.regularBase;
  if (base && points.length === 6 && base.vertices.length === 6 && points.every((p) => base.vertices.some((q) => q.id === p.id))) {
    const side = proof.length(points[0], points[1]);
    const sq = radMulRat(square(side.sq), rat(27n, 4n)),
      value = radSqrt(sq);
    if (!value) throw new SchoolProofError(tr('Площадь правильного шестиугольника не выражается точно.'));
    const hexagon = tr(
      'Радиусы к соседним вершинам правильного шестиугольника образуют равнобедренный треугольник с углом 60° при вершине, поэтому он равносторонний. Шесть таких треугольников без наложений составляют всё основание.',
    );
    // A side the task gives is stated here, in the step that measures with it, and not by a step of its own when the sentence still fits.
    const given = side.steps.at(-1),
      stated =
        given?.group?.code === 'base-side' &&
        given.lines.length === 1 &&
        !given.dependsOn?.length &&
        given.note &&
        fitsNote(`${given.note} ${hexagon}`)
          ? given
          : null;
    const step = proof.step(
      tr('Шесть равносторонних треугольников'),
      [
        ...(stated ? [`${texSegment(points[0], points[1])}=${rootValue(side.sq).tex}`] : []),
        `360^\\circ/6=60^\\circ,\\qquad R=${texSegment(points[0], points[1])}`,
        `S_{${polygonName(proof, points)}}=6\\cdot\\dfrac{\\sqrt3}{4}\\,${texSegment(points[0], points[1])}^2`,
        `S_{${polygonName(proof, points)}}=6\\cdot\\dfrac{\\sqrt3}{4}\\cdot ${valueInContextTex(side.sq, 'factor')}=${radToTex(value)}`,
      ],
      stated ? `${stated.note} ${hexagon}` : hexagon,
      [
        { kind: 'polygon', points: points.map((p) => p.position), color: 'result', filled: true },
        ...points.map((p) => segmentCue(base.center, p)),
      ],
    );
    return { value, steps: combineSteps(base.steps, stated ? [] : side.steps, [step]), cues: step.cues };
  }
  const quadrilateral = quadrilateralArea(proof, points, subject);
  if (quadrilateral) return quadrilateral;
  /*
   * A regular polygon of more than four sides: the radii cut it into equal isosceles
   * triangles and the apothem is their height.
   *
   * The triangle, the quadrilateral and the regular hexagon already have shorter school
   * arguments above, so this branch only takes what is left — an octagon or a twelve-gon,
   * where the fan of diagonals below would cost ten Heron derivations and a sum ten
   * summands wide. The perpendicular from the centre to a side is not assumed: `footLine`
   * proves it, and over two equal radii it is the isosceles-triangle altitude.
   */
  if (
    base &&
    points.length > 4 &&
    points.length === base.vertices.length &&
    points.every((p) => base.vertices.some((q) => q.id === p.id))
  ) {
    const n = points.length;
    const radius = proof.length(base.center, points[0]),
      side = proof.length(points[0], points[1]);
    // Where the central angle has an exact sine the radii alone give the area: n triangles of area ½·R²·sin(360°/n).
    const central = 360 % n === 0 && (360 / n) % 15 === 0 ? rat(BigInt(360 / n)) : null;
    if (central) {
      const sin = sinDeg(central);
      const value = radMulRat(radMul(radius.sq, sin), rat(BigInt(n), 2n));
      const name = `S_{${polygonName(proof, points)}}`;
      const angle = `${central.n}^\\circ`;
      const radiusTex = texSegment(base.center, points[0]);
      const step = proof.step(
        tr('Площадь правильного многоугольника {{0}}', [polygonTitle(points)]),
        [
          `${name}=${n}\\cdot\\dfrac12\\,${radiusTex}^2\\sin ${angle}`,
          equalityChainTex([
            name,
            `${n}\\cdot\\dfrac12\\cdot ${valueInContextTex(radius.sq, 'factor')}\\cdot ${valueInContextTex(sin, 'factor')}`,
            radToTex(value),
          ]),
        ],
        tr(
          'Радиусы к вершинам делят правильный {{0}}-угольник на {{0}} равных равнобедренных треугольников с углом {{1}}° при вершине {{2}}. Площадь одного равна половине произведения двух радиусов на синус этого угла: ½·R²·sin {{1}}°.',
          [n, central.n.toString(), displayName(base.center.name)],
        ),
        [
          { kind: 'polygon', points: points.map((p) => p.position), color: 'result', filled: true },
          ...points.map((p) => segmentCue(base.center, p)),
        ],
      );
      return { value, steps: combineSteps(base.steps, radius.steps, [step]), cues: step.cues };
    }
    const apothem = proof.footLine(base.center, points[0], points[1]);
    const sq = radMulRat(radMul(side.sq, apothem.height.sq), rat(BigInt(n * n), 4n)),
      value = radSqrt(sq);
    if (value) {
      const step = proof.step(
        tr('Площадь правильного многоугольника {{0}}', [polygonTitle(points)]),
        [
          `S_{${polygonName(proof, points)}}=${n}\\cdot\\dfrac12\\,${texSegment(points[0], points[1])}\\cdot ${texSegment(base.center, apothem.foot)}`,
          equalityChainTex([
            `S_{${polygonName(proof, points)}}`,
            `${n}\\cdot\\dfrac12\\cdot ${valueInContextTex(rootValue(side.sq), 'factor')}\\cdot ${valueInContextTex(rootValue(apothem.height.sq), 'factor')}`,
            radToTex(value),
          ]),
        ],
        tr(
          'Радиусы к вершинам делят правильный {{0}}-угольник на {{1}} треугольников без наложений. Их боковые стороны — равные радиусы описанной окружности, основания — равные стороны многоугольника, поэтому треугольники равны по трём сторонам. Апофема {{2}}{{3}} — высота такого треугольника, а его площадь равна половине произведения стороны на апофему.',
          [n, n, displayName(base.center.name), displayName(apothem.foot.name)],
        ),
        [
          { kind: 'polygon', points: points.map((p) => p.position), color: 'result', filled: true },
          ...points.map((p) => segmentCue(base.center, p)),
          segmentCue(base.center, apothem.foot, 'a'),
        ],
      );
      return { value, steps: combineSteps(base.steps, radius.steps, side.steps, apothem.steps, [step]), cues: step.cues };
    }
  }
  if (center) {
    const pairs: [Pt, Pt][] = [
      ...points.map((p): [Pt, Pt] => [center, p]),
      ...points.map((p, i): [Pt, Pt] => [p, points[(i + 1) % points.length]]),
    ];
    const witnesses = pairs.map(([a, b]) => proof.similarityOf(a, b));
    if (witnesses.every((w) => w)) {
      const complete = witnesses as NonNullable<ReturnType<SchoolProof['similarityOf']>>[];
      const bases = complete.map((w) => proof.length(w.a, w.b));
      const lengthSq = radMul(square(complete[0].t), bases[0].sq);
      if (complete.every((w, i) => radEq(radMul(square(w.t), bases[i].sq), lengthSq))) {
        const areaSq = radMulRat(square(lengthSq), rat(BigInt(3 * points.length * points.length), 16n));
        const exact = radSqrt(areaSq);
        if (!exact) throw new SchoolProofError(tr('Площадь равносторонних треугольников не выражается в поддерживаемых числах.'));
        const dimensions = proof.step(
          tr('Равные средние линии'),
          [
            ...Array.from(
              { length: Math.ceil(pairs.length / 4) },
              (_, i) =>
                `${pairs
                  .slice(i * 4, i * 4 + 4)
                  .map(([a, b]) => texSegment(a, b))
                  .join('=')}=${rootValue(lengthSq).tex}`,
            ),
          ],
          tr(
            'Каждый радиус и каждая сторона сечения соединяет точки с одинаковой долей на двух сторонах треугольника. По подобию их длины равны этой доле соответствующей третьей стороны. Найденные третьи стороны равны, поэтому все перечисленные отрезки равны.',
          ),
          pairs.map(([a, b]) => segmentCue(a, b)),
        );
        const step = proof.step(
          tr('Площадь через равносторонние треугольники'),
          [
            // The rule first, then the side squared, then the answer: `S = 6·(√3/4)·8`
            // printed a factor of 8 that is the square of a side stated two lines above and
            // nowhere in this one, so the class was shown a result and no way to check it.
            `S=${points.length}\\cdot\\dfrac{\\sqrt3}{4}\\,${texSegment(center, points[0])}^2`,
            `S=${points.length}\\cdot\\dfrac{\\sqrt3}{4}\\cdot ${valueInContextTex(lengthSq, 'factor')}=${radToTex(exact)}`,
          ],
          tr(
            'Центр симметрии лежит внутри выпуклого сечения. Отрезки из центра к вершинам делят его на равносторонние треугольники без наложений; складываем их площади.',
          ),
          [{ kind: 'polygon', points: points.map((p) => p.position), color: 'result', filled: true }],
        );
        return {
          value: exact,
          steps: combineSteps(...bases.map((f) => f.steps), ...complete.map((w) => w.steps), [dimensions, step]),
          cues: step.cues,
        };
      }
    }
  }
  // In a hexagon a central rectangle and its two attached triangles often expose
  // the geometry more directly than a four-triangle fan from one corner.
  if (points.length === 6) {
    for (let omitted = 0; omitted < 3; omitted++) {
      const opposite = (omitted + 3) % 6;
      const rectangle = points.filter((_, index) => index !== omitted && index !== opposite);
      const edges = rectangle.map((p, index) => vSub(rectangle[(index + 1) % 4].position, p.position));
      if (!vParallel(edges[0], edges[2]) || !vParallel(edges[1], edges[3]) || !radIsZero(vDot(edges[0], edges[1]))) continue;
      const core = quadrilateralArea(proof, rectangle, {
        nominative: tr('четырёхугольник {{0}}', [polygonTitle(rectangle)]),
        genitive: tr('четырёхугольника'),
      });
      if (!core) continue;
      const triangle = (index: number) => [points[(index + 5) % 6], points[index], points[(index + 1) % 6]];
      const symmetry = proof.centerOfSymmetry();
      const mappings = symmetry
        ? triangle(omitted).map((point) => {
            for (const other of triangle(opposite)) {
              const steps = reflectedPoint(proof, point, other, symmetry.point);
              if (steps) return { point, other, steps };
            }
            return null;
          })
        : [];
      const paired = mappings.length === 3 && mappings.every((mapping) => mapping !== null);
      const first = triangleArea(proof, triangle(omitted));
      const pieces = paired ? [first] : [first, triangleArea(proof, triangle(opposite))];
      const measured = paired ? [radSqrt(first.sq), radSqrt(first.sq)] : pieces.map((piece) => radSqrt(piece.sq));
      const equal = paired
        ? [
            proof.step(
              tr('Равные треугольники сечения'),
              [
                ...mappings.map(
                  (mapping) => `${texSegment(mapping!.point, symmetry!.point)}=${texSegment(symmetry!.point, mapping!.other)}`,
                ),
                `${texPoint(symmetry!.point)}\\in ${texSegment(mappings[0]!.point, mappings[0]!.other)}\\subset\\alpha`,
                `S_{${polygonName(proof, triangle(omitted))}}=S_{${polygonName(proof, triangle(opposite))}}`,
              ],
              tr(
                'Пары вершин фигуры противоположны относительно её центра. Точки делят соответствующие противоположные отрезки в одинаковых долях, поэтому тоже симметричны. Центр лежит на отрезке между двумя вершинами сечения, а значит, в его плоскости. Симметрия сохраняет эту плоскость и переводит один треугольник в другой.',
              ),
              [
                polygonCue(triangle(omitted), 'a'),
                polygonCue(triangle(opposite), 'b'),
                { kind: 'point', at: symmetry!.point.position, label: displayName(symmetry!.point.name), color: 'aux' },
              ],
              { dependsOn: mappings.flatMap((mapping) => mapping!.steps.map((step) => step.id)) },
            ),
          ]
        : [];
      if (measured.some((area) => !area)) continue;
      const value = measured.reduce<Rad>((total, area) => radAdd(total, area!), core.value);
      const cues: Cue[] = [{ kind: 'polygon', points: points.map((p) => p.position), color: 'result', filled: true }];
      const sum = proof.step(
        tr('Прямоугольник и два треугольника'),
        [
          `S=S_{${polygonName(proof, rectangle)}}+${[omitted, opposite].map((index) => `S_{${polygonName(proof, [points[(index + 5) % 6], points[index], points[(index + 1) % 6]])}}`).join('+')}`,
          `S=${[core.value, ...(measured as Rad[])].map(radToTex).join('+')}=${radToTex(value)}`,
        ],
        tr(
          'Две диагонали отсекают от выпуклого шестиугольника два треугольника. Оставшаяся часть — доказанный прямоугольник; эти три части не перекрываются и заполняют всё сечение.',
        ),
        cues,
      );
      return {
        value,
        steps: combineSteps(
          core.steps,
          ...pieces.map((piece) => piece.steps),
          paired ? combineSteps(symmetry!.steps, ...mappings.map((mapping) => mapping!.steps)) : [],
          equal,
          [sum],
        ),
        cues,
      };
    }
  }
  let value = ZERO;
  const areas: Area[] = [];
  for (let i = 1; i + 1 < points.length; i++) {
    const area = triangleArea(proof, [points[0], points[i], points[i + 1]]),
      exact = radSqrt(area.sq);
    if (!exact)
      throw new SchoolProofError(tr('Площади треугольников этого сечения пока не удаётся сложить в поддерживаемых точных числах.'));
    areas.push(area);
    value = radAdd(value, exact);
  }
  const cues: Cue[] = [{ kind: 'polygon', points: points.map((p) => p.position), color: 'result', filled: true }];
  /*
   * A triangle is not a sum of triangles.
   *
   * The fan below leaves one piece when the polygon has three corners, and the closing
   * step then printed `S_{DBA₁} = 6√26 = 6√26` under a sentence about diagonals cutting
   * the figure into triangles — a decomposition that did not happen, a sum of one summand
   * and an equality between a number and itself. The triangle's own step has already
   * measured it under its own name, so there is nothing left to add up.
   */
  if (areas.length === 1) return { value, steps: combineSteps(...areas.map((area) => area.steps)), cues: areas[0].cues };
  const sum = proof.step(
    tr('Площадь {{0}} {{1}}', [subject.genitive, polygonTitle(points)]),
    [`S=${areas.map((area) => rootValue(area.sq).tex).join('+')}`, `S_{${polygonName(proof, points)}}=${radToTex(value)}`],
    tr('Диагонали из одной вершины делят многоугольник на треугольники без наложений. Складываем их площади.'),
    cues,
  );
  return { value, steps: combineSteps(...areas.map((area) => area.steps), [sum]), cues };
}

/** One face's area, by the same school machinery a section's area uses. */
export function faceArea(
  proof: SchoolProof,
  points: Pt[],
  subject: AreaSubject,
): { sq: Rad; value: Rad | null; steps: SolutionStep[]; cues: Cue[] } {
  const area = points.length === 3 ? triangleArea(proof, points) : null;
  const polygon = area ? null : polygonByTriangles(proof, points, undefined, subject);
  const sq = area ? area.sq : radMul(polygon!.value, polygon!.value);
  // Coordinates certify a school derivation here as everywhere; they never replace it.
  if (!radEq(polygonArea(points.map((p) => p.position)).underRoot, sq))
    throw new SchoolProofError(tr('Школьный вывод площади грани не подтвердился в точной модели.'));
  return { sq, value: radSqrt(sq), steps: (area ?? polygon!).steps, cues: (area ?? polygon!).cues };
}
