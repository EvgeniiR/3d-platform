import { tr } from '../i18n/messages';
import type { KindSolver } from './schoolKinds';
import {
  BASE,
  FACE,
  polygonCue,
  polygonName,
  polygonPlain,
  polygonTitle,
  solution,
  texPlane,
  combineSteps,
  segmentCue,
  segmentTitle,
  texPoint,
  texSegment,
} from './schoolText';
import { type Cue, type GivenPlane, type Pt, type Solution, type SolutionStep, fitNote, getTaskSpec, type SolveInput } from './types';
import { ParallelEngine } from './parallelProof';
import {
  RAD_ONE,
  type Rad,
  radAbs,
  radAdd,
  radCmp,
  radDiv,
  radEq,
  radFromInt,
  radIsZero,
  radMul,
  radMulRat,
  radSign,
  radSqrt,
  radSquare,
  radSub,
  radToNumber,
} from '../math/rad';
import { SchoolProof } from './schoolProof';
import { SchoolProofError } from './schoolProofError';

import { crossSection, polygonArea } from '../geometry/section';
import { printedShape } from './schoolFinish';
import { foldShares } from './schoolLengths';
import { type LengthFact } from './schoolProofState';
import { deriveSectionCorners } from './sectionVertexRatios';
import { dihedralByFigure } from './schoolRoutes';
import { displayName, lengthAnswer, plainName, radToPlain, radToTex, rootValue, valueInContextTex } from '../math/format';
import { homothetyDirection, lineRelation, nativeParallel, sameLine } from './schoolParallel';
import { labelPolygon, productSubstitutionTex, ratioSubstitutionTex } from './helpers';
import { otherMethodsTail } from './methodSupport';
import { parallelPlaneSlot, planeOfSlot } from './givenPlane';
import { parallelProof } from './schoolAngle';
import { faceArea, polygonByTriangles, pyramidTriangleArea } from './schoolArea';
import { rat } from '../math/rational';
import { sectionInNamedOrder } from './planeNames';
import { syntheticSectionKind } from './syntheticSectionKind';
import { type V3, vAdd, vCross, vDot, vEq, vLenSq, vIsZero, vMid, vParallel, vScale, vSub } from '../math/vec3';
/**
 * The area of a section, and its kind, by the school method: the plane is fixed, the corners
 * are located by the construction (the trace method's own steps) or by the division they make
 * of an edge, and the area is read off the polygon.
 */

const square = (x: Rad): Rad => radMul(x, x);

function axialPyramidSection(proof: SchoolProof, selected: Pt[], points: Pt[]): Solution | null {
  const base = proof.regularBase;
  if (proof.templateId !== 'pyramid' || !base || base.vertices.length % 2 || points.length !== 3) return null;
  const apex = proof.vertices.at(-1)!,
    centerWitness = proof.planeMembership(base.center, selected),
    apexWitness = proof.planeMembership(apex, selected);
  if (!centerWitness || !apexWitness || !points.some((p) => p.id === apex.id)) return null;
  const ends = points.filter((p) => p.id !== apex.id);
  if (ends.length !== 2 || !vEq(vMid(ends[0].position, ends[1].position), base.center.position)) return null;
  const anchor = ends.find((p) => proof.planeMembership(p, selected) !== null);
  if (!anchor) return null;
  const other = ends.find((p) => p.id !== anchor.id)!;
  const native = base.vertices.some((p) => p.id === anchor.id) && base.vertices.some((p) => p.id === other.id);
  const first = proof.divisionOf(anchor),
    second = proof.divisionOf(other);
  if (!native) {
    if (!first || !second || ![first.a, first.b, second.a, second.b].every((p) => base.vertices.some((q) => q.id === p.id))) return null;
    const same =
      (vEq(vMid(first.a.position, second.a.position), base.center.position) &&
        vEq(vMid(first.b.position, second.b.position), base.center.position) &&
        radEq(first.t, second.t)) ||
      (vEq(vMid(first.a.position, second.b.position), base.center.position) &&
        vEq(vMid(first.b.position, second.a.position), base.center.position) &&
        radEq(first.t, radSub(radFromInt(1), second.t)));
    if (!same) return null;
  }
  const step = proof.step(
    tr('Осевое сечение пирамиды'),
    [
      `${texPoint(anchor)},${texPoint(base.center)},${texPoint(other)}\\in\\ell,\\qquad ${texSegment(anchor, base.center)}=${texSegment(base.center, other)}`,
      proof.sectionLine(selected, [apex, anchor, other].map(texPoint).join('')),
    ],
    tr(
      'Правильное основание с чётным числом сторон симметрично относительно своего центра. Противоположные вершины и точки с равными долями на противоположных рёбрах переходят друг в друга. Прямая через заданную точку и центр встречает границу во второй такой точке. Вместе с вершиной пирамиды этот отрезок образует всё осевое сечение.',
    ),
    [
      { kind: 'polygon', points: points.map((p) => p.position), color: 'result', filled: true },
      segmentCue(anchor, other),
      segmentCue(apex, base.center),
    ],
  );
  const construction = combineSteps(
    base.steps,
    centerWitness,
    apexWitness,
    proof.planeMembership(anchor, selected) ?? [],
    first?.steps ?? [],
    second?.steps ?? [],
    [step],
  );
  proof.certifyDivision(base.center, anchor, other, radMulRat(radFromInt(1), rat(1n, 2n)), construction);
  if (!native) {
    const half = proof.length(base.center, anchor),
      sq = radMul(radFromInt(4), half.sq);
    const width = proof.step(
      tr('Основание осевого сечения'),
      [`${texSegment(anchor, other)}=2\\,${texSegment(base.center, anchor)}=${rootValue(sq).tex}`],
      tr('Центр делит найденный отрезок пополам; его полная длина вдвое больше найденной половины.'),
      [segmentCue(anchor, other)],
    );
    proof.deriveLength(anchor, other, sq, combineSteps(construction, half.steps, [width]));
  }
  const area = pyramidTriangleArea(proof, [apex, ...ends]);
  if (!area) return null;
  return solution(
    getTaskSpec('section').title,
    combineSteps(construction, area.steps),
    `S = ${lengthAnswer(rootValue(area.sq))}`,
    area.cues,
  );
}

// A round-body field is refused in `schoolSolution`, before the proof is built: one gate
// for the three kinds that accept a body, rather than a second copy of the rule here.
/**
 * The centre of the figure lies in the section when two midlines of the section are parallel to one side of the triangles of the figure
 * through it; the corners the through-points do not give are then the mirror images of the known ones. `known` and `construction` grow.
 */
export function placeByCentre(
  proof: SchoolProof,
  points: Pt[],
  known: Pt[],
  construction: SolutionStep[],
  selected: Pt[],
  given: GivenPlane,
  wanted: boolean,
): Pt | undefined {
  const plane = given.plane;
  let sectionCenter: Pt | undefined;
  const symmetry = proof.centerOfSymmetry();
  if (wanted && symmetry && given.form === 'points' && radIsZero(vDot(vSub(symmetry.point.position, plane.point), plane.normal))) {
    for (const anchor of known)
      for (let i = 0; i < known.length && !sectionCenter; i++)
        for (let j = i + 1; j < known.length && !sectionCenter; j++) {
          if (
            vEq(anchor.position, symmetry.point.position) ||
            !vParallel(vSub(symmetry.point.position, anchor.position), vSub(known[j].position, known[i].position))
          )
            continue;
          const first = homothetyDirection(proof, anchor, symmetry.point),
            second = homothetyDirection(proof, known[i], known[j]);
          if (!first || !second) continue;
          if (!((first.a.id === second.a.id && first.b.id === second.b.id) || (first.a.id === second.b.id && first.b.id === second.a.id)))
            continue;
          const step = proof.step(
            tr('Центр фигуры лежит в сечении'),
            [
              `${lineRelation(anchor, symmetry.point, known[i], known[j])},\\qquad ${texPoint(symmetry.point)}\\in (${selected.map(texPoint).join('')})`,
            ],
            tr(
              'Две средние линии параллельны одной стороне треугольников. Поэтому прямая через заданную точку к центру параллельна прямой секущей плоскости и целиком лежит в этой плоскости.',
            ),
            [
              { kind: 'point', at: symmetry.point.position, label: displayName(symmetry.point.name), color: 'aux' },
              segmentCue(anchor, symmetry.point),
            ],
          );
          construction.push(...combineSteps(symmetry.steps, first.steps, second.steps, [step]));
          sectionCenter = symmetry.point;
        }
    if (sectionCenter)
      for (const candidate of points.filter((p) => !known.some((q) => q.id === p.id))) {
        const counterpart = known.find((p) => vEq(vMid(p.position, candidate.position), sectionCenter!.position));
        if (!counterpart) continue;
        const first = proof.divisionOf(candidate),
          second = proof.divisionOf(counterpart);
        if (!first || !second) continue;
        const mirrored =
          (vEq(vMid(first.a.position, second.a.position), sectionCenter.position) &&
            vEq(vMid(first.b.position, second.b.position), sectionCenter.position) &&
            radEq(first.t, second.t)) ||
          (vEq(vMid(first.a.position, second.b.position), sectionCenter.position) &&
            vEq(vMid(first.b.position, second.a.position), sectionCenter.position) &&
            radEq(first.t, radSub(radFromInt(1), second.t)));
        if (!mirrored) continue;
        const step = proof.step(
          tr('Противоположные вершины сечения'),
          [
            `${texSegment(counterpart, sectionCenter)}=${texSegment(sectionCenter, candidate)},\\qquad ${texPoint(candidate)}\\in (${selected.map(texPoint).join('')})`,
          ],
          tr(
            'Центральная симметрия переводит противоположные рёбра фигуры друг в друга и сохраняет доли на них. Плоскость через центр при этой симметрии переходит в себя. Значит, симметричная заданной точка является следующей вершиной сечения.',
          ),
          [
            segmentCue(counterpart, candidate),
            { kind: 'point', at: candidate.position, label: displayName(candidate.name), color: 'result' },
          ],
        );
        construction.push(step);
        known.push(candidate);
      }
  }
  return sectionCenter;
}

function sectionSolution(proof: SchoolProof, input: SolveInput, kind: 'section' | 'section-kind' = 'section'): Solution {
  if (input.surfaceError) throw new SchoolProofError(input.surfaceError);
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') throw new SchoolProofError(given);
  const selected = given.through,
    plane = given.plane;
  if (selected.some((point) => !proof.provedPoint(point)))
    throw new SchoolProofError(
      tr(
        'Положение одной из точек, задающих плоскость, не выведено из условия, поэтому геометрическое решение этого сечения не приводится. ',
      ) + otherMethodsTail(kind, 'synthetic'),
    );
  const cut = crossSection(input.faces ?? [], plane);
  if (!cut.ok) throw new SchoolProofError(cut.error);
  if (cut.section.kind !== 'polygon')
    throw new SchoolProofError(
      tr(
        'Плоскость касается многогранника {{0}}: невырожденного многоугольника нет. Для объяснения этого случая выберите координатно-векторный метод.',
        [cut.section.kind === 'point' ? tr('в точке') : tr('по ребру')],
      ),
    );
  const polygon = sectionInNamedOrder(cut.section.polygon, input.planeNames);
  const vertices = proof.vertices;
  const ratios = [
    radMulRat(radFromInt(1), rat(1n, 2n)),
    ...selected.flatMap((p) => {
      const d = proof.divisionOf(p);
      return d ? [d.t, radSub(radFromInt(1), d.t)] : [];
    }),
  ];
  /*
   * The vertices are named by the rule the coordinate argument uses, not by the order in
   * which this construction happens to reach them: `labelPolygon` walks the same polygon
   * and hands out the same `P₁, P₂, …`. A teacher switches the method to compare two
   * explanations of one task on one drawing, and a drawing whose labels change under the
   * switch — with `P₁` standing for a different corner in each — is the one thing that
   * comparison may not do.
   */
  const reserved = new Set([...(input.allPoints ?? []), ...(input.scene?.points ?? []), ...proof.points].map((p) => plainName(p.name)));
  const labels = labelPolygon(polygon, (position) => proof.candidatesAt(position)[0]?.name ?? null, reserved);
  const template = input.scene!.template!;
  const existing = polygon.map((position) => proof.candidatesAt(position)[0] ?? null);
  const plain = (index: number) => plainName(labels[index].display);
  /*
   * A section that lays one share off every lateral edge of a pyramid: the apex-side share of the
   * given points is the same, so each further corner is that share of its own lateral edge. The
   * level argument below proves the equal share; no corner is guessed and verified.
   */
  const apex = template.id === 'pyramid' && kind === 'section' && given.form === 'points' ? vertices[Number(template.params.n)] : null;
  const fromApex = (p: Pt) => {
    const d = proof.divisionOf(p);
    return !d || !apex
      ? null
      : d.a.id === apex.id
        ? { base: d.b, t: d.t }
        : d.b.id === apex.id
          ? { base: d.a, t: radSub(radFromInt(1), d.t) }
          : null;
  };
  const levels = selected.map(fromApex);
  const level = apex && levels.every((d) => d && radEq(d.t, levels[0]!.t)) ? levels[0]!.t : null;
  const levelled = existing.map((point, index) => {
    if (point || !apex || !level) return point;
    const base = vertices
      .slice(0, Number(template.params.n))
      .find((vertex) => vEq(polygon[index], vAdd(apex.position, vScale(vSub(vertex.position, apex.position), level))));
    return base ? proof.divide(base, apex, radSub(radFromInt(1), level), plain(index)) : null;
  });
  /*
   * Every other corner is located by the construction: the trace method's own steps draw it, and
   * similarity in the planes of the trace gives the share in which it divides its edge. A plane
   * given by parallelism has no corner of its own to start from, so its construction is always shown.
   */
  const derived =
    levelled.some((point) => !point) || parallelPlaneSlot(input, 'plane')
      ? deriveSectionCorners(
          proof,
          input,
          polygon,
          polygon.map((_, index) => plain(index)),
          levelled,
        )
      : null;
  if (!derived && parallelPlaneSlot(input, 'plane'))
    throw new SchoolProofError(
      tr('Из условия не выведено положение всех вершин этого сечения, поэтому геометрическое решение не приводится. ') +
        otherMethodsTail(kind, 'synthetic'),
    );
  const points = polygon.map((position, index) => {
    const located = derived?.points[index] ?? levelled[index];
    if (located) return located;
    // The last resort: the share is only named by a candidate, and the membership witness below proves the corner lies in the plane.
    for (let i = 0; i < vertices.length; i++)
      for (let j = i + 1; j < vertices.length; j++)
        for (const t of ratios) {
          if (vEq(position, vAdd(vertices[i].position, vScale(vSub(vertices[j].position, vertices[i].position), t))))
            return proof.divide(vertices[i], vertices[j], t, plain(index));
        }
    // The refusal names the edge the vertex lies on, so the teacher sees which division is not derived.
    const edge = (input.faces ?? [])
      .flatMap((face) => face.map((from, k) => [from, face[(k + 1) % face.length]] as const))
      .find(([from, to]) => {
        const along = vSub(to, from),
          at = vSub(position, from),
          length = radToNumber(vDot(along, along)),
          reach = radToNumber(vDot(along, at));
        return vIsZero(vCross(along, at)) && reach >= 0 && reach <= length;
      });
    const ends = edge ? edge.map((end) => vertices.find((vertex) => vEq(vertex.position, end))) : [];
    throw new SchoolProofError(
      (ends.length === 2 && ends.every(Boolean)
        ? tr(
            'Вершина сечения на ребре {{0}} делит его в отношении, которое не выведено из условия, поэтому геометрическое решение не приводится. ',
            [segmentTitle(ends[0]!, ends[1]!)],
          )
        : tr(
            'Одна из вершин сечения делит своё ребро в отношении, которое не выведено из условия, поэтому геометрическое решение не приводится. ',
          )) + otherMethodsTail(kind, 'synthetic'),
    );
  });
  const axial = kind === 'section' ? axialPyramidSection(proof, selected, points) : null;
  if (axial) return axial;
  const construction: SolutionStep[] = [];
  let known = [...selected];
  if (
    apex &&
    level &&
    points.every((p) => {
      const d = fromApex(p);
      return d && radEq(d.t, level);
    })
  ) {
    const t = level;
    const base = points.map((p) => fromApex(p)!.base),
      area = polygonByTriangles(proof, base, undefined, BASE);
    const result = radMul(square(t), area.value);
    const step = proof.step(
      tr('Параллельное сечение пирамиды'),
      [
        ...points.map((p) => `\\dfrac{${texSegment(apex, p)}}{${texSegment(apex, fromApex(p)!.base)}}=${radToTex(t)}`),
        `S_{${points.map(texPoint).join('')}}=${valueInContextTex(square(t), 'factor')}\\,S_{${texPlane(proof, base)}}`,
        `S_{${points.map(texPoint).join('')}}=${productSubstitutionTex([square(t), area.value])}=${radToTex(result)}`,
      ],
      tr(
        'На всех боковых рёбрах откладываем одну долю от вершины. По обратной теореме о пропорциональных отрезках стороны сечения параллельны сторонам основания; две пересекающиеся из них задают плоскость, параллельную основанию. Сечение подобно основанию, площади — как квадрат коэффициента подобия.',
      ),
      [
        { kind: 'polygon', points: base.map((p) => p.position), color: 'aux' },
        { kind: 'polygon', points: polygon, color: 'result', filled: true },
      ],
    );
    return solution(getTaskSpec('section').title, combineSteps(area.steps, [step]), `S = ${lengthAnswer(rootValue(square(result)))}`, [
      { kind: 'polygon', points: polygon, color: 'result', filled: true },
    ]);
  }
  const traceConstructionSteps = derived?.steps ?? null;
  if (traceConstructionSteps) {
    construction.push(...traceConstructionSteps);
    known = [...points];
  }
  // The centre of symmetry places the corners that the through-points do not give and serves the area of a section through it; the verdict of
  // a kind has no use for it when the construction has drawn every corner.
  const unplaced = points.some((p) => !known.some((q) => q.id === p.id));
  const sectionCenter = placeByCentre(proof, points, known, construction, selected, given, unplaced || kind === 'section');
  // Search every geometric witness before falling back to a metric proof. A theorem
  // about parallel traces cannot prove a new point coplanar: it presupposes that fact.
  const parallelEngine = new ParallelEngine(proof, new Set(points.map((point) => point.id)));
  const cost = (steps: SolutionStep[]) => steps.reduce((total, step) => total + 1 + step.lines.length, 0);
  for (let pass = 0; pass < points.length; pass++) {
    let progressed = false;
    for (const candidate of points.filter((p) => !known.some((q) => q.id === p.id))) {
      const options: { anchor: Pt; u: Pt; v: Pt; collinear: boolean; steps: SolutionStep[] }[] = [],
        fallback: { anchor: Pt; u: Pt; v: Pt; collinear: boolean }[] = [];
      for (const anchor of known)
        for (let i = 0; i < known.length; i++)
          for (let j = i + 1; j < known.length; j++) {
            const u = known[i],
              v = known[j];
            if (
              vEq(anchor.position, candidate.position) ||
              !vParallel(vSub(candidate.position, anchor.position), vSub(v.position, u.position))
            )
              continue;
            const collinear = sameLine(anchor, candidate, u, v);
            const shortcut = collinear
              ? (proof.lineMembership(candidate, u, v) ?? proof.lineMembership(candidate, anchor, u))
              : (nativeParallel(proof, anchor, candidate, u, v) ?? parallelEngine.parallel(anchor, candidate, u, v)?.proof.steps ?? null);
            const option = { anchor, u, v, collinear };
            if (shortcut) options.push({ ...option, steps: shortcut });
            else fallback.push(option);
          }
      options.sort((a, b) => cost(a.steps) - cost(b.steps));
      let witness = options[0];
      if (!witness)
        for (const option of fallback) {
          try {
            witness = { ...option, steps: parallelProof(proof, option.anchor, candidate, option.u, option.v, false) };
            break;
          } catch (error) {
            if (!(error instanceof SchoolProofError)) throw error;
          }
        }
      if (!witness) continue;
      const { anchor, u, v, collinear, steps } = witness;
      // The vertex is on the edge's line because a given point divides the edge (N on CD puts D on the line NC): say that, not a sentence about equally directed segments.
      const onEdge = collinear ? (proof.lineThroughDivision(candidate, u, v) ?? proof.lineThroughDivision(candidate, anchor, u)) : null;
      const step = proof.step(
        collinear ? tr('Продолжаем след сечения по той же прямой') : tr('Продолжаем сечение по параллельной прямой'),
        [`${lineRelation(anchor, candidate, u, v)},\\qquad ${texPoint(candidate)}\\in (${selected.map(texPoint).join('')})`],
        onEdge
          ? tr(
              'Точка {{0}} лежит на прямой {{1}}, поэтому прямая {{2}} — это прямая {{1}}. Две её точки, {{0}} и {{3}}, лежат в секущей плоскости, значит, вся прямая лежит в ней, и {{4}} — тоже точка сечения.',
              [
                displayName(onEdge.through.name),
                segmentTitle(onEdge.other, candidate),
                segmentTitle(onEdge.through, onEdge.other),
                displayName(onEdge.other.name),
                displayName(candidate.name),
              ],
            )
          : collinear
            ? tr(
                'Через общую точку проходит единственная прямая данного направления. Доказанные сонаправленные отрезки лежат на одной прямой секущей плоскости, поэтому новая точка также лежит в сечении.',
              )
            : tr(
                'Прямая {{0}} параллельна прямой {{1}}, лежащей в секущей плоскости (доказано выше). Прямая, проведённая через точку плоскости параллельно прямой этой плоскости, лежит в этой плоскости. Значит, {{2}} лежит в ней, и {{2}} — вершина сечения.',
                [segmentTitle(anchor, candidate), segmentTitle(u, v), displayName(candidate.name)],
              ),
        [
          segmentCue(u, v, 'a'),
          segmentCue(anchor, candidate, 'result'),
          { kind: 'point', at: candidate.position, label: displayName(candidate.name), color: 'result' },
        ],
        { dependsOn: steps.map((step) => step.id) },
      );
      construction.push(...combineSteps(steps, [step]));
      known.push(candidate);
      progressed = true;
    }
    if (!progressed) break;
  }
  if (points.some((p) => !known.some((q) => q.id === p.id)))
    throw new SchoolProofError(
      tr('Из условия не выведено положение всех вершин этого сечения, поэтому геометрическое решение не приводится. ') +
        otherMethodsTail(kind, 'synthetic'),
    );
  /*
   * The note says what this section's construction actually did.
   *
   * «Соединяем две найденные точки» opened a solution in which nothing had been found:
   * the plane of a box through B, D and A₁ cuts three faces at three vertices the
   * statement already gave, and the step that closes the contour was the first step of
   * the whole argument. A sentence naming steps that do not exist is worse than none —
   * the class looks back for them.
   */
  const trace = proof.step(
    tr('Замыкаем многоугольник сечения'),
    [proof.sectionLine(selected, points.map(texPoint).join(''))],
    construction.length > 0
      ? tr(
          'На каждой пересекаемой грани соединяем две найденные точки. Все стороны лежат и на поверхности, и в секущей плоскости. Для выпуклого многогранника их замкнутый контур является всем сечением.',
        )
      : tr(
          'Все вершины сечения заданы условием: строить нечего. На каждой пересекаемой грани соединяем две из них — сторона лежит и на поверхности, и в секущей плоскости. Для выпуклого многогранника их замкнутый контур является всем сечением.',
        ),
    [{ kind: 'polygon', points: polygon, color: 'result', filled: true }],
  );
  if (kind === 'section-kind') {
    const classified = syntheticSectionKind(proof, points, input);
    return {
      ...solution(
        getTaskSpec(kind).title,
        combineSteps(construction, traceConstructionSteps ? [] : [trace], classified.steps),
        classified.answerTex,
        classified.cues,
      ),
      answerText: classified.answerText,
    };
  }
  const area = schoolSectionArea(proof, points, selected, sectionCenter);
  return solution(
    getTaskSpec('section').title,
    combineSteps(construction, traceConstructionSteps ? [] : [trace], area.steps),
    `S = ${lengthAnswer(rootValue(square(area.value)))}`,
    area.cues,
  );
}

/**
 * The area of a section whose corners are all points of the proof, by the shorter of the school
 * ways that apply: the polygon cut into triangles (or by its own formula), or the projection on a
 * base. Shared by the geometric method and the trace method, which measures what it constructed.
 * Throws `SchoolProofError` when no way applies.
 */
export function schoolSectionArea(
  proof: SchoolProof,
  points: Pt[],
  selected: Pt[],
  center?: Pt,
): { value: Rad; steps: SolutionStep[]; cues: Cue[] } {
  // Each way is built on a fork of the proof; the one that prints fewer steps is kept, the triangles on a tie. The projection builds its
  // feet as points of its own, which the generic order of arguments (fewer constructed points first) would count against it.
  const byTriangles = proof.fork(),
    byProjection = proof.fork();
  const triangles = polygonByTriangles(byTriangles, points, center);
  const projected = projectedSectionArea(byProjection, points, selected);
  const printed = (way: { steps: SolutionStep[] }) => printedShape(proof, way.steps, { foldGivens: true }).steps;
  let winner =
    projected && printed(projected) < printed(triangles) ? { way: projected, fork: byProjection } : { way: triangles, fork: byTriangles };
  const bySimilarity = proof.fork();
  const similar = similarFigureArea(bySimilarity, points);
  if (similar && printed(similar) < printed(winner.way)) winner = { way: similar, fork: bySimilarity };
  proof.adopt(winner.fork);
  return winner.way;
}

/**
 * The distance from the base point `from` to the trace `e0e1` in the base, when the base is a rectangle of the figure and the trace cuts
 * a corner off it: `from` and one end of the trace lie on a side `xy`, the other end `z` lies on the side perpendicular to it at a vertex
 * `w` of the line `xy`, so `wz` is the height of the triangle `xyz` on `xy`, `S = ½·xy·wz`, and the distance is `2S / e0e1`.
 */
function distanceToTrace(
  proof: SchoolProof,
  baseVertices: readonly Pt[],
  from: Pt,
  edge: [Pt, Pt],
): { foot: Pt; heightSq: Rad; steps: SolutionStep[] } | null {
  const [e0, e1] = edge;
  const collinear = (p: Pt, a: Pt, b: Pt) => vIsZero(vCross(vSub(p.position, a.position), vSub(b.position, a.position)));
  for (const [x, y, z] of [
    [from, e0, e1],
    [from, e1, e0],
  ] as [Pt, Pt, Pt][]) {
    if (vEq(x.position, y.position)) continue;
    for (const w of baseVertices) {
      if (
        vEq(w.position, z.position) ||
        !collinear(w, x, y) ||
        !radIsZero(vDot(vSub(z.position, w.position), vSub(y.position, x.position)))
      )
        continue;
      const toward = [x, y].find((p) => !vEq(p.position, w.position));
      const right = toward && proof.figureRightOnEdges(w, toward, z);
      if (!right) continue;
      const side = proof.length(x, y),
        leg = proof.length(w, z),
        trace = proof.length(e0, e1);
      const sideValue = radSqrt(side.sq),
        legValue = radSqrt(leg.sq);
      if (!sideValue || !legValue) continue;
      const area = radMulRat(radMul(sideValue, legValue), rat(1n, 2n));
      const heightSq = radDiv(radMulRat(radMul(area, area), rat(4n, 1n)), trace.sq);
      const t = radDiv(vDot(vSub(from.position, e0.position), vSub(e1.position, e0.position)), trace.sq);
      if (!heightSq || !t) continue;
      const foot = proof.addPoint(vAdd(e0.position, vScale(vSub(e1.position, e0.position), t)), 'H');
      const areaNote = tr(
        'Точки {{0}}, {{1}} и {{2}} лежат на одной прямой, а {{3}} перпендикулярна ей (стороны основания перпендикулярны): {{3}} — высота треугольника {{4}} на сторону {{5}}.',
        [displayName(w.name), displayName(x.name), displayName(y.name), segmentTitle(w, z), polygonTitle([x, y, z]), segmentTitle(x, y)],
      );
      const shares = foldShares(proof, [side, leg], areaNote, true);
      const areaStep = proof.step(
        tr('Площадь треугольника {{0}}', [polygonTitle([x, y, z])]),
        [
          ...shares.lines,
          `S_{${polygonName(proof, [x, y, z])}}=\\dfrac12\\,${texSegment(x, y)}\\cdot ${texSegment(w, z)}`,
          `S_{${polygonName(proof, [x, y, z])}}=${productSubstitutionTex(['\\dfrac12', rootValue(side.sq), rootValue(leg.sq)])}=${radToTex(area)}`,
        ],
        shares.note,
        [polygonCue([x, y, z], 'a'), segmentCue(w, z, 'result')],
      );
      if (shares.folded.length > 0) areaStep.folded = shares.folded;
      const heightStep = proof.step(
        tr('Расстояние от {{0}} до следа {{1}}', [displayName(from.name), segmentTitle(e0, e1)]),
        [
          `${texSegment(from, foot)}\\perp ${texSegment(e0, e1)},\\quad ${texPoint(foot)}\\in ${texSegment(e0, e1)}`,
          `${texSegment(from, foot)}=\\dfrac{2S_{${polygonName(proof, [x, y, z])}}}{${texSegment(e0, e1)}}=${ratioSubstitutionTex([radFromInt(2), area], rootValue(trace.sq))}=${rootValue(heightSq).tex}`,
        ],
        tr(
          '{{0}} — высота треугольника {{1}} на сторону {{2}}: площадь равна половине произведения стороны на высоту, откуда высота равна 2S / {{2}}.',
          [segmentTitle(from, foot), polygonTitle([from, e0, e1]), segmentTitle(e0, e1)],
        ),
        [polygonCue([x, y, z], 'a'), segmentCue(from, foot, 'result')],
        { defines: foot },
      );
      return { foot, heightSq, steps: combineSteps(...shares.steps, trace.steps, [areaStep, heightStep]) };
    }
  }
  return null;
}

/**
 * The area of a section whose sides are parallel to the sides of a polygon of the figure, each in the same ratio `k`: the section is similar
 * to that polygon (a face, or the base), and `S = k²·S_polygon`. The ratio of every side is one the construction proved by similar triangles
 * (`recordedSimilarity`) or that follows from the division of the edges the corners lie on (`similarityOf`).
 */
function similarFigureArea(proof: SchoolProof, points: Pt[]): { value: Rad; steps: SolutionStep[]; cues: Cue[] } | null {
  const n = points.length;
  const native = (at: V3): Pt | undefined => proof.vertices.find((vertex) => vEq(vertex.position, at));
  const sides: { small: [Pt, Pt]; big: [Pt, Pt]; k: Rad; steps: SolutionStep[]; drawn: boolean }[] = [];
  for (let i = 0; i < n; i++) {
    const [from, to] = [points[i], points[(i + 1) % n]];
    const proved = proof.recordedSimilarity(from, to);
    let ends: [V3, V3];
    let k: Rad | undefined;
    let steps: SolutionStep[];
    if (proved) {
      if (!proved.small) return null;
      ends = proved.other;
      k = proved.k;
      steps = [proved.entry.step];
    } else {
      const witness = proof.similarityOf(from, to);
      if (!witness) return null;
      ends = [witness.a.position, witness.b.position];
      k = radAbs(witness.t);
      steps = witness.steps;
    }
    // The side of the figure runs the way the section's side does.
    const [a, b] = radSign(vDot(vSub(to.position, from.position), vSub(ends[1], ends[0]))) >= 0 ? ends : [ends[1], ends[0]];
    const big = [native(a), native(b)];
    if (!big[0] || !big[1] || !k) return null;
    sides.push({ small: [from, to], big: big as [Pt, Pt], k, steps, drawn: proved !== null });
  }
  if (sides.some((side, i) => !radEq(side.k, sides[0].k) || side.big[1].id !== sides[(i + 1) % n].big[0].id)) return null;
  const k = sides[0].k;
  if (radEq(k, RAD_ONE)) return null;
  const figure = sides.map((side) => side.big[0]);
  // Every side parallel to its counterpart in the same ratio: the exact check of the homothety.
  const parallel = figure.every((vertex, i) =>
    vParallel(vSub(points[(i + 1) % n].position, points[i].position), vSub(figure[(i + 1) % n].position, vertex.position)),
  );
  if (!parallel) return null;
  const area = faceArea(proof, figure, FACE);
  const value = area.value && radMul(radSquare(k), area.value);
  if (!value || !area.value) return null;
  const part = polygonTitle(points),
    whole = polygonTitle(figure);
  const parallels = sides
    .map((side) => `${texSegment(side.small[0], side.small[1])}\\parallel ${texSegment(side.big[0], side.big[1])}`)
    .join(',\\ ');
  const cues: Cue[] = [{ kind: 'polygon', points: points.map((p) => p.position), color: 'result', filled: true }];
  const sign = n === 3 ? '\\triangle ' : '';
  const traced = sides.some((side) => side.drawn);
  const step = proof.step(
    tr('Сечение подобно {{0}}', [whole]),
    [
      parallels,
      `${sign}${points.map(texPoint).join('')}\\sim ${sign}${figure.map(texPoint).join('')}`,
      `k=${radToTex(k)}`,
      `S_{${polygonName(proof, points)}}=k^2\\,S_{${polygonName(proof, figure)}}`,
      `S_{${polygonName(proof, points)}}=${productSubstitutionTex([radSquare(k), area.value])}=${radToTex(value)}`,
    ],
    fitNote(
      tr('Стороны {{0}} соответственно параллельны сторонам {{1}}: ', [part, whole]) +
        (traced ? tr('следы проведены параллельно. ') : '') +
        sides
          .filter((side) => !side.drawn)
          .map((side) =>
            tr('{{0}} ∥ {{1}}: прямая отсекает от сторон угла пропорциональные отрезки (обратная теорема Фалеса). ', [
              segmentTitle(side.small[0], side.small[1]),
              segmentTitle(side.big[0], side.big[1]),
            ]),
          )
          .join('') +
        tr(
          'Поэтому фигуры подобны, и коэффициент подобия {{0}} найден выше из подобных треугольников. Площади подобных фигур относятся как квадрат коэффициента подобия.',
          [radToPlain(k)],
        ),
      // Many sides to justify: the pairs that are not traces are named together.
      tr('Стороны {{0}} соответственно параллельны сторонам {{1}}: ', [part, whole]) +
        (traced
          ? tr('следы проведены параллельно, остальные пары — по обратной теореме Фалеса. ')
          : tr('каждая пара — по обратной теореме Фалеса. ')) +
        tr(
          'Поэтому фигуры подобны, и коэффициент подобия {{0}} найден выше. Площади подобных фигур относятся как квадрат коэффициента подобия.',
          [radToPlain(k)],
        ),
    ),
    cues,
  );
  return { value, steps: combineSteps(...sides.map((side) => side.steps), area.steps, [step]), cues };
}

/**
 * The area of the projection when it is the rectangular base with corners cut off: the area of the rectangle less the right triangles
 * at the cut corners, each half the product of its legs. Null when the polygon is something else.
 */
function projectionByCorners(
  proof: SchoolProof,
  base: readonly Pt[],
  outline: readonly Pt[],
): { value: Rad; steps: SolutionStep[]; cues: Cue[] } | null {
  if (base.length !== 4 || !['cube', 'box'].includes(proof.templateId)) return null;
  const inOutline = (vertex: Pt) => outline.some((point) => vEq(point.position, vertex.position));
  const onSegment = (point: Pt, from: Pt, to: Pt) =>
    !vEq(point.position, from.position) &&
    vIsZero(vCross(vSub(point.position, from.position), vSub(to.position, from.position))) &&
    radSign(vDot(vSub(point.position, from.position), vSub(to.position, from.position))) > 0 &&
    radSign(vDot(vSub(point.position, to.position), vSub(from.position, to.position))) >= 0;
  const cut: { corner: Pt; legs: [Pt, Pt] }[] = [];
  for (const [index, corner] of base.entries()) {
    if (inOutline(corner)) continue;
    const neighbours = [base[(index + 3) % 4], base[(index + 1) % 4]];
    // The nearest point of the outline on the side is where the trace leaves it.
    const legs = neighbours.map(
      (neighbour) =>
        outline
          .filter((point) => onSegment(point, corner, neighbour))
          .sort((x, y) => radCmp(vLenSq(vSub(x.position, corner.position)), vLenSq(vSub(y.position, corner.position))))[0],
    );
    if (legs.some((leg) => !leg)) return null;
    cut.push({ corner, legs: legs as [Pt, Pt] });
  }
  if (cut.length === 0) return null;
  const width = proof.length(base[0], base[1]),
    height = proof.length(base[1], base[2]);
  const widthValue = radSqrt(width.sq),
    heightValue = radSqrt(height.sq);
  if (!widthValue || !heightValue) return null;
  let total = radMul(widthValue, heightValue);
  const pieces: { name: string; formula: string; value: Rad; steps: SolutionStep[] }[] = [];
  const legFacts: LengthFact[] = [];
  for (const { corner, legs } of cut) {
    const first = proof.length(corner, legs[0]),
      second = proof.length(corner, legs[1]);
    const right = proof.figureRightOnEdges(corner, legs[0], legs[1]);
    const a = radSqrt(first.sq),
      b = radSqrt(second.sq);
    if (!right || !a || !b) return null;
    const value = radMulRat(radMul(a, b), rat(1n, 2n));
    total = radSub(total, value);
    const name = polygonName(proof, [corner, legs[0], legs[1]]);
    pieces.push({
      name,
      formula: `S_{${name}}=\\dfrac12\\,${texSegment(corner, legs[0])}\\cdot ${texSegment(corner, legs[1])}=${productSubstitutionTex(['\\dfrac12', rootValue(first.sq), rootValue(second.sq)])}=${radToTex(value)}`,
      value,
      steps: [],
    });
    legFacts.push(first, second);
  }
  const square = `S_{${polygonName(proof, base as Pt[])}}=${texSegment(base[0], base[1])}\\cdot ${texSegment(base[1], base[2])}=${productSubstitutionTex([rootValue(width.sq), rootValue(height.sq)])}=${radToTex(radMul(widthValue, heightValue))}`;
  const named = polygonName(proof, outline as Pt[]);
  if (!radEq(radMul(total, total), polygonArea([...outline].map((point) => point.position)).underRoot)) return null;
  const lead = tr(
    'Проекция — основание с отрезанными углами. В каждом отрезанном углу стороны основания перпендикулярны, поэтому отрезанный треугольник прямоугольный, и его площадь — половина произведения катетов. Из площади основания вычитаем их площади.',
  );
  const shares = foldShares(proof, legFacts, lead, true);
  const step = proof.step(
    tr('Площадь проекции сечения'),
    [
      ...shares.lines,
      square,
      ...pieces.map((piece) => piece.formula),
      `S_{${named}}=S_{${polygonName(proof, base as Pt[])}}-${pieces.map((piece) => `S_{${piece.name}}`).join('-')}=${radToTex(total)}`,
    ],
    shares.note,
    [
      { kind: 'polygon', points: outline.map((point) => point.position), color: 'result', filled: true },
      ...cut.map(({ corner, legs }) => polygonCue([corner, legs[0], legs[1]], 'b')),
    ],
  );
  if (shares.folded.length > 0) step.folded = shares.folded;
  return {
    value: total,
    steps: combineSteps(width.steps, height.steps, ...shares.steps, ...pieces.map((piece) => piece.steps), [step]),
    cues: step.cues,
  };
}

/**
 * The angle between the cutting plane and the base when the figure gives no perpendicular to the trace at one of its points: a point `V`
 * of the section above its projection `F` off the trace `e`, the foot `H` of the perpendicular from `F` to `e` (the base is a plane,
 * `FH ⊥ e`), and `VH ⊥ e` by the theorem of three perpendiculars, so `∠VHF` is the linear angle.
 */
function angleByFoot(
  proof: SchoolProof,
  baseVertices: readonly Pt[],
  feet: { point: Pt; foot: Pt; steps: SolutionStep[] }[],
  edge: [Pt, Pt],
): { steps: SolutionStep[]; cosSq: Rad } | null {
  // The point whose vertical is the figure's own lateral edge: its height needs no new letter.
  const above = feet.filter((entry) => entry.foot.id !== entry.point.id);
  const lateral = above.filter((entry) => proof.vertices.some((vertex) => vertex.id === entry.foot.id));
  for (const entry of [...lateral, ...above]) {
    const { point: top, foot } = entry;
    if (vIsZero(vCross(vSub(foot.position, edge[0].position), vSub(edge[1].position, edge[0].position)))) continue;
    const near = distanceToTrace(proof, baseVertices, foot, edge);
    const perpendicular =
      near ?? ((fall) => ({ foot: fall.foot, heightSq: fall.height.sq, steps: fall.steps }))(proof.footLine(foot, edge[0], edge[1]));
    if (radIsZero(perpendicular.heightSq)) continue;
    const rise = proof.length(top, foot);
    const slantSq = radAdd(rise.sq, perpendicular.heightSq);
    const cosSq = radDiv(perpendicular.heightSq, slantSq);
    const tanSq = radDiv(rise.sq, perpendicular.heightSq);
    if (!cosSq || !tanSq) return null;
    const heel = perpendicular.foot;
    const trace = texSegment(edge[0], edge[1]);
    const shares = foldShares(proof, [rise], '', true);
    const step = proof.step(
      tr('Угол между плоскостью сечения и основанием'),
      [
        ...shares.lines,
        `${texSegment(top, foot)}\\perp(${polygonName(proof, baseVertices as Pt[])}),\\quad ${texSegment(foot, heel)}\\perp ${trace}\\ \\Rightarrow\\ ${texSegment(top, heel)}\\perp ${trace}`,
        `\\varphi=\\angle ${texPoint(top)}${texPoint(heel)}${texPoint(foot)},\\qquad \\operatorname{tg}\\varphi=\\dfrac{${texSegment(top, foot)}}{${texSegment(foot, heel)}}=${rootValue(tanSq).tex}`,
        `\\cos\\varphi=\\dfrac{1}{\\sqrt{1+\\operatorname{tg}^2\\varphi}}=${rootValue(cosSq).tex}`,
      ],
      tr(
        '{{0}} перпендикулярна основанию, {{1}} — следу {{2}} в плоскости основания, поэтому по теореме о трёх перпендикулярах {{3}} ⊥ {{2}}. Угол {{4}} — линейный угол между плоскостью сечения и основанием.',
        [
          segmentTitle(top, foot),
          segmentTitle(foot, heel),
          segmentTitle(edge[0], edge[1]),
          segmentTitle(top, heel),
          `${displayName(top.name)}${displayName(heel.name)}${displayName(foot.name)}`,
        ],
      ),
      [segmentCue(edge[0], edge[1]), segmentCue(foot, heel), segmentCue(top, foot), segmentCue(top, heel, 'result')],
    );
    if (shares.folded.length > 0) step.folded = shares.folded;
    return { steps: combineSteps(perpendicular.steps, ...shares.steps, [step]), cosSq };
  }
  return null;
}

/**
 * The projection on the base of a point inside an edge of the upper base: the point of the matching base edge that divides it in the
 * same ratio. The lateral edges are perpendicular to the base, so the segment `A₁D₁` projects onto `AD` and the point stays at its share.
 */
function footOfTopEdgePoint(proof: SchoolProof, point: Pt, n: number): { foot: Pt; steps: SolutionStep[] } | null {
  const offset = proof.templateId === 'prism' ? n : 4;
  const top = proof.vertices.slice(offset, offset + n);
  const inTop = (vertex: Pt) => top.some((candidate) => candidate.id === vertex.id);
  const division = proof.divisionOptions(point).find((option) => inTop(option.a) && inTop(option.b));
  if (!division) return null;
  const below = (vertex: Pt) => proof.vertices[proof.vertices.findIndex((candidate) => candidate.id === vertex.id) - offset] as Pt;
  const [a, b] = [below(division.a), below(division.b)];
  const position = vAdd(a.position, vScale(vSub(b.position, a.position), division.t));
  const existing = proof.candidatesAt(position)[0];
  if (existing) return { foot: existing, steps: division.steps };
  const foot = proof.addPoint(position, 'H');
  proof.registerDivision(
    foot,
    a,
    b,
    division.t,
    tr('Проекция точки {{0}}', [displayName(point.name)]),
    division.steps,
    undefined,
    false,
    tr(
      '{{0}}{{1}} ∥ {{2}}{{3}} и боковые рёбра перпендикулярны основанию, поэтому отрезок {{2}}{{3}} проектируется в {{0}}{{1}}, а точка {{4}} — в точку {{5}}, делящую {{0}}{{1}} в том же отношении.',
      [
        displayName(a.name),
        displayName(b.name),
        displayName(division.a.name),
        displayName(division.b.name),
        displayName(point.name),
        displayName(foot.name),
      ],
    ),
  );
  return { foot, steps: proof.divisionOf(foot)?.steps ?? division.steps };
}

/**
 * The area of a section of a prism (or a box) from the area of its projection on a base:
 * `S_proj = S·cos φ`, φ the angle between the cutting plane and the base.
 *
 * The lateral edges are perpendicular to the bases, so the section projects along them onto
 * a polygon of the base — a vertex in the base stays, a vertex on a lateral edge goes to its
 * foot — and the textbook finds the area of that polygon and the angle φ instead of the sides
 * of a slanted polygon. For the plane through `A`, `D₁` and the midpoint of `AB` of a regular
 * hexagonal prism the projection is the whole base, `φ` is the angle `E₁AE` at the edge `AB`
 * of the section in the base, and no side of the section is measured. The angle is the linear
 * angle `dihedralByFigure` finds from the perpendiculars the figure gives.
 */
function projectedSectionArea(proof: SchoolProof, points: Pt[], selected: Pt[]): { value: Rad; steps: SolutionStep[]; cues: Cue[] } | null {
  // The angle is taken between the cutting plane and the base: a plane given by parallelism has no three points of its own to name it by.
  if (
    selected.length !== 3 ||
    !['prism', 'cube', 'box'].includes(proof.templateId) ||
    (proof.vertices.length < 8 && proof.templateId !== 'prism')
  )
    return null;
  const n = proof.templateId === 'prism' ? proof.vertices.length / 2 : 4,
    base = proof.vertices.slice(0, n) as Pt[],
    baseTriple = base.slice(0, 3);
  const feet: { point: Pt; foot: Pt; steps: SolutionStep[] }[] = [];
  for (const point of points) {
    const inBase = proof.planeMembership(point, baseTriple);
    if (inBase) {
      feet.push({ point, foot: point, steps: inBase });
      continue;
    }
    const vertical = proof.verticalOf(point);
    if (!vertical) {
      const topFoot = footOfTopEdgePoint(proof, point, n);
      if (!topFoot) return null;
      feet.push({ point, ...topFoot });
      continue;
    }
    feet.push({ point, foot: vertical.foot, steps: combineSteps(vertical.steps, vertical.onVertical) });
  }
  const outline = feet
    .map((entry) => entry.foot)
    .filter((foot, index, all) => !vEq(foot.position, all[(index + all.length - 1) % all.length].position));
  if (
    outline.length < 3 ||
    new Set(outline.map((p) => p.id)).size !== outline.length ||
    vIsZero(vCross(vSub(outline[1].position, outline[0].position), vSub(outline[2].position, outline[0].position)))
  )
    return null;
  const inBasePlane = feet.filter((entry) => entry.foot.id === entry.point.id).map((entry) => entry.point);
  if (inBasePlane.length < 2 || feet.every((entry) => entry.foot.id === entry.point.id)) return null;
  const edge = [inBasePlane[0], inBasePlane.find((p) => !vEq(p.position, inBasePlane[0].position))!];
  if (!edge[1]) return null;
  const angle =
    dihedralByFigure(proof, {
      kind: 'angle-planes',
      planes: [selected, baseTriple],
      edge,
      sides: [selected[0], baseTriple[0]],
      membership: [],
      provedIn: points.map((point) => ({ point, plane: 0 as const })),
    }) ?? angleByFoot(proof, base, feet, edge as [Pt, Pt]);
  if (!angle?.cosSq || radIsZero(angle.cosSq)) return null;
  const cosine = radSqrt(angle.cosSq);
  if (!cosine) return null;
  const projection = projectionByCorners(proof, base, outline) ?? polygonByTriangles(proof, outline, undefined, BASE);
  const value = radDiv(projection.value, cosine);
  if (!value) return null;
  const named = polygonName(proof, outline),
    moved = feet.filter((entry) => entry.foot.id !== entry.point.id);
  const project = proof.step(
    tr('Проекция сечения на плоскость основания'),
    [
      ...moved.map((entry) => `\\mathrm{pr}\\,${texPoint(entry.point)}=${texPoint(entry.foot)}`),
      `\\mathrm{pr}\\,(${points.map(texPoint).join('')})=${named}`,
    ],
    tr(
      'Боковые рёбра перпендикулярны основанию, поэтому сечение проектируется на плоскость основания вдоль них: вершина в основании остаётся на месте, а точка бокового ребра переходит в его основание. Проекция — многоугольник {{0}}.',
      [polygonPlain(proof, outline)],
    ),
    [
      { kind: 'polygon', points: points.map((p) => p.position), color: 'aux' },
      { kind: 'polygon', points: outline.map((p) => p.position), color: 'result', filled: true },
      ...moved.map((entry) => segmentCue(entry.point, entry.foot)),
    ],
  );
  const cos = rootValue(angle.cosSq);
  // The closing step draws the section alone: it is read face on, like every step that ends a section's area.
  const cues: Cue[] = [{ kind: 'polygon', points: points.map((p) => p.position), color: 'result', filled: true }];
  const result = proof.step(
    tr('Площадь сечения через площадь проекции'),
    [`S_{${named}}=S\\cdot\\cos\\varphi`, `S=${ratioSubstitutionTex([projection.value], cos)}=${radToTex(value)}`],
    tr(
      'Площадь ортогональной проекции плоской фигуры равна её площади, умноженной на косинус угла между плоскостью фигуры и плоскостью проекции. Площадь проекции и этот угол найдены выше.',
    ),
    cues,
  );
  return { value, steps: combineSteps(...feet.map((entry) => entry.steps), [project], projection.steps, angle.steps, [result]), cues };
}

export const sectionSolver: KindSolver = {
  kinds: ['section', 'section-kind'],
  solve: (kind, input, proof) => sectionSolution(proof, input, kind as 'section' | 'section-kind'),
};
