import { tr } from '../i18n/messages';
import type { KindSolver } from './schoolKinds';
import {
  BASE,
  FACE,
  polygonCue,
  polygonName,
  polygonPlain,
  solution,
  combineSteps,
  segmentCue,
  segmentTitle,
  texPoint,
  texSegment,
} from './schoolText';
import { type Cue, type Pt, type Solution, type SolutionStep, type SolveInput } from './types';
import { type Rad, radEq, radIsZero, radMul, radMulRat, radSqrt } from '../math/rad';
import {
  type RootSumTerm,
  displayName,
  exactValue,
  lengthAnswer,
  radToTex,
  rootSumValue,
  rootValue,
  valueInContextTex,
} from '../math/format';
import { SchoolProof } from './schoolProof';
import { SchoolProofError } from './schoolProofError';

import { faceArea } from './schoolArea';
import { givenEdges } from './sixEdgeTetrahedron';
import { measuresOfPolyhedron } from '../model/polyhedronMeasures';
import { octahedronVolumeSolution } from './regularOctahedronSchool';
import { polygonArea } from '../geometry/section';
import { projection } from './schoolProjection';
import { rat, ratAdd, ratCmp } from '../math/rational';
import { relationChain, sumLines, sumOfPieces } from './helpers';
/**
 * The volume and the total surface of the figure itself: the figure is read as a prism or a
 * pyramid (or an octahedron), the faces are grouped by what the figure's definition makes equal,
 * and the sums are written out.
 */

/**
 * The figure read as a prism or as a pyramid, with its base already chosen.
 *
 * Reading the figure is part of the argument, not a precondition the solver may assume:
 * the document stores vertices, and «this is a prism» is a claim about them that the
 * steps have to make. `SchoolProof` has already certified that the vertices are exactly
 * the template's, so what the recognition rests on is the figure's own definition — two
 * equal parallel bases joined by equal parallel lateral edges, or a face and one vertex
 * off its plane — and never the coordinates of the moment. A figure whose vertices were
 * moved by hand never reaches here: the proof refuses it at construction, so an oblique
 * prism can never be answered with its lateral edge in place of its height.
 *
 * Which face is the base is decided here too, once and deterministically. A box has three
 * candidate pairs and a teacher says out loud which one the lesson takes; the camera never
 * enters into it.
 *
 * A total surface does not come through here. It needs the faces and the equalities the
 * figure proves between them, not a base and an apex, and `readSolidFaces` is its
 * narrower entry. A regular octahedron uses its eight equal faces here and a separate
 * decomposition into two square pyramids for volume.
 *
 * `purpose` is why the figure is being read, and it decides which premises the recognition
 * is allowed to bring with it. A prism's equal parallel lateral edges are its definition
 * and its height at once, so they belong to both arguments. A regular pyramid's equal
 * lateral edges are neither: the height is perpendicular to the base through its centre by
 * the figure's own definition, not because the edges are equal. That equality earns its
 * place only where the equal lateral faces rest on it, so it travels with the face groups
 * rather than opening a volume that never uses it.
 */
interface FaceGroup {
  /** Faces the figure's own premises prove equal. The first of them is the one measured. */
  members: Pt[][];
  /** Why they are equal, in the words the step will use. */
  reason: string;
}
/**
 * Everything a total surface needs from the figure: its faces, grouped by the equalities
 * the figure's own definition proves, and the premise each grouping rests on.
 *
 * A sum of face areas needs neither two parallel bases nor a vertex off a plane, so this
 * is deliberately less than a prism or a pyramid reading. The regular octahedron has no
 * such reading and eight equal equilateral faces. Its volume uses a separate
 * decomposition into two equal square pyramids.
 */
interface SolidFaces {
  groups: FaceGroup[];
  steps: SolutionStep[];
  /** A premise the equal-face claim rests on, shown in that step rather than before it. */
  equalFaces: { lines: string[]; steps: SolutionStep[] };
}
/** What the volume formulas additionally need: the reading as a prism or as a pyramid. */
interface SolidReading extends SolidFaces {
  kind: 'prism' | 'pyramid';
  base: Pt[];
  /** The second base of a prism, vertex for corresponding vertex. A pyramid has none. */
  top: Pt[] | null;
  /** The vertex the height is dropped from: a pyramid's apex, a prism's opposite corner. */
  apex: Pt;
}

const faceCount = (shape: SolidFaces): number => shape.groups.reduce((count, group) => count + group.members.length, 0);

function readSolid(proof: SchoolProof, purpose: 'volume' | 'surface'): SolidReading {
  const v = proof.vertices as Pt[];
  const box = proof.templateId === 'cube' || proof.templateId === 'box',
    cube = proof.templateId === 'cube';
  if (box || proof.templateId === 'prism') {
    const n = box ? 4 : v.length / 2;
    const base = v.slice(0, n),
      top = v.slice(n);
    const edges = base.map((p, i) => texSegment(p, top[i]));
    const lateral = proof.length(base[0], top[0]);
    const recognition = proof.step(
      tr('Фигура — призма'),
      [
        `(${polygonName(proof, base)})\\parallel (${polygonName(proof, top)})`,
        relationChain(edges, '\\parallel '),
        `${relationChain(edges, '=')}=${rootValue(lateral.sq).tex}`,
      ],
      tr(
        '{{0}}, а соответственные вершины соединены равными параллельными боковыми рёбрами: по определению это призма. За основание берём {{1}}{{2}}.',
        [
          box
            ? tr('Противоположные грани прямоугольного параллелепипеда равны и лежат в параллельных плоскостях')
            : tr('Основания правильной призмы — равные правильные многоугольники в параллельных плоскостях'),
          polygonPlain(proof, base),
          box
            ? cube
              ? tr('; у куба все грани — равные квадраты, поэтому годится любая пара противоположных граней')
              : tr('; у прямоугольного параллелепипеда три пары противоположных граней, и любая из них годится за основания')
            : '',
        ],
      ),
      [polygonCue(base, 'a'), polygonCue(top, 'b'), ...base.map((p, i) => segmentCue(p, top[i]))],
    );
    const faces = (indices: number[][]): Pt[][] => indices.map((face) => face.map((i) => v[i]));
    const groups: FaceGroup[] = cube
      ? [
          {
            members: faces([
              [0, 1, 2, 3],
              [4, 5, 6, 7],
              [0, 1, 5, 4],
              [1, 2, 6, 5],
              [2, 3, 7, 6],
              [3, 0, 4, 7],
            ]),
            reason: tr('Все шесть граней куба — квадраты со стороной, равной ребру, поэтому они равны.'),
          },
        ]
      : box
        ? [
            {
              members: faces([
                [0, 1, 2, 3],
                [4, 5, 6, 7],
              ]),
              reason: tr('Основания — равные прямоугольники.'),
            },
            {
              members: faces([
                [0, 1, 5, 4],
                [3, 2, 6, 7],
              ]),
              reason: tr('Противоположные боковые грани прямоугольного параллелепипеда равны.'),
            },
            {
              members: faces([
                [1, 2, 6, 5],
                [0, 3, 7, 4],
              ]),
              reason: tr('Вторая пара противоположных боковых граней равна по той же причине.'),
            },
          ]
        : [
            { members: [base, top], reason: tr('Основания призмы равны.') },
            {
              members: base.map((p, i) => [p, base[(i + 1) % n], top[(i + 1) % n], top[i]]),
              reason: tr(
                'Боковые грани прямой призмы — прямоугольники со стороной основания и боковым ребром; у правильной призмы все стороны основания равны, поэтому эти прямоугольники равны.',
              ),
            },
          ];
    return {
      kind: 'prism',
      base,
      top,
      apex: top[0],
      groups,
      steps: combineSteps(lateral.steps, [recognition]),
      equalFaces: { lines: [], steps: [] },
    };
  }
  if (proof.templateId === 'pyramid' || proof.templateId === 'tetrahedron') {
    const tetrahedron = proof.templateId === 'tetrahedron';
    const n = tetrahedron ? 3 : v.length - 1;
    const base = v.slice(0, n),
      apex = v[n];
    const recognition = proof.step(
      tr('Фигура — пирамида'),
      [`${texPoint(apex)}\\notin (${polygonName(proof, base)})`],
      tr(
        'Вершины {{0}} лежат в одной плоскости, а вершина {{1}} ей не принадлежит: фигура — пирамида с основанием {{2}} и вершиной {{3}}.{{4}}',
        [
          polygonPlain(proof, base),
          displayName(apex.name),
          polygonPlain(proof, base),
          displayName(apex.name),
          tetrahedron
            ? tr(' Все четыре грани правильного тетраэдра — равные равносторонние треугольники, поэтому за основание годится любая из них.')
            : '',
        ],
      ),
      [
        polygonCue(base, 'a'),
        { kind: 'point', at: apex.position, label: displayName(apex.name), color: 'b' },
        ...base.map((p) => segmentCue(apex, p)),
      ],
    );
    // The equal lateral edges belong to the equal-face claim, not to the recognition: the
    // height of a regular pyramid does not rest on them, so a volume never has to see them.
    const lateral = purpose === 'surface' && !tetrahedron ? proof.length(apex, base[0]) : null;
    const groups: FaceGroup[] = tetrahedron
      ? [
          {
            members: [
              [0, 1, 2],
              [0, 1, 3],
              [1, 2, 3],
              [2, 0, 3],
            ].map((face) => face.map((i) => v[i])),
            reason: tr('Все четыре грани правильного тетраэдра — равносторонние треугольники с тем же ребром, поэтому они равны.'),
          },
        ]
      : [
          { members: [base], reason: '' },
          {
            members: base.map((p, i) => [p, base[(i + 1) % n], apex]),
            reason: tr(
              'Боковые грани правильной пирамиды — треугольники, стороны которых равны боковым рёбрам и сторонам основания, поэтому все они равны по трём сторонам.',
            ),
          },
        ];
    return {
      kind: 'pyramid',
      base,
      top: null,
      apex,
      groups,
      steps: [recognition],
      equalFaces: lateral
        ? {
            lines: [
              `${relationChain(
                base.map((p) => texSegment(apex, p)),
                '=',
              )}=${rootValue(lateral.sq).tex}`,
            ],
            steps: lateral.steps,
          }
        : { lines: [], steps: [] },
    };
  }
  // Callers handle octahedra separately: this reader requires a prism or pyramid.
  throw new SchoolProofError(
    tr('Не удалось распознать фигуру как призму или пирамиду для школьной формулы объёма. Выберите координатно-векторный метод.'),
  );
}

/**
 * The eight faces of a regular octahedron, and the premise that makes them equal.
 *
 * `SchoolProof` has certified that the vertices are exactly the template's, so the twelve
 * equal edges are the figure's own definition: every face is an equilateral triangle on
 * that edge, and all eight are equal by three sides. Nothing here reads the figure as a
 * prism or as a pyramid, because a sum of face areas never needed that reading.
 */
function readOctahedron(proof: SchoolProof): SolidFaces {
  const v = proof.vertices as Pt[];
  // 0..3 are the equatorial square; 4 and 5 are the two opposite vertices.
  const faces = [
    [0, 1, 4],
    [1, 2, 4],
    [2, 3, 4],
    [3, 0, 4],
    [0, 1, 5],
    [1, 2, 5],
    [2, 3, 5],
    [3, 0, 5],
  ].map((face) => face.map((i) => v[i]));
  const rim = [0, 1, 2, 3].map((i) => texSegment(v[i], v[(i + 1) % 4]));
  const spokes = [4, 5].flatMap((apex) => [0, 1, 2, 3].map((i) => texSegment(v[i], v[apex])));
  const edge = proof.length(v[0], v[1]);
  return {
    groups: [
      {
        members: faces,
        reason: tr(
          'Все двенадцать рёбер правильного октаэдра равны, поэтому его восемь граней — равносторонние треугольники с тем же ребром и равны по трём сторонам.',
        ),
      },
    ],
    steps: [],
    equalFaces: { lines: [`${relationChain([...rim, ...spokes], '=')}=${rootValue(edge.sq).tex}`], steps: edge.steps },
  };
}

/** The faces a total surface sums, from whichever reading the figure supports. */
function readSolidFaces(proof: SchoolProof): SolidFaces {
  return proof.templateId === 'octahedron' ? readOctahedron(proof) : readSolid(proof, 'surface');
}

/** No school number may disagree with the exact model the other method reads (D-069). */
function certifySolid(input: SolveInput, faces: number, volume: Rad | null, terms: RootSumTerm[] | null): void {
  const hull = input.faces;
  if (!hull || hull.length === 0) return;
  if (hull.length !== faces)
    throw new SchoolProofError(
      tr('Число граней фигуры не совпадает с числом граней призмы или пирамиды. Выберите координатно-векторный метод.'),
    );
  const measures = measuresOfPolyhedron(hull);
  if (!measures) return;
  if (volume && !radEq(volume, measures.volume)) throw new SchoolProofError(tr('Школьный вывод объёма не совпал с точной моделью.'));
  if (
    terms &&
    !(
      terms.length === measures.surfaceTerms.length &&
      terms.every((term) =>
        measures.surfaceTerms.some((other) => ratCmp(term.coefficient, other.coefficient) === 0 && radEq(term.radicand, other.radicand)),
      )
    )
  )
    throw new SchoolProofError(tr('Школьный вывод площади полной поверхности не совпал с точной моделью.'));
}

function solidVolumeSolution(proof: SchoolProof, input: SolveInput): Solution {
  if (proof.templateId === 'octahedron') return octahedronVolumeSolution(proof, input);
  const shape = readSolid(proof, 'volume');
  const base = faceArea(proof, shape.base, BASE);
  if (!base.value)
    throw new SchoolProofError(
      tr(
        'Площадь основания не выражается в поддерживаемых точных числах, поэтому формулу V = S·h здесь не записать. Выберите координатно-векторный метод.',
      ),
    );
  const height = projection(proof, shape.apex, shape.base.slice(0, 3));
  const exact = radSqrt(height.height.sq);
  if (!exact || radIsZero(height.height.sq))
    throw new SchoolProofError(
      tr(
        'Высота фигуры не выражается в поддерживаемых точных числах, поэтому формулу объёма здесь не записать. Выберите координатно-векторный метод.',
      ),
    );
  const prism = shape.kind === 'prism';
  const value = prism ? radMul(base.value, exact) : radMulRat(radMul(base.value, exact), rat(1n, 3n));
  certifySolid(input, faceCount(shape), value, null);
  const name = polygonName(proof, shape.base),
    segment = texSegment(shape.apex, height.point);
  const cues: Cue[] = [polygonCue(shape.base, 'a'), segmentCue(shape.apex, height.point, 'result')];
  const heightStep = prism
    ? [
        proof.step(
          tr('Высота призмы'),
          [`(${polygonName(proof, shape.top!)})\\parallel (${name})`, `h=${segment}=${rootValue(height.height.sq).tex}`],
          tr(
            'Высота призмы — расстояние между плоскостями её оснований. Перпендикуляр {{1}} опущен из вершины {{0}} одного основания на плоскость другого, поэтому его длина и есть высота.',
            [displayName(shape.apex.name), segmentTitle(shape.apex, height.point)],
          ),
          cues,
        ),
      ]
    : [];
  const step = proof.step(
    prism ? tr('Объём призмы') : tr('Объём пирамиды'),
    [
      `V=${prism ? '' : '\\dfrac13\\,'}S_{${name}}\\cdot ${segment}`,
      `V=${prism ? '' : '\\dfrac13\\cdot '}${valueInContextTex(exactValue(base.value), 'factor')}\\cdot ${valueInContextTex(rootValue(height.height.sq), 'factor')}=${radToTex(value)}`,
    ],
    prism
      ? tr('Объём призмы равен произведению площади основания на высоту.')
      : tr('Объём пирамиды равен трети произведения площади основания на высоту.'),
    cues,
  );
  return solution(
    tr('Объём многогранника {{0}}', [polygonPlain(proof, proof.vertices as Pt[])]),
    combineSteps(shape.steps, base.steps, height.steps, heightStep, [step]),
    `V = ${lengthAnswer(exactValue(value))}`,
    cues,
  );
}

/**
 * The faces of a tetrahedron given by its six edges. The edges are the figure's definition, so
 * each face is a triangle of three given sides and its area is the school area of a triangle
 * by three sides (a right triangle, an isosceles one, Heron); nothing else is assumed of the
 * tetrahedron, and no height is needed for a sum of face areas.
 */
export function sixEdgeTetrahedronFaces(proof: SchoolProof): SolidFaces {
  const { given, vertices: v } = givenEdges(proof);
  const faces = [
    [0, 1, 2],
    [0, 1, 3],
    [0, 2, 3],
    [1, 2, 3],
  ].map((face) => face.map((i) => v[i]));
  return { groups: faces.map((face) => ({ members: [face], reason: '' })), steps: [given], equalFaces: { lines: [], steps: [] } };
}

export function solidSurfaceSolution(proof: SchoolProof, input: SolveInput, read?: SolidFaces): Solution {
  const shape = read ?? readSolidFaces(proof);
  const measured = shape.groups.map((group) => ({ group, area: faceArea(proof, proof.displayCycle(group.members[0]), FACE) }));
  for (const { group, area } of measured)
    for (const face of group.members.slice(1)) {
      if (!radEq(polygonArea(face.map((p) => p.position)).underRoot, area.sq))
        throw new SchoolProofError(tr('Грани, равные по свойствам фигуры, разошлись по площади в точной модели.'));
    }
  // Groups of different kind whose faces happen to have one area (the tetrahedron of six edges has two faces of area 6) are one term of the sum.
  const terms: RootSumTerm[] = [];
  for (const { group, area } of measured) {
    const same = terms.find((term) => radEq(term.radicand, area.sq));
    if (same) same.coefficient = ratAdd(same.coefficient, rat(BigInt(group.members.length)));
    else terms.push({ coefficient: rat(BigInt(group.members.length)), radicand: area.sq });
  }
  const total = rootSumValue(terms);
  certifySolid(input, faceCount(shape), null, terms);
  const cues: Cue[] = shape.groups.flatMap((group) => group.members.map((face) => polygonCue(face, 'result')));
  // A face is named the way the coordinate argument and the object inspector name it, so
  // the teacher comparing the two explanations of one task sees one name per face.
  const faceName = (face: Pt[]): string => polygonName(proof, proof.displayCycle(face));
  const named = measured.map(
    ({ group }) => (group.members.length === 1 ? '' : String(group.members.length)) + `S_{${faceName(group.members[0])}}`,
  );
  const equalities = measured
    .filter(({ group }) => group.members.length > 1)
    .map(({ group }) =>
      relationChain(
        group.members.map((face) => `S_{${faceName(face)}}`),
        '=',
      ),
    );
  /*
   * The step that tells the kinds of face apart draws them apart.
   *
   * Painting all fourteen faces of a prism one colour under two symbols said nothing
   * about which symbol meant which face. Faces of one area share a colour — they are one
   * line of the step — and the face a line is written for carries the name it is written
   * under. The total keeps the whole surface in the answer's colour: there the figure is
   * the answer.
   */
  const groupedCues: Cue[] = measured.flatMap(({ group }, index) =>
    group.members.map((face, at): Cue => ({
      kind: 'polygon',
      points: face.map((p) => p.position),
      color: index % 2 === 0 ? 'a' : 'b',
      ...(at === 0 ? { label: polygonPlain(proof, proof.displayCycle(face)) } : {}),
    })),
  );
  // Four faces of a tetrahedron given by its edges are four different faces: nothing to say about equal ones.
  const equal =
    shape.equalFaces.lines.length + equalities.length > 0
      ? [
          proof.step(
            tr('Равные грани'),
            [...shape.equalFaces.lines, ...equalities],
            tr(
              'Полная поверхность многогранника — сумма площадей всех его граней. {{0}} Поэтому достаточно найти площадь одной грани каждого вида.',
              [
                measured
                  .map(({ group }) => group.reason)
                  .filter(Boolean)
                  .join(' '),
              ],
            ),
            groupedCues,
          ),
        ]
      : [];
  const step = proof.step(
    tr('Полная поверхность'),
    [
      ...sumLines('S', named, null),
      ...sumOfPieces(
        'S',
        measured.flatMap(({ group, area }) => group.members.map(() => rootValue(area.sq))),
        total.tex,
      ),
    ],
    tr('Складываем площади всех граней; равные грани собраны в кратные.'),
    cues,
  );
  return solution(
    tr('Площадь полной поверхности многогранника {{0}}', [polygonPlain(proof, proof.vertices as Pt[])]),
    combineSteps(shape.steps, shape.equalFaces.steps, equal, ...measured.map(({ area }) => area.steps), [step]),
    `S = ${lengthAnswer(total)}`,
    cues,
  );
}

export const solidSolver: KindSolver = {
  kinds: ['solid-volume', 'solid-surface-area'],
  solve: (kind, input, proof) => (kind === 'solid-volume' ? solidVolumeSolution(proof, input) : solidSurfaceSolution(proof, input)),
};
