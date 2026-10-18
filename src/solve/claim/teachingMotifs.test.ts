import { expect, it } from 'vitest';
import { application, ref, world, q } from './core.testSupport';
import { relatedTeachingGroups, describeTeachingMotifs } from './teachingMotifs';
import type { ReplayedProof } from './types';
import { resolvePoint } from './truth';
function fixture(changed = false) {
  const snapshot = world(),
    triangle = ['A', 'B', 'C'] as const;
  const measured = application(snapshot, { kind: 'area.heron', triangle }, [], [{ kind: 'triangle-area-sq', triangle, value: q('1/4') }]);
  const identity = application(
    snapshot,
    { kind: 'section.area-fan', cycle: triangle, triangles: [triangle] },
    [ref(measured)],
    [{ kind: 'polygon-area-sq', cycle: triangle, value: q(changed ? '1' : '1/4') }],
  );
  const goal = application(
    snapshot,
    { kind: 'section.area-goal', plane: 'base', cycle: triangle },
    [ref(identity)],
    [{ kind: 'section-area-sq', plane: 'base', cycle: triangle, value: q(changed ? '1' : '1/4') }],
  );
  const proof: ReplayedProof = {
    snapshot: snapshot.id,
    root: ref(goal),
    applications: [measured, identity, goal],
    context: { chapter: 'planimetry', method: 'synthetic', allowBeyondSyllabus: false },
    cost: 0,
    points: Object.fromEntries(Object.keys(snapshot.points).map((id) => [id, resolvePoint(snapshot, id)!])),
  };
  return { snapshot, proof, measured, identity, goal };
}
it('declares exact output coverage, earlier dependencies and the finite area witnesses', () => {
  const f = fixture(),
    groups = [[f.measured.id], [f.identity.id, f.goal.id]];
  const motifs = describeTeachingMotifs(f.snapshot, f.proof, groups);
  expect(motifs[0].outputs).toEqual([ref(f.measured)]);
  expect(motifs[1].dependencies).toEqual([ref(f.measured)]);
  expect(motifs[1].outputs).toEqual([ref(f.goal)]);
  expect(motifs[1].coveredOutputs).toEqual([ref(f.identity), ref(f.goal)]);
  expect(motifs[0].points).toEqual(['A', 'B', 'C']);
});
it('rejects missing substantive theorems, dependency inversion and changed areas behind a reading', () => {
  const f = fixture();
  expect(() => describeTeachingMotifs(f.snapshot, f.proof, [[], [f.measured.id, f.identity.id, f.goal.id]])).toThrow(
    'Empty teaching motif',
  );
  expect(() => describeTeachingMotifs(f.snapshot, f.proof, [[f.identity.id, f.goal.id]])).toThrow('Missing teaching theorem');
  expect(() => describeTeachingMotifs(f.snapshot, f.proof, [[f.identity.id, f.goal.id], [f.measured.id]])).toThrow('dependency');
  const changed = fixture(true);
  expect(() =>
    describeTeachingMotifs(changed.snapshot, changed.proof, [[changed.measured.id, changed.identity.id, changed.goal.id]]),
  ).toThrow('changes the proved area');
});

it('keeps same-category computations separate without a dependency or common comparison', () => {
  const f = fixture();
  const unrelated = { ...f.measured, id: 'unrelated-area' };
  expect(relatedTeachingGroups(f.proof, [f.measured], [unrelated])).toBe(false);
  expect(relatedTeachingGroups(f.proof, [f.measured], [f.identity])).toBe(true);
  expect(describeTeachingMotifs(f.snapshot, f.proof, [[f.measured.id], [f.identity.id, f.goal.id]])[0].witnesses).toContainEqual(
    f.measured.outputs[0],
  );
});

it('preserves the cyclic contour through area identities, allowing rotations and reversal', () => {
  const snapshot = world(),
    cycle = ['A', 'B', 'C', 'D'] as const;
  const measured = application(
    snapshot,
    { kind: 'section.area-rectangle', cycle },
    [],
    [{ kind: 'polygon-area-sq', cycle, value: q('1') }],
  );
  for (const reading of [
    ['C', 'D', 'A', 'B'],
    ['D', 'C', 'B', 'A'],
    ['A', 'C', 'B', 'D'],
  ] as const) {
    const goal = application(
      snapshot,
      { kind: 'section.area-goal', plane: 'base', cycle: reading },
      [ref(measured)],
      [{ kind: 'section-area-sq', plane: 'base', cycle: reading, value: q('1') }],
    );
    const proof = { ...fixture().proof, root: ref(goal), applications: [measured, goal] };
    const describe = () => describeTeachingMotifs(snapshot, proof, [[measured.id, goal.id]]);
    if (reading[1] === 'C' && reading[0] === 'A') expect(describe).toThrow('changes the contour');
    else expect(describe()[0].outputs).toEqual([ref(goal)]);
  }
  const wrongOutput = application(
    snapshot,
    { kind: 'section.area-goal', plane: 'base', cycle },
    [ref(measured)],
    [{ kind: 'section-area-sq', plane: 'base', cycle: ['A', 'C', 'B', 'D'], value: q('1') }],
  );
  expect(() =>
    describeTeachingMotifs(snapshot, { ...fixture().proof, root: ref(wrongOutput), applications: [measured, wrongOutput] }, [
      [measured.id, wrongOutput.id],
    ]),
  ).toThrow('changes the contour');
});

it('applies the same identity guard to triangle-to-polygon readings', () => {
  const f = fixture();
  for (const value of ['1/4', '1']) {
    const identity = application(
      f.snapshot,
      { kind: 'area.triangle-polygon', cycle: ['C', 'A', 'B'] },
      [ref(f.measured)],
      [{ kind: 'polygon-area-sq', cycle: ['B', 'C', 'A'], value: q(value) }],
    );
    const proof = { ...f.proof, applications: [f.measured, identity], root: ref(identity) };
    const describe = () => describeTeachingMotifs(f.snapshot, proof, [[f.measured.id, identity.id]]);
    if (value === '1/4') expect(describe()[0].coveredOutputs).toHaveLength(2);
    else expect(describe).toThrow('changes the proved area');
  }
});
