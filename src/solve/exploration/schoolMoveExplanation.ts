/** Per-move checked theorem fragments; ordinary printed cards are never the unit of exploration. */
import { plainName } from '../../math/format';
import { planeReference, planeDependencies } from '../claim/planes';
import type { Claim, NamingContext, ProofSnapshot, ReplayedProof } from '../claim/types';
import { createSectionRuleFragment } from '../sections/templates';
import type { ExplorationMacro } from './model';
import type { SchoolProofExplorationLanguage } from './schoolProofLanguage';
import { claimPoints, type SchoolProofNaming } from './schoolProofText';
import type { ExplorationStepExplanation } from './types';

export function explainSchoolMove(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  macro: ExplorationMacro<SchoolProofExplorationLanguage>,
  naming: SchoolProofNaming,
  available: (point: string) => boolean,
  premiseText: readonly string[],
  fallback: { readonly note: string; readonly fact: (claim: Claim) => string },
): ExplorationStepExplanation {
  const selected = new Set(macro.applications),
    applications = proof.applications.filter((app) => selected.has(app.id));
  if (applications.length !== selected.size) throw Error('A semantic move imports an application');
  const render = createSectionRuleFragment(snapshot, proof),
    built = new Set<string>();
  const lines: string[] = [],
    notes: string[] = [];
  let own: readonly string[] = [];
  const point = (id: string) => {
    if (!available(id) && !built.has(id) && !own.includes(id)) throw Error('A semantic move names an unbuilt point');
    const position = proof.points[id];
    if (!position) throw Error('A semantic move has no checked point');
    return { id, name: plainName(naming.point(id)), position };
  };
  const names: NamingContext = {
    names: {},
    point,
    plane: (id) => planeDependencies(snapshot, id).map(point),
    planeRef: (id) => planeReference(snapshot.planes[id]),
    forApplication: () => names,
  };
  const block = { id: macro.semanticKey, applications, dependsOn: [], grouped: true as const };
  for (const app of applications) {
    own = app.introduces;
    const fragment = render(app, { block, naming: names });
    if (fragment) {
      lines.push(...fragment.lines);
      notes.push(...fragment.notes);
    }
    own.forEach((id) => built.add(id));
  }
  if (!lines.length)
    for (const port of macro.produces) {
      claimPoints(port.claim, naming).forEach(point);
      const text = fallback.fact(port.claim);
      if (text) lines.push(text);
    }
  if (!lines.length) throw Error('A checked semantic move has no mathematical explanation');
  if (!notes.some(Boolean)) notes.push(fallback.note);
  const points = (macro.introduces ?? []).map((id) => point(id));
  return {
    note: [...new Set(notes)].join(' '),
    premises: premiseText,
    lines: [...new Set(lines)],
    ...(points.length ? { drawing: { points } } : {}),
  };
}
