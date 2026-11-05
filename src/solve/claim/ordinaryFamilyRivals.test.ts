import { describe, expect, it } from 'vitest';
import { LIBRARY } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { solve } from '../solvers';
import type { ProofSnapshot, ReplayedProof, RuleId, RuleRegistry } from './types';
import { RIVAL_WORK, dependentsByRule, repairPlan, rivalPlan, rivalShare } from './ordinaryFamily';

const rule = (id: string, kind: string) => ({ id, family: 'metric', cost: 1, theorem: { outputKinds: [kind] } });
// Rules that share output kinds replace one another; `lonely` replaces nothing.
const RULES = [rule('a', 'x'), rule('b', 'x'), rule('c', 'x'), rule('d', 'y'), rule('e', 'y'), rule('lonely', 'z')] as unknown as RuleRegistry;
const plan = (reduced: string[], main?: string, ownerWork = 0) =>
  rivalPlan(RULES, {} as ProofSnapshot, { applications: [] } as unknown as ReplayedProof, reduced as RuleId[], main as RuleId | undefined, ownerWork);

describe('allocation of the rival allowance', () => {
  it('gives the structural rival the allowance first and then one rival per tool class that the first proof applies', () => {
    const entries = plan(['a', 'b', 'metric.affine-length', 'metric.foot-line-lengths', 'angle.cosine'], 'a');
    expect(entries.map((entry) => entry.restriction.id)).toEqual(['structural', 'without:affine-length', 'without:law-of-cosines']);
    expect(rivalShare(entries, 0, RIVAL_WORK)).toBe(RIVAL_WORK);
    // A class rival admits the tools it leaves at once, so the cheaper tool of another class meets the omitted one's structure.
    for (const entry of entries.slice(1)) expect(entry.structureFirst).toBe(0);
    expect(entries[1].restriction.forbidden).toEqual(new Set(['metric.affine-length', 'metric.foot-line-lengths']));
    expect(rivalShare(entries, 1, RIVAL_WORK / 2)).toBe(RIVAL_WORK / 4);
  });
  it('runs the root omission and one replaceable omission otherwise, never more than three rivals', () => {
    const entries = plan(['a', 'b', 'c', 'd', 'e', 'lonely'], 'a');
    expect(entries.length).toBeLessThanOrEqual(3);
    expect(entries.map((entry) => entry.restriction.id)).toContain('without:a');
    expect(entries.map((entry) => entry.restriction.id)).not.toContain('without:lonely');
    expect(new Set(entries.map((entry) => entry.restriction.id)).size).toBe(entries.length);
  });
  it('lets the omission of the most replaceable rule search first, with the tools admitted, and take the whole allowance', () => {
    const entries = plan(['a', 'b', 'c', 'd', 'e'], 'a');
    expect(entries.map((entry) => entry.restriction.id)).toEqual(['without:b', 'without:a']);
    expect(entries.map((entry) => entry.structureFirst)).toEqual([0, undefined]);
    expect(rivalShare(entries, 0, RIVAL_WORK)).toBe(RIVAL_WORK);
  });
  it('counts, per rule, the later applications that transitively read its results', () => {
    const app = (id: string, rule: string, reads: string[]) => ({ id, rule, premises: reads.map((read) => ({ app: read })) });
    const proof = {
      applications: [app('1', 'a', []), app('2', 'b', ['1']), app('3', 'c', ['2']), app('4', 'd', ['1', '3']), app('5', 'a', [])],
    } as unknown as ReplayedProof;
    expect(Object.fromEntries(dependentsByRule(proof))).toEqual({ a: 3, b: 2, c: 1, d: 0 });
  });
  it.each([0, 1, 2, 3])('never allots more than the budget whatever each rival spends (%i of its share used)', (spendQuarters) => {
    const entries: ReturnType<typeof plan> = [
      { restriction: { id: 'without:p', forbidden: new Set() }, probe: true },
      { restriction: { id: 'without:m', forbidden: new Set() }, probe: false },
      { restriction: { id: 'without:r', forbidden: new Set() }, probe: false },
    ];
    let remaining = RIVAL_WORK;
    for (let at = 0; at < entries.length; at++) {
      const share = rivalShare(entries, at, remaining);
      expect(share).toBeLessThanOrEqual(remaining);
      remaining -= Math.floor((share * (spendQuarters + 1)) / 4);
      expect(remaining).toBeGreaterThanOrEqual(0);
    }
    expect(rivalShare(entries, 0, RIVAL_WORK)).toBeLessThanOrEqual(4096);
  });
});

describe('order of the repairs of a first proof', () => {
  const app = (id: string, rule: string, reads: string[]) => ({ id, rule, premises: reads.map((read) => ({ app: read })) });
  const proof = {
    applications: [app('1', 'a', []), app('2', 'a', ['1']), app('3', 'b', ['2']), app('4', 'c', ['3']), app('5', 'd', ['4'])],
  } as unknown as ReplayedProof;
  it('tries the rules applied fewest times first and, among them, those the fewest later steps read', () => {
    const plan = repairPlan(proof, ['a', 'a', 'b', 'c', 'd'] as unknown as RuleId[]);
    expect(plan.map((entry) => entry.id)).toEqual(['without:d', 'without:c', 'without:b', 'without:a']);
    expect(plan[0].forbidden).toEqual(new Set(['d']));
  });
  it('puts the omission of a rule that left the figure first, and it and the tool-free repair go deep', () => {
    const plan = repairPlan(proof, ['a', 'metric.affine-length'] as unknown as RuleId[], ['builder'] as unknown as RuleId[]);
    expect(plan.map((entry) => entry.id)).toEqual(['without:builder', 'structural', 'without:metric.affine-length', 'without:a']);
    expect(plan.map((entry) => entry.deep)).toEqual([true, true, undefined, undefined]);
  });
  it('puts the tool-free repair first when the proof applies a tool, and still omits that tool alone', () => {
    const plan = repairPlan(proof, ['a', 'metric.affine-length'] as unknown as RuleId[]);
    expect(plan.map((entry) => entry.id)).toEqual(['structural', 'without:metric.affine-length', 'without:a']);
  });
});

describe('rivals that omit what the first proof relies on', () => {
  // Omitting the foot machinery of the first proof (feet, three perpendiculars) leaves the argument that reads the
  // perpendicularity off the box, which the teaching objective rates cheaper.
  it.each([
    ['school-box-diagonal-edge', 1],
    ['school-box-altitude-space-triangle', 2],
  ])('publishes the direct perpendicular argument for %s in at most %i printed steps', (id, steps) => {
    const task = LIBRARY.find((entry) => entry.id === id)!;
    const outcome = solve(task.kind, { ...libraryInput(task).input, method: 'synthetic' });
    if (!outcome.ok || outcome.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a semantic proof');
    expect(outcome.solution.steps.length).toBeLessThanOrEqual(steps);
    expect(outcome.diagnostics.proof.applications.some((application) => application.rule === 'perpendicular.plane-direction')).toBe(true);
  });
  // The first proof of this distance drops feet of perpendiculars onto a plane and a line and closes with three perpendiculars; the
  // detour probe omits the rule that carries that work and the argument through the isosceles altitude takes 7 ideas against 17.
  it('finds the isosceles-altitude argument for the distance from a cube vertex to a diagonal without the three-perpendiculars detour', () => {
    const task = LIBRARY.find((entry) => entry.id === 'cube-distance-point-line')!;
    const outcome = solve(task.kind, { ...libraryInput(task).input, method: 'synthetic' });
    if (!outcome.ok || outcome.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a semantic proof');
    expect(outcome.solution.steps.length).toBeLessThanOrEqual(2);
    const rules = outcome.diagnostics.proof.applications.map((application) => application.rule);
    expect(rules).toContain('metric.isosceles-altitude');
    expect(rules).not.toContain('perpendicular.three');
  });
});
