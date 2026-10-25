/** The projection tail consumes either a midpoint contour or a face-trace contour. */
import { radAdd } from '../../math/rad';
import { factKey } from '../claim/identity';
import { sameLine, type TraceTeaching } from './retainedTraceTeachingCore';
import type { SectionTeachingModel } from './teachingModel';
import { colonDivisorTex } from '../helpers';
export function appendPrismProjectionTeaching(
  b: TraceTeaching,
  roles: Readonly<Record<'A' | 'B' | 'D' | 'E' | 'A1' | 'O', string>>,
  introduceCentre = false,
): SectionTeachingModel | null {
  const { A, B, D, E, A1, O } = roles;
  const { one, row, root, literal } = b;
  const goal = one('section.area-goal');
  const projection = one('section.area-projection');
  const p = projection.binding;
  const sameCycle = (a: readonly string[], c: readonly string[]) =>
    factKey({ kind: 'convex-polygon', cycle: a }) === factKey({ kind: 'convex-polygon', cycle: c });
  if (p.first !== b.one('section.boundary').binding.plane || !sameCycle(p.cycle, b.one('section.boundary').binding.cycle)) return null;
  const radii = b.topological().filter((a) => a.binding.kind === 'regular.radius');
  const triangle = one('area.equilateral'),
    fan = one('area.regular-fan');
  if (
    !sameCycle(p.projected, fan.binding.cycle) ||
    fan.binding.centre !== O ||
    triangle.binding.triangle.some((id) => ![O, A, B].includes(id))
  )
    return null;
  b.stage(
    'prism-projection-base',
    'Площадь основания призмы',
    'Радиус правильного шестиугольника равен стороне. Центральный треугольник равносторонний; шесть таких равных треугольников составляют основание. Находим площадь одного и умножаем на шесть.',
    340,
    [fan],
    [
      ...(introduceCentre ? [b.intro(one('construction.midpoint', (app) => app.binding.point === O))] : []),
      ...radii.map((app) =>
        row(app, (n) => {
          const c = b.claim(app, 'length-sq'),
            side = b.input(app, 'length-sq');
          return `${n.line(c.segment)}=${n.line(side.segment)}=${root(c.value)}`;
        }),
      ),
      row(
        triangle,
        (n) =>
          `S_{${triangle.binding.triangle.map(n.tex).join('')}}=\\dfrac{\\sqrt3}{4}\\cdot ${n.line([A, B])}^{2}=\\dfrac{\\sqrt3}{4}\\cdot ${literal(b.inputLength(triangle, [A, B]))}=${root(b.claim(triangle, 'triangle-area-sq').value)}`,
      ),
      row(fan, () => `S_{0}=6\\cdot ${root(b.claim(triangle, 'triangle-area-sq').value)}=${root(b.claim(fan, 'polygon-area-sq').value)}`),
    ],
  );
  const feet = b.topological().filter((a) => a.binding.kind === 'projection.foot-plane');
  b.stage(
    'prism-projection-feet',
    'Проекция контура на основание',
    'Боковые рёбра прямой призмы перпендикулярны основанию. Поэтому вершины на них проектируются в соответствующие вершины основания, а вершины в основании остаются на месте. Проекция полного контура совпадает с основанием призмы.',
    340,
    feet,
    feet.map((app) =>
      row(app, (n) => {
        if (app.binding.kind !== 'projection.foot-plane') throw Error('Expected projection foot');
        return `${n.tex(app.binding.point)}\\longmapsto ${n.tex(app.binding.foot)},\\quad ${n.line([app.binding.point, app.binding.foot])}\\perp (${n.plane(app.binding.plane)})`;
      }),
    ),
  );
  const altitude = one('regular.side-altitude'),
    three = one('perpendicular.three');
  if (
    altitude.binding.vertex !== A ||
    altitude.binding.foot !== E ||
    !sameLine(altitude.binding.side, [D, E]) ||
    three.binding.point !== A1 ||
    three.binding.projection !== A ||
    three.binding.foot !== E
  )
    return null;
  b.stage(
    'prism-projection-perpendiculars',
    'Перпендикуляры к общему ребру',
    'В основании правильного шестиугольника короткая диагональ перпендикулярна противоположной стороне и равна двум высотам центрального равностороннего треугольника. Боковое ребро перпендикулярно основанию; по теореме о трёх перпендикулярах получаем второй перпендикуляр к общему ребру.',
    340,
    [altitude, three],
    [
      row(altitude, (n) => `${n.line([A, E])}\\perp ${n.line([D, E])}`, [b.claim(altitude, 'orthogonal-directions')]),
      row(
        altitude,
        (n) =>
          `${n.line([A, E])}^{2}=3\\cdot ${n.line(altitude.binding.side)}^{2}=3\\cdot ${literal(b.inputLength(altitude, altitude.binding.side))}=${literal(b.length(altitude, [A, E]))}`,
        [b.claim(altitude, 'length-sq')],
      ),
      row(three, (n) => `${n.line([A1, A])}\\perp (${n.plane(three.binding.plane)}),\\quad ${n.line([A1, E])}\\perp ${n.line([D, E])}`),
    ],
  );
  const ratio = one('angle.right-ratio'),
    linear = one('angle.linear-dihedral'),
    planes = one('angle.planes');
  if (
    ratio.binding.at !== E ||
    ratio.binding.a !== A1 ||
    ratio.binding.b !== A ||
    ratio.binding.right !== A ||
    linear.binding.firstFoot !== E ||
    linear.binding.secondFoot !== E ||
    !sameLine(linear.binding.edge, [D, E])
  )
    return null;
  if (b.claim(ratio, 'angle').value.cosSign !== 1 || planes.binding.first !== p.first || planes.binding.second !== p.second) return null;
  const cosine = b.claim(planes, 'angle').value.cosSquared;
  const horizontal = b.inputLength(ratio, [E, A]),
    vertical = b.inputLength(ratio, [A, A1]);
  b.stage(
    'prism-projection-angle',
    'Угол между сечением и основанием',
    'Два перпендикуляра к общему ребру задают линейный угол двугранного угла. Он острый и совпадает с углом между плоскостями. В прямоугольном треугольнике квадрат косинуса равен квадрату прилежащего катета, делённому на сумму квадратов катетов.',
    340,
    [planes],
    [
      row(linear, (n) => `\\theta=\\angle ${n.tex(A1)}${n.tex(E)}${n.tex(A)}`),
      row(ratio, (n) => `\\cos^{2}\\theta=\\dfrac{${n.line([E, A])}^{2}}{${n.line([E, A])}^{2}+${n.line([A, A1])}^{2}}`),
      row(
        ratio,
        () =>
          `\\cos^{2}\\theta=${literal(horizontal)} : ${colonDivisorTex(literal(radAdd(horizontal, vertical)))}=${literal(b.claim(ratio, 'angle').value.cosSquared)}`,
      ),
      row(planes, () => `\\cos\\varphi=|\\cos\\theta|=${root(cosine)}`),
    ],
  );
  b.stage(
    'prism-projection-area',
    'Площадь сечения через проекцию',
    'Площадь ортогональной проекции равна площади исходного многоугольника, умноженной на положительный косинус угла между плоскостями. Проекция является всем основанием. Делим его площадь на косинус.',
    340,
    [goal],
    [
      row(projection, (n) => `\\operatorname{pr}(${p.cycle.map(n.tex).join('')})=${p.projected.map(n.tex).join('')}`),
      row(projection, () => 'S_{0}=S\\cdot\\cos\\varphi'),
      row(
        projection,
        () =>
          `S=${root(b.claim(fan, 'polygon-area-sq').value)} : ${colonDivisorTex(root(cosine))}=${root(b.claim(projection, 'polygon-area-sq').value)}`,
      ),
      row(goal, () => `S=${root(b.claim(goal, 'section-area-sq').value)}`),
    ],
  );

  return b.finish(10);
}
