import { describe, expect, it } from 'vitest';
import { parseExact } from '../../../math/parse';
import { stableKey } from '../../claim/identity';
import { replayOrdinaryAcyclicProgram as replay } from '../../claim/replay';
import { FIGURE_AUTHORITY } from '../../rules/figureSources';
import { ANGLE_RULES } from '../../angles/registry';
import { prepareAngle } from '../../angles/prepare';
import { solvePreparedAngle } from '../../angles/solve';
import type { PreparedAngleTask } from '../../angles/types';
import type { SolveInput } from '../../types';
import { world } from '../../worlds.testSupport';

function tetrahedronAngle(first: readonly [string, string], second: readonly [string, string]): SolveInput {
  const w = world('tetrahedron', { a: '2' }, []),
    pt = (name: string) => w.points.find((point) => point.name === name)!;
  return { ...w.input, method: 'synthetic', chapter: 'perpendicularity', slots: { l1: first.map(pt), l2: second.map(pt) } };
}
function ready(input: SolveInput): PreparedAngleTask {
  const prepared = prepareAngle('angle-lines', input);
  expect(prepared.status).toBe('ready');
  if (prepared.status !== 'ready') throw Error(prepared.status);
  return prepared;
}
function prove(task: PreparedAngleTask, rules = ANGLE_RULES) {
  const result = solvePreparedAngle(task, { rules });
  expect(result.status).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.value).toEqual({ cosSquared: parseExact('1/4'), cosSign: 1 });
  expect(replay(result.snapshot, result.candidate, result.store, rules, undefined, FIGURE_AUTHORITY, { context: task.context }).ok).toBe(
    true,
  );
  expect(result.derivation.gaps).toEqual([]);
  return result;
}

describe('ordinary structural technique consequences', () => {
  it('publishes the checked tetrahedron common-vertex angle through its owning family', () => {
    const task = ready(tetrahedronAngle(['A', 'B'], ['A', 'C']));
    expect(Object.values(task.incremental!.source.points).every(({ origin }) => origin === 'given')).toBe(true);
    const result = prove(task);
    expect(result.proof.applications.flatMap(({ introduces }) => introduces)).toEqual([]);
    expect(result.proof.applications.some(({ rule }) => rule === 'angle.lines')).toBe(true);
    expect(result.proof.applications.some(({ rule }) => rule === 'angle.equilateral' || rule === 'angle.cosine')).toBe(true);
  });
  it('pays for every original inverse role across bounded work slices without granting coordinate evidence', () => {
    const task = ready(tetrahedronAngle(['A', 'B'], ['A', 'C'])),
      snapshot = task.incremental!.source;
    const inverse = ANGLE_RULES.find(({ id }) => id === 'angle.lines')!.theorem!.inverse!;
    const source = stableKey(snapshot);
    let commonVertex = false;
    for (const budget of [...Array.from({ length: 17 }, (_, at) => at), 32]) {
      let paid = 0,
        lastEmission = 0;
      const cursor = inverse({
        goal: { kind: 'angle', target: task.question.target },
        snapshot: () => snapshot,
        points: () => Object.keys(snapshot.points),
        rules: ANGLE_RULES,
        context: task.context,
        spend: () => (paid < budget ? (++paid, true) : false),
      });
      for (let next = cursor.next(null); !next.done; next = cursor.next(null)) {
        expect(paid).toBeGreaterThan(lastEmission);
        lastEmission = paid;
        if (next.value.kind !== 'row') continue;
        // A proposed common-vertex relation still needs its original ray-angle proof.
        const binding = next.value.obligation.binding;
        if (binding.kind === 'angle.lines') {
          commonVertex = true;
          const rule = ANGLE_RULES.find(({ id }) => id === binding.kind)!;
          expect(rule.check(snapshot, binding, [])).toBeNull();
        }
      }
      expect(paid).toBeLessThanOrEqual(budget);
    }
    expect(commonVertex).toBe(true);
    expect(stableKey(snapshot)).toBe(source);
  });
  it('keeps goal fields and methods inside the owning source-admission boundary', () => {
    const input = tetrahedronAngle(['A', 'B'], ['A', 'C']);
    expect(prepareAngle('angle-lines', { ...input, slots: { ...input.slots, l1: [] } })).toMatchObject({
      status: 'invalid-input',
      reason: 'fields',
    });
    expect(prepareAngle('angle-lines', { ...input, method: 'volume' })).toMatchObject({ status: 'outside-framework', reason: 'method' });
    expect(prepareAngle('angle-lines', { ...input, method: 'coordinate' })).toMatchObject({
      status: 'outside-framework',
      reason: 'method',
    });
  });
  it('checks the original curriculum and theorem registry again during independent replay', () => {
    const task = ready(tetrahedronAngle(['A', 'B'], ['A', 'C'])),
      result = prove(task);
    const context = { ...task.context, curriculum: { provenance: 'explicit' as const, chapters: ['polyhedra' as const] } };
    expect(replay(result.snapshot, result.candidate, result.store, ANGLE_RULES, undefined, FIGURE_AUTHORITY, { context }).ok).toBe(false);
    const root = result.proof.applications.find((app) => app.id === result.proof.root.app)!;
    expect(
      replay(
        result.snapshot,
        result.candidate,
        result.store,
        ANGLE_RULES.filter(({ id }) => id !== root.rule),
        undefined,
        FIGURE_AUTHORITY,
        { context: task.context },
      ).ok,
    ).toBe(false);
  });
  it('keeps checked availability and the answer independent of original registry ordering', () => {
    const input = tetrahedronAngle(['A', 'B'], ['A', 'C']),
      task = ready(input);
    const before = structuredClone(input.scene);
    const first = prove(task),
      reordered = prove(task, [...ANGLE_RULES].reverse());
    expect(reordered.value).toEqual(first.value);
    expect(reordered.solution.answerTex).toBe(first.solution.answerTex);
    expect(input.scene).toEqual(before);
  });
});
