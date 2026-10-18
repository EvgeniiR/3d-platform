/** Shared strip stages consume the checked contour, lengths, perpendiculars and partition. */
import { factKey } from '../claim/identity';
import type { SectionTeachingModel } from './teachingModel';
import { sameLine, type TraceTeaching } from './retainedTraceTeachingCore';
export function appendPrismStripTeaching(b: TraceTeaching): SectionTeachingModel | null {
  const { one, row, root, literal } = b;
  const goal = one('section.area-goal');
  const strip = one('section.area-trapezoid-strip'),
    partition = one('section.polygon-partition');
  const d = strip.binding;
  const equal = one('metric.equal-segment'),
    pyths = b.topological().filter((a) => a.binding.kind === 'metric.pythagoras');
  const three = b
    .topological()
    .find((app) => app.binding.kind === 'perpendicular.three' && sameLine([app.binding.point, app.binding.foot], d.transversal));
  const altitudes = b.topological().filter((a) => a.binding.kind === 'regular.side-altitude');
  const families = new Map<string, typeof altitudes>();
  for (const app of altitudes) {
    if (app.binding.kind !== 'regular.side-altitude') throw Error('Expected regular altitude');
    const key = factKey({ kind: 'convex-polygon', cycle: app.binding.cycle });
    families.set(key, [...(families.get(key) ?? []), app]);
  }
  for (const [index, apps] of [...families.values()].entries()) {
    const dependent = pyths.filter((a) => a.premises.some((r) => apps.some((app) => r.app === app.id)));
    const heightFocus = dependent.some((app) =>
      app.outputs.some((claim) => claim.kind === 'length-sq' && sameLine(claim.segment, d.transversal)),
    );
    b.stage(
      `prism-strip-metric-${index}`,
      dependent.length
        ? dependent.some((a) => a.outputs.some((c) => c.kind === 'length-sq' && sameLine(c.segment, equal.binding.first)))
          ? 'Короткая диагональ и диаметр основания'
          : 'Полная высота сечения'
        : 'Перпендикуляр в основании призмы',
      heightFocus && three
        ? 'Короткая диагональ верхнего основания перпендикулярна его стороне. Боковое ребро перпендикулярно основанию: по Пифагору находим полный наклонный отрезок. Его ортогональная проекция перпендикулярна нижнему основанию трапеции; теорема о трёх перпендикулярах доказывает, что этот отрезок является высотой.'
        : 'Короткая диагональ правильного шестиугольника равна двум высотам центрального равностороннего треугольника и перпендикулярна указанной стороне. Боковое ребро прямой призмы перпендикулярно основанию. В указанных прямоугольных треугольниках применяем теорему Пифагора.',
      340,
      [...apps, ...dependent, ...(heightFocus && three ? [three] : [])],
      [
        ...apps.flatMap((app) => {
          if (app.binding.kind !== 'regular.side-altitude') throw Error('Expected regular altitude');
          const v = app.binding,
            length = b.claim(app, 'length-sq');
          return [
            row(app, (n) => `${n.line([v.vertex, v.foot])}\\perp ${n.line(v.side)}`, [b.claim(app, 'orthogonal-directions')]),
            row(
              app,
              (n) =>
                `${n.line(length.segment)}^{2}=3\\cdot ${n.line(v.side)}^{2}=3\\cdot ${literal(b.inputLength(app, v.side))}=${literal(length.value)}`,
              [length],
            ),
          ];
        }),
        ...dependent.map((a) => b.pythagorasRow(a as Parameters<typeof b.pythagorasRow>[0])),
        ...(heightFocus && three
          ? [
              row(three, (n) => {
                if (three.binding.kind !== 'perpendicular.three') throw Error('Expected three perpendiculars');
                return `${n.line([three.binding.point, three.binding.foot])}\\perp ${n.line(three.binding.line)}`;
              }),
            ]
          : []),
      ],
    );
  }
  const transfer = one('parallel.midpoint-transfer');
  b.stage(
    'prism-strip-partition',
    'Разбиение сечения на две трапеции',
    'Отрезок между точками в одинаковой доле равных параллельных боковых рёбер равен и параллелен соединяющему их отрезку основания. Он делит выпуклый контур на две трапеции. Их внешние основания равны, а среднее основание общее. Площадь выражается через полный перпендикуляр между внешними основаниями.',
    340,
    [equal, partition, ...strip.premises.slice(1, 7).map((r) => b.archive.get(r.app)!)],
    [
      row(
        transfer,
        (n) =>
          `${n.line([transfer.binding.h, transfer.binding.m])}=${n.line([transfer.binding.a, transfer.binding.p])},\\quad ${n.line([transfer.binding.h, transfer.binding.m])}\\parallel ${n.line([transfer.binding.a, transfer.binding.p])}`,
      ),
      row(equal, (n) => `${n.line(equal.binding.second)}=${n.line(equal.binding.first)}=${root(b.claim(equal, 'length-sq').value)}`),
      row(partition, (n) => `\\Sigma=${d.parts.map((part) => part.map(n.tex).join('')).join('\\cup ')}`),
      row(partition, (n) => d.bases.map(n.line).join('\\parallel ')),
    ],
  );
  const inputs = b.inputs(strip),
    outer = inputs[7],
    middle = inputs[8],
    height = inputs[10];
  if (outer.kind !== 'length-sq' || middle.kind !== 'length-sq' || height.kind !== 'length-sq') return null;
  b.stage(
    'prism-strip-area',
    'Площадь двух трапеций',
    'Площадь каждой трапеции равна полусумме оснований, умноженной на её высоту. Общая сторона делит весь контур без наложений. Складываем площади, выносим общий множитель и заменяем сумму высот доказанным полным перпендикуляром.',
    340,
    [goal],
    [
      row(
        strip,
        (n) => `b=${n.line(d.bases[0])}=${n.line(d.bases[2])}=${root(outer.value)},\\quad c=${n.line(d.bases[1])}=${root(middle.value)}`,
      ),
      row(strip, (n) => `H=${n.line(d.transversal)}=${root(height.value)}`),
      row(strip, () => 'S_1=\\dfrac{b+c}{2}h_1,\\quad S_2=\\dfrac{b+c}{2}h_2'),
      row(strip, () => 'h_1+h_2=H,\\quad S=S_1+S_2'),
      row(strip, () => 'S=\\dfrac{b+c}{2}H'),
      row(
        strip,
        () =>
          `S=\\dfrac{(${root(outer.value)}+${root(middle.value)})\\cdot ${root(height.value)}}2=${root(b.claim(strip, 'polygon-area-sq').value)}`,
      ),
      row(goal, () => `S=${root(b.claim(goal, 'section-area-sq').value)}`),
    ],
  );
  return b.finish(8);
}
