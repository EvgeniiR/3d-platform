import { tr } from '../../i18n/messages';
import { valueInContextTex } from '../../math/format';
import { RAD_ONE, radEq } from '../../math/rad';
import type { Application, LineRef, ProofSnapshot, ReplayedProof } from '../claim/types';
import { directedScaleValue } from '../rules/sectionRatios';
import { createMathNames } from './math';
import { directedEqualityTex } from './parallelRelation';
import type { AngleFragmentRenderer, MathRuntime } from './angleTypes';

const identical = (a: LineRef, b: LineRef) => a[0] === b[0] && a[1] === b[1];
export function dihedralRealizationProfile(app: Application, _consumed: ReadonlyMap<string, ReadonlySet<number>>): number | null {
  const b = app.binding;
  return b.kind === 'angle.dihedral-realization'
    ? 2 + Number(!identical([b.at, b.firstRay], [b.firstFoot, b.first])) + Number(!identical([b.at, b.secondRay], [b.secondFoot, b.second]))
    : null;
}

/** The displayed rays are the actual positive representatives, without folding their angle. */
export function createDihedralRealizationTemplate(snapshot: ProofSnapshot, proof: ReplayedProof, math: MathRuntime): AngleFragmentRenderer {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  return (app, context) => {
    const b = app.binding;
    if (b.kind !== 'angle.dihedral-realization') return null;
    if (app.snapshot !== snapshot.id || archive.get(app.id) !== app) throw Error('Dihedral realization is outside its checked proof');
    const names = createMathNames(context.naming, context.onUse),
      { line, tex } = names;
    const premises = math.premises(app);
    const lines = [`${line([b.firstFoot, b.first])}\\perp ${line(b.edge)},\\quad ${line([b.secondFoot, b.second])}\\perp ${line(b.edge)}`];
    for (const [first, second] of [
      [
        [b.at, b.firstRay],
        [b.firstFoot, b.first],
      ],
      [
        [b.at, b.secondRay],
        [b.secondFoot, b.second],
      ],
    ] as const) {
      if (identical(first, second)) continue;
      const scale = premises
        .flatMap((c) => (c.kind === 'directed-scale' || c.kind === 'equal-directed-segments' ? [directedScaleValue(c, first, second)] : []))
        .find((value) => value !== null);
      if (!scale) throw Error('Missing checked positive transport');
      const row = directedEqualityTex(first, second, names, radEq(scale, RAD_ONE) ? null : valueInContextTex(scale, 'factor'));
      if (row) lines.push(row);
    }
    lines.push(`\\theta=\\angle ${tex(b.firstRay)}${tex(b.at)}${tex(b.secondRay)}`);
    return {
      title: tr('Линейный угол двугранного угла'),
      lines,
      notes: [
        tr('Положительные коэффициенты сохраняют заданные полуплоскости. Поэтому угол построенных лучей равен искомому двугранному углу.'),
      ],
      segments: [b.edge, [b.firstFoot, b.first], [b.secondFoot, b.second], [b.at, b.firstRay], [b.at, b.secondRay]],
      planes: [],
      uses: names.uses(),
      angles: [{ at: b.at, first: b.firstRay, second: b.secondRay }],
    };
  };
}
