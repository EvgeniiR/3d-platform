/** Complete teaching stages for a native vertical diagonal section of a right prism. */
import { factKey } from '../claim/identity';
import type { Cycle, ProofSnapshot, ReplayedProof } from '../claim/types';
import { SECTION_AUTHORITY, sectionCapability } from '../rules/sectionSources';
import { checkedTraceTeaching, sameLine } from './retainedTraceTeachingCore';
import type { SectionTeachingModel } from './teachingModel';

const sameCycle = (first: Cycle, second: Cycle) =>
  factKey({ kind: 'convex-polygon', cycle: first }) === factKey({ kind: 'convex-polygon', cycle: second });

export function diagonalPrismAreaTeachingModel(snapshot: ProofSnapshot, proof: ReplayedProof): SectionTeachingModel | null {
  try {
    const cap = sectionCapability(snapshot),
      figure = snapshot.figure;
    if (
      cap?.family !== 'native-section' ||
      !['box-diagonal-rectangle', 'prism6-short-rectangle'].includes(cap.orbit) ||
      !SECTION_AUTHORITY.validate(snapshot) ||
      snapshot.section?.kind !== 'section' ||
      proof.applications.some((app) => app.introduces.length)
    )
      return null;
    const box = figure?.kind === 'box' && figure.mode === 'edges',
      prism = figure?.kind === 'regular-prism' && figure.bottom.length === 6;
    if (!box && !prism) return null;
    const bottom = figure.bottom,
      top = figure.top,
      ends = cap.cycle.filter((point) => bottom.includes(point));
    if (ends.length !== 2 || cap.cycle.length !== 4) return null;
    const [A, C] = ends,
      A1 = top[bottom.indexOf(A)],
      C1 = top[bottom.indexOf(C)],
      cycle = [A, C, C1, A1];
    if (!sameCycle(cycle, cap.cycle)) return null;
    const b = checkedTraceTeaching(snapshot, proof, ['regular.side-altitude', 'section.area-rectangle']),
      { one, row, root, literal, inputLength } = b;
    const boundary = one('section.boundary'),
      plane = one('section.plane-definition'),
      membership = one('section.parallel-membership'),
      parallelogram = one('section.parallelogram'),
      rectangle = one('section.shape'),
      normal = one('perpendicular.plane-direction'),
      area = one('section.area-rectangle'),
      goal = one('section.area-goal');
    if (
      !sameCycle(boundary.binding.cycle, cycle) ||
      boundary.binding.faces.length !== 4 ||
      boundary.binding.plane !== snapshot.section.plane ||
      plane.binding.plane !== snapshot.section.plane ||
      membership.binding.plane !== snapshot.section.plane ||
      ![A, A1, C, C1].includes(membership.binding.point) ||
      !sameCycle(parallelogram.binding.cycle, cycle) ||
      !sameCycle(rectangle.binding.cycle, cycle) ||
      rectangle.binding.property !== 'rectangle' ||
      !sameLine(normal.binding.normal, [A, A1]) ||
      !sameLine(normal.binding.line, [A, C]) ||
      !sameCycle(area.binding.cycle, cycle) ||
      !sameCycle(goal.binding.cycle, cycle) ||
      goal.binding.plane !== snapshot.section.plane
    )
      return null;
    b.stage(
      'diagonal-prism-boundary',
      'Полный контур диагонального сечения',
      'Три заданные вершины лежат в секущей плоскости. Боковые рёбра параллельны, поэтому параллель через известную вершину переносит в неё четвёртую. На каждой пересечённой грани берём полный отрезок между вершинами. Эти четыре отрезка замыкаются и дают всё сечение выпуклой призмы.',
      320,
      [boundary],
      [
        row(plane, (n) => `${cap.anchors.map(n.tex).join(',')}\\in (${n.plane(plane.binding.plane)})`),
        row(
          membership,
          (n) =>
            `${n.line([A, A1])}\\parallel ${n.line([C, C1])},\\quad ${n.tex(membership.binding.point)}\\in (${n.plane(membership.binding.plane)})`,
        ),
        ...boundary.binding.faces.map((face, at) =>
          row(
            boundary,
            (n) => `${n.line([boundary.binding.cycle[at], boundary.binding.cycle[(at + 1) % 4]])}\\subset (${face.map(n.tex).join('')})`,
          ),
        ),
        row(boundary, (n) => `\\Sigma=${boundary.binding.cycle.map(n.tex).join('')}`),
      ],
    );
    const heightSource = proof.applications.find(
      (app) => app.rule === 'source.admit' && app.outputs.some((claim) => claim.kind === 'length-sq' && sameLine(claim.segment, [A, A1])),
    );
    if (!heightSource) return null;
    const shapeRows = [
      row(parallelogram, (n) => `${n.line([A, A1])}\\parallel ${n.line([C, C1])},\\quad ${n.line([A, A1])}=${n.line([C, C1])}`),
      row(parallelogram, (n) => `${n.line([A, C])}\\parallel ${n.line([A1, C1])},\\quad ${n.line([A, C])}=${n.line([A1, C1])}`),
      row(
        normal,
        (n) =>
          `${n.line([A, A1])}\\perp (${n.plane(normal.binding.plane)})\\quad\\Rightarrow\\quad ${n.line([A, A1])}\\perp ${n.line([A, C])}`,
      ),
      { ...row(rectangle, () => ''), silent: true },
      row(heightSource, (n) => `${n.line([A, A1])}=${root(inputLength(area, [A, A1]))}`),
    ];
    if (box) {
      const diagonal = one('metric.pythagoras');
      if (!sameLine([diagonal.binding.a, diagonal.binding.b], [A, C]) || !bottom.includes(diagonal.binding.at)) return null;
      const { at, a, b: end } = diagonal.binding,
        first = inputLength(diagonal, [at, a]),
        second = inputLength(diagonal, [at, end]);
      b.stage(
        'diagonal-box-sides',
        'Прямоугольник и его стороны',
        'Равные параллельные боковые рёбра образуют невырожденный параллелограмм: верхняя вершина лежит вне плоскости основания. Боковое ребро перпендикулярно основанию и его диагонали, поэтому сечение — прямоугольник. Длины рёбер даны; диагональ основания находим по теореме Пифагора.',
        333,
        [rectangle, diagonal, heightSource],
        [
          ...shapeRows,
          row(diagonal, (n) => `${n.line([at, a])}=${root(first)},\\quad ${n.line([at, end])}=${root(second)}`),
          row(diagonal, (n) => `${n.line([A, C])}^{2}=${n.line([at, a])}^{2}+${n.line([at, end])}^{2}`),
          row(diagonal, (n) => `${n.line([A, C])}^{2}=${literal(first)}+${literal(second)}=${literal(b.length(diagonal, [A, C]))}`),
          row(diagonal, (n) => `${n.line([A, C])}=${root(b.length(diagonal, [A, C]))}`),
        ],
      );
    } else {
      b.stage(
        'diagonal-prism-rectangle',
        'Почему сечение — прямоугольник',
        'Равные параллельные боковые рёбра образуют невырожденный параллелограмм: верхняя вершина лежит вне плоскости основания. Боковое ребро прямой призмы перпендикулярно основанию и любой прямой в нём. Поэтому параллелограмм имеет прямой угол и является прямоугольником. Высота призмы дана.',
        330,
        [rectangle, heightSource],
        shapeRows,
      );
      const diagonal = one('regular.side-altitude');
      if (
        !sameLine([diagonal.binding.vertex, diagonal.binding.foot], [A, C]) ||
        !sameCycle(diagonal.binding.cycle, bottom) ||
        !diagonal.binding.side.includes(diagonal.binding.foot)
      )
        return null;
      const side = inputLength(diagonal, diagonal.binding.side);
      b.stage(
        'hexagon-short-diagonal',
        'Короткая диагональ правильного шестиугольника',
        'Шесть центральных треугольников правильного шестиугольника равносторонние. Короткая диагональ равна двум их высотам. Высота делит сторону пополам. По Пифагору её квадрат равен квадрату стороны минус квадрат половины стороны; квадрат удвоенной высоты втрое больше квадрата стороны.',
        335,
        [diagonal],
        [
          row(diagonal, (n) => `${n.line(diagonal.binding.side)}=${root(side)}`),
          row(
            diagonal,
            (n) =>
              `${n.line([A, C])}^{2}=4\\cdot\\left(${n.line(diagonal.binding.side)}^{2}-\\dfrac{${n.line(diagonal.binding.side)}^{2}}4\\right)=3\\cdot ${n.line(diagonal.binding.side)}^{2}`,
          ),
          row(diagonal, (n) => `${n.line([A, C])}^{2}=3\\cdot ${literal(side)}=${literal(b.length(diagonal, [A, C]))}`),
          row(diagonal, (n) => `${n.line([A, C])}=${root(b.length(diagonal, [A, C]))}`),
        ],
      );
    }
    const value = b.claim(goal, 'section-area-sq').value;
    b.stage(
      'diagonal-prism-area',
      'Площадь всего прямоугольного сечения',
      'Площадь прямоугольника равна произведению длин двух смежных сторон. Контур уже доказан как полное сечение, поэтому найденная площадь прямоугольника и есть искомая площадь.',
      230,
      [area, goal],
      [
        row(area, (n) => `S=${n.line([A, A1])}\\cdot ${n.line([A, C])}`),
        row(area, () => `S=${root(inputLength(area, [A, A1]))}\\cdot ${root(inputLength(area, [A, C]))}`),
        row(goal, () => `S=${root(value)}`),
      ],
    );
    return b.finish(box ? 3 : 4);
  } catch {
    return null;
  }
}
