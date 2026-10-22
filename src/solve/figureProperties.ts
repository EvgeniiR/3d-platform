/** Fresh property replay bridges retained authored premises into legacy mathematical presentations. */
import type { Scene } from '../model/types';
import { applicationId, factKey, immutable } from './claim/identity';
import { replay } from './claim/replay';
import type { Application, Claim, EvidenceRef, ProofSnapshot, ReplayedProof, RuleBinding, SixEdgeTetrahedronSource } from './claim/types';
import { createFigureSnapshot, FIGURE_AUTHORITY } from './rules/figureSources';
import { recognizeRegularTetrahedron } from './rules/definitionRegular';
import { sourceAdmit } from './rules/pilotSources';

export function replayedTetrahedronRegularity(
  scene: Scene,
): { snapshot: ProofSnapshot; source: SixEdgeTetrahedronSource; proof: ReplayedProof } | null {
  const snapshot = createFigureSnapshot(scene, [], {}, {});
  if (snapshot?.figure?.kind !== 'six-edge-tetrahedron') return null;
  const applications: Application[] = [];
  const add = (
    binding: Extract<RuleBinding, { kind: 'source.admit' | 'recognition.regular-tetrahedron' }>,
    premises: readonly EvidenceRef[],
    outputs: readonly Claim[],
  ): Application => {
    const rule = binding.kind === 'source.admit' ? sourceAdmit : recognizeRegularTetrahedron;
    const payload = { snapshot: snapshot.id, rule: rule.id, revision: rule.revision, binding, premises, outputs, introduces: [] };
    const app = immutable({ ...payload, id: applicationId(payload) });
    applications.push(app);
    return app;
  };
  const reference = (app: Application): EvidenceRef => ({ app: app.id, output: 0, fact: factKey(app.outputs[0]) });
  const sources = Object.keys(snapshot.sources).map((source) =>
    add({ kind: 'source.admit', source }, [], [snapshot.sources[source].claim]),
  );
  const binding = { kind: 'recognition.regular-tetrahedron' as const, vertices: snapshot.figure.vertices };
  const checked = recognizeRegularTetrahedron.check(
    snapshot,
    binding,
    sources.map((app) => app.outputs[0]),
  );
  if (!checked) return null;
  const root = add(binding, sources.map(reference), checked.outputs);
  const candidate = { root: reference(root), applications: applications.map((app) => app.id) };
  const store = Object.fromEntries(applications.map((app) => [app.id, app]));
  const result = replay(snapshot, candidate, store, [sourceAdmit, recognizeRegularTetrahedron], undefined, FIGURE_AUTHORITY, {
    context: { method: 'synthetic', chapter: 'foundations', allowBeyondSyllabus: false },
  });
  return result.ok ? { snapshot, source: snapshot.figure, proof: result.proof } : null;
}
