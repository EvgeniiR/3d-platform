/** School wording of the inverse area-projection theorem. */
import { tr } from '../../i18n/messages';
import { rootValue } from '../../math/format';
import type { AngleFragmentProfile, AngleTemplateFactory } from './angleTypes';
import { createMathNames } from './math';
import { ratioSubstitutionTex } from '../helpers';

export const areaProjectionAngleProfile: AngleFragmentProfile = (app) => (app.rule === 'angle.area-projection' ? 5 : null);
export const createAreaProjectionAngleTemplate: AngleTemplateFactory = (snapshot, proof, math) => {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  return (app, context) => {
    if (areaProjectionAngleProfile(app, new Map()) === null) return null;
    if (app.snapshot !== snapshot.id || archive.get(app.id) !== app)
      throw new Error('Projection area template needs its checked application');
    const names = createMathNames(context.naming, context.onUse),
      { tex, plain } = names;
    const b = app.binding;
    if (b.kind !== 'angle.area-projection') return null;
    const [area, projected] = math.premises(app),
      output = app.outputs[0];
    if (area.kind !== 'triangle-area-sq' || projected.kind !== 'triangle-area-sq' || output.kind !== 'angle')
      throw new Error('Projection area template needs both checked areas');
    const sourceName = b.triangle.map(tex).join(''),
      projectedName = b.projected.map(tex).join(''),
      cosine = rootValue(output.value.cosSquared),
      normals = b.triangle.flatMap((point, at) => (point === b.projected[at] ? [] : [names.plainLine(point, b.projected[at])]));
    return {
      title: context.title || tr('Угол через площадь ортогональной проекции'),
      lines: [
        b.triangle.map((point, at) => `${tex(point)}\\mapsto ${tex(b.projected[at])}`).join(',\\quad '),
        `S_{${projectedName}}=S_{${sourceName}}\\cos\\varphi`,
        `\\cos\\varphi=\\dfrac{S_{${projectedName}}}{S_{${sourceName}}}`,
        `\\cos\\varphi=${ratioSubstitutionTex([rootValue(projected.value)], rootValue(area.value))}=${cosine.tex}`,
      ],
      notes: [
        tr(
          normals.length
            ? 'Точки {{0}} лежат в ({{1}}), а прямые {{2}} перпендикулярны этой плоскости. Поэтому {{3}} — ортогональная проекция {{4}} с указанным соответствием вершин. Площадь проекции равна площади треугольника, умноженной на косинус угла между плоскостями.'
            : 'Все вершины лежат в плоскости проекции, поэтому треугольник совпадает со своей ортогональной проекцией.',
          [
            b.projected.map(plain).join(', '),
            names.plainPlane(b.second),
            normals.join(', '),
            b.projected.map(plain).join(''),
            b.triangle.map(plain).join(''),
          ],
        ),
      ],
      segments: [
        ...b.triangle.map((point, at) => [point, b.triangle[(at + 1) % 3]] as const),
        ...b.projected.map((point, at) => [point, b.projected[(at + 1) % 3]] as const),
      ],
      planes: [b.first, b.second],
      uses: [...b.triangle, ...b.projected],
    };
  };
};
