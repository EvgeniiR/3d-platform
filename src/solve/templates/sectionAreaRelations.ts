/** Checked area relations retain oriented shares and the actual base-height certificate. */
import { tr } from '../../i18n/messages';
import { exactValue, radToTex, rootValue, valueInContextTex } from '../../math/format';
import { RAD_ONE, radEq, radFromInt, radSqrt, radSub, radSign, type Rad } from '../../math/rad';
import type { Application, Claim, ProofSnapshot, ReplayedProof } from '../claim/types';
import { ratioSubstitutionTex } from '../helpers';
import type { AngleFragmentRenderer, MathRuntime } from './angleTypes';
import { createSectionGeometry } from './sectionIncidence';

export function sectionAreaRelationsProfile(app: Application, _consumed: ReadonlyMap<string, ReadonlySet<number>>): number | null {
  if (app.rule !== app.binding.kind) return null;
  if (app.binding.kind === 'section.area-homothety') return Math.ceil(app.binding.first.length / 2) + 6;
  if (app.binding.kind === 'section.area-trapezoid') return 11;
  return app.binding.kind === 'section.area-parallel-bases' ? 9 : null;
}
export function sectionAreaRelationsNoteProfile(app: Application): number | null {
  if (sectionAreaRelationsProfile(app, new Map()) === null) return null;
  return app.rule === 'section.area-homothety' ? 216 : 218;
}
export function createSectionAreaRelationsTemplate(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  math: MathRuntime,
): AngleFragmentRenderer {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  return (app, context) => {
    if (sectionAreaRelationsProfile(app, new Map()) === null) return null;
    if (app.snapshot !== snapshot.id || archive.get(app.id) !== app) throw Error('Area relation is outside its checked proof');
    const g = createSectionGeometry(context),
      inputs = math.premises(app),
      output = app.outputs[0];
    if (output.kind !== 'polygon-area-sq') throw Error('Missing checked polygon area');
    const lhs = `S_{${g.polygon(output.cycle)}}`;
    g.contour(output.cycle);
    let title: string;
    if (app.binding.kind === 'section.area-homothety') {
      const b = app.binding,
        source = inputs.find((claim): claim is Extract<Claim, { kind: 'polygon-area-sq' }> => claim.kind === 'polygon-area-sq');
      const divisions = b.first.map((point, i) =>
        inputs.find(
          (claim): claim is Extract<Claim, { kind: 'division' }> =>
            claim.kind === 'division' &&
            claim.point === point &&
            ((claim.a === b.apex && claim.b === b.second[i]) || (claim.a === b.second[i] && claim.b === b.apex)),
        ),
      );
      if (!source || divisions.some((claim) => !claim)) throw Error('Missing retained homothety evidence');
      const retained = divisions.filter((claim) => claim !== undefined),
        reversed = retained.find((claim) => claim.a !== b.apex);
      const first = retained[0],
        t = first.a === b.apex ? first.t : radSub(RAD_ONE, first.t);
      // The directed share t is sound notation, but the rigor ratchet forbids a bare `t=` (a parameter of the line); the ratio is printed first and t named after it.
      const plainShare = !reversed && t.terms.length <= 2;
      if (reversed) {
        g.value('u', reversed.t);
        g.add(`1-u=t=${radToTex(t)}`);
      } else if (!plainShare) g.value('t', t);
      const ratios = retained.map(
        (claim, at) =>
          `\\dfrac{\\overline{${g.segment([claim.a, claim.point])}}}{\\overline{${g.segment([claim.a, claim.b])}}}=${claim.a === b.apex ? 't' : 'u'}${plainShare && at === 0 ? `=${radToTex(t)}` : ''}`,
      );
      for (let i = 0; i < ratios.length; i += 2) g.add(ratios.slice(i, i + 2).join(',\\qquad '));
      g.contour(b.second);
      const reference = `S_{${g.polygon(source.cycle)}}`;
      g.add(`${lhs}^{2}=t^{4}\\cdot ${reference}^{2}`);
      g.add(`${lhs}^{2}=${valueInContextTex(t, 'power-base')}^{4}\\cdot ${valueInContextTex(source.value, 'factor')}`);
      g.value(`${lhs}^{2}`, output.value);
      g.add(`${lhs}=${rootValue(output.value).tex}`);
      title = tr('Площадь при гомотетии');
      g.notes.push(
        tr(
          'Соответствующие вершины двух выпуклых многоугольников лежат на лучевых прямых из одного центра с общей направленной долей t. Это гомотетия с коэффициентом t; площади относятся как t², в том числе при отрицательном t.',
        ),
      );
    } else if (app.binding.kind === 'section.area-parallel-bases') {
      const b = app.binding,
        [u, v, h] = inputs.slice(4);
      if (u.kind !== 'length-sq' || v.kind !== 'length-sq' || h.kind !== 'length-sq')
        throw Error('Missing retained base and height metrics');
      const first = g.segment(b.bases[0]),
        second = g.segment(b.bases[1]),
        height = g.segment([b.vertex, b.foot]);
      g.add(`\\overrightarrow{${first}}\\parallel\\overrightarrow{${second}}`);
      g.claim(inputs[2]);
      const heightOwner = archive.get(app.premises[3].app);
      // A retained foot construction already prints this perpendicular before the area reading.
      if (heightOwner?.rule !== 'construction.foot-line' && heightOwner?.rule !== 'projection.foot-line') g.add(`${height}\\perp ${first}`);
      [u, v, h].forEach((claim) => g.claim(claim));
      g.add(`${lhs}=\\dfrac{(${first}+${second})\\cdot ${height}}{2}`);
      g.add(`${lhs}=${parallelBasesAreaSubstitution(u.value, v.value, h.value)}`);
      const exact = radSqrt(output.value);
      if (exact) g.value(lhs, exact);
      else g.add(`${lhs}=${rootValue(output.value).tex}`);
      title = tr('Площадь по параллельным основаниям');
      g.notes.push(
        tr(
          'Противоположные стороны выпуклого четырёхугольника параллельны. Перпендикуляр к прямой основания задаёт высоту, даже если его основание лежит вне стороны. Площадь равна полусумме оснований, умноженной на высоту.',
        ),
      );
    } else if (app.binding.kind === 'section.area-trapezoid') {
      const b = app.binding,
        lengths = inputs.slice(2);
      if (lengths.length !== 4 || lengths.some((claim) => claim.kind !== 'length-sq')) throw Error('Missing retained trapezoid sides');
      const [first, second] = [g.segment(b.bases[0]), g.segment(b.bases[1])];
      const edge = b.cycle.map((point, at) => [point, b.cycle[(at + 1) % 4]] as const);
      const leg = (at: number) => g.segment(edge[(edge.findIndex((side) => g.segment(side) === first) + at) % 4]);
      g.add(`\\overrightarrow{${first}}\\parallel\\overrightarrow{${second}}`);
      lengths.forEach((claim) => g.claim(claim));
      g.add(`x=\\left|${first}-${second}\\right|`);
      g.add(`h^{2}=${leg(1)}^{2}-\\left(\\dfrac{x^{2}+${leg(1)}^{2}-${leg(3)}^{2}}{2x}\\right)^{2}`);
      g.add(`${lhs}=\\dfrac{(${first}+${second})\\cdot h}{2}`);
      g.value(`${lhs}^{2}`, output.value);
      g.add(`${lhs}=${rootValue(output.value).tex}`);
      title = tr('Площадь трапеции по четырём сторонам');
      g.notes.push(
        tr(
          'Сдвинем боковую сторону вдоль основания: получим треугольник со сторонами x, равной разности оснований, и двумя боковыми сторонами. Его высота к стороне x равна высоте трапеции. Площадь трапеции равна полусумме оснований, умноженной на высоту.',
        ),
      );
    } else return null;
    return g.finish(
      context.title || `${title}: ${output.cycle.length <= 6 ? output.cycle.map(g.names.plain).join('') : ''}`.replace(/: $/, ''),
    );
  };
}

/** Positive lengths admit the ordinary area product even when the certificate stores its square. */
export function parallelBasesAreaSubstitution(first: Rad, second: Rad, height: Rad): string {
  if ([first, second, height].some((value) => radSign(value) <= 0)) throw Error('Trapezoid area needs positive squared lengths');
  const a = rootValue(first),
    c = rootValue(second),
    altitude = rootValue(height);
  const equal = radEq(first, second);
  const sum = {
    exact: null,
    tex: equal ? `2\\cdot ${valueInContextTex(a, 'factor')}` : `${a.tex}+${c.tex}`,
    plain: `${a.plain}+${c.plain}`,
    approx: a.approx + c.approx,
    form: equal ? ('product' as const) : ('sum' as const),
    sum: !equal,
  };
  return ratioSubstitutionTex([sum, altitude], exactValue(radFromInt(2)));
}
