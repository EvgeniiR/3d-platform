import { sectionAreaIdentityFold } from '../templates/sectionAreas';
import { relatedTeachingGroups, areaIdentityParent } from '../claim/teachingMotifs';
import { faceTraceTeachingModel } from './faceTraceTeaching';
/** Semantic DAG contraction for any section proof; no source family or scenario lookup. */
import type { Application, ProofSnapshot, ReplayedProof } from '../claim/types';
import { sectionSemanticBlockNotes, sectionSemanticNoteKey } from '../templates/sectionSemantic';

import type { TeachingStage } from './teachingModel';
import { semanticApplicationOrder } from '../claim/render';

type Group = Application[];
function ancestryOf(proof: ReplayedProof, roots: readonly Application[]) {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const reached = new Set<string>();
  const visit = (app: Application) => {
    if (reached.has(app.id)) return;
    reached.add(app.id);
    app.premises.forEach((ref) => visit(archive.get(ref.app)!));
  };
  roots.forEach(visit);
  return reached;
}
export function genericSectionPriority(apps: readonly Application[], proof: ReplayedProof): number {
  if (
    apps.every((app) => ['support', 'givens'].includes(category(app))) &&
    apps.some((app) => app.rule === 'source.admit' && app.outputs.every((claim) => claim.kind === 'length-sq'))
  )
    return 0;
  const meaningful = apps.filter((app) => category(app) !== 'support');
  const selected = meaningful.length ? meaningful : apps;
  const boundary = ancestryOf(
    proof,
    proof.applications.filter((app) => app.rule === 'section.boundary'),
  );
  if (selected.some((app) => boundary.has(app.id))) return 1;
  if (selected.some((app) => category(app) === 'projection' || app.rule === 'section.native-face')) return 2;
  const inclination = ancestryOf(
    proof,
    proof.applications.filter((app) => app.rule === 'angle.planes'),
  );
  if (selected.some((app) => inclination.has(app.id))) return 3;
  if (selected.some((app) => app.rule === 'section.area-projection' || app.rule === 'section.area-goal')) return 5;
  return 4;
}

function category(app: Application): string {
  if (app.introduces.length) return `construction:${app.id}`;
  if (/^section\.(division-scale|scale-compose|thales|parallelogram)/.test(app.rule)) return 'directed-relations';
  if (/^section\.(direction-|parallel-membership)/.test(app.rule) || app.rule === 'parallel.transitive') return 'plane-directions';
  if (app.rule === 'parallel.on-line' || app.rule === 'regular.diameter-incidence') return 'support';
  if (app.rule === 'perpendicular.parallel-normal' || app.rule === 'projection.foot-plane') return 'projection';
  if (
    app.rule.startsWith('angle.') ||
    app.rule === 'perpendicular.three' ||
    app.rule === 'perpendicular.plane-direction' ||
    app.rule === 'projection.foot-line'
  )
    return 'inclination';
  if (app.rule.startsWith('position.') || app.rule === 'incidence.noncollinear-plane') return 'nondegeneracy';
  if (app.rule === 'source.admit') return 'givens';
  if (app.rule === 'section.noncollinear' || app.rule === 'section.nonparallel') return 'support';
  if (app.rule.startsWith('incidence.') || app.rule.startsWith('definition.')) return 'support';
  if (app.rule === 'regular.hexagon-directions' || app.rule === 'regular.hexagon-centre-directions') return 'regular-directions';
  if (app.rule === 'regular.radius' || app.rule === 'area.equilateral' || app.rule === 'area.regular-fan') return 'regular-area';
  return app.rule;
}
/**
 * Facts that only prepare a later theorem: incidence, a face's convexity, a vertex off a face, a stated datum and the
 * perpendicular directions a plane's normal gives.
 */
function bookkeeping(app: Application): boolean {
  return (
    category(app) === 'support' ||
    app.rule === 'section.native-face' ||
    app.rule === 'section.polygon-partition' ||
    app.rule === 'pyramid.stated-height' ||
    app.rule === 'perpendicular.plane-direction' ||
    app.rule === 'parallel.perpendicular-transfer' ||
    category(app) === 'nondegeneracy' ||
    app.rule === 'source.admit'
  );
}
function acyclic(groups: readonly Group[]): boolean {
  const owners = new Map(groups.flatMap((group, i) => group.map((app) => [app.id, i] as const)));
  const dependencies = groups.map(
    (group, i) => new Set(group.flatMap((app) => app.premises.map((ref) => owners.get(ref.app)!)).filter((owner) => owner !== i)),
  );
  const done = new Set<number>();
  while (done.size < groups.length) {
    const ready = dependencies.findIndex((parents, i) => !done.has(i) && [...parents].every((p) => done.has(p)));
    if (ready < 0) return false;
    done.add(ready);
  }
  return true;
}
export function genericSectionPartitions(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  rows: (app: Application) => number,
  note: (app: Application) => number,
  protectedStages?: readonly TeachingStage[],
  phaseOwners?: ReadonlyMap<string, string>,
): readonly (readonly string[])[] {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const byMeaning = semanticApplicationOrder(snapshot, proof);
  const ordered: Application[] = [],
    pending = new Set(archive.keys());
  while (pending.size) {
    // The frontier is ordered by meaning, not by id: an id is bound to its snapshot.
    const ready = [...pending]
      .filter((id) => archive.get(id)!.premises.every((ref) => !pending.has(ref.app)))
      .map((id) => archive.get(id)!)
      .sort(byMeaning);
    if (!ready.length) throw Error('Section presentation proof contains a dependency cycle');
    for (const app of ready) {
      ordered.push(app);
      pending.delete(app.id);
    }
  }
  const boundary = ancestryOf(
    proof,
    proof.applications.filter((app) => app.rule === 'section.boundary'),
  );
  const order = new Map(ordered.map((app, i) => [app.id, i]));
  const fit = (group: Group) => {
    const introduced = group.filter((app) => app.introduces.length);
    const points = introduced.flatMap((app) => app.introduces);
    const corners = new Set(snapshot.section?.goalCorners.map((corner) => corner.point));
    const dependentCorners =
      points.length <= 3 &&
      points.every((point) => corners.has(point)) &&
      introduced.every((app, i) => i === 0 || ancestryOf(proof, [app]).has(introduced[i - 1].id));
    const preceding = new Set<string>();
    const physicalRows = group.reduce((sum, app) => {
      const count = sectionAreaIdentityFold(app, proof, preceding) ? 0 : rows(app);
      preceding.add(app.id);
      return sum + count;
    }, 0);
    if ((points.length > 1 && !dependentCorners) || physicalRows > 9) return false;
    const notes = new Map<string, number>();
    const overrides = sectionSemanticBlockNotes(group);
    overrides.forEach((override) => notes.set(override.note, override.bound));
    for (const app of group) {
      if (overrides.some((override) => override.rules.has(app.rule))) continue;
      const key = sectionSemanticNoteKey(app) ?? app.id;
      notes.set(key, Math.max(notes.get(key) ?? 0, note(app)));
    }
    const nonempty = [...notes.values()].filter(Boolean);
    return nonempty.reduce((sum, size) => sum + size, Math.max(0, nonempty.length - 1)) <= 340;
  };
  const events = protectedStages ? { stages: protectedStages } : faceTraceTeachingModel(snapshot, proof);
  const fixed = new Set<string>();
  let groups: Group[] = ordered.map((app) => [app]);
  // Individually valid motifs can interleave through shared prerequisites. Admit
  // each contraction against the complete quotient, including the other motifs.
  for (const stage of events?.stages ?? []) {
    const ids = new Set(stage.applications);
    const joined = ordered.filter((app) => ids.has(app.id));
    const next = [joined, ...groups.filter((group) => !group.some((app) => ids.has(app.id)))];
    if (!acyclic(next)) continue;
    groups = next;
    stage.applications.forEach((id) => fixed.add(id));
  }
  groups.sort((a, b) => Math.min(...a.map((app) => order.get(app.id)!)) - Math.min(...b.map((app) => order.get(app.id)!)));

  const mergeMany = (indices: readonly number[], prepared = false) => {
    const at = [...new Set(indices)].sort((a, b) => a - b);
    // A stage the face-trace model fixed keeps its members, until preparatory facts are folded into the theorem they serve.
    if ((!prepared || protectedStages) && at.some((i) => groups[i].some((app) => fixed.has(app.id)))) return false;
    const joined = at.flatMap((index) => groups[index]).sort((a, b) => order.get(a.id)! - order.get(b.id)!);
    if (phaseOwners && new Set(joined.flatMap((app) => (phaseOwners.has(app.id) ? [phaseOwners.get(app.id)!] : []))).size > 1) return false;
    if (!fit(joined)) return false;
    const next = groups.flatMap((group, index) => (index === at[0] ? [joined] : at.includes(index) ? [] : [group]));
    if (!acyclic(next)) return false;
    groups = next;
    return true;
  };
  const merge = (first: number, second: number, prepared = false) => mergeMany([first, second], prepared);
  // A qualitative conclusion and its immediate geometric reason form one paragraph
  // only when the complete theorem rows, notes and dependency quotient fit.
  const qualitativeParents: Readonly<Record<string, readonly string[]>> = {
    'relation.plane-nonorthogonal': ['relation.isosceles-nonorthogonal', 'relation.pythagoras-exclusion'],
    'relation.hypotenuse-comparison': ['incidence.noncollinear-plane'],
    'relation.equidistant-axis': ['section.pyramid-lateral-congruence'],
    'section.kind-goal': ['section.shape'],
  };
  for (const app of ordered) {
    const allowed = qualitativeParents[app.rule];
    if (!allowed) continue;
    for (const ref of app.premises) {
      const parent = archive.get(ref.app)!;
      if (!allowed.includes(parent.rule)) continue;
      const first = groups.findIndex((g) => g.includes(app)),
        second = groups.findIndex((g) => g.includes(parent));
      if (first !== second) merge(Math.min(first, second), Math.max(first, second));
    }
  }

  // Triangle/polygon/section readings are identities, so their certificates
  // belong to the event that actually computes the area, even at a full row budget.
  for (const app of ordered) {
    if (
      app.binding.kind !== 'section.area-goal' &&
      app.binding.kind !== 'area.triangle-polygon' &&
      !(app.binding.kind === 'section.area-fan' && app.binding.triangles.length === 1)
    )
      continue;
    const areaParent = areaIdentityParent(proof, app);
    if (!areaParent) continue;
    const owner = groups.findIndex((g) => g.some((a) => a.id === app.id)),
      parent = groups.findIndex((g) => g.some((a) => a.id === areaParent.app));
    if (owner !== parent) merge(owner, parent);
  }
  // Incidence and literal givens attach to an actual consumer, rather than becoming a detached prelude.
  for (let i = groups.length - 1; i >= 0; i--) {
    if (!groups[i].every((app) => category(app) === 'support')) continue;
    const ids = new Set(groups[i].map((app) => app.id));
    const consumers = groups
      .map((_, at) => at)
      .filter((at) => at !== i && groups[at].some((app) => app.premises.some((ref) => ids.has(ref.app))));
    consumers.sort((a, b) => Number(groups[b].some((app) => boundary.has(app.id))) - Number(groups[a].some((app) => boundary.has(app.id))));
    const consumer = consumers[0] ?? -1;
    if (consumer >= 0) {
      const first = Math.min(i, consumer),
        second = Math.max(i, consumer);
      merge(first, second);
    }
  }
  // Guards belong with the point construction they justify, or the triangle theorem consuming them.
  // Contract the entire reason chain at once so intermediate prose budgets cannot strand it.
  for (const guard of ordered.filter((entry) => entry.binding.kind === 'incidence.noncollinear-plane')) {
    if (guard.binding.kind !== 'incidence.noncollinear-plane') continue;
    const triangle = guard.binding.triangle;
    const pointOwner = ordered.find((entry) => entry.introduces.some((point) => triangle.includes(point)));
    const consumer = ordered.find(
      (entry) => entry.rule === 'section.thales-converse' && entry.premises.some((ref) => ref.app === guard.id),
    );
    const partner = pointOwner ?? consumer;
    if (!partner) continue;
    const ancestors = ancestryOf(proof, [guard]);
    const reasonIds = new Set(
      ordered.filter((entry) => ancestors.has(entry.id) && category(entry) === 'nondegeneracy').map((entry) => entry.id),
    );
    reasonIds.add(partner.id);
    const indices = groups.flatMap((group, at) => (group.some((entry) => reasonIds.has(entry.id)) ? [at] : []));
    if (indices.length > 1) mergeMany(indices);
  }
  // A construction is announced with the first theorem that uses it when that contraction is acyclic.
  for (let i = groups.length - 1; i >= 0; i--) {
    if (!groups[i].some((app) => app.introduces.length)) continue;
    const ids = new Set(groups[i].filter((app) => app.introduces.length).map((app) => app.id));
    const consumers = groups
      .map((_, at) => at)
      .filter((at) => at !== i && groups[at].some((app) => app.premises.some((ref) => ids.has(ref.app))));
    consumers.sort((a, b) => Number(groups[b].some((app) => boundary.has(app.id))) - Number(groups[a].some((app) => boundary.has(app.id))));
    for (const at of consumers) if (merge(Math.min(i, at), Math.max(i, at))) break;
  }
  for (const anchor of ordered.filter((app) => /^(area\.|metric\.(pythagoras|right-triangle)|section\.area-)/.test(app.rule))) {
    const own = groups.findIndex((group) => group.includes(anchor));
    const parents = new Set(anchor.premises.map((ref) => ref.app));
    const selected = groups.flatMap((group, at) =>
      at === own ||
      (group.some((app) => parents.has(app.id)) &&
        group.every(
          (app) =>
            category(app) === 'support' ||
            app.rule === 'source.admit' ||
            /^(metric\.(equal-segment|division-length)|section\.(scale-length|triangle-scale))$/.test(app.rule),
        ))
        ? [at]
        : [],
    );
    if (selected.length > 1) mergeMany(selected);
  }

  const signature = (group: Group) => {
    const meaningful = group.filter((app) => category(app) !== 'support' && !app.introduces.length);
    return [...new Set((meaningful.length ? meaningful : group.filter((app) => category(app) !== 'support')).map(category))]
      .sort()
      .join('|');
  };
  // Repeated measurements of one kind that serve the same kind of later step are one remark: the radii OA, OB, OC of a base.
  const consumedBy = (group: Group) => {
    const ids = new Set(group.map((app) => app.id));
    return [
      ...new Set(
        groups.flatMap((other) =>
          other === group ? [] : other.filter((app) => app.premises.some((ref) => ids.has(ref.app))).map((app) => app.rule),
        ),
      ),
    ]
      .sort()
      .join();
  };
  const ruleSet = (group: Group) => [...new Set(group.map((app) => app.rule))].sort().join();
  const sameService = (first: Group, second: Group) =>
    !first.some((app) => app.introduces.length) &&
    !second.some((app) => app.introduces.length) &&
    ruleSet(first) === ruleSet(second) &&
    consumedBy(first) !== '' &&
    consumedBy(first) === consumedBy(second);
  for (let i = 0; i < groups.length; i++) {
    const motif = signature(groups[i]);
    if (!motif || motif.startsWith('construction:')) continue;
    for (let j = i + 1; j < groups.length; j++) {
      if (signature(groups[j]) !== motif || !(relatedTeachingGroups(proof, groups[i], groups[j]) || sameService(groups[i], groups[j])))
        continue;
      if (merge(i, j)) j--;
    }
  }
  // The stated height of a pyramid and the direction of that height are one remark: "SO = 4, SO ⟂ (ABC)".
  const heightFacts = (group: Group) =>
    group.every((app) => app.rule === 'pyramid.stated-height' || app.rule === 'pyramid.height-direction');
  for (let i = 0; i < groups.length; i++) {
    if (!heightFacts(groups[i])) continue;
    for (let j = i + 1; j < groups.length; j++) if (heightFacts(groups[j]) && merge(i, j)) j--;
  }
  // Zero-row conclusions still belong to an explicit explanatory step, never an empty screen.
  for (let i = groups.length - 1; i >= 0; i--) {
    if (groups[i].some((app) => rows(app) > 0)) continue;
    const ids = new Set(groups[i].map((app) => app.id));
    const parents = new Set(groups[i].flatMap((app) => app.premises.map((ref) => ref.app)));
    const candidates = groups
      .map((_, at) => at)
      .filter((at) => at !== i && groups[at].some((app) => parents.has(app.id) || app.premises.some((ref) => ids.has(ref.app))));
    // Native properties can form a givens paragraph when every theorem consuming
    // them already fills its physical budget. Their reason remains beside literal data.
    if (groups[i].some((app) => app.rule.startsWith('definition.')))
      candidates.push(
        ...groups.flatMap((group, at) =>
          at !== i && !candidates.includes(at) && group.some((app) => app.rule === 'source.admit') ? [at] : [],
        ),
      );
    for (const at of candidates) if (merge(Math.min(i, at), Math.max(i, at))) break;
  }
  // Preparatory facts that serve the same kind of step are told together before they join it.
  for (let i = 0; i < groups.length; i++) {
    if (!groups[i].every(bookkeeping) || groups[i].some((app) => app.introduces.length)) continue;
    for (let j = i + 1; j < groups.length; j++) {
      const together =
        groups[j].every(bookkeeping) &&
        !groups[j].some((app) => app.introduces.length) &&
        consumedBy(groups[i]) !== '' &&
        consumedBy(groups[i]) === consumedBy(groups[j]);
      if (together && merge(i, j, true)) j--;
    }
  }
  // Last, so that the steps which must stay attached keep the room they need: preparatory facts join the theorem that uses them.
  for (let i = groups.length - 1; i >= 0; i--) {
    if (!groups[i].every(bookkeeping)) continue;
    const ids = new Set(groups[i].map((app) => app.id));
    const consumers = groups
      .map((_, at) => at)
      .filter((at) => at !== i && groups[at].some((app) => app.premises.some((ref) => ids.has(ref.app))));
    consumers.sort((a, b) => Number(groups[b].some((app) => boundary.has(app.id))) - Number(groups[a].some((app) => boundary.has(app.id))));
    for (const at of consumers) {
      if (merge(Math.min(i, at), Math.max(i, at), true)) break;
    }
  }
  return groups.map((group) => group.map((app) => app.id));
}
