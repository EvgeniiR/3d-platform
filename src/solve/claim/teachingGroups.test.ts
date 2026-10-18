/** Injected scheduling DAGs isolate contraction from the independently tested theorem checks. */
import { expect, it } from 'vitest';
import { application, q, ref, world } from './core.testSupport';
import { contractibleTeachingGroup, localTeachingClosure } from './teachingGroups';
import { describeTeachingMotifs } from './teachingMotifs';
import { resolvePoint } from './truth';
import type { ReplayedProof } from './types';

function fixture() {
  const snapshot = world();
  const common = application(
    snapshot,
    { kind: 'source.admit', source: 'edge' },
    [],
    [{ kind: 'length-sq', segment: ['A', 'B'], value: q('1') }],
  );
  const separate = application(
    snapshot,
    { kind: 'position.native-outside', point: 'D', plane: 'base', face: ['A', 'B', 'C'] },
    [ref(common)],
    [{ kind: 'not-in-plane', point: 'D', plane: 'base' }],
  );
  const local = application(
    snapshot,
    { kind: 'source.admit', source: 'second-edge' },
    [],
    [{ kind: 'length-sq', segment: ['A', 'C'], value: q('1') }],
  );
  const root = application(
    snapshot,
    { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' },
    [ref(common), ref(separate), ref(local)],
    [{ kind: 'length-sq', segment: ['B', 'C'], value: q('2') }],
  );
  const proof: ReplayedProof = {
    snapshot: snapshot.id,
    root: ref(root),
    applications: [common, separate, local, root],
    cost: 0,
    context: { method: 'synthetic', chapter: 'planimetry', allowBeyondSyllabus: false },
    points: Object.fromEntries(Object.keys(snapshot.points).map((p) => [p, resolvePoint(snapshot, p)!])),
  };
  return { snapshot, common, separate, local, root, proof };
}

it('keeps a substantive boundary and its shared ancestors outside a complete local arithmetic motif', () => {
  const f = fixture();
  const local = localTeachingClosure(f.proof, f.root, new Set(), (app) => !app.rule.startsWith('position.'));
  expect(local.map((app) => app.id)).toEqual([f.local.id, f.root.id]);
  const motifs = describeTeachingMotifs(f.snapshot, f.proof, [[f.common.id], [f.separate.id], local.map((app) => app.id)]);
  expect(motifs[2].dependencies).toEqual([ref(f.common), ref(f.separate)]);
  expect(motifs.flatMap((m) => m.applications)).toHaveLength(f.proof.applications.length);
});

it('treats an already explained result as the same dependency boundary', () => {
  const f = fixture();
  expect(localTeachingClosure(f.proof, f.root, new Set([f.separate.id]), () => true).map((app) => app.id)).toEqual([f.local.id, f.root.id]);
});

it('rejects contractions whose result goes through a separate theorem and back', () => {
  const f = fixture();
  expect(contractibleTeachingGroup(f.proof, new Set([f.common.id, f.root.id]))).toBe(false);
  expect(contractibleTeachingGroup(f.proof, new Set([f.local.id, f.root.id]))).toBe(true);
  expect(contractibleTeachingGroup(f.proof, new Set([f.common.id, f.separate.id, f.root.id]))).toBe(true);
});
