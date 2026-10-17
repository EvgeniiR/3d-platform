/** Equality of checked inputs and outputs permits sharing arithmetic, never a theorem application. */
import { tr } from '../../i18n/messages';
import { rootValue } from '../../math/format';
import { equalityChainTex } from '../helpers';
import { factKey } from '../claim/identity';
import { consumedSlots, createMathNames, type MathApplicationContext, type MathFragment } from './math';
import type { AngleMathFragment } from './angleTypes';
import { radEq, radSign } from '../../math/rad';
import type { Application, Claim, ProofSnapshot, ReplayedProof } from '../claim/types';

type Length = Extract<Claim, { kind: 'length-sq' }>;
export function equalIsoscelesCalculations(
  applications: readonly Application[],
  proof: ReplayedProof,
): readonly (readonly Application[])[] {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const groups: { apps: Application[]; arm: Length; base: Length; altitude: Length }[] = [];
  for (const app of applications) {
    if (archive.get(app.id) !== app) throw Error('Equal calculation application is outside its checked proof');
    if (app.binding.kind !== 'metric.isosceles-altitude') continue;
    const lengths = app.premises
      .map((ref) => archive.get(ref.app)?.outputs[ref.output])
      .filter((claim): claim is Length => claim?.kind === 'length-sq');
    const altitude = app.outputs.find((claim): claim is Length => claim.kind === 'length-sq');
    if (
      lengths.length !== 3 ||
      !altitude ||
      !lengths.every((claim) => radSign(claim.value) > 0) ||
      radSign(altitude.value) <= 0 ||
      !radEq(lengths[0].value, lengths[1].value)
    )
      continue;
    const group = groups.find(
      (group) =>
        radEq(group.arm.value, lengths[0].value) &&
        radEq(group.base.value, lengths[2].value) &&
        radEq(group.altitude.value, altitude.value),
    );
    if (group) group.apps.push(app);
    else groups.push({ apps: [app], arm: lengths[0], base: lengths[2], altitude });
  }
  return Object.freeze(groups.filter((group) => group.apps.length > 1).map((group) => Object.freeze(group.apps)));
}

/** Conservative physical rows, including a possibly wrapped chain of checked equal altitudes. */
export function equalIsoscelesProfile(applications: readonly Application[], proof: ReplayedProof): number | null {
  const group = equalIsoscelesCalculations(applications, proof).find((group) => group.length === applications.length);
  if (!group) return null;
  const needed = consumedSlots(proof);
  if (!group.some((app) => app.outputs.some((claim, index) => claim.kind === 'length-sq' && needed.get(app.id)?.has(index)))) return null;
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const divisions = new Set(
    group.flatMap((app) =>
      app.premises
        .map((ref) => archive.get(ref.app)!.outputs[ref.output])
        .filter((claim) => claim.kind === 'division')
        .map(factKey),
    ),
  );
  return 3 * group.length + divisions.size + 2;
}

/** Record each fragment while its ordered naming context is active; finish never reads names. */
export function createEqualIsoscelesCalculation(snapshot: ProofSnapshot, proof: ReplayedProof, applications: readonly Application[]) {
  if (proof.snapshot !== snapshot.id || equalIsoscelesProfile(applications, proof) === null)
    throw Error('No checked equal altitude calculation');
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const midpointFacts = Object.freeze([
    ...new Set(
      applications.flatMap((app) =>
        app.premises
          .map((ref) => archive.get(ref.app)!.outputs[ref.output])
          .filter((claim) => claim.kind === 'division')
          .map(factKey),
      ),
    ),
  ]);
  const records: {
    app: Application;
    arm: string;
    half: string;
    division: string;
    perpendicular: string;
    altitude: string;
    triangle: string;
    median: string;
    calculation: string[];
    fragment: MathFragment;
    uses: readonly string[];
  }[] = [];
  return {
    midpointFacts,
    record(app: Application, context: MathApplicationContext, fragment: MathFragment) {
      if (
        !applications.includes(app) ||
        records.some((record) => record.app === app) ||
        !context.block.applications.includes(app) ||
        app.binding.kind !== 'metric.isosceles-altitude'
      )
        throw Error('Invalid equal altitude fragment visit');
      const { vertex, a, b, midpoint } = app.binding,
        names = createMathNames(context.naming, context.onUse),
        { line, plain, plainLine } = names;
      const division = app.premises.map((ref) => archive.get(ref.app)!.outputs[ref.output]).find((claim) => claim.kind === 'division')!;
      records.push({
        app,
        arm: `${line([vertex, a])}=${line([vertex, b])}`,
        half: `${line([a, midpoint])}=${line([midpoint, b])}=\\dfrac{${line([a, b])}}2`,
        division: factKey(division),
        perpendicular: `${line([vertex, midpoint])}\\perp ${line([a, b])}`,
        altitude: line([vertex, midpoint]),
        triangle: [vertex, a, b].map(plain).join(''),
        median: plainLine(vertex, midpoint),
        calculation: fragment.lines.length >= 6 ? fragment.lines.slice(3, 5) : [],
        fragment,
        uses: names.uses(),
      });
    },
    finish(): AngleMathFragment {
      if (records.length !== applications.length) throw Error('Equal altitude calculation omits a fragment');
      const first = records.find((record) => record.calculation.length === 2);
      if (!first) throw Error('Equal altitude calculation omits its substitution');
      const value = first.app.outputs.find((claim): claim is Length => claim.kind === 'length-sq')!;
      const halves = [...new Map(records.map((record) => [record.division, record.half])).values()];
      return {
        title: tr('Высоты {{0}}', [records.map((record) => record.median).join(', ')]),
        lines: [
          ...records.map((record) => record.arm),
          ...halves,
          ...records.map((record) => record.perpendicular),
          ...first.calculation,
          equalityChainTex([...records.map((record) => record.altitude), rootValue(value.value).tex]),
        ],
        notes: [
          tr(
            'В треугольниках {{0}} равенство боковых сторон и середины оснований доказаны. Медианы {{1}} являются высотами. Доказанные длины боковых сторон и оснований одинаковы, поэтому вычисление по Пифагору общее.',
            [records.map((record) => record.triangle).join(', '), records.map((record) => record.median).join(', ')],
          ),
        ],
        segments: records.flatMap((record) => record.fragment.segments),
        planes: [...new Set(records.flatMap((record) => record.fragment.planes))],
        uses: [...new Set(records.flatMap((record) => [...record.fragment.uses, ...record.uses]))],
      };
    },
  };
}
