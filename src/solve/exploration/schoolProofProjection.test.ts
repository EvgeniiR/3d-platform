import { expect, it } from 'vitest';
import { application, graphRule, q, ref, world } from '../claim/core.testSupport';
import { immutable } from '../claim/identity';
import type { Claim, ReplayedProof } from '../claim/types';
import { projectPrintedSchoolProof, projectSchoolProof, schoolChoiceKey, schoolGoalOf, schoolGoalKey } from './schoolProofProjection';

/** Projection describes already checked data; these isolated role fixtures issue no source or theorem authority. */
function fixture() {
  const snapshot = world(),
    source = application(snapshot, { kind: 'source.admit', source: 'edge' }, [], [snapshot.sources.edge.claim]);
  const output: Claim = { kind: 'length-sq', segment: ['B', 'C'], value: q('2') };
  const first = application(
    snapshot,
    { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' },
    [ref(source), ref(source)],
    [output, { kind: 'orthogonal-directions', first: ['A', 'B'], second: ['A', 'C'] }],
  );
  const last = application(
    snapshot,
    { kind: 'area.right-triangle', triangle: ['A', 'B', 'C'], rightVertex: 'A' },
    [ref(first), ref(first)],
    [{ kind: 'triangle-area-sq', triangle: ['A', 'B', 'C'], value: q('1') }],
  );
  const proof: ReplayedProof = {
    snapshot: snapshot.id,
    context: { method: 'synthetic', chapter: 'planimetry', allowBeyondSyllabus: false },
    applications: [source, first, last],
    root: ref(last),
    points: {},
    cost: 0,
  };
  const rules = [source, first, last].map((app) => ({
    ...graphRule(app.binding, [], app.outputs),
    family: app === source ? ('definition' as const) : ('planimetry' as const),
  }));
  return { snapshot, proof, rules, first, last };
}
it('projects identical semantic moves when printed cards are merged, split or reordered', () => {
  const f = fixture(),
    input = { ...f, maxMacros: 128 };
  const merged = projectSchoolProof({ ...input, blocks: { card: [f.first.id, f.last.id] }, stepIds: ['card'] });
  const split = projectSchoolProof({ ...input, blocks: { second: [f.last.id], first: [f.first.id] }, stepIds: ['second', 'first'] });
  expect(merged.status).toBe('projected');
  expect(split).toEqual(merged);
  expect(
    projectSchoolProof({ ...input, rules: f.rules.map((rule) => ({ ...rule, print: rule.print === 'step' ? 'inline' : 'step' })) }),
  ).toEqual(merged);
  if (merged.status !== 'projected') throw Error(merged.reason);
  expect(merged.profile).toBe('school-proof-moves-v2');
  const last = merged.macros.find((macro) => macro.selectedOutput.app === f.last.id)!;
  expect(last.action.kind).toBe('school-move');
  expect(last.requires.map((port) => port.ref)).toEqual([ref(f.first), ref(f.first)]);
  expect(last.roles?.inputs.map((role) => role.role)).toEqual([0, 1]);
  const first = merged.macros.find((macro) => macro.selectedOutput.app === f.first.id)!;
  expect(first.roles?.outputs.map((role) => role.output)).toEqual([0, 1]);
  expect(first.produces).toHaveLength(1);
  expect(projectPrintedSchoolProof({ ...input, blocks: { card: [f.first.id, f.last.id] }, stepIds: [] }).status).toBe('unsupported');
});
it('keeps directed role choices distinct while a legacy code names only its identical semantic theorem', () => {
  const action = {
    kind: 'school-move' as const,
    rule: 'section.division-scale' as const,
    binding: { kind: 'section.division-scale' as const, division: { point: 'M', a: 'A', b: 'B' } },
    target: { claim: { kind: 'directed-scale' as const, first: ['A', 'M'] as const, second: ['A', 'B'] as const, scale: { terms: [] } } },
  };
  expect(schoolChoiceKey(action)).not.toBe(
    schoolChoiceKey({ ...action, binding: { ...action.binding, division: { point: 'M', a: 'B', b: 'A' } } }),
  );
  expect(schoolChoiceKey(action)).toBe(schoolChoiceKey({ ...action, kind: 'school-step' }));
});

it('reuses goal descriptors only for owned immutable claims', () => {
  const mutable = { kind: 'length-sq' as const, segment: ['A', 'B'] as [string, string], value: q('1') };
  const first = schoolGoalOf(mutable),
    oldKey = schoolGoalKey(first);
  expect(schoolGoalOf(mutable)).not.toBe(first);
  mutable.segment[1] = 'C';
  expect(schoolGoalKey(schoolGoalOf(mutable))).not.toBe(oldKey);
  const checked = immutable(mutable),
    goal = schoolGoalOf(checked);
  expect(schoolGoalOf(checked)).toBe(goal);
  expect(Object.isFrozen(goal.claim)).toBe(true);
  mutable.segment[1] = 'D';
  expect(schoolGoalKey(schoolGoalOf(checked))).toBe(schoolGoalKey(goal));
});
