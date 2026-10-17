import { describe, expect, it } from 'vitest';
import { LIBRARY } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { prepareSection } from './prepare';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { radFromInt } from '../../math/rad';
import { application, candidate, ref } from '../claim/core.testSupport';
import { replay } from '../claim/replay';
import type { Application, Claim, ProofContext, ProofSnapshot, ReplayedProof } from '../claim/types';
import { sourceAdmit } from '../rules/pilotSources';
import { SECTION_AUTHORITY, sectionCapability } from '../rules/sectionSources';
import { sectionGoalPolicy } from './goalPolicy';
import { homotheticInventoryFixture, rebuild, sectionBase, sectionSnapshot } from './prepare.testSupport';

const context: ProofContext = { chapter: 'polyhedra', method: 'traces', allowBeyondSyllabus: false };
/** Policy topology only: these intentionally incomplete theorem applications are never submitted as valid proofs. */
function topology(
  snapshot: ProofSnapshot,
  options: {
    omit?: 'boundary' | 'introduction' | 'edge' | 'plane' | 'division' | 'statement';
    cycleMissing?: boolean;
    cycle?: readonly string[];
    foreign?: boolean;
  } = {},
): ReplayedProof {
  const request = snapshot.section!,
    plane = request.plane;
  const cycle = [...(options.cycle ?? ['K', ...request.goalCorners.map((p) => p.point)])];
  if (options.cycleMissing) cycle.pop();
  const apps: Application[] = [];
  const statement = application(
    snapshot,
    { kind: 'section.plane-definition', plane },
    [],
    cycle.filter((point) => snapshot.points[point]?.origin === 'given').map((point) => ({ kind: 'in-plane', point, plane })),
  );
  if (options.omit !== 'statement') apps.push(statement);
  for (const [at, placement] of request.goalCorners.entries()) {
    const { point, edge } = placement,
      d = snapshot.points[point].definition;
    if (d.kind !== 'parallel-intersection') throw new Error('Expected cube fixture');
    const outputs: Claim[] = [];
    if (options.omit !== 'edge' || at) outputs.push({ kind: 'on-line', point, line: edge });
    if (options.omit !== 'plane' || at) outputs.push({ kind: 'in-plane', point, plane });
    if (options.omit !== 'division' || at) outputs.push({ kind: 'division', point, a: edge[0], b: edge[1], t: radFromInt(1) });
    const app = application(
      snapshot,
      { kind: 'construction.parallel-intersection', point, through: d.through, direction: d.direction, carrier: d.carrier, plane },
      options.omit === 'statement' ? [] : [ref(statement)],
      outputs,
      options.omit === 'introduction' && at === 0 ? [] : [point],
    );
    apps.push(options.foreign && at === 0 ? { ...app, snapshot: 'another-plan' } : app);
  }
  const boundary = application(
    snapshot,
    { kind: 'section.boundary', plane, cycle, placements: request.goalCorners, faces: [] },
    apps.flatMap((app) => app.outputs.map((_, i) => ref(app, i))),
    [{ kind: 'section-boundary', plane, cycle }],
  );
  if (options.omit !== 'boundary') apps.push(boundary);
  const root = application(
    snapshot,
    { kind: 'section.area-goal', plane, cycle },
    options.omit === 'boundary' ? apps.map((app) => ref(app)) : [ref(boundary)],
    [{ kind: 'section-area-sq', plane, cycle, value: radFromInt(2028) }],
  );
  apps.push(root);
  return { context, snapshot: snapshot.id, root: ref(root), applications: apps, points: {}, cost: 0 };
}

describe('section final argument policy', () => {
  it('accepts the policy topology only when every declared corner has boundary ancestry and edge/plane evidence', () => {
    const snapshot = sectionSnapshot(),
      proof = topology(snapshot);
    expect(sectionGoalPolicy(snapshot, context).accept(snapshot, proof)).toBe(true);
    for (const omit of ['boundary', 'introduction', 'edge', 'plane', 'division', 'statement'] as const)
      expect(sectionGoalPolicy(snapshot, context).accept(snapshot, topology(snapshot, { omit }))).toBe(false);
    expect(sectionGoalPolicy(snapshot, context).accept(snapshot, topology(snapshot, { cycleMissing: true }))).toBe(false);
    expect(sectionGoalPolicy(snapshot, context).accept(snapshot, topology(snapshot, { foreign: true }))).toBe(false);
  });
  it('retains every H corner and excludes reference-only points from the final used cycle', () => {
    for (const id of [
      'school-pyramid4-parallel-midsection',
      'school-pyramid6-parallel-section',
      'supplement1-pyramid-mn-parallel-sa',
      'supplement1-pyramid-parallel-ak-bk',
      'supplement1-pyramid-parallel-sab',
    ]) {
      const input = libraryInput(LIBRARY.find((t) => t.id === id)!).input;
      const task = prepareSection(input, 'section', homotheticInventoryFixture);
      if (task.status !== 'ready') throw new Error(task.reason);
      const { snapshot, recipe } = task.plans[0],
        policy = sectionGoalPolicy(snapshot, context);
      const proof = topology(snapshot, { cycle: recipe.cycle });
      expect(policy.accept(snapshot, proof), id).toBe(true);
      expect(policy.accept(snapshot, topology(snapshot, { cycle: recipe.cycle, omit: 'statement' }))).toBe(false);
      expect(policy.accept(snapshot, topology(snapshot, { cycle: recipe.cycle, omit: 'introduction' }))).toBe(false);
      expect(policy.accept(snapshot, topology(snapshot, { cycle: recipe.cycle, omit: 'division' }))).toBe(false);
      expect(policy.accept(snapshot, topology(snapshot, { cycle: recipe.cycle, cycleMissing: true }))).toBe(false);
      if (id.includes('ak-bk'))
        expect(policy.accept(snapshot, topology(snapshot, { cycle: recipe.cycle.map((p, i) => (i === 2 ? 'K' : p)) }))).toBe(false);
    }
  });
  it('requires the closed native cycle and every boundary membership at the final used root', () => {
    const snapshot = sectionBase(
      assembleSolveInput({ scene: templateScene('box', { a: '3', b: '4', c: '5' }), slots: { plane: ['A', 'C', 'A1'] } }),
    );
    const cap = sectionCapability(snapshot);
    if (cap?.family !== 'native-section') throw new Error('Expected native rectangle');
    const plane = snapshot.section!.plane;
    // Policy topology only, as above: deliberately not claimed as independently replayable mathematics.
    const make = (cycle: readonly string[], omitMember = false, omitStatement = false): ReplayedProof => {
      const statement = application(
        snapshot,
        { kind: 'section.plane-definition', plane },
        [],
        cycle.map((point) => ({ kind: 'in-plane', point, plane })),
      );
      const boundary = application(
        snapshot,
        { kind: 'section.boundary', plane, cycle, placements: [], faces: [] },
        omitStatement ? [] : cycle.slice(omitMember ? 1 : 0).map((p) => ref(statement, cycle.indexOf(p))),
        [{ kind: 'section-boundary', plane, cycle }],
      );
      const root = application(
        snapshot,
        { kind: 'section.area-goal', plane, cycle },
        [ref(boundary)],
        [{ kind: 'section-area-sq', plane, cycle, value: radFromInt(625) }],
      );
      return {
        snapshot: snapshot.id,
        context,
        root: ref(root),
        applications: omitStatement ? [boundary, root] : [statement, boundary, root],
        points: {},
        cost: 0,
      };
    };
    const policy = sectionGoalPolicy(snapshot, context);
    expect(policy.accept(snapshot, make(cap.cycle))).toBe(true);
    expect(policy.accept(snapshot, make([...cap.cycle].reverse()))).toBe(true);
    expect(policy.accept(snapshot, make(cap.cycle, true))).toBe(false);
    expect(policy.accept(snapshot, make(cap.cycle, false, true))).toBe(false);
    expect(policy.accept(snapshot, make(cap.cycle.slice(0, 3)))).toBe(false);
    expect(policy.accept(snapshot, make([cap.cycle[0], cap.cycle[2], cap.cycle[1], cap.cycle[3]]))).toBe(false);
    expect(policy.accept(snapshot, make([...cap.cycle.slice(0, 3), 'B']))).toBe(false);
  });
  it('does not accept an independently replayable source as the requested section argument', () => {
    const snapshot = sectionSnapshot();
    const source = Object.keys(snapshot.sources)[0],
      binding = { kind: 'source.admit' as const, source };
    const result = sourceAdmit.check(snapshot, binding, [])!;
    const app = application(snapshot, binding, [], result.outputs);
    const graph = candidate([app]);
    const resultReplay = replay(snapshot, graph.candidate, graph.store, [sourceAdmit], {}, SECTION_AUTHORITY, {
      context,
      goalPolicy: sectionGoalPolicy(snapshot, context),
    });
    expect(resultReplay.ok).toBe(false);
    if (resultReplay.ok) throw new Error('Source-only section proof must fail');
    expect(resultReplay.error).toMatch(/goal|policy/i);
  });
  it('rejects request, method, root and snapshot substitutions without looking at the final number', () => {
    const snapshot = sectionSnapshot(),
      proof = topology(snapshot),
      policy = sectionGoalPolicy(snapshot, context);
    expect(policy.accept(snapshot, { ...proof, context: { ...context, method: 'synthetic' } })).toBe(false);
    expect(policy.accept(snapshot, { ...proof, context: { ...context, method: 'volume' } })).toBe(false);
    expect(policy.accept(snapshot, { ...proof, snapshot: 'another-plan' })).toBe(false);
    expect(policy.accept(snapshot, { ...proof, root: { ...proof.root, fact: 'wrong-fact' } })).toBe(false);
    expect(policy.accept(rebuild(snapshot, { section: { ...snapshot.section!, kind: 'section-kind' } }), proof)).toBe(false);
  });
  it('rejects detached corner applications and source-only trace ancestry', () => {
    const snapshot = sectionSnapshot(),
      proof = topology(snapshot),
      policy = sectionGoalPolicy(snapshot, context);
    const binding = { kind: 'source.admit' as const, source: Object.keys(snapshot.sources)[0] };
    const extra = application(snapshot, binding, [], sourceAdmit.check(snapshot, binding, [])!.outputs);
    expect(policy.accept(snapshot, { ...proof, applications: [...proof.applications, extra] })).toBe(false);
    const sourceTrace = topology(snapshot, { omit: 'statement' });
    expect(policy.accept(snapshot, sourceTrace)).toBe(false);
  });
});
