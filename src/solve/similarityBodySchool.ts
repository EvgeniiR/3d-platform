import { tr } from '../i18n/messages';
/**
 * The geometric method on the stage-4 bodies: three bounded similarity patterns and the volume of a parallelepiped.
 *
 * The general bodies (a parallelepiped, an arbitrary prism, a pyramid over a parallelogram or a
 * triangle) have no school argument in general: their oblique edges are not numbers of the
 * statement (D-091). Three questions the textbook's chapter on similarity asks on them are
 * answered by deriving the required base area and height from the selected template
 * givens (SAS, SSS or a parallelogram diagonal, and a height or a lateral edge with its projection):
 *
 * 1. the triangle on the centres of the lateral faces of a prism — every side is a midline of a
 *    triangle with a vertex of the prism at the far end of the face diagonals, so the triangle
 *    is similar to the base with ratio 1/2 and its area is a quarter of the base's;
 * 2. the tetrahedron on the centroids of the four faces of a tetrahedron — two faces share an
 *    edge, and the medians of the two faces to its midpoint are cut in the ratio 1 : 2, so each
 *    edge is a third of the opposite one, the bodies are similar with ratio 1/3 and the volume
 *    is 1/27 of the volume;
 * 3. the tetrahedron ACB₁D₁ of a parallelepiped — the volume with the four corner tetrahedra
 *    cut off, each a sixth of it: V − 4·V/6 = V/3.
 *
 * The volume of the parallelepiped itself is the first half of the third pattern: the base
 * parallelogram `S = ℓb·sin φ` (φ from the cosine rule when a diagonal is given) times the height.
 * A prism or a pyramid on a general base asks the same of the template givens: the base area and
 * the height are what the template states (or finds from a lateral edge), and `V = S·h` or
 * `V = ⅓·S·h` is the whole argument.
 *
 * The lemmas are the planar ratio engine's (`planarRatio.ts`), reached through P's midline
 * helper (`pointBodySchool.ts`); the metric premises retain their selected-given derivations. Every
 * length, ratio and volume is certified against the exact coordinates before it is printed, and
 * a disagreement is a refusal (D-069). Anything else on these bodies keeps its refusal.
 */

import { displayName, exactValue, lengthAnswer, radToTex, valueInContextTex } from '../math/format';
import { type Rad, radAbs, radAdd, radDiv, radEq, radFromInt, radMul, radSub } from '../math/rad';
import { type V3, vLenSq, vParallel, vSub, vTriple } from '../math/vec3';
import { cosDeg, sinDeg } from '../math/parse';
import { rat } from '../math/rational';
import { getTemplate, resolveTemplateDimensions, templateBuildContext } from '../model/templates';
import { divideOrRefuse } from '../model/templateGeometry';
import { midlineSegment, placementStep, pointBodyContext, type PointBodyContext } from './pointBodySchool';
import { planarRatio, type KnownPoint } from './planarRatio';
import { SchoolProof } from './schoolProof';
import { combineSteps, segmentCue, texPoint, texSegment } from './schoolText';
import { SchoolProofError } from './schoolProofError';

import { otherMethodsTail } from './methodSupport';
import { sixEdgeRefusal } from './sixEdgeTetrahedron';
import type { Cue, Pt, Solution, SolutionStep, TaskKind, SolveInput } from './types';

const ONE = radFromInt(1);
const HALF = radDiv(ONE, radFromInt(2))!;
const THIRD = radDiv(ONE, radFromInt(3))!;
const TWO_THIRDS = radDiv(radFromInt(2), radFromInt(3))!;

const tex = (points: readonly Pt[]): string => points.map(texPoint).join('');
const plain = (points: readonly Pt[]): string => points.map((p) => displayName(p.name)).join('');
const square = (x: Rad): Rad => radMul(x, x);
const tripleVolume = (a: V3, b: V3, c: V3, d: V3): Rad => radDiv(radAbs(vTriple(vSub(b, a), vSub(c, a), vSub(d, a))), radFromInt(6))!;
/** Certification needs the exact square, not another root of an already known positive area. */
const triangleAreaSq = (a: V3, b: V3, c: V3): Rad => {
  const u = vSub(b, a),
    v = vSub(c, a);
  const sq = radSub(radMul(vLenSq(u), vLenSq(v)), square(dot(u, v)));
  return radDiv(sq, radFromInt(4))!;
};
const dot = (u: V3, v: V3): Rad => radAdd(radAdd(radMul(u.x, v.x), radMul(u.y, v.y)), radMul(u.z, v.z));

/** Canonical lengths retain the selected givens' provenance. */
interface Givens {
  a: Rad;
  b: Rad;
  h: Rad;
  sin: Rad;
  cos: Rad;
  thirdSq: Rad;
  c?: Rad;
  sss: boolean;
  angle?: string;
  baseDiagonal?: Rad;
  foot: string;
  lateral?: Rad;
  rhoSq: Rad;
}

function givensOf(input: SolveInput): Givens {
  const state = input.scene!.template!,
    template = getTemplate(state.id)!;
  const context = templateBuildContext(template, state.params);
  const dimensions = resolveTemplateDimensions(state.id, state.params);
  const { a, b, h, baseX, baseY, apexX, apexY } = dimensions;
  const sss = state.params.baseMode === 'sss';
  const diagonal = state.params.baseMode === 'diagonal';
  // SAS angles are authored table values; do not recover them by dividing a
  // wide common length scale that the template never needed to invert.
  const angle = sss || diagonal ? undefined : rat(BigInt(context.choice('angle')));
  const sin = diagonal
    ? divideOrRefuse(dimensions.baseUnitY, dimensions.baseUnitB, tr('Синус угла основания'))
    : angle
      ? sinDeg(angle)
      : divideOrRefuse(baseY, b, tr('Синус угла основания'));
  const cos = diagonal
    ? divideOrRefuse(dimensions.baseUnitX, dimensions.baseUnitB, tr('Косинус угла основания'))
    : angle
      ? cosDeg(angle)
      : divideOrRefuse(baseX, b, tr('Косинус угла основания'));
  if (!sin || !cos) throw new SchoolProofError(tr('Точные отношения сторон основания не выражаются в поддерживаемом виде.'));
  return {
    a,
    b,
    h,
    sin,
    cos,
    c: dimensions.c,
    sss,
    baseDiagonal: diagonal ? dimensions.baseDiagonal : undefined,
    angle: sss || diagonal ? undefined : context.choice('angle'),
    thirdSq: dimensions.c ? square(dimensions.c) : radSub(radAdd(square(a), square(b)), radMul(radFromInt(2), radMul(radMul(a, b), cos))),
    foot: context.choice('foot'),
    lateral: dimensions.l,
    rhoSq: radAdd(square(apexX), square(apexY)),
  };
}

/** A lateral edge determines the height only after its projection is established. */
function heightEvidence(proof: SchoolProof, vertices: readonly Pt[], g: Givens, area: Rad): SolutionStep[] {
  if (!g.lateral) return [];
  const parallelogram = vertices.length === 8 || vertices.length === 5,
    n = parallelogram ? 4 : 3;
  const diagonalName = tex([vertices[0], vertices[2]]);
  const lines = [`\\ell=${radToTex(g.a)},\\quad b=${radToTex(g.b)},\\quad L=${radToTex(g.lateral)}`];
  let rho: Rad, expression: string;
  const cosineLine = g.baseDiagonal
    ? `\\cos\\varphi=\\dfrac{${diagonalName}^2-\\ell^2-b^2}{2\\ell b}=${radToTex(g.cos)}`
    : g.sss
      ? `\\cos\\varphi=\\dfrac{\\ell^2+b^2-c^2}{2\\ell b}=${radToTex(g.cos)}`
      : `\\varphi=${g.angle}^\\circ,\\quad\\cos\\varphi=${radToTex(g.cos)}`;
  const aSq = square(g.a),
    bSq = square(g.b),
    abCos = radMul(radMul(g.a, g.b), g.cos);
  const threeSides = () =>
    g.sss && g.c
      ? lines.push(`c=${radToTex(g.c)}`)
      : lines.push(cosineLine, `c^2=\\ell^2+b^2-2\\ell b\\cos\\varphi=${radToTex(g.thirdSq)}`);
  if (g.baseDiagonal) {
    const diagonalSq = square(g.baseDiagonal);
    lines.push(`${diagonalName}=${radToTex(g.baseDiagonal)}`);
    switch (g.foot) {
      case 'A':
        rho = radFromInt(0);
        expression = '0';
        break;
      case 'B':
        rho = aSq;
        expression = '\\ell^2';
        break;
      case 'D':
        rho = bSq;
        expression = 'b^2';
        break;
      case 'C':
        rho = diagonalSq;
        expression = `${diagonalName}^2`;
        break;
      case 'mid-AB':
        rho = radDiv(aSq, radFromInt(4))!;
        expression = '\\dfrac{\\ell^2}{4}';
        break;
      case 'mid-AD':
        rho = radDiv(bSq, radFromInt(4))!;
        expression = '\\dfrac{b^2}{4}';
        break;
      case 'center':
        rho = radDiv(diagonalSq, radFromInt(4))!;
        expression = `\\dfrac{${diagonalName}^2}{4}`;
        break;
      case 'mid-BC':
        rho = radDiv(radSub(radMul(radFromInt(2), radAdd(aSq, diagonalSq)), bSq), radFromInt(4))!;
        expression = `\\dfrac{2\\ell^2+2${diagonalName}^2-b^2}{4}`;
        break;
      case 'mid-CD':
        rho = radDiv(radSub(radMul(radFromInt(2), radAdd(bSq, diagonalSq)), aSq), radFromInt(4))!;
        expression = `\\dfrac{2b^2+2${diagonalName}^2-\\ell^2}{4}`;
        break;
      default:
        throw new SchoolProofError(
          tr('Геометрический метод пока не выводит эту проекцию бокового ребра. Используйте координатно-векторный метод.'),
        );
    }
  } else if (g.foot === 'A') {
    rho = radFromInt(0);
    expression = '0';
  } else if (g.foot === 'B') {
    rho = aSq;
    expression = '\\ell^2';
  } else if (g.foot === 'D' || (g.foot === 'C' && !parallelogram)) {
    rho = bSq;
    expression = 'b^2';
  } else if (g.foot === 'mid-AB') {
    rho = radMul(aSq, radMul(HALF, HALF));
    expression = '\\dfrac{\\ell^2}{4}';
  } else if (g.foot === 'mid-AC' || g.foot === 'mid-AD') {
    rho = radMul(bSq, radMul(HALF, HALF));
    expression = '\\dfrac{b^2}{4}';
  } else if (g.foot === 'center' || (parallelogram && ['C', 'mid-BC', 'mid-CD'].includes(g.foot))) {
    lines.push(cosineLine);
    const diagonalSq = radAdd(radAdd(aSq, bSq), radMul(radFromInt(2), abCos));
    if (g.foot === 'C') {
      rho = diagonalSq;
      expression = '\\ell^2+b^2+2\\ell b\\cos\\varphi';
    } else if (g.foot === 'mid-BC') {
      rho = radAdd(radAdd(aSq, radDiv(bSq, radFromInt(4))!), abCos);
      expression = '\\ell^2+\\dfrac{b^2}{4}+\\ell b\\cos\\varphi';
    } else if (g.foot === 'mid-CD') {
      rho = radAdd(radAdd(radDiv(aSq, radFromInt(4))!, bSq), abCos);
      expression = '\\dfrac{\\ell^2}{4}+b^2+\\ell b\\cos\\varphi';
    } else {
      rho = radDiv(diagonalSq, radFromInt(4))!;
      expression = '\\dfrac{\\ell^2+b^2+2\\ell b\\cos\\varphi}{4}';
    }
  } else {
    threeSides();
    if (g.foot === 'centroid' || g.foot === 'mid-BC') {
      const divisor = g.foot === 'centroid' ? 9 : 4;
      rho = radDiv(radSub(radMul(radFromInt(2), radAdd(aSq, bSq)), g.thirdSq), radFromInt(divisor))!;
      expression = `\\dfrac{2\\ell^2+2b^2-c^2}{${divisor}}`;
    } else {
      lines.push(`S=${radToTex(area)}`);
      // Cancel the positive side factors in S=ab sinφ/2 before division; the
      // equivalent displayed abc/(4S) formula must not invert a wide common scale.
      const radiusSq = radDiv(g.thirdSq, radMul(radFromInt(4), square(g.sin)));
      if (!radiusSq) throw new SchoolProofError(tr('Радиус основания не выражается в поддерживаемом точном виде.'));
      if (g.foot === 'circumcenter') {
        rho = radiusSq;
        expression = '\\dfrac{\\ell^2b^2c^2}{16S^2}';
      } else if (g.foot === 'orthocenter') {
        lines.push(cosineLine, `R^2=\\dfrac{\\ell^2b^2c^2}{16S^2}=${radToTex(radiusSq)}`);
        rho = radMul(radFromInt(4), radMul(radiusSq, square(g.cos)));
        expression = '4R^2\\cos^2\\varphi';
      } else if (g.foot === 'incenter' && g.c) {
        if (!g.sss) lines.push(`c=${radToTex(g.c)}`);
        const semiperimeter = radMul(radAdd(radAdd(g.a, g.b), g.c), HALF);
        // Normalize the three sides before S/s, keeping the common length outside
        // the quotient even when it contains more radical generators than Rad division.
        const label = tr('Радиус вписанной окружности');
        const bUnit = divideOrRefuse(g.b, g.a, label),
          cUnit = divideOrRefuse(g.c, g.a, label);
        const inradius = radMul(g.a, divideOrRefuse(radMul(bUnit, g.sin), radAdd(radAdd(ONE, bUnit), cUnit), label));
        lines.push(`s=\\dfrac{\\ell+b+c}{2}=${radToTex(semiperimeter)},\\quad r=\\dfrac{S}{s}=${radToTex(inradius)}`, cosineLine);
        rho = radDiv(radMul(radFromInt(2), square(inradius)), radSub(ONE, g.cos))!;
        expression = '\\dfrac{2r^2}{1-\\cos\\varphi}';
      } else
        throw new SchoolProofError(
          tr('Геометрический метод пока не выводит эту проекцию бокового ребра. Используйте координатно-векторный метод.'),
        );
    }
  }
  if (!rho || !radEq(rho, g.rhoSq) || !radEq(radSub(square(g.lateral), rho), square(g.h))) {
    throw new SchoolProofError(tr('Высота из бокового ребра не подтвердилась в точной модели.'));
  }
  lines.push(`\\rho^2=${expression}=${radToTex(rho)}`, `h^2=L^2-\\rho^2=${radToTex(square(g.h))},\\quad h=${radToTex(g.h)}`);
  const note = g.baseDiagonal
    ? tr(
        'Расстояние до вершины или середины стороны находим по заданным сторонам и диагонали; для середины используем формулу медианы. Точка пересечения диагоналей делит каждую пополам. Затем находим высоту по теореме Пифагора.',
      )
    : g.foot === 'centroid'
      ? tr(
          'Расстояние от {{0}} до точки пересечения медиан — две трети медианы; её квадрат находим по формуле медианы. Затем применяем теорему Пифагора к боковому ребру, его проекции и высоте.',
          [plain([vertices[0]])],
        )
      : g.foot === 'circumcenter'
        ? tr(
            'Проекция бокового ребра — радиус описанной окружности R=ℓbc/(4S). Теорема Пифагора для бокового ребра, его проекции и высоты даёт h.',
          )
        : g.foot === 'orthocenter'
          ? tr(
              'Расстояние от вершины {{0}} до ортоцентра равно 2R|cos φ|, где R — радиус описанной окружности и φ — угол при {{0}}. Затем находим высоту по теореме Пифагора.',
              [plain([vertices[0]])],
            )
          : g.foot === 'incenter'
            ? tr(
                'Расстояние от {{0}} до центра вписанной окружности равно r/sin(φ/2), где r=S/s. Используем sin²(φ/2)=(1−cos φ)/2; затем находим высоту по теореме Пифагора.',
                [plain([vertices[0]])],
              )
            : g.foot === 'center'
              ? tr(
                  'Проекция бокового ребра равна половине диагонали параллелограмма. Её квадрат находим по теореме косинусов, затем высоту — по теореме Пифагора.',
                )
              : g.foot === 'mid-BC' && !parallelogram
                ? tr(
                    'Проекция бокового ребра — медиана треугольного основания из {{0}}. Находим её квадрат по формуле медианы, затем высоту — по теореме Пифагора.',
                    [plain([vertices[0]])],
                  )
                : tr(
                    'Находим квадрат расстояния от {{0}} до заданной проекции по сторонам и углу основания. Боковое ребро, его проекция и высота образуют прямоугольный треугольник; применяем теорему Пифагора.',
                    [plain([vertices[0]])],
                  );
  return [
    proof.step(tr('Высота по боковому ребру'), lines, note, [
      { kind: 'polygon', points: vertices.slice(0, n).map((point) => point.position), color: 'a' },
      { kind: 'segment', from: vertices[0].position, to: vertices[n].position, color: 'aux' },
    ]),
  ];
}

/**
 * The angle of a triangle by its vertex alone: the three-letter spelling of an angle is also a
 * cyclic order of the letters of a face, and a task that names that face has one order only.
 */
const displayAngle = (vertex: Pt): string => texPoint(vertex);

const refusal = (kind: TaskKind, what: string): SchoolProofError =>
  new SchoolProofError(
    tr(
      '{{0}} Для такой фигуры геометрическое решение площадки пока выводит только: площадь треугольника на центрах боковых граней призмы, объём тетраэдра на центрах граней тетраэдра, объём тетраэдра ACB₁D₁ в параллелепипеде и объём призмы или пирамиды по площади основания и высоте. {{1}}',
      [what, otherMethodsTail(kind, 'synthetic')],
    ),
  );

/** The faces of a point defined as a face centre, by the vertex ids; null for any other definition. */
function centreRefs(input: SolveInput, point: Pt): string[] | null {
  const def = input.scene?.points.find((candidate) => candidate.id === point.id)?.def;
  return def?.kind === 'face-center' ? [...def.refs] : null;
}

/** The base area follows from SAS by the sine formula, or from SSS by Heron's formula. */
function baseArea(proof: SchoolProof, vertices: readonly Pt[], g: Givens, name: string): { value: Rad; step: SolutionStep } {
  const [a, b, c] = vertices;
  const value = radMul(radMul(radMul(g.a, g.b), g.sin), HALF);
  const base = tex([a, b, c]);
  if (g.sss && g.c) {
    const semiperimeter = radMul(radAdd(radAdd(g.a, g.b), g.c), HALF);
    const heron = radMul(radMul(semiperimeter, radSub(semiperimeter, g.a)), radMul(radSub(semiperimeter, g.b), radSub(semiperimeter, g.c)));
    if (!radEq(square(value), heron) || !radEq(square(value), triangleAreaSq(a.position, b.position, c.position)))
      throw new SchoolProofError(tr('Площадь основания не подтвердилась в точной модели.'));
    const step = proof.step(
      tr('Площадь основания {{0}}', [name]),
      [
        `\\ell=${radToTex(g.a)},\\quad b=${radToTex(g.b)},\\quad c=${radToTex(g.c)}`,
        `s=\\dfrac{\\ell+b+c}{2}=${radToTex(semiperimeter)}`,
        `S_{${base}}=\\sqrt{s(s-\\ell)(s-b)(s-c)}=${radToTex(value)}`,
      ],
      tr('Три стороны основания заданы. Находим полупериметр и применяем формулу Герона.'),
      [{ kind: 'polygon', points: [a, b, c].map((point) => point.position), color: 'a', filled: true }],
    );
    return { value, step };
  }
  const step = proof.step(
    tr('Площадь основания {{0}}', [name]),
    [
      `S_{${base}}=\\dfrac12\\,${texSegment(a, b)}\\cdot ${texSegment(a, c)}\\cdot\\sin\\angle ${displayAngle(a)}`,
      `S_{${base}}=\\dfrac12\\cdot ${valueInContextTex(g.a, 'factor')}\\cdot ${valueInContextTex(g.b, 'factor')}\\cdot ${valueInContextTex(g.sin, 'factor')}`,
      `S_{${base}}=${radToTex(value)}`,
    ],
    tr('Площадь треугольника равна половине произведения двух сторон на синус угла между ними.'),
    [{ kind: 'polygon', points: [a, b, c].map((p) => p.position), color: 'a', filled: true }],
  );
  if (!radEq(square(value), triangleAreaSq(a.position, b.position, c.position)))
    throw new SchoolProofError(tr('Площадь основания не подтвердилась в точной модели.'));
  return { value, step };
}

// ───────────────────────────── 1. the triangle on the centres of the lateral faces ─────────────────────────────

function prismCentres(proof: SchoolProof, context: PointBodyContext, input: SolveInput, g: Givens): Solution {
  const tri = input.slots.tri;
  const v = proof.vertices as Pt[];
  if (tri?.length !== 3 || v.length !== 6)
    throw refusal('triangle-area', tr('Треугольник не составлен из центров трёх боковых граней треугольной призмы.'));
  const lateral = [0, 1, 2].map((i) => [v[i], v[(i + 1) % 3], v[3 + ((i + 1) % 3)], v[3 + i]]);
  const key = (ids: readonly string[]) => [...ids].sort().join('|');
  const faces = tri.map((p) =>
    lateral.findIndex((face) => {
      const refs = centreRefs(input, p);
      return refs !== null && key(refs) === key(face.map((q) => q.id));
    }),
  );
  if (faces.some((f) => f < 0) || new Set(faces).size !== 3)
    throw refusal('triangle-area', tr('Треугольник не составлен из центров трёх боковых граней треугольной призмы.'));
  const [a, b, c] = v;
  // The bases are equal triangles (a translation), so one statement of the sides serves both rings.
  const third = g.thirdSq;
  const sides = proof.step(
    tr('Стороны оснований'),
    [
      `${texSegment(a, b)}=${valueInContextTex(g.a, 'factor')}`,
      `${texSegment(a, c)}=${valueInContextTex(g.b, 'factor')}`,
      ...(g.sss && g.c
        ? [`${texSegment(b, c)}=${radToTex(g.c)}`]
        : [
            `${texSegment(b, c)}^2=${texSegment(a, b)}^2+${texSegment(a, c)}^2`,
            `{}-2\\cdot ${texSegment(a, b)}\\cdot ${texSegment(a, c)}\\cos\\angle ${displayAngle(a)}`,
            `${texSegment(b, c)}^2=${valueInContextTex(g.a, 'factor')}^2+${valueInContextTex(g.b, 'factor')}^2-2\\cdot ${valueInContextTex(g.a, 'factor')}\\cdot ${valueInContextTex(g.b, 'factor')}\\cdot ${valueInContextTex(g.cos, 'factor')}`,
            `${texSegment(b, c)}^2=${radToTex(third)}`,
          ]),
    ],
    g.sss
      ? tr(
          'Все три стороны основания заданы. Основания призмы равны и параллельны, поэтому соответствующие стороны верхнего основания равны им.',
        )
      : tr(
          'Третья сторона основания следует из теоремы косинусов. Основания призмы равны (параллельный перенос), поэтому соответствующие стороны верхнего основания равны им.',
        ),
    [segmentCue(a, b, 'a'), segmentCue(a, c, 'a'), segmentCue(b, c, 'b')],
  );
  const sq = [square(g.a), square(g.b), third];
  [
    [0, 1],
    [0, 2],
    [1, 2],
  ].forEach(([i, j], n) => {
    proof.deriveLength(v[i], v[j], sq[n], [sides]);
    proof.deriveLength(v[3 + i], v[3 + j], sq[n], [sides]);
  });
  const area = baseArea(proof, [a, b, c], g, plain([a, b, c]));
  const pairs: [Pt, Pt][] = [
    [tri[0], tri[1]],
    [tri[1], tri[2]],
    [tri[0], tri[2]],
  ];
  const facts = pairs.map(([p, q]) => {
    const fact = midlineSegment(context, p, q);
    if (!fact || !radEq(fact.factor, HALF)) throw refusal('triangle-area', tr('Сторона треугольника не оказалась средней линией.'));
    return fact;
  });
  const base = (p: Pt): Pt => v[v.findIndex((q) => q.id === p.id) % 3];
  const over = facts.map((f) => f.over.map(base) as [Pt, Pt]);
  // The corner of the base each corner of the triangle answers to: the vertex its two sides' bases share.
  const corner = (first: number, second: number): Pt | undefined => over[first].find((p) => over[second].some((q) => q.id === p.id));
  const match = [corner(0, 2), corner(0, 1), corner(1, 2)];
  if (match.some((p) => p === undefined) || new Set(match.map((p) => p!.id)).size !== 3)
    throw refusal('triangle-area', tr('Стороны треугольника не соответствуют сторонам основания.'));
  const name = tex(tri),
    image = tex(match as Pt[]);
  const ratio = pairs.map(([p, q], i) => `\\dfrac{${texSegment(p, q)}}{${texSegment(over[i][0], over[i][1])}}`).join('=');
  const value = radMul(area.value, radMul(HALF, HALF));
  if (!radEq(square(value), triangleAreaSq(tri[0].position, tri[1].position, tri[2].position)))
    throw new SchoolProofError(tr('Площадь треугольника не подтвердилась в точной модели.'));
  const cues: Cue[] = [{ kind: 'polygon', points: tri.map((p) => p.position), color: 'result', filled: true }];
  const similar = proof.step(
    tr('Подобие треугольников {{0}} и {{1}}', [plain(tri), plain(match as Pt[])]),
    [`${ratio}=\\dfrac12`, `\\triangle ${name}\\sim\\triangle ${image},\\qquad k=\\dfrac12`],
    tr(
      'Все три стороны треугольника относятся к сторонам основания как 1 : 2, значит, треугольники подобны. Площади подобных фигур относятся как квадрат коэффициента подобия.',
    ),
    cues,
  );
  const result = proof.step(
    tr('Площадь треугольника'),
    [`S_{${name}}=k^2\\cdot S_{${image}}=\\dfrac14\\cdot ${valueInContextTex(exactValue(area.value), 'factor')}=${radToTex(value)}`],
    tr('Площадь треугольника на центрах боковых граней — четверть площади основания.'),
    cues,
  );
  const middle = facts.flatMap((f) => combineSteps(f.premises, f.lemma));
  return {
    question: tr('Площадь треугольника {{0}}', [plain(tri)]),
    steps: combineSteps(
      [sides],
      [area.step],
      placementStep(
        context,
        facts.flatMap((f) => f.placed),
      ),
      middle,
      [similar, result],
    ),
    answerTex: `S = ${lengthAnswer(exactValue(value))}`,
    cues,
    warnings: [],
  };
}

// ───────────────────────────── 2. the tetrahedron on the centroids of the faces ─────────────────────────────

/** The volume of the whole tetrahedron with the steps that find it, for a figure whose height the base-and-height givens do not state. */
export interface WholeVolume {
  steps: SolutionStep[];
  volume: Rad;
}

function tetrahedronCentroids(
  proof: SchoolProof,
  input: SolveInput,
  g: Givens | null,
  wholeVolume?: (proof: SchoolProof) => WholeVolume,
): Solution {
  const tetra = input.slots.tetra;
  const v = proof.vertices as Pt[];
  if (tetra?.length !== 4 || v.length !== 4)
    throw refusal('tetrahedron-volume', tr('Тетраэдр не составлен из точек пересечения медиан четырёх граней.'));
  // Each centroid answers to the vertex its face lies opposite.
  const opposite = tetra.map((p) => {
    const refs = centreRefs(input, p);
    const missing = refs?.length === 3 ? v.filter((q) => !refs.includes(q.id)) : [];
    return missing.length === 1 ? missing[0] : null;
  });
  if (opposite.some((q) => q === null) || new Set(opposite.map((q) => q!.id)).size !== 4)
    throw refusal('tetrahedron-volume', tr('Тетраэдр не составлен из точек пересечения медиан четырёх граней.'));
  const whole = tex(v);
  let volume: Rad, volumeSteps: SolutionStep[];
  if (wholeVolume) ({ volume, steps: volumeSteps } = wholeVolume(proof));
  else {
    const apex = v[3],
      [a, b, c] = v;
    const area = baseArea(proof, [a, b, c], g!, plain([a, b, c]));
    const heightSteps = heightEvidence(proof, v, g!, area.value);
    volume = radMul(radMul(radMul(area.value, g!.h), THIRD), ONE);
    if (!radEq(volume, tripleVolume(a.position, b.position, c.position, apex.position)))
      throw new SchoolProofError(tr('Объём тетраэдра не подтвердился в точной модели.'));
    const volumeStep = proof.step(
      tr('Объём тетраэдра {{0}}', [plain(v)]),
      [
        `V_{${whole}}=\\dfrac13\\,S_{${tex([a, b, c])}}\\cdot h=\\dfrac13\\cdot ${valueInContextTex(exactValue(area.value), 'factor')}\\cdot ${valueInContextTex(g!.h, 'factor')}`,
        `V_{${whole}}=${radToTex(volume)}`,
      ],
      g!.lateral
        ? tr('Объём пирамиды равен трети произведения площади основания на найденную высоту.')
        : tr('Объём пирамиды равен трети произведения площади основания на высоту; высота из вершины {{0}} задана условием.', [
            plain([apex]),
          ]),
      [
        { kind: 'polygon', points: [a, b, c].map((p) => p.position), color: 'a', filled: true },
        { kind: 'point', at: apex.position, label: displayName(apex.name), color: 'aux' },
      ],
    );
    volumeSteps = [area.step, ...heightSteps, volumeStep];
  }
  // One pair of faces in full: the median plane through their common edge's midpoint.
  const [kp, kq] = tetra,
    p = opposite[0]!,
    q = opposite[1]!;
  const [r, t] = v.filter((w) => w.id !== p.id && w.id !== q.id);
  const e = proof.divide(r, t, HALF, 'E');
  const ends = `${plain([r, t])}`;
  const medians = proof.step(
    tr('Медианы граней {{0}} и {{1}}', [plain([q, r, t]), plain([p, r, t])]),
    [
      `${texSegment(e, r)}=${texSegment(e, t)}`,
      `${texSegment(e, kp)}=\\dfrac13\\,${texSegment(e, q)},\\qquad ${texSegment(e, kq)}=\\dfrac13\\,${texSegment(e, p)}`,
    ],
    tr(
      '{{0}} — середина общего ребра {{1}}, {{2}}{{3}} и {{4}}{{5}} — медианы граней. Точка пересечения медиан делит медиану в отношении 2 : 1, считая от вершины.',
      [displayName(e.name), ends, displayName(q.name), displayName(e.name), displayName(p.name), displayName(e.name)],
    ),
    [
      segmentCue(q, e, 'a'),
      segmentCue(p, e, 'a'),
      { kind: 'point', at: kp.position, label: displayName(kp.name), color: 'result' },
      { kind: 'point', at: kq.position, label: displayName(kq.name), color: 'result' },
    ],
  );
  proof.certifyDivision(kp, q, e, TWO_THIRDS, [medians]);
  proof.certifyDivision(kq, p, e, TWO_THIRDS, [medians]);
  const known: KnownPoint[] = [
    ...v.map((point): KnownPoint => ({ point, how: { kind: 'vertex' } })),
    { point: e, how: { kind: 'given', on: [r, t], share: HALF } },
    { point: kp, how: { kind: 'given', on: [q, e], share: TWO_THIRDS } },
    { point: kq, how: { kind: 'given', on: [p, e], share: TWO_THIRDS } },
  ];
  const result = planarRatio({
    carrier: { kind: 'median', points: [p, q, e] },
    points: known,
    figure: pointBodyContext(proof, input).figure,
    names: proof.points,
    target: { kind: 'parallel-segments', first: [kp, kq], second: [p, q] },
  });
  if (!result.ok || !radEq(result.derivations[0].value, THIRD))
    throw refusal('tetrahedron-volume', tr('Отрезок между центрами двух граней не оказался третью ребра.'));
  const derivation = result.derivations[0];
  // The other five edges the same way: two faces share an edge, and the medians to its midpoint are cut 1 : 2.
  const edges: string[] = [];
  for (let i = 0; i < 4; i += 1)
    for (let j = i + 1; j < 4; j += 1) {
      const from = tetra[i].position,
        to = tetra[j].position,
        first = opposite[i]!.position,
        second = opposite[j]!.position;
      if (
        !radEq(vLenSq(vSub(to, from)), radMul(vLenSq(vSub(second, first)), square(THIRD))) ||
        !vParallel(vSub(to, from), vSub(second, first))
      ) {
        throw new SchoolProofError(tr('Ребро тетраэдра на центрах граней не оказалось третью ребра исходного тетраэдра.'));
      }
      edges.push(`${texSegment(tetra[i], tetra[j])}=\\dfrac13\\,${texSegment(opposite[i]!, opposite[j]!)}`);
    }
  const cues: Cue[] = [{ kind: 'polygon', points: tetra.map((k) => k.position), color: 'result' }];
  const similar = proof.step(
    tr('Подобие тетраэдров {{0}} и {{1}}', [plain(tetra), plain(v)]),
    [...edges, `${tex(tetra)}\\sim ${whole},\\qquad k=\\dfrac13`],
    tr(
      'Каждые две грани имеют общее ребро, и к его середине их медианы делятся в отношении 1 : 2 — рассуждение, выше записанное для одной пары. Все шесть рёбер относятся как 1 : 3, значит, тетраэдры подобны.',
    ),
    cues,
  );
  const answer = radMul(volume, radMul(radMul(THIRD, THIRD), THIRD));
  if (!radEq(answer, tripleVolume(tetra[0].position, tetra[1].position, tetra[2].position, tetra[3].position)))
    throw new SchoolProofError(tr('Объём тетраэдра на центрах граней не подтвердился в точной модели.'));
  const conclusion = proof.step(
    tr('Объём тетраэдра {{0}}', [plain(tetra)]),
    [`V_{${tex(tetra)}}=k^3\\cdot V_{${whole}}=\\dfrac1{27}\\cdot ${valueInContextTex(exactValue(volume), 'factor')}=${radToTex(answer)}`],
    tr('Объёмы подобных тел относятся как куб коэффициента подобия.'),
    cues,
  );
  return {
    question: tr('Объём тетраэдра {{0}}', [plain(tetra)]),
    steps: combineSteps(volumeSteps, proof.divisionOf(e)?.steps ?? [], [medians], derivation.steps, [similar, conclusion]),
    answerTex: `V = ${lengthAnswer(exactValue(answer))}`,
    cues,
    warnings: [],
  };
}

// ───────────────────────────── 3. the tetrahedron ACB₁D₁ in a parallelepiped ─────────────────────────────

/**
 * The volume of a parallelepiped: the area of the base parallelogram (`S = ℓb·sin φ`, the angle φ
 * read off a diagonal by the law of cosines when the diagonal is what is given) times the height
 * (given, or found from a lateral edge and its projection). The same steps open the question on
 * the tetrahedron inside it.
 */
function parallelogramBase(proof: SchoolProof, v: Pt[], g: Givens): { steps: SolutionStep[]; area: Rad } {
  const [a, b, c, d] = v;
  const diagonalName = texSegment(a, c);
  if (
    g.baseDiagonal &&
    (!radEq(square(g.baseDiagonal), radAdd(radAdd(square(g.a), square(g.b)), radMul(radFromInt(2), radMul(radMul(g.a, g.b), g.cos)))) ||
      !radEq(radAdd(square(g.cos), square(g.sin)), ONE))
  ) {
    throw new SchoolProofError(tr('Точные отношения сторон основания не выражаются в поддерживаемом виде.'));
  }
  const angleSteps = g.baseDiagonal
    ? [
        proof.step(
          tr('Угол основания по диагонали'),
          [
            `\\ell=${texSegment(a, b)}=${radToTex(g.a)},\\quad b=${texSegment(b, c)}=${radToTex(g.b)},\\quad ${diagonalName}=${radToTex(g.baseDiagonal)}`,
            `\\varphi=\\angle ${tex([b, a, d])},\\quad ${diagonalName}^2=\\ell^2+b^2+2\\ell b\\cos\\varphi`,
            `\\cos\\varphi=\\dfrac{${diagonalName}^2-\\ell^2-b^2}{2\\ell b}=${radToTex(g.cos)}`,
            `\\sin\\varphi=\\sqrt{1-\\cos^2\\varphi}=${radToTex(g.sin)}>0`,
          ],
          tr(
            'Применяем теорему косинусов к треугольнику из двух соседних сторон и заданной диагонали. Соседние углы параллелограмма в сумме дают 180°. Синус внутреннего угла положителен.',
          ),
          [
            { kind: 'polygon', points: [a, b, c].map((point) => point.position), color: 'aux', filled: true },
            segmentCue(a, b, 'a'),
            segmentCue(b, c, 'b'),
            segmentCue(a, c, 'result'),
            { kind: 'angle', at: a.position, toward1: b.position, toward2: d.position, color: 'result', label: 'φ' },
          ],
        ),
      ]
    : [];
  const baseArea4 = radMul(radMul(g.a, g.b), g.sin);
  const base = proof.step(
    tr('Площадь основания'),
    [
      `S_{${tex(v.slice(0, 4))}}=${texSegment(a, b)}\\cdot ${texSegment(a, d)}\\cdot\\sin\\angle ${tex([b, a, d])}`,
      `S_{${tex(v.slice(0, 4))}}=${valueInContextTex(g.a, 'factor')}\\cdot ${valueInContextTex(g.b, 'factor')}\\cdot ${valueInContextTex(g.sin, 'factor')}=${radToTex(baseArea4)}`,
    ],
    tr('Площадь параллелограмма равна произведению двух соседних сторон на синус угла между ними.'),
    [{ kind: 'polygon', points: v.slice(0, 4).map((p) => p.position), color: 'a', filled: true }],
    angleSteps.length > 0 ? { dependsOn: angleSteps.map((step) => step.id) } : {},
  );
  const heightSteps = heightEvidence(proof, v, g, baseArea4);
  return { steps: [...angleSteps, base, ...heightSteps], area: baseArea4 };
}

function parallelepipedWhole(proof: SchoolProof, v: Pt[], g: Givens): { steps: SolutionStep[]; whole: Rad } {
  const { steps: baseSteps, area: baseArea4 } = parallelogramBase(proof, v, g);
  const whole = radMul(baseArea4, g.h);
  const volumeStep = proof.step(
    tr('Объём параллелепипеда'),
    [
      `V=S_{${tex(v.slice(0, 4))}}\\cdot h=${valueInContextTex(exactValue(baseArea4), 'factor')}\\cdot ${valueInContextTex(g.h, 'factor')}=${radToTex(whole)}`,
    ],
    g.lateral
      ? tr('Объём призмы, в том числе параллелепипеда, равен произведению площади основания на найденную высоту.')
      : tr('Объём призмы, в том числе параллелепипеда, равен произведению площади основания на высоту; высота задана условием.'),
    [{ kind: 'polygon', points: v.slice(0, 4).map((p) => p.position), color: 'a' }],
  );
  return { steps: [...baseSteps, volumeStep], whole };
}

/**
 * The volume of a prism on a triangle, of a pyramid on a triangle or of a pyramid on a parallelogram:
 * the base area times the height, or a third of it. Both come from the template givens, as for the
 * parallelepiped; the exact coordinates certify the result before it is printed.
 */
function baseHeightVolume(proof: SchoolProof, v: Pt[], g: Givens, id: string): Solution {
  const pyramid = id !== 'general-prism';
  const parallelogram = id === 'parallelogram-pyramid';
  const base = v.slice(0, parallelogram ? 4 : 3);
  const [a, b] = base,
    last = base[base.length - 1];
  let area: Rad;
  let steps: SolutionStep[];
  if (parallelogram) ({ steps, area } = parallelogramBase(proof, v, g));
  else {
    const triangle = baseArea(proof, [a, b, last], g, plain(base));
    area = triangle.value;
    steps = [triangle.step, ...heightEvidence(proof, v, g, area)];
  }
  const volume = pyramid ? radMul(radMul(area, g.h), THIRD) : radMul(area, g.h);
  // The parallelepiped on the three edges from A (two sides of the base and the lateral edge) holds a prism on a triangle twice,
  // a pyramid on a triangle six times and a pyramid on a parallelogram three times.
  const edges = [
    vSub(b.position, a.position),
    vSub((parallelogram ? v[3] : last).position, a.position),
    vSub(v[base.length].position, a.position),
  ] as const;
  const exact = radDiv(radAbs(vTriple(edges[0], edges[1], edges[2])), radFromInt(!pyramid ? 2 : parallelogram ? 3 : 6))!;
  if (!radEq(volume, exact)) throw new SchoolProofError(tr('Объём не подтвердился в точной модели.'));
  const title =
    id === 'general-prism'
      ? tr('Объём призмы {{0}}', [plain(v)])
      : parallelogram
        ? tr('Объём пирамиды {{0}}', [plain(v)])
        : tr('Объём тетраэдра {{0}}', [plain(v)]);
  const baseTex = tex(base);
  const volumeStep = proof.step(
    title,
    [
      pyramid
        ? `V=\\dfrac13\\,S_{${baseTex}}\\cdot h=\\dfrac13\\cdot ${valueInContextTex(exactValue(area), 'factor')}\\cdot ${valueInContextTex(g.h, 'factor')}=${radToTex(volume)}`
        : `V=S_{${baseTex}}\\cdot h=${valueInContextTex(exactValue(area), 'factor')}\\cdot ${valueInContextTex(g.h, 'factor')}=${radToTex(volume)}`,
    ],
    pyramid
      ? g.lateral
        ? tr('Объём пирамиды равен трети произведения площади основания на найденную высоту.')
        : tr('Объём пирамиды равен трети произведения площади основания на высоту; высота из вершины {{0}} задана условием.', [
            plain([v[base.length]]),
          ])
      : g.lateral
        ? tr('Объём призмы, в том числе параллелепипеда, равен произведению площади основания на найденную высоту.')
        : tr('Объём призмы, в том числе параллелепипеда, равен произведению площади основания на высоту; высота задана условием.'),
    [{ kind: 'polygon', points: base.map((p) => p.position), color: 'a', filled: true }, segmentCue(a, v[base.length], 'result')],
  );
  return {
    question: tr('Объём многогранника {{0}}', [plain(v)]),
    steps: [...steps, volumeStep],
    answerTex: `V = ${lengthAnswer(exactValue(volume))}`,
    cues: [{ kind: 'polygon', points: base.map((p) => p.position), color: 'a' }],
    warnings: [],
  };
}

function parallelepipedVolume(proof: SchoolProof, v: Pt[], g: Givens): Solution {
  const { steps, whole } = parallelepipedWhole(proof, v, g);
  if (
    !radEq(
      whole,
      radAbs(vTriple(vSub(v[1].position, v[0].position), vSub(v[3].position, v[0].position), vSub(v[4].position, v[0].position))),
    )
  ) {
    throw new SchoolProofError(tr('Объём параллелепипеда не подтвердился в точной модели.'));
  }
  const cues: Cue[] = [{ kind: 'polygon', points: v.slice(0, 4).map((p) => p.position), color: 'a' }];
  return {
    question: tr('Объём многогранника {{0}}', [plain(v)]),
    steps,
    answerTex: `V = ${lengthAnswer(exactValue(whole))}`,
    cues,
    warnings: [],
  };
}

function parallelepipedTetrahedron(proof: SchoolProof, input: SolveInput, g: Givens): Solution {
  const tetra = input.slots.tetra;
  const v = proof.vertices as Pt[];
  if (tetra?.length !== 4 || v.length !== 8)
    throw refusal(
      'tetrahedron-volume',
      tr('Тетраэдр не составлен из четырёх вершин параллелепипеда, никакие две из которых не соединены ребром.'),
    );
  const index = tetra.map((p) => v.findIndex((q) => q.id === p.id));
  // An edge of the parallelepiped: a side of a base ring, or a lateral edge between the rings.
  const adjacent = (i: number, j: number): boolean => (i < 4 === j < 4 ? ((i - j + 4) % 4) % 2 === 1 : i % 4 === j % 4);
  if (index.some((i) => i < 0) || index.some((i) => index.some((j) => i !== j && adjacent(i, j))))
    throw refusal(
      'tetrahedron-volume',
      tr('Тетраэдр не составлен из четырёх вершин параллелепипеда, никакие две из которых не соединены ребром.'),
    );
  const { steps: wholeSteps, whole } = parallelepipedWhole(proof, v, g);
  // The four vertices left out each cut off a corner: its three neighbours are all in the tetrahedron.
  const sixth = radDiv(whole, radFromInt(6))!;
  const corners = v
    .map((w, i) => ({ w, i }))
    .filter(({ i }) => !index.includes(i))
    .map(({ w, i }) => {
      const around = v.filter((_, j) => adjacent(i, j) && j !== i);
      if (around.length !== 3 || !radEq(tripleVolume(w.position, around[0].position, around[1].position, around[2].position), sixth)) {
        throw new SchoolProofError(tr('Угловой тетраэдр не оказался шестой частью объёма параллелепипеда.'));
      }
      return [w, ...around];
    });
  const cornerStep = proof.step(
    tr('Четыре угловых тетраэдра'),
    [...corners.map((corner) => `V_{${tex(corner)}}=\\dfrac13\\cdot\\dfrac12\\,S_{${tex(v.slice(0, 4))}}\\cdot h=\\dfrac16\\,V`)],
    tr(
      'Диагональ делит параллелограмм-грань на два равных треугольника; высота от третьего ребра — высота параллелепипеда. Объём пирамиды — треть произведения площади основания на высоту.',
    ),
    corners.flatMap((corner): Cue[] => [{ kind: 'polygon', points: corner.map((p) => p.position), color: 'aux' }]),
  );
  const answer = radSub(whole, radMul(radFromInt(4), sixth));
  if (!radEq(answer, tripleVolume(tetra[0].position, tetra[1].position, tetra[2].position, tetra[3].position)))
    throw new SchoolProofError(tr('Объём тетраэдра не подтвердился в точной модели.'));
  const cues: Cue[] = [{ kind: 'polygon', points: tetra.map((p) => p.position), color: 'result' }];
  const result = proof.step(
    tr('Объём тетраэдра {{0}}', [plain(tetra)]),
    [
      `V_{${tex(tetra)}}=V-4\\cdot\\dfrac{V}{6}=\\dfrac{V}{3}`,
      `V_{${tex(tetra)}}=\\dfrac13\\cdot ${valueInContextTex(exactValue(whole), 'factor')}=${radToTex(answer)}`,
    ],
    tr('Тетраэдр — то, что остаётся от параллелепипеда после отсечения четырёх угловых тетраэдров.'),
    cues,
  );
  return {
    question: tr('Объём тетраэдра {{0}}', [plain(tetra)]),
    steps: [...wholeSteps, cornerStep, result],
    answerTex: `V = ${lengthAnswer(exactValue(answer))}`,
    cues,
    warnings: [],
  };
}

/**
 * The geometric solution of a question on a stage-4 body, or a refusal that says which three
 * the method answers there.
 */
export function similarityBodySolution(
  kind: TaskKind,
  input: SolveInput,
  wholeVolume?: (proof: SchoolProof) => WholeVolume,
): { solution: Solution; proof: SchoolProof } {
  const id = input.scene?.template?.id;
  const inPattern =
    (kind === 'triangle-area' && id === 'general-prism') ||
    (kind === 'solid-volume' &&
      (id === 'parallelepiped' || id === 'general-prism' || id === 'general-triangular-pyramid' || id === 'parallelogram-pyramid')) ||
    (kind === 'tetrahedron-volume' && (id === 'general-tetrahedron' || id === 'general-triangular-pyramid' || id === 'parallelepiped'));
  if (!inPattern) throw refusal(kind, tr('Этот вопрос на этой фигуре в них не входит.'));
  // A tetrahedron given by its six edges states no base angle or height: its volume comes from a height found out of the edges.
  const sixEdges = id === 'general-tetrahedron' && input.scene?.template?.params.baseMode === 'six-edges';
  if (sixEdges && !wholeVolume) throw sixEdgeRefusal(kind, 'synthetic');
  const proof = new SchoolProof(input.scene, input.allPoints, undefined, input.planeNames, true);
  const g = sixEdges ? null : givensOf(input);
  const solution =
    kind === 'triangle-area'
      ? prismCentres(proof, pointBodyContext(proof, input), input, g!)
      : kind === 'solid-volume'
        ? id === 'parallelepiped'
          ? parallelepipedVolume(proof, proof.vertices as Pt[], g!)
          : baseHeightVolume(proof, proof.vertices as Pt[], g!, id!)
        : id === 'parallelepiped'
          ? parallelepipedTetrahedron(proof, input, g!)
          : tetrahedronCentroids(proof, input, g, wholeVolume);
  return { solution, proof };
}
