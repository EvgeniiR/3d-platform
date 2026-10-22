/** Native volume fragments consume the checked area and height premises of their application. */
import { tr } from '../../i18n/messages';
import { exactValue, rootValue } from '../../math/format';
import { radFromInt } from '../../math/rad';
import type { Application, Claim, LineRef, ProofSnapshot, ReplayedProof } from '../claim/types';
import { abbreviatedLabel, abbreviatedName, productSubstitutionTex, ratioSubstitutionTex } from '../helpers';
import { createMathNames, type createMathTemplate, type MathApplicationContext, type MathFragment } from './math';

export function solidFormulaProfile(app: Application, _consumed: ReadonlyMap<string, ReadonlySet<number>>): number | null {
  return app.binding.kind === 'solid.prism-volume' || app.binding.kind === 'solid.pyramid-volume' ? 5 : null;
}
export function createSolidTemplate(snapshot: ProofSnapshot, proof: ReplayedProof, math: ReturnType<typeof createMathTemplate>) {
  if (proof.snapshot !== snapshot.id) throw new Error('Solid fragment needs its checked snapshot');
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  return (app: Application, context: MathApplicationContext): MathFragment | null => {
    const binding = app.binding;
    if (binding.kind !== 'solid.prism-volume' && binding.kind !== 'solid.pyramid-volume') return null;
    if (app.snapshot !== snapshot.id || archive.get(app.id) !== app)
      throw new Error('Solid fragment application is outside its checked proof');
    const premises = math.premises(app);
    const area = premises[0],
      height = premises.at(-1);
    const output = app.outputs.find(
      (claim): claim is Extract<Claim, { kind: 'solid-volume-sq' | 'polyhedron-volume-sq' }> =>
        claim.kind === 'solid-volume-sq' || claim.kind === 'polyhedron-volume-sq',
    );
    if (area?.kind !== 'polygon-area-sq' || height?.kind !== 'length-sq' || !output)
      throw new Error('Solid fragment needs its checked area, height and volume');
    const names = createMathNames(context.naming, context.onUse),
      { plain, tex, line, plane } = names;
    const base = abbreviatedName(binding.base.map(tex));
    const figure = snapshot.figure;
    const displayVertices =
      binding.kind === 'solid.prism-volume' && binding.top
        ? [...binding.base, ...binding.top]
        : binding.kind === 'solid.pyramid-volume'
          ? [binding.apex, ...binding.base]
          : figure?.kind === 'general-prism'
            ? [...figure.base.cycle, ...figure.top]
            : figure?.kind === 'box' || figure?.kind === 'regular-prism'
              ? [...figure.bottom, ...figure.top]
              : [binding.apex, ...binding.base];
    const solid = abbreviatedLabel(displayVertices.map(plain));
    const heightName = line([binding.apex, binding.foot]);
    const pyramid = binding.kind === 'solid.pyramid-volume';
    const factors = [rootValue(area.value), rootValue(height.value)];
    const lines = [
      `${heightName}\\perp (${plane(binding.basePlane)})`,
      `${tex(binding.foot)}\\in (${plane(binding.basePlane)})`,
      pyramid ? `V=\\dfrac13 S_{${base}}\\cdot ${heightName}` : `V=S_{${base}}\\cdot ${heightName}`,
      `V=${pyramid ? ratioSubstitutionTex(factors, exactValue(radFromInt(3))) : productSubstitutionTex(factors)}`,
      `V=${rootValue(output.value).tex}`,
    ];
    const segments: LineRef[] = binding.base.map((point, at) => [point, binding.base[(at + 1) % binding.base.length]]);
    segments.push([binding.apex, binding.foot]);
    binding.vertices.forEach(plain);
    return {
      title: context.title ?? (pyramid ? tr('Объём пирамиды {{0}}', [solid]) : tr('Объём призмы {{0}}', [solid])),
      lines,
      notes: [
        pyramid
          ? tr('Площадь основания и длина перпендикулярной ему высоты доказаны. Объём всей пирамиды равен трети их произведения.')
          : tr('Площадь основания и длина перпендикулярной ему высоты доказаны. Объём всей призмы равен их произведению.'),
      ],
      segments,
      planes: [binding.basePlane],
      uses: names.uses(),
    };
  };
}
