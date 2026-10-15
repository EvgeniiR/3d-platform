import { tr } from '../i18n/messages';
/**
 * The geometric method on a tetrahedron given by its six edges.
 *
 * The edges are the figure's whole definition: every face is a triangle of three given sides,
 * and nothing else — no right angle, no equal edges — is assumed of the figure. The height from
 * a vertex to the opposite face is therefore found from the edges (`sixEdgeHeight.ts`), and the
 * questions that need it are answered here: the distance from a vertex to the plane of the
 * opposite face (also by the method of volumes, through a height visible in the edges of
 * another face), the angle of an edge with the plane of a face through its end (also by
 * volumes), the volume of
 * the tetrahedron and of the tetrahedron on the centroids of its faces. The dihedral angle and
 * the distance between opposite edges need the same height and one more construction each;
 * they keep their refusal, which says what is answered.
 */
import { displayName, exactValue, lengthAnswer, radToTex, rootValue, valueInContextTex } from '../math/format';
import { type Rad, radDiv, radEq, radFromInt, radMul, radMulRat } from '../math/rad';
import { rat } from '../math/rational';
import { vSub, vTriple } from '../math/vec3';
import { resolveTemplateDimensions } from '../model/templates';
import { angleFromValue, divideRoots, tangentLines, tangentNote } from './helpers';
import { otherMethodsTail } from './methodSupport';
import { Candidates } from './schoolChoose';
import { SchoolProof } from './schoolProof';
import { SchoolProofError } from './schoolProofError';
import { triangleArea } from './schoolArea';
import { polygonCue, combineSteps, segmentCue, segmentTitle, texPoint, texSegment } from './schoolText';
import { type Volume, type VolumeDistance, sineByVolume, volumeDistance as volumeByHeights } from './schoolVolume';
import { type Height, type SixEdgeContext, divided, exactDistanceSq, sixEdgeHeight, visibleHeights, withProof } from './sixEdgeHeight';

import {
  FIGURE_TARGET,
  getTaskSpec,
  type Cue,
  type Pt,
  type Solution,
  type SolutionMethod,
  type SolutionStep,
  type TaskKind,
  type SolveInput,
} from './types';

/** A tetrahedron built from its six edges, as against the other ways the general tetrahedron is given. */
export function isSixEdgeTetrahedron(input: SolveInput): boolean {
  const template = input.scene?.template;
  return template?.id === 'general-tetrahedron' && template.params.baseMode === 'six-edges';
}

/**
 * The step that states the six edges, and each edge entered into the proof as a length it
 * gives. The faces' sides, the heights and the volume all rest on it.
 */
export function givenEdges(proof: SchoolProof): { given: SolutionStep; vertices: Pt[]; length(p: Pt, q: Pt): Rad } {
  const v = proof.vertices as Pt[];
  const dimensions = resolveTemplateDimensions('general-tetrahedron', proof.templateParameters as Record<string, string>);
  const edges: [Pt, Pt, Rad][] = [
    [v[0], v[1], dimensions.a],
    [v[0], v[2], dimensions.b],
    [v[1], v[2], dimensions.c],
    [v[0], v[3], dimensions.d],
    [v[1], v[3], dimensions.e],
    [v[2], v[3], dimensions.f],
  ];
  const named = ([p, q, length]: [Pt, Pt, Rad]) => `${texSegment(p, q)}=${radToTex(length)}`;
  const given = proof.step(
    tr('Рёбра тетраэдра'),
    [edges.slice(0, 3).map(named).join(',\\quad '), edges.slice(3).map(named).join(',\\quad ')],
    tr('Шесть рёбер тетраэдра заданы условием. Каждая грань — треугольник, у которого известны все три стороны.'),
    edges.map(([p, q]) => segmentCue(p, q, 'a')),
  );
  for (const [p, q, length] of edges) proof.deriveLength(p, q, radMul(length, length), [given]);
  const key = (p: Pt, q: Pt) => [p.id, q.id].sort().join('|');
  const lengths = new Map(edges.map(([p, q, length]) => [key(p, q), length]));
  return { given, vertices: v, length: (p, q) => lengths.get(key(p, q))! };
}

/** The refusal for a point, a line or a plane that is not a vertex, an edge and a face of the tetrahedron, or a kind not answered here. */
export function sixEdgeRefusal(kind: TaskKind, method: SolutionMethod): SchoolProofError {
  return new SchoolProofError(
    tr(
      'Для тетраэдра, заданного шестью рёбрами, геометрическое решение находит расстояние от вершины до плоскости грани, угол ребра с плоскостью грани, объём и площадь поверхности. ',
    ) + otherMethodsTail(kind, method),
  );
}

const solution = (question: string, steps: SolutionStep[], answerTex: string, cues: Cue[]): Solution => ({
  question,
  steps,
  answerTex,
  cues,
  warnings: [],
});
const plain = (points: readonly Pt[]): string => points.map((p) => displayName(p.name)).join('');
const tex = (points: readonly Pt[]): string => points.map(texPoint).join('');
const ninth = rat(1n, 9n);

/** The volume of the whole tetrahedron with the steps that find it; `fork` is the proof it was built on when it competes with another reading. */
interface TetrahedronVolume extends Volume {
  volume: Rad;
  supportingHeightSq: Rad;
}

/** `V = ⅓·S·h` over the face of a height already built; certified against the triple product of the edges at one vertex. */
function volumeThrough(ctx: SixEdgeContext, face: readonly Pt[], height: Height): TetrahedronVolume {
  const { proof, vertices } = ctx;
  const named = proof.written(face);
  const area = triangleArea(proof, named);
  const sq = radMulRat(radMul(area.sq, height.sq), ninth);
  const [a, b, c, d] = vertices;
  const triple = radDiv(vTriple(vSub(b.position, a.position), vSub(c.position, a.position), vSub(d.position, a.position)), radFromInt(6))!;
  if (!radEq(sq, radMul(triple, triple))) throw new SchoolProofError(tr('Объём тетраэдра не подтвердился в точной модели.'));
  const root = rootValue(sq);
  if (!root.exact) throw new SchoolProofError(tr('Объём тетраэдра не удаётся записать точным числом.'));
  const cues: Cue[] = [polygonCue(named, 'a'), segmentCue(height.apex, height.foot, 'result')];
  const step = proof.step(
    tr('Объём тетраэдра {{0}}', [plain(vertices)]),
    [
      `V=\\dfrac13 S_{${tex(named)}}\\cdot ${texSegment(height.apex, height.foot)}`,
      `V=\\dfrac13\\cdot ${valueInContextTex(rootValue(area.sq), 'factor')}\\cdot ${valueInContextTex(rootValue(height.sq), 'factor')}=${root.tex}`,
    ],
    tr('Объём пирамиды равен трети произведения площади основания на высоту.'),
    cues,
    { dependsOn: [...area.steps, ...height.steps].map((step) => step.id) },
  );
  return {
    steps: combineSteps(height.steps, height.finish('height'), area.steps, [step]),
    sq,
    volume: root.exact,
    cues,
    supportingHeightSq: height.sq,
  };
}

/**
 * The volume of the tetrahedron from its cheapest base and the height over it, each base built on a fork of the
 * proof. A base with a height visible in the edges is preferred to one that needs the general route.
 */
function tetrahedronVolume(ctx: SixEdgeContext): TetrahedronVolume {
  const candidates = new Candidates<TetrahedronVolume & { visible: boolean }>(ctx.proof);
  for (const apex of ctx.vertices) {
    const face = ctx.vertices.filter((v) => v.id !== apex.id);
    candidates.attempt((fork) => {
      const here = withProof(ctx, fork);
      const height = sixEdgeHeight(here, apex, face, 'height');
      return { ...volumeThrough(here, face, height), visible: height.visible };
    });
  }
  const ranked = candidates.ranked();
  const chosen = ranked.find((candidate) => candidate.visible) ?? ranked[0];
  if (!chosen) throw candidates.refusal!;
  candidates.adopt(chosen);
  return chosen;
}

/** The whole volume for a figure built on the same tetrahedron (the tetrahedron on the centroids of its faces). */
export function sixEdgeWholeVolume(proof: SchoolProof): { steps: SolutionStep[]; volume: Rad } {
  const { given, vertices, length } = givenEdges(proof);
  const found = tetrahedronVolume({ proof, given, vertices, length });
  return { steps: found.steps, volume: found.volume };
}

/** The point and the plane of a distance or an angle as vertices of the tetrahedron, or the refusal. */
const isVertex = (ctx: SixEdgeContext, p: Pt): boolean => ctx.vertices.some((v) => v.id === p.id);
const isFace = (ctx: SixEdgeContext, plane: readonly Pt[]): boolean =>
  plane.length === 3 && plane.every((p) => isVertex(ctx, p)) && new Set(plane.map((p) => p.id)).size === 3;

/** The distance from a vertex to the plane of three vertices. */
function distanceToFace(kind: TaskKind, input: SolveInput, method: SolutionMethod, ctx: SixEdgeContext): Solution {
  const point = input.slots.point?.[0],
    plane = input.slots.plane ?? [];
  if (!point || !isVertex(ctx, point) || !isFace(ctx, plane)) throw sixEdgeRefusal(kind, method);
  const { proof } = ctx;
  const face = proof.written(plane);
  const name = plain(face),
    texName = tex(face);
  // A vertex of the plane itself: the membership is the whole argument, for either method.
  if (plane.some((p) => p.id === point.id)) {
    const cues: Cue[] = [polygonCue(face), { kind: 'point', at: point.position, label: displayName(point.name), color: 'result' }];
    const step = proof.step(
      tr('Точка {{0}} лежит в плоскости {{1}}', [displayName(point.name), name]),
      [`${texPoint(point)}\\in(${texName})`, 'd=0'],
      tr('Точка {{0}} лежит в плоскости {{1}}, поэтому расстояние от неё до плоскости равно 0.', [displayName(point.name), name]),
      cues,
    );
    return solution(getTaskSpec(kind).title, [step], 'd = 0', cues);
  }
  if (method === 'volume') {
    const found = volumeDistance(kind, point, face, ctx, 'distance');
    return solution(getTaskSpec(kind).title, found.steps, `d = ${lengthAnswer(rootValue(found.squared))}`, found.cues);
  }
  const height = sixEdgeHeight(ctx, point, face, 'distance');
  return solution(
    getTaskSpec(kind).title,
    combineSteps(height.steps, height.finish('distance')),
    `d = ${lengthAnswer(rootValue(height.sq))}`,
    height.cues,
  );
}

/**
 * The distance from a vertex to the plane of a face as the height of the tetrahedron over that
 * face, read from its volume found through another face whose height the edges show. The volume
 * must not rest on the very height being asked for (D-091): that other face is why the method is
 * not a restatement. The method is the one of every figure (`volumeDistance` of `schoolVolume.ts`);
 * what is the tetrahedron's own is the volumes: one for each base and each height the edges show.
 */
function volumeDistance(kind: TaskKind, point: Pt, face: Pt[], ctx: SixEdgeContext, purpose: 'distance' | 'angle'): VolumeDistance {
  return volumeByHeights(ctx.proof, point, face, purpose, {
    volumes: (proof) => {
      const candidates = new Candidates<Volume>(proof);
      for (const apex of face) {
        const side = [point, ...face.filter((p) => p.id !== apex.id)];
        const heights = visibleHeights(ctx, apex, side).length;
        for (let index = 0; index < heights; index++) {
          candidates.attempt((fork) => {
            const here = withProof(ctx, fork);
            return { ...volumeThrough(here, side, visibleHeights(here, apex, side)[index]()), fork };
          });
        }
      }
      const ranked = candidates.ranked();
      if (ranked.length === 0) {
        throw (
          candidates.refusal ??
          new SchoolProofError(
            tr(
              'Метод объёмов сначала находит объём тетраэдра через другую грань и высоту, видную из рёбер: ребро перпендикулярно грани, две грани перпендикулярны или три ребра из вершины равны. У этого тетраэдра такой высоты нет, и объём пришлось бы находить через построенную высоту — тем же путём, каким геометрическое решение находит само расстояние. ',
            ) + otherMethodsTail(kind, 'volume'),
          )
        );
      }
      return ranked;
    },
    expected: exactDistanceSq(point, face).sq,
  });
}

/** The volume of the tetrahedron or of the figure, answered as `V = …`. */
function wholeVolumeSolution(question: string, ctx: SixEdgeContext): Solution {
  const found = tetrahedronVolume(ctx);
  return solution(question, found.steps, `V = ${lengthAnswer(exactValue(found.volume))}`, found.cues);
}

/** The edge of the angle and the face: the end outside the plane (`apex`) and the end in it, or the refusal. */
function edgeOfFace(kind: TaskKind, input: SolveInput, method: SolutionMethod, ctx: SixEdgeContext): { apex: Pt; end: Pt; face: Pt[] } {
  const line = input.slots.line ?? [],
    plane = input.slots.plane ?? [];
  if (line.length !== 2 || !line.every((p) => isVertex(ctx, p)) || !isFace(ctx, plane)) throw sixEdgeRefusal(kind, method);
  const outside = line.filter((p) => !plane.some((q) => q.id === p.id));
  if (outside.length !== 1) throw sixEdgeRefusal(kind, method);
  const apex = outside[0];
  return { apex, end: line.find((p) => p.id !== apex.id)!, face: ctx.proof.written(plane) };
}

/**
 * The angle of an edge with the plane of a face through one end of it: the other end is a
 * vertex outside the plane, its height is found, and sin φ = h / edge in the right triangle
 * the height, the edge and the projection of the edge make. An answer written with arctg is
 * brought to the tangent the way `lineAndPlaneAngle` of `angleLinePlaneSchool.ts` does it (`tangentLines`).
 */
function edgeAndFace(kind: TaskKind, input: SolveInput, ctx: SixEdgeContext): Solution {
  const { apex, end, face } = edgeOfFace(kind, input, 'synthetic', ctx);
  const { proof } = ctx;
  const height = sixEdgeHeight(ctx, apex, face, 'height');
  const slantSq = radMul(ctx.length(apex, end), ctx.length(apex, end));
  const heading = tr('Угол между {{0}} и плоскостью {{1}}', [segmentTitle(apex, end), plain(face)]);
  const cues: Cue[] = [polygonCue(face, 'a'), segmentCue(apex, end, 'b'), segmentCue(apex, height.foot, 'result')];
  const steps = combineSteps(height.steps, height.finish('height'));
  if (radEq(height.sq, slantSq)) {
    const closing = proof.step(
      heading,
      [`${texSegment(apex, end)}\\perp(${tex(face)})`, '\\varphi=90^\\circ'],
      tr('{{0}} перпендикулярна плоскости {{1}}, поэтому угол между прямой и плоскостью равен 90°.', [
        segmentTitle(apex, end),
        plain(face),
      ]),
      cues,
      { dependsOn: steps.map((step) => step.id) },
    );
    return solution(getTaskSpec(kind).title, combineSteps(steps, [closing]), '\\varphi = 90^\\circ', cues);
  }
  const sine = divideRoots(rootValue(height.sq), rootValue(slantSq));
  const closing = proof.step(
    heading,
    [
      `\\sin\\varphi=\\dfrac{${texSegment(apex, height.foot)}}{${texSegment(apex, end)}}=${divided(rootValue(height.sq).tex, rootValue(slantSq).tex)}=${sine.tex}`,
      ...tangentLines('arcsin', sine),
    ],
    tr(
      '{{0}} перпендикулярна плоскости {{1}}, поэтому {{2}} — проекция {{3}} на эту плоскость, и угол φ между {{3}} и плоскостью — это угол {{4}} прямоугольного треугольника {{5}}: sin φ = {{0}} / {{3}}.',
      [
        segmentTitle(apex, height.foot),
        plain(face),
        segmentTitle(end, height.foot),
        segmentTitle(apex, end),
        plain([apex, end, height.foot]),
        plain([apex, height.foot, end]),
      ],
    ) + tangentNote('arcsin', sine),
    cues,
    { dependsOn: steps.map((step) => step.id) },
  );
  return solution(getTaskSpec(kind).title, combineSteps(steps, [closing]), `\\varphi = ${angleFromValue('arcsin', sine).tex}`, cues);
}

/**
 * The same angle by the method of volumes: `sin φ = d : PQ` with `P` the end of the edge in the
 * plane and `d` the distance from the other end `Q`, found by `volumeDistance`. The closing is
 * the one of the volume method on every other figure (`sineByVolume` of `schoolVolume.ts`).
 */
function edgeAndFaceByVolume(kind: TaskKind, input: SolveInput, ctx: SixEdgeContext): Solution {
  const { apex, end, face } = edgeOfFace(kind, input, 'volume', ctx);
  const found = volumeDistance(kind, apex, face, ctx, 'angle');
  const closed = sineByVolume(ctx.proof, end, apex, face, found, '');
  return solution(getTaskSpec(kind).title, closed.steps, closed.answer, closed.cues);
}

/** Whether this module answers the kind by this method on the task's points; the rest is refused or left to the other bodies' routes. */
export function sixEdgeAnswers(kind: TaskKind, input: SolveInput, method: SolutionMethod): boolean {
  if (!isSixEdgeTetrahedron(input)) return false;
  if (kind === 'distance-point-plane') return method === 'synthetic' || method === 'volume';
  if (kind === 'angle-line-plane') return method === 'synthetic' || method === 'volume';
  if (kind === 'solid-volume') return method === 'synthetic' && (input.targets?.[kind] ?? FIGURE_TARGET) === FIGURE_TARGET;
  if (kind === 'tetrahedron-volume') {
    const tetra = input.slots.tetra ?? [];
    const vertices = new Set((input.scene?.points ?? []).filter((p) => p.role === 'vertex').map((p) => p.id));
    return (
      method === 'synthetic' && tetra.length === 4 && new Set(tetra.map((p) => p.id)).size === 4 && tetra.every((p) => vertices.has(p.id))
    );
  }
  return false;
}

/**
 * The solution of a question on a tetrahedron given by its six edges, with the proof it was
 * built in (the caller keeps it for the naming of the points the argument added).
 */
export function sixEdgeTetrahedronSolution(
  kind: TaskKind,
  input: SolveInput,
  method: SolutionMethod,
): { solution: Solution; proof: SchoolProof } {
  const proof = new SchoolProof(input.scene, input.allPoints, undefined, input.planeNames, true);
  const { given, vertices, length } = givenEdges(proof);
  const ctx: SixEdgeContext = { proof, given, vertices, length };
  if (kind === 'distance-point-plane') return { solution: distanceToFace(kind, input, method, ctx), proof };
  if (kind === 'angle-line-plane')
    return { solution: method === 'volume' ? edgeAndFaceByVolume(kind, input, ctx) : edgeAndFace(kind, input, ctx), proof };
  if (kind === 'solid-volume') return { solution: wholeVolumeSolution(tr('Объём многогранника {{0}}', [plain(vertices)]), ctx), proof };
  if (kind === 'tetrahedron-volume') return { solution: wholeVolumeSolution(getTaskSpec(kind).title, ctx), proof };
  throw sixEdgeRefusal(kind, method);
}
