/** Congruent right triangles share one measured hypotenuse before an equilateral area. */
import { tr } from '../../i18n/messages';
import { rootValue, radToTex } from '../../math/format';
import { radEq } from '../../math/rad';
import { factKey } from '../claim/identity';
import { claimPoints } from '../claim/truth';
import type { Application, ProofSnapshot, RenderBlock, ReplayedProof } from '../claim/types';
import { createMathNames, type MathApplicationContext } from '../templates/math';
import type { AngleMathFragment } from '../templates/angleTypes';

export function congruentTriangleStages(proof: ReplayedProof): readonly (readonly Application[])[] | null {
  const root = proof.applications.find((app) => app.id === proof.root.app);
  if (root?.binding.kind !== 'area.equilateral' || proof.applications.some((a) => a.introduces.length)) return null;
  const allowed = new Set([
    'definition.box',
    'source.admit',
    'metric.pythagoras',
    'metric.congruent-right-triangles',
    'metric.equal-segment',
    'area.equilateral',
  ]);
  if (
    proof.applications.some((a) => !allowed.has(a.rule)) ||
    proof.applications.filter((a) => a.rule === 'metric.pythagoras').length !== 1 ||
    proof.applications.filter((a) => a.rule === 'metric.congruent-right-triangles').length !== 2
  )
    return null;
  return [proof.applications.filter((a) => a.id !== root.id), [root]];
}
export function renderCongruentTriangleStage(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  block: RenderBlock,
  context: MathApplicationContext,
): AngleMathFragment | null {
  const stages = congruentTriangleStages(proof),
    stage = stages?.findIndex((s) => s.length === block.applications.length && s.every((a) => block.applications.includes(a)));
  if (stage === undefined || stage < 0) return null;
  const archive = new Map(proof.applications.map((a) => [a.id, a])),
    uses = new Set<string>(),
    lines: string[] = [],
    segments: [string, string][] = [],
    triangles: string[][] = [];
  for (const app of block.applications) {
    const naming = block.grouped ? context.naming.forApplication(app.id) : context.naming,
      n = createMathNames(naming, (id) => uses.add(id));
    const inputs = app.premises.map((ref) => {
      const c = archive.get(ref.app)?.outputs[ref.output];
      if (!c || factKey(c) !== ref.fact) throw Error('Triangle teaching has foreign evidence');
      return c;
    });
    const d = app.binding;
    if (d.kind === 'metric.pythagoras') {
      const first = inputs.find((c) => c.kind === 'length-sq' && c.segment.includes(d.at) && c.segment.includes(d.a)),
        second = inputs.find((c) => c.kind === 'length-sq' && c.segment.includes(d.at) && c.segment.includes(d.b)),
        out = app.outputs.find((c) => c.kind === 'length-sq');
      if (first?.kind !== 'length-sq' || second?.kind !== 'length-sq' || out?.kind !== 'length-sq') throw Error('Missing triangle lengths');
      lines.push(
        `${n.line([d.a, d.b])}^2=${n.line([d.at, d.a])}^2+${n.line([d.at, d.b])}^2`,
        `${n.line([d.a, d.b])}^2=${radToTex(first.value)}+${radToTex(second.value)}=${radToTex(out.value)}`,
        `${n.line([d.a, d.b])}=${rootValue(out.value).tex}`,
      );
      triangles.push([d.at, d.a, d.b]);
    } else if (d.kind === 'metric.congruent-right-triangles') {
      lines.push(`\\triangle ${d.first.map(n.tex).join('')}\\cong\\triangle ${d.second.map(n.tex).join('')}`);
      triangles.push([...d.first], [...d.second]);
    } else if (d.kind === 'metric.equal-segment') {
      const out = app.outputs.find((c) => c.kind === 'length-sq');
      if (out?.kind !== 'length-sq') throw Error('Missing equal hypotenuse');
      lines.push(`${n.line(d.second)}=${n.line(d.first)}=${rootValue(out.value).tex}`);
    } else if (d.kind === 'area.equilateral') {
      const sides = inputs.filter((c) => c.kind === 'length-sq'),
        out = app.outputs.find((c) => c.kind === 'triangle-area-sq');
      if (sides.length !== 3 || !sides.every((c) => radEq(c.value, sides[0].value)) || out?.kind !== 'triangle-area-sq')
        throw Error('Missing equal sides');
      lines.push(
        `${d.triangle.map((p, i) => n.line([p, d.triangle[(i + 1) % 3]])).join('=')}=${rootValue(sides[0].value).tex}`,
        `S=\\dfrac{\\sqrt3}{4}\\cdot ${n.line(sides[0].segment)}^2`,
        `S=\\dfrac{\\sqrt3}{4}\\cdot ${radToTex(sides[0].value)}=${rootValue(out.value).tex}`,
      );
      triangles.push([...d.triangle]);
    }
    // Silent source and figure fragments still visit and retain their named proof objects.
    app.outputs
      .filter((_c, i) => proof.applications.some((child) => child.premises.some((ref) => ref.app === app.id && ref.output === i)))
      .forEach((c) => claimPoints(snapshot, c).forEach(n.plain));
  }
  for (const t of triangles) for (let i = 0; i < 3; i++) segments.push([t[i], t[(i + 1) % 3]]);
  return {
    title: tr(stage === 0 ? 'Длины сторон треугольника' : 'Площадь равностороннего треугольника'),
    lines,
    notes: [
      tr(
        stage === 0
          ? 'В прямоугольных треугольниках граней соответствующие катеты равны по условию. Поэтому треугольники равны по двум сторонам и прямому углу. Одну гипотенузу находим по теореме Пифагора; равенство гипотенуз даёт остальные стороны.'
          : 'Три доказанные стороны равны. Треугольник равносторонний, и его площадь равна √3/4 квадрата стороны.',
      ),
    ],
    segments,
    planes: [],
    uses: [...uses],
  };
}
