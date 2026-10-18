/** One common-base theorem paragraph retains every explicit edge share and volume substitution. */
import { tr } from '../../i18n/messages';
import { radToTex } from '../../math/format';
import { RAD_ONE, radAbs, radSub } from '../../math/rad';
import type { Claim, RenderBlock, ReplayedProof } from '../claim/types';
import { createMathNames, type createMathTemplate, type MathApplicationContext, type MathFragment } from '../templates/math';
import { affineVolumeComparisonStage } from './affineVolumeTeaching';

export function renderAffineVolumeStage(
  proof: ReplayedProof,
  block: RenderBlock,
  context: MathApplicationContext,
  math: ReturnType<typeof createMathTemplate>,
): MathFragment | null {
  const comparisons = affineVolumeComparisonStage(block.applications, proof);
  if (!comparisons) return null;
  const archive = new Map(proof.applications.map((app) => [app.id, app])),
    names = createMathNames(context.naming, context.onUse),
    fragments = block.applications.map((app) =>
      math.renderApplication(app, {
        ...context,
        naming: block.grouped ? context.naming.forApplication(app.id) : context.naming,
      }),
    );
  if (fragments.some((fragment) => !fragment)) throw Error('Volume comparison stage lacks a retained mathematical fragment');
  const shares: string[] = [],
    formulas: string[] = [];
  for (const app of comparisons) {
    const b = app.binding;
    if (b.kind !== 'volume.affine-scale') throw Error('Volume comparison stage needs an affine-volume application');
    const division = app.premises
      .map((ref) => archive.get(ref.app)!.outputs[ref.output])
      .find((claim): claim is Extract<Claim, { kind: 'division' }> => claim.kind === 'division');
    if (!division) throw Error('Volume comparison omits its source division');
    const t = division.a === b.a ? division.t : radSub(RAD_ONE, division.t);
    shares.push(`\\dfrac{${names.line([b.a, b.point])}}{${names.line([b.a, b.b])}}=${radToTex(radAbs(t))}`);
    formulas.push(...fragments[block.applications.indexOf(app)]!.lines);
  }
  return {
    title: tr('Последовательное сравнение объёмов'),
    lines: [...shares, ...formulas],
    notes: [
      tr(
        'Доли каждого ребра заданы. На каждом шаге два тетраэдра имеют общее основание; их высоты, а значит и объёмы, относятся как отрезки от точки плоскости основания до вершин на одной прямой. Последовательно заменяем вершины точками деления.',
      ),
    ],
    segments: fragments.flatMap((fragment) => fragment!.segments),
    planes: [...new Set(fragments.flatMap((fragment) => fragment!.planes))],
    uses: [...new Set([...names.uses(), ...fragments.flatMap((fragment) => fragment!.uses)])],
  };
}
