/** Complete base-height and successive common-base volume comparisons, in dependency order. */
import { RAD_ONE, radAsRat, radSign, radSub } from '../../math/rad';
import type { Application, ReplayedProof } from '../claim/types';
import { CONSTRUCTOR_DECLARATION_RULES } from '../definitions/declarations';

/** Every scaling retains its own division and incidence premises; no equality of the edge shares is assumed. */
export function affineVolumeStages(proof: ReplayedProof): readonly (readonly Application[])[] | null {
  const archive = new Map(proof.applications.map((app) => [app.id, app])),
    chain: Application[] = [];
  let at = archive.get(proof.root.app);
  while (at?.binding.kind === 'volume.affine-scale') {
    chain.unshift(at);
    if (chain.length > 3) return null;
    const parents = at.premises.filter((ref) => archive.get(ref.app)?.outputs[ref.output]?.kind === 'tetra-volume-sq');
    if (parents.length !== 1) return null;
    at = archive.get(parents[0].app);
  }
  if (chain.length < 2 || chain.length > 3 || at?.binding.kind !== 'volume.base-height') return null;
  const anchor = chain[0].binding.kind === 'volume.affine-scale' ? chain[0].binding.a : undefined;
  for (const app of chain) {
    const b = app.binding;
    if (b.kind !== 'volume.affine-scale' || b.a !== anchor || !b.fixed.includes(b.a)) return null;
    const inputs = app.premises.map((ref) => archive.get(ref.app)!.outputs[ref.output]),
      original = inputs.find((claim) => claim.kind === 'tetra-volume-sq'),
      division = inputs.find((claim) => claim.kind === 'division');
    if (!original || !division || !original.tetra.includes(b.b) || original.tetra.includes(b.point)) return null;
    const share = division.a === b.a ? division.t : radSub(RAD_ONE, division.t);
    if (!radAsRat(share) || radSign(share) <= 0 || radSign(radSub(RAD_ONE, share)) <= 0) return null;
  }
  const host = at,
    inputs = host.premises.map((ref) => ({ app: archive.get(ref.app)!, claim: archive.get(ref.app)!.outputs[ref.output] })),
    area = inputs.find(({ claim }) => claim.kind === 'triangle-area-sq'),
    support = inputs.filter(({ claim }) => claim.kind === 'length-sq' || claim.kind === 'line-perp-plane');
  if (!area || support.length !== 2) return null;
  const assigned = new Set<string>();
  const stage = (roots: readonly Application[]): readonly Application[] => {
    const selected = new Set<string>();
    const visit = (app: Application) => {
      if (assigned.has(app.id) || selected.has(app.id)) return;
      app.premises.forEach((ref) => visit(archive.get(ref.app)!));
      selected.add(app.id);
    };
    roots.forEach(visit);
    selected.forEach((id) => assigned.add(id));
    return proof.applications.filter((app) => selected.has(app.id));
  };
  const stages = [stage([area.app]), stage(support.map(({ app }) => app)), stage([host]), stage(chain)];
  return assigned.size === proof.applications.length && stages.every((group) => group.length) ? stages : null;
}

/** Three formula rows per comparison: its edge share, the volume formula and its substitution. */
export function affineVolumeComparisonStage(apps: readonly Application[], proof: ReplayedProof): readonly Application[] | null {
  const stage = affineVolumeStages(proof)?.at(-1);
  if (!stage || stage.length !== apps.length || stage.some((app) => !apps.includes(app))) return null;
  if (
    apps.some(
      (app) =>
        app.rule !== 'volume.affine-scale' &&
        !app.rule.startsWith('incidence.') &&
        !(
          (app.rule === 'source.admit' || (CONSTRUCTOR_DECLARATION_RULES.includes(app.rule) && !app.introduces.length)) &&
          app.outputs.every((claim) => claim.kind === 'division')
        ),
    )
  )
    return null;
  return stage.filter((app) => app.rule === 'volume.affine-scale');
}
