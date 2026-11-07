/** Bounded cosine substitutions from three independently checked positive side lengths. */
import { tr } from '../../i18n/messages';
import { radToTex, rootValue } from '../../math/format';
import { radAdd, radEq, radFromInt, radMul, radNeg, radSign, radSub } from '../../math/rad';
import type { Application, ReplayedProof } from '../claim/types';
import { conversionLines, equalityChainTex, quotientSubstitutionTex, substitutedTerm } from '../helpers';
import { factKey } from '../claim/identity';
import type { AngleFragmentRenderer } from './angleTypes';
import { createMathNames } from './math';

function operands(app: Application, proof: ReplayedProof) {
  if (app.binding.kind !== 'angle.cosine' || !proof.applications.includes(app)) return null;
  const b = app.binding,
    archive = new Map(proof.applications.map((member) => [member.id, member]));
  const sides = app.premises.map((ref) => archive.get(ref.app)!.outputs[ref.output]).filter((claim) => claim.kind === 'length-sq');
  const side = (a: string, c: string) => sides.find((claim) => claim.segment.includes(a) && claim.segment.includes(c));
  const first = side(b.at, b.a),
    second = side(b.at, b.b),
    opposite = side(b.a, b.b);
  const result = app.outputs.find((claim) => claim.kind === 'angle');
  if (
    !first ||
    !second ||
    !opposite ||
    !result ||
    [first, second, opposite].some((claim) => radSign(claim.value) <= 0 || claim.value.terms.length !== 1)
  )
    return null;
  return { b, first, second, opposite, result, equal: radEq(first.value, second.value) };
}
export function conciseCosineProfile(app: Application, proof: ReplayedProof): number | null {
  const data = operands(app, proof);
  return data ? (data.equal ? 4 : 8) : null;
}
/** A measured acute ray angle and the exact requested line angle consuming it form one terminal paragraph. */
export function cosineLineReading(proof: ReplayedProof, applications: readonly Application[]) {
  if (applications.length !== 2) return null;
  const reading = applications.find((app) => app.id === proof.root.app);
  if (reading?.binding.kind !== 'angle.lines') return null;
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const angles = reading.premises.filter((ref) => archive.get(ref.app)?.outputs[ref.output]?.kind === 'angle');
  if (angles.length !== 1) return null;
  const angle = angles[0];
  const producer = archive.get(angle.app);
  if (!producer || !applications.includes(producer)) return null;
  const data = operands(producer, proof),
    output = reading.outputs[proof.root.output];
  if (
    !data ||
    !angle ||
    producer.outputs[angle.output] !== data.result ||
    factKey(data.result) !== angle.fact ||
    radSign(radSub(radAdd(data.first.value, data.second.value), data.opposite.value)) <= 0 ||
    data.result.value.cosSign !== 1 ||
    output?.kind !== 'angle' ||
    output.target.kind !== 'lines' ||
    output.value.cosSign !== 1 ||
    !radEq(output.value.cosSquared, data.result.value.cosSquared)
  )
    return null;
  // The signed checked cosine, not its nonnegative square, justifies identifying the two acute angles.
  // The concise format has one label, two symbolic rows, two substitution rows and at most two quotient rows.
  const cosineRows = data.equal ? 4 : 7;
  const readingRows = conversionLines('arccos', rootValue(output.value.cosSquared)).length + 1;
  return { producer, reading, rows: cosineRows + readingRows };
}

/** The already computed ray cosine serves its conversions; the final equality identifies the requested acute angle. */
export function cosineLineReadingLines(lines: readonly string[]): readonly string[] {
  return lines
    .slice(1)
    .map((line, at, kept) =>
      at === kept.length - 1 ? line.replace(/^\\varphi=/, '\\varphi=\\theta=') : line.replaceAll('\\varphi', '\\theta'),
    );
}

export function createConciseCosineTemplate(proof: ReplayedProof): AngleFragmentRenderer {
  return (app, context) => {
    const data = operands(app, proof);
    if (!data) return null;
    const { b, first, second, opposite, result, equal } = data;
    const names = createMathNames(context.naming, context.onUse),
      { tex, line, plain } = names;
    const x = line([b.at, b.a]),
      y = line([b.at, b.b]),
      z = line([b.a, b.b]);
    const numerator = radSub(radAdd(first.value, second.value), opposite.value);
    const negative = radSign(numerator) < 0;
    const quotient = (factors: readonly string[]) =>
      `${negative ? '-' : ''}${quotientSubstitutionTex([substitutedTerm(negative ? radNeg(numerator) : numerator)], factors)}`;
    const magnitude = rootValue(result.value.cosSquared),
      cosine = result.value.cosSign < 0 ? `-${magnitude.tex}` : magnitude.tex;
    const lines = equal
      ? [
          `\\cos\\theta=\\dfrac{2${x}^{2}-${z}^{2}}{2${x}^{2}}`,
          `\\cos\\theta=${quotientSubstitutionTex(
            [substitutedTerm(first.value, radFromInt(2)), substitutedTerm(opposite.value, radFromInt(-1))],
            ['2', radToTex(first.value)],
          )}`,
          `\\cos\\theta=${quotient([radToTex(radMul(radFromInt(2), first.value))])}=${cosine}`,
        ]
      : [
          `\\begin{aligned}2${x}\\cdot ${y}\\cos\\theta&=${x}^{2}+${y}^{2}\\\\&\\quad-${z}^{2}\\end{aligned}`,
          `\\begin{aligned}2${x}\\cdot ${y}\\cos\\theta&=${radToTex(first.value)}+${radToTex(second.value)}\\\\&\\quad-${radToTex(opposite.value)}=${radToTex(numerator)}\\end{aligned}`,
          equalityChainTex(['\\cos\\theta', quotient(['2', rootValue(first.value).tex, rootValue(second.value).tex]), cosine]),
        ];
    return {
      title: tr('Косинус угла {{0}}', [plain(b.a) + plain(b.at) + plain(b.b)]),
      lines: [`\\theta=\\angle ${tex(b.a)}${tex(b.at)}${tex(b.b)}`, ...lines],
      notes: [tr('Стороны треугольника известны; находим косинус по теореме косинусов, сохраняя его знак.')],
      segments: [
        [b.at, b.a],
        [b.at, b.b],
        [b.a, b.b],
      ],
      planes: [],
      uses: names.uses(),
      angles: [{ at: b.at, first: b.a, second: b.b }],
    };
  };
}
