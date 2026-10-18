import { tracePrismAreaTeachingModel } from './tracePrismAreaTeaching';
import { appendPrismStripTeaching } from './prismStripTeaching';
import { prismAreaWitnesses } from './prismAreaWitnesses';
/** Projection and strip motifs describe the retained proof, independent of its plan identity. */
import { radAdd } from '../../math/rad';
import { factKey } from '../claim/identity';
import type { ProofSnapshot, ReplayedProof } from '../claim/types';
import { hexagonalPrismContour } from './hexagonalPrismTeaching';
import type { SectionTeachingModel } from './teachingModel';
import { sameLine } from './retainedTraceTeachingCore';

export function prismAreaTeachingModel(snapshot: ProofSnapshot, proof: ReplayedProof): SectionTeachingModel | null {
  if (!proof.applications.some((a) => ['section.area-projection', 'section.area-trapezoid-strip'].includes(a.rule))) return null;
  const traced = tracePrismAreaTeachingModel(snapshot, proof);
  if (traced) return traced;
  try {
    const contour = hexagonalPrismContour(snapshot, proof, [
      'area.equilateral',
      'area.regular-fan',
      'angle.right-ratio',
      'angle.linear-dihedral',
      'angle.planes',
      'section.area-projection',
      'section.polygon-partition',
      'section.area-trapezoid-strip',
    ]);
    const { b, A, B, D, E, A1, O } = contour;
    const { one, row, root, literal } = b;
    const goal = one('section.area-goal');
    const projection = proof.applications.find((a) => a.binding.kind === 'section.area-projection');
    if (projection?.binding.kind === 'section.area-projection') {
      const p = projection.binding;
      const sameCycle = (a: readonly string[], c: readonly string[]) =>
        factKey({ kind: 'convex-polygon', cycle: a }) === factKey({ kind: 'convex-polygon', cycle: c });
      if (p.first !== snapshot.section?.plane || !sameCycle(p.cycle, b.one('section.boundary').binding.cycle)) return null;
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
          row(
            fan,
            () => `S_{0}=6\\cdot ${root(b.claim(triangle, 'triangle-area-sq').value)}=${root(b.claim(fan, 'polygon-area-sq').value)}`,
          ),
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
      if (b.claim(ratio, 'angle').value.cosSign !== 1 || planes.binding.first !== p.first || planes.binding.second !== p.second)
        return null;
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
              `\\cos^{2}\\theta=${literal(horizontal)}:\\left(${literal(radAdd(horizontal, vertical))}\\right)=${literal(b.claim(ratio, 'angle').value.cosSquared)}`,
          ),
          row(planes, () => `\\cos\\varphi=|\\cos\\theta|=${root(cosine)}`),
        ],
      );
      b.stage(
        'prism-projection-area',
        'Площадь сечения через проекцию',
        'Площадь ортогональной проекции равна площади исходного многоугольника, умноженной на положительный косинус угла между плоскостями. Проекция является всем основанием. Делим его доказанную площадь на косинус.',
        340,
        [goal],
        [
          row(projection, (n) => `\\operatorname{pr}(${p.cycle.map(n.tex).join('')})=${p.projected.map(n.tex).join('')}`),
          row(projection, () => 'S_{0}=S\\cdot\\cos\\varphi'),
          row(
            projection,
            () =>
              `S=${root(b.claim(fan, 'polygon-area-sq').value)}:\\left(${root(cosine)}\\right)=${root(b.claim(projection, 'polygon-area-sq').value)}`,
          ),
          row(goal, () => `S=${root(b.claim(goal, 'section-area-sq').value)}`),
        ],
      );
      return prismAreaWitnesses(b.finish(8), contour);
    }
    const stripModel = appendPrismStripTeaching(b);
    return stripModel ? prismAreaWitnesses(stripModel, contour) : null;
  } catch {
    return null;
  }
}
