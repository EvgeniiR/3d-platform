/** The rank profile and emitted blocks share these checked, label-aware fragments. */
import { tr } from '../../i18n/messages';
import { rootValue } from '../../math/format';
import type { Application, NamingContext, ProofSnapshot, RenderBlock, ReplayedProof } from '../claim/types';
import { consumedSlots, createMathTemplate, type MathFragment } from '../templates/math';
import { createSectionGeometry } from '../templates/sectionIncidence';
import { createPyramidPartsTemplate } from '../templates/pyramidParts';
import { planeReference } from '../claim/planes';
import { createVolumePartsTemplate } from '../templates/volumeParts';

function inlinePartSource(app: Application, apps: readonly Application[]): boolean {
  if (app.rule !== 'source.admit') return false;
  return apps.some((consumer) => {
    const binding = consumer.binding;
    if (
      (binding.kind !== 'volume.tetrahedron-cut' && binding.kind !== 'volume.pyramid-cut') ||
      !consumer.premises.some((ref) => ref.app === app.id)
    )
      return false;
    // The cut fragment repeats the normalized forward shares. A reversed authored share
    // remains a separate literal, so that normalization cannot relabel it as a given.
    return app.outputs.every((claim) => {
      if (claim.kind !== 'division') return false;
      const at = binding.cut.indexOf(claim.point);
      return (
        at >= 0 &&
        claim.a === (binding.kind === 'volume.pyramid-cut' ? binding.apex : binding.tetra[0]) &&
        claim.b === (binding.kind === 'volume.pyramid-cut' ? binding.base[at] : binding.tetra[at + 1])
      );
    });
  });
}
export function inlinePartPackaging(app: Application, apps: readonly Application[]): boolean {
  return (
    (app.rule === 'volume.selected-tetrahedron' || app.rule === 'volume.pyramid-whole') &&
    app.premises.some((ref) => apps.some((producer) => producer.id === ref.app))
  );
}
export function createPartFragments(snapshot: ProofSnapshot, proof: ReplayedProof) {
  const math = createMathTemplate(snapshot, proof),
    parts = createVolumePartsTemplate(snapshot, proof, math),
    pyramid = createPyramidPartsTemplate(snapshot, proof, math),
    consumed = consumedSlots(proof);
  return (block: RenderBlock, naming: NamingContext): readonly MathFragment[] =>
    block.applications.map((app) => {
      const context = { block, naming: block.grouped ? naming.forApplication(app.id) : naming };
      if (inlinePartPackaging(app, block.applications)) return createSectionGeometry(context).finish('');
      if (app.rule === 'source.admit') {
        const g = createSectionGeometry(context);
        for (const [at, claim] of app.outputs.entries()) {
          if (!consumed.get(app.id)?.has(at)) continue;
          if (claim.kind === 'length-sq') g.add(`${g.segment(claim.segment)}=${rootValue(claim.value).tex}`);
          else if (claim.kind === 'division') {
            if (inlinePartSource(app, block.applications)) {
              g.segment([claim.a, claim.point]);
              g.segment([claim.a, claim.b]);
            } else g.claim(claim);
          } else throw Error('Unsupported part source literal');
        }
        g.notes.push(tr('Указанные свойства заданы условием.'));
        return g.finish('');
      }
      const fragment = pyramid(app, context) ?? parts(app, context) ?? math.renderApplication(app, context);
      if (!fragment) throw Error(`Missing checked part fragment: ${app.rule}`);
      return fragment;
    });
}

/** Profile estimates retain authored labels and the native height spine's declared centre. */
export function partProfileNaming(snapshot: ProofSnapshot, proof: ReplayedProof): NamingContext {
  const names = Object.fromEntries(Object.entries(snapshot.points).map(([id, point]) => [id, point.name ?? point.preferredName ?? id]));
  const naming: NamingContext = {
    names,
    point(id) {
      if (!snapshot.points[id] || !proof.points[id]) throw Error('Missing checked part point');
      return { id, name: names[id], position: proof.points[id] };
    },
    plane(id) {
      return planeReference(snapshot.planes[id]).refs.map((id) => naming.point(id));
    },
    planeRef(id) {
      return planeReference(snapshot.planes[id]);
    },
    forApplication: () => naming,
  };
  return naming;
}

/** Native metric calculations are identified by their checked applications, independently of source family. */
export function nativePartMetricBlock(applications: readonly Application[]): boolean {
  return (
    applications.some((app) => !['volume.pyramid-whole', 'volume.selected-tetrahedron'].includes(app.rule)) &&
    applications.every(
      (app) =>
        ['volume.pyramid-whole', 'volume.selected-tetrahedron', 'volume.base-height', 'volume.trirectangular'].includes(app.rule) ||
        (!app.rule.startsWith('volume.') && !(app.rule === 'source.admit' && app.outputs.some((c) => c.kind === 'division'))),
    )
  );
}
