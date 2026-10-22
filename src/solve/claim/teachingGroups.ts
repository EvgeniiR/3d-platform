/** Shared ancestry bookkeeping; each solver family chooses its own mathematical stages. */
import { areaIdentityParent } from './teachingMotifs';
import { factKey } from './identity';
import type { Application, EvidenceRef, ReplayedProof } from './types';

export function teachingGroups(proof: ReplayedProof) {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const closure = (ref: EvidenceRef, found = new Set<string>(), active = new Set<string>()): Set<string> => {
    const app = archive.get(ref.app),
      output = app?.outputs[ref.output];
    if (!app || !output || factKey(output) !== ref.fact || active.has(app.id)) throw new Error('Invalid teaching ancestry');
    if (found.has(app.id)) return found;
    areaIdentityParent(proof, app);
    active.add(app.id);
    app.premises.forEach((parent) => closure(parent, found, active));
    active.delete(app.id);
    found.add(app.id);
    return found;
  };
  const assigned = new Set<string>();
  /** The applications a stage would take now, without claiming them. */
  const peek = (apps: readonly Application[]): string[] => {
    const selected = new Set<string>();
    for (const app of apps) closure({ app: app.id, output: 0, fact: factKey(app.outputs[0]) }, selected);
    return proof.applications.filter((app) => selected.has(app.id) && !assigned.has(app.id)).map((app) => app.id);
  };
  const stage = (apps: readonly Application[]): string[] => {
    const group = peek(apps);
    group.forEach((id) => assigned.add(id));
    return group;
  };
  return {
    archive,
    closure,
    peek,
    stage,
    remaining: () => proof.applications.filter((app) => !assigned.has(app.id)).map((app) => app.id),
  };
}

/** A local motif stops at an independently explained theorem. Shared ancestors of
 * that cut point stay outside too, keeping contraction acyclic without swallowing it.
 */
export function localTeachingClosure(
  proof: ReplayedProof,
  root: Application,
  assigned: ReadonlySet<string>,
  accepts: (app: Application) => boolean,
): Application[] {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const selected = new Set<string>(),
    frontier = new Set<string>();
  const visit = (app: Application) => {
    if (selected.has(app.id) || frontier.has(app.id)) return;
    if (assigned.has(app.id) || !accepts(app)) {
      frontier.add(app.id);
      return;
    }
    selected.add(app.id);
    for (const ref of app.premises) {
      const parent = archive.get(ref.app),
        claim = parent?.outputs[ref.output];
      if (!parent || !claim || factKey(claim) !== ref.fact) throw Error('Foreign local teaching premise');
      visit(parent);
    }
  };
  visit(root);
  const excluded = new Set<string>();
  const exclude = (id: string) => {
    if (excluded.has(id)) return;
    excluded.add(id);
    selected.delete(id);
    archive.get(id)!.premises.forEach((ref) => exclude(ref.app));
  };
  frontier.forEach(exclude);
  return proof.applications.filter((app) => selected.has(app.id));
}

/** Contracting a motif cannot route one of its results through an external theorem
 * and back into the motif. That theorem keeps its own place in the explanation.
 */
export function contractibleTeachingGroup(proof: ReplayedProof, ids: ReadonlySet<string>): boolean {
  const archive = new Map(proof.applications.map((app) => [app.id, app])),
    seen = new Set<string>();
  const visit = (id: string): boolean => {
    if (ids.has(id)) return false;
    if (seen.has(id)) return true;
    seen.add(id);
    return archive.get(id)!.premises.every((ref) => visit(ref.app));
  };
  return [...ids].every((id) => archive.get(id)!.premises.every((ref) => ids.has(ref.app) || visit(ref.app)));
}
