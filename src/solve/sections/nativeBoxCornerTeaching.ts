/** Complete three-stage arguments for a native triangular cut across a box corner. */
import { radToTex, rootValue, valueInContextTex } from '../../math/format';
import { radAdd, radEq, radFromInt, radMul, radSquare, radSub, type Rad } from '../../math/rad';
import { factKey } from '../claim/identity';
import { planeWritingOrder } from '../claim/planes';
import type { ProofSnapshot, ReplayedProof } from '../claim/types';
import { SECTION_AUTHORITY, sectionCapability } from '../rules/sectionSources';
import type { SectionTeachingModel } from './teachingModel';
import { checkedTraceTeaching, sameLine, type AppOf } from './retainedTraceTeachingCore';

/** Source roles propose the orbit; every boundary chord and numerical conclusion stays in the checked DAG. */
export function nativeBoxCornerTeachingModel(snapshot: ProofSnapshot, proof: ReplayedProof): SectionTeachingModel | null {
  const cap = sectionCapability(snapshot);
  if (
    cap?.family !== 'native-section' ||
    cap.orbit !== 'box-corner-triangle' ||
    snapshot.figure?.kind !== 'box' ||
    snapshot.figure.mode !== 'edges' ||
    !SECTION_AUTHORITY.validate(snapshot) ||
    proof.applications.some((a) => a.introduces.length)
  )
    return null;
  const root = proof.applications.find((a) => a.id === proof.root.app);
  if (root?.binding.kind !== 'section.area-goal' && root?.binding.kind !== 'section.kind-goal') return null;
  try {
    const b = checkedTraceTeaching(snapshot, proof, ['area.equilateral', 'section.kind-goal', 'metric.congruent-right-triangles'], 2),
      { one, row, literal, length, inputLength } = b;
    const scalar = (value: Rad) => {
      if (value.terms.length > 2) throw Error('A native numeric row needs a checked scalar continuation');
      return radToTex(value);
    };
    const scalarRoot = (value: Rad) => {
      scalar(value);
      const root = rootValue(value);
      if (root.exact) scalar(root.exact);
      return root.tex;
    };
    const factor = (value: Rad) => {
      scalar(value);
      return valueInContextTex(value, 'factor');
    };

    const boundary = one('section.boundary'),
      cycle = boundary.binding.cycle;
    if (cycle.length !== 3 || factKey({ kind: 'convex-polygon', cycle }) !== factKey({ kind: 'convex-polygon', cycle: cap.cycle }))
      throw Error('Foreign native triangle');
    const writtenCycle = planeWritingOrder(snapshot, root.binding.plane, [cycle[0], cycle[1], cycle[2]]);
    const metrics = proof.applications.filter(
      (app): app is AppOf<'metric.pythagoras' | 'metric.equal-segment'> =>
        app.binding.kind === 'metric.pythagoras' || app.binding.kind === 'metric.equal-segment',
    );
    const congruences = proof.applications.filter(
      (app): app is AppOf<'metric.congruent-right-triangles'> => app.binding.kind === 'metric.congruent-right-triangles',
    );
    if (
      cycle.some(
        (point, i) =>
          !metrics.some((app) =>
            app.outputs.some((claim) => claim.kind === 'length-sq' && sameLine(claim.segment, [point, cycle[(i + 1) % 3]])),
          ),
      )
    )
      throw Error('Each native diagonal needs its checked length producer');
    const separation = one('incidence.noncollinear-plane');
    b.stage(
      'native-triangle-boundary',
      'Три следа на гранях',
      'Две вершины лежат в грани, а третья — вне её плоскости, поэтому они неколлинеарны. Все три лежат в секущей плоскости. Три полных отрезка на гранях замыкают контур; выпуклость многогранника гарантирует, что он ограничивает всё сечение.',
      310,
      [boundary],
      [
        row(separation, (n) => {
          const inputs = b.inputs(separation),
            inside = inputs.filter((c) => c.kind === 'in-plane'),
            outside = inputs.find((c) => c.kind === 'not-in-plane');
          if (inside.length !== 2 || outside?.kind !== 'not-in-plane') throw Error('Missing native triangle noncollinearity');
          return `${inside.map((c) => n.tex(c.point)).join(',')}\\in (${n.plane(outside.plane)}),\\quad ${n.tex(outside.point)}\\notin (${n.plane(outside.plane)})`;
        }),
        ...cycle.map((point, i) =>
          row(boundary, (n) => `${n.line([point, cycle[(i + 1) % 3]])}\\subset (${boundary.binding.faces[i].map(n.tex).join('')})`),
        ),
        row(boundary, (n) => `\\Sigma=${writtenCycle.map(n.tex).join('')}`),
      ],
    );
    b.stage(
      'native-triangle-lengths',
      'Диагонали трёх граней',
      congruences.length
        ? 'Стороны сечения — диагонали прямоугольных граней. По теореме Пифагора находим нужные квадраты длин. Прямоугольные треугольники с попарно равными катетами равны, поэтому их гипотенузы равны; используем уже найденную длину.'
        : 'Каждая сторона сечения является диагональю прямоугольной грани. Рёбра при её вершине перпендикулярны, поэтому квадрат диагонали равен сумме квадратов двух рёбер по теореме Пифагора.',
      310,
      [...metrics, ...congruences],
      [
        ...congruences.map((app) =>
          row(app, (n) => `\\triangle ${app.binding.first.map(n.tex).join('')}\\cong\\triangle ${app.binding.second.map(n.tex).join('')}`),
        ),
        ...metrics.flatMap((app) => {
          const d = app.binding;
          if (d.kind === 'metric.equal-segment')
            return [row(app, (n) => `${n.line(d.second)}^{2}=${n.line(d.first)}^{2}=${scalar(length(app, d.second))}`)];
          const segment = [d.a, d.b] as const;
          return [
            row(app, (n) => `${n.line(segment)}^{2}=${n.line([d.at, d.a])}^{2}+${n.line([d.at, d.b])}^{2}`),
            row(app, (n) => {
              const first = inputLength(app, [d.at, d.a]),
                second = inputLength(app, [d.at, d.b]);
              // Equal checked squared edges make the substitution a product, preserving every radical term.
              let sum: string;
              if (first.terms.length > 1 || second.terms.length > 1) {
                if (!radEq(first, second)) throw Error('Unequal radical sums need ordinary scalar continuation');
                sum = `2\\cdot ${factor(first)}`;
              } else sum = `${literal(first)}+${literal(second)}`;
              return `${n.line(segment)}^{2}=${sum}=${scalar(length(app, segment))}`;
            }),
          ];
        }),
      ],
    );
    if (root.binding.kind === 'section.kind-goal') {
      if (root.binding.value !== 'equilateral-triangle') throw Error('Unreviewed native triangle classification');
      const shape = one('section.shape', (a) => a.binding.property === 'equilateral-triangle');
      b.stage(
        'native-triangle-kind',
        'Равносторонний треугольник',
        'Все три стороны имеют равные положительные квадраты, поэтому их длины равны. Следовательно, доказанный треугольный контур является равносторонним треугольником.',
        230,
        [root],
        [
          row(
            shape,
            (n) =>
              `${n.line([writtenCycle[0], writtenCycle[1]])}=${n.line([writtenCycle[1], writtenCycle[2]])}=${n.line([writtenCycle[2], writtenCycle[0]])}`,
          ),
          row(root, (n) => `\\triangle ${writtenCycle.map(n.tex).join('')}`),
        ],
      );
    } else {
      const goal = one('section.area-goal'),
        fan = one('section.area-fan'),
        answer = b.claim(goal, 'section-area-sq'),
        equilateral = proof.applications.find((a): a is AppOf<'area.equilateral'> => a.binding.kind === 'area.equilateral');
      if (
        fan.binding.triangles.length !== 1 ||
        factKey({ kind: 'convex-polygon', cycle: fan.binding.triangles[0] }) !== factKey({ kind: 'convex-polygon', cycle })
      )
        throw Error('A native triangle has exactly one area component');
      if (equilateral) {
        const [a, c] = equilateral.binding.triangle,
          side = inputLength(equilateral, [a, c]);
        b.stage(
          'native-triangle-area',
          'Площадь равностороннего сечения',
          'Три доказанные длины равны, поэтому треугольник равносторонний. Его площадь равна произведению квадрата стороны на корень из трёх, делённому на четыре. Доказанный замкнутый контур определяет всё сечение.',
          260,
          [goal],
          [
            row(equilateral, (n) => `S=\\dfrac{${n.line([a, c])}^{2}\\cdot\\sqrt{3}}4`),
            row(
              equilateral,
              () => `S=\\dfrac{1}{4}\\cdot ${factor(side)}\\cdot\\sqrt{3}=${scalarRoot(b.claim(equilateral, 'triangle-area-sq').value)}`,
            ),
            row(fan, (n) => `S_{\\Sigma}=S_{${writtenCycle.map(n.tex).join('')}}`),
            row(goal, () => `S=${scalarRoot(answer.value)}`),
          ],
        );
      } else {
        const heron = one('area.heron'),
          [a, c, d] = heron.binding.triangle,
          u = inputLength(heron, [a, c]),
          v = inputLength(heron, [a, d]),
          w = inputLength(heron, [c, d]),
          q = radAdd(u, v),
          difference = radSub(q, w),
          product = radMul(radFromInt(4), radMul(u, v)),
          sixteen = radMul(radFromInt(16), b.claim(heron, 'triangle-area-sq').value);
        if (!radEq(radSub(product, radSquare(difference)), sixteen)) throw Error('Heron substitution must equal the checked area');
        b.stage(
          'native-triangle-area',
          'Площадь по трём сторонам',
          'Используем преобразованную формулу Герона для квадратов сторон. Буквой q обозначаем сумму двух квадратов, затем подставляем доказанные значения. Полученная площадь треугольника является площадью всего сечения.',
          260,
          [goal],
          [
            row(heron, (n) => `q=${n.line([a, c])}^{2}+${n.line([a, d])}^{2}`),
            row(heron, () => `q=${literal(u)}+${literal(v)}=${literal(q)}`),
            row(heron, (n) => `16S^{2}+(q-${n.line([c, d])}^{2})^{2}=4\\cdot ${n.line([a, c])}^{2}\\cdot ${n.line([a, d])}^{2}`),
            row(heron, () => `16S^{2}+(${literal(q)}-${literal(w)})^{2}=4\\cdot ${literal(u)}\\cdot ${literal(v)}`),
            row(heron, () => `16S^{2}+${literal(radSquare(difference))}=${literal(product)}`),
            row(heron, () => `16S^{2}=${literal(sixteen)}`),
            row(heron, () => `S^{2}=${literal(b.claim(heron, 'triangle-area-sq').value)}`),
            row(fan, (n) => `S_{\\Sigma}=S_{${writtenCycle.map(n.tex).join('')}}`),
            row(goal, () => `S=${b.root(answer.value)}`),
          ],
        );
      }
    }
    return b.finish(3);
  } catch {
    return null;
  }
}
