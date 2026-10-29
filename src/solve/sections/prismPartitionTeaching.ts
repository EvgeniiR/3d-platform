/** A checked trapezoid partition keeps each actual metric theorem beside its operands. */
import { radAbs, radAdd, radSign, radSquare, radMul, radSub, RAD_ONE } from '../../math/rad';
import { rootValue, valueInContextTex } from '../../math/format';
import { substitutedTerm, substitutionLines, quotientSubstitutionTex } from '../helpers';
import type { Application } from '../claim/types';
import { shortLengthTransfer } from '../templates/lengthTransfer';
import type { SectionTeachingModel, TeachingRow } from './teachingModel';
import type { TraceTeaching } from './retainedTraceTeachingCore';

export function appendPrismPartitionTeaching(b: TraceTeaching): SectionTeachingModel | null {
  const sum = b.one('section.area-partition');
  const areas = b.topological().filter((app) => app.binding.kind === 'section.area-parallel-bases');
  if (areas.length !== 2 || sum.binding.parts.length !== 2) throw Error('Compact partition requires two trapezoid areas');
  const { row, literal, root } = b;
  const partition = b.one('section.polygon-partition');
  const metrics = b.topological().filter((app) => /^(metric\.|section\.scale-length$|regular\.side-altitude$)/.test(app.rule));
  let group: Application[] = [],
    rows: TeachingRow[] = [],
    chunk = 0;
  const flush = () => {
    if (!rows.length) return;
    b.stage(
      `prism-partition-lengths-${chunk++}`,
      'Длины сторон и диагоналей сечения',
      'Длины получаем из свойств правильного основания, заданных долей, равенства отрезков и теоремы Пифагора. Для построенного перпендикуляра используем проекции сторон треугольника на его основание.',
      300,
      group,
      rows,
    );
    group = [];
    rows = [];
  };
  for (const app of metrics) {
    const d = app.binding;
    const next: TeachingRow[] = [];
    if (d.kind === 'regular.side-altitude') {
      const out = b.claim(app, 'length-sq');
      next.push(row(app, (n) => `${n.line([d.vertex, d.foot])}\\perp ${n.line(d.side)}`, [b.claim(app, 'orthogonal-directions')]));
      next.push(
        row(
          app,
          (n) => `${n.line(out.segment)}^2=3${n.line(d.side)}^2=3\\cdot ${literal(b.inputLength(app, d.side))}=${literal(out.value)}`,
          [out],
        ),
      );
    } else if (d.kind === 'metric.pythagoras') next.push(b.pythagorasRow(app as Parameters<typeof b.pythagorasRow>[0]));
    else if (d.kind === 'metric.equal-segment') {
      const out = b.claim(app, 'length-sq');
      next.push(row(app, (n) => `${n.line(d.second)}=${n.line(d.first)}=${root(out.value)}`));
    } else if (d.kind === 'metric.division-length') {
      const division = b.division(d.point, [d.a, d.b]);
      for (const out of b.consumed(app)) {
        if (out.kind !== 'length-sq') return null;
        const factor = radAbs(out.segment.includes(d.a) ? division.t : radSub(RAD_ONE, division.t));
        next.push(
          row(
            app,
            (n) =>
              `${n.line(out.segment)}=${literal(factor)}\\cdot ${n.line([d.a, d.b])}=${literal(factor)}\\cdot ${root(b.inputLength(app, [d.a, d.b]))}=${root(out.value)}`,
            [out],
          ),
        );
      }
    } else if (d.kind === 'section.scale-length') {
      const short = shortLengthTransfer(b.snapshot, app, b.inputs(app));
      if (!short) return null;
      next.push(...Array.from({ length: short.rows }, (_, index) => row(app, (names) => short.emit(names.line)[index])));
    } else if (d.kind === 'metric.foot-line-lengths') {
      flush();
      const intro = b.one('construction.foot-line', (entry) => entry.binding.foot === d.foot);
      const consumed = b.consumed(app);
      if (
        consumed.length !== 1 ||
        consumed[0].kind !== 'length-sq' ||
        !consumed[0].segment.every((point) => [d.point, d.foot].includes(point))
      )
        throw Error('Compact altitude needs exactly its height: ' + consumed.map((claim) => claim.kind).join(','));
      const out = consumed[0],
        pa = b.inputLength(app, [d.point, d.a]),
        pb = b.inputLength(app, [d.point, d.b]),
        ab = b.inputLength(app, [d.a, d.b]);
      const division = b.claim(app, 'division');
      const numerator = radSub(radAdd(pa, ab), pb),
        projection = radMul(radSquare(division.t), ab);
      const projectionLength = root(projection);
      next.push(b.intro(intro));
      const identity = (n: Parameters<TeachingRow['emit']>[0]) => `2\\,${n.line([d.a, d.b])}\\cdot \\overline{${n.line([d.a, d.foot])}}`;
      next.push(
        row(
          app,
          (n) =>
            substitutionLines(
              identity(n),
              [
                { tex: `${n.line([d.point, d.a])}^2` },
                { tex: `${n.line([d.a, d.b])}^2` },
                { tex: `${n.line([d.point, d.b])}^2`, negative: true },
              ],
              '',
            )[0],
        ),
      );
      next.push(
        row(app, (n) => {
          const lines = substitutionLines(
            identity(n),
            [substitutedTerm(pa), substitutedTerm(ab), { ...substitutedTerm(pb), negative: true }],
            literal(numerator),
          );
          if (lines.length !== 2) throw Error('Partition projection needs the two-row substitution');
          return lines[0].replace(/\\end\{aligned\}$/, `=${literal(numerator)}\\end{aligned}`);
        }),
      );
      next.push(
        row(
          app,
          (n) =>
            `\\overline{${n.line([d.a, d.foot])}}=${quotientSubstitutionTex([substitutedTerm(numerator)], ['2', valueInContextTex(rootValue(ab), 'factor')])}=${radSign(division.t) < 0 ? '-' : ''}${projectionLength}`,
        ),
      );
      next.push(row(app, (n) => `${n.line([d.point, d.foot])}^2=${n.line([d.point, d.a])}^2-${n.line([d.a, d.foot])}^2`));
      next.push(row(app, (n) => `${n.line([d.point, d.foot])}^2=${literal(pa)}-(${projectionLength})^2=${literal(out.value)}`));
      next.push(row(app, (n) => `${n.line([d.point, d.foot])}=${root(out.value)}`));
      b.stage(
        `prism-partition-altitude-${chunk++}`,
        'Основание и длина перпендикуляра',
        'Черта обозначает направленную проекцию на ориентированную прямую основания: её знак указывает сторону от начала. Находим проекцию по теореме косинусов, затем высоту — по теореме Пифагора.',
        300,
        [app],
        next,
      );
      continue;
    } else throw Error('Unsupported compact partition metric: ' + d.kind);
    if (rows.length + next.length > 9) flush();
    group.push(app);
    rows.push(...next);
  }
  flush();
  const goal = b.one('section.area-goal');
  const value = b.claim(sum, 'polygon-area-sq');
  const areaRows = areas.flatMap((area) => {
    if (area.binding.kind !== 'section.area-parallel-bases') throw Error('Expected trapezoid area');
    const a = area.binding,
      height = b.inputLength(area, [a.vertex, a.foot]),
      out = b.claim(area, 'polygon-area-sq');
    return [
      row(
        area,
        (n) =>
          `S_{${a.cycle.map(n.tex).join('')}}=\\dfrac{(${n.line(a.bases[0])}+${n.line(a.bases[1])})\\cdot ${n.line([a.vertex, a.foot])}}2`,
      ),
      row(
        area,
        (n) =>
          `S_{${a.cycle.map(n.tex).join('')}}=\\dfrac{(${root(b.inputLength(area, a.bases[0]))}+${root(b.inputLength(area, a.bases[1]))})\\cdot ${root(height)}}2=${root(out.value)}`,
      ),
    ];
  });
  b.stage(
    'prism-partition-sum',
    'Площадь сечения',
    'Площадь каждой трапеции равна полусумме оснований, умноженной на её высоту. Высоту находим через проекцию стороны на основание и теорему Пифагора.',
    240,
    [goal],
    [
      row(partition, (n) => `\\Sigma=${sum.binding.parts.map((part) => part.map(n.tex).join('')).join('\\cup ')}`),
      ...areaRows,
      row(
        sum,
        (n) =>
          `S=${areas.map((area) => `S_{${area.binding.kind === 'section.area-parallel-bases' ? area.binding.cycle.map(n.tex).join('') : ''}}`).join('+')}`,
      ),
      row(sum, () => `S=${areas.map((area) => root(b.claim(area, 'polygon-area-sq').value)).join('+')}=${root(value.value)}`),
      row(goal, () => `S=${root(b.claim(goal, 'section-area-sq').value)}`),
    ],
  );
  return b.finish(10);
}
