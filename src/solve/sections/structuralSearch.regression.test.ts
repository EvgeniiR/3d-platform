import { application, ref } from '../claim/core.testSupport';
import { factKey } from '../claim/identity';
import { replay } from '../claim/replay';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { sectionGoalPolicy } from './goalPolicy';
import type { Application, Claim } from '../claim/types';
import { SECTION_RULES } from './registry';
import { describe, expect, it } from 'vitest';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { solve } from '../solvers';

describe('bounded public structural section arguments', () => {
  it.each([['school-tetrahedron-midpoint-square-section', 62]] as const)(
    'retains lower-work checked structural reasoning for %s',
    (id, baselineCost) => {
      const task = findLibraryTask(id)!;
      const source = loadLibraryTask(task);
      if (!source.ok) throw Error(source.error);
      const input = {
        ...assembleSolveInput({ scene: source.loaded.scene, taskKind: task.kind, slots: source.loaded.slots }),
        method: 'synthetic' as const,
      };
      const result = solve(task.kind, input);
      expect(
        result.ok,
        !result.ok
          ? JSON.stringify(
              result.search?.status === 'searched'
                ? {
                    outcome: result.search.outcome,
                    reason: result.search.reason,
                    attempts: result.search.attempts.map((a) => ({
                      id: a.id,
                      outcome: a.outcome,
                      caps: a.stats.caps,
                      limits: a.allocatedLimits,
                      stats: a.stats,
                    })),
                  }
                : result.search,
            )
          : '',
      ).toBe(true);
      if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a replayed school certificate');
      const proof = result.diagnostics.proof;
      if (task.kind === 'section') {
        expect(proof.applications.some((app) => app.rule === 'relation.equidistant-axis')).toBe(true);
        expect(proof.applications.some((app) => app.rule === 'parallel.perpendicular-transfer')).toBe(true);
        expect(result.solution.steps.flatMap((step) => step.lines).join('')).not.toContain('k_{MP_{1},KN}');
      }
      if (task.kind === 'section-kind') {
        const sourceSnapshot = result.diagnostics.snapshot;
        if (!sourceSnapshot) throw Error('Missing original checked source snapshot');
        const snapshot = sourceSnapshot;
        const options = { context: proof.context, goalPolicy: sectionGoalPolicy(snapshot, proof.context) };
        expect(
          replay(
            snapshot,
            { root: proof.root, applications: proof.applications.map((a) => a.id) },
            Object.fromEntries(proof.applications.map((a) => [a.id, a])),
            SECTION_RULES,
            { auxiliaries: 8, goalCorners: snapshot.section!.goalCorners.length },
            SECTION_AUTHORITY,
            options,
          ).ok,
        ).toBe(true);
        const changed = proof.applications.find((a) => a.rule === 'metric.congruent-right-triangles')!;
        const alternatives: Claim[] = [
          { kind: 'equal-length', first: ['A', 'C'], second: ['B1', 'D1'] },
          { kind: 'equal-length', first: ['B', 'D'], second: ['A1', 'C1'] },
        ];
        const forged = alternatives.find((c) => factKey(c) !== factKey(changed.outputs[0]))!;
        const original = new Map(proof.applications.map((a) => [a.id, a])),
          rewritten = new Map<string, Application>();
        function rewrite(id: string): Application {
          const known = rewritten.get(id);
          if (known) return known;
          const app = original.get(id)!;
          const replacement = application(
            snapshot,
            app.binding,
            app.premises.map((r) => ref(rewrite(r.app), r.output)),
            app.id === changed.id ? [forged] : app.outputs,
            app.introduces,
          );
          rewritten.set(id, replacement);
          return replacement;
        }
        const root = rewrite(proof.root.app);
        expect(
          replay(
            snapshot,
            { root: ref(root, proof.root.output), applications: [...rewritten.values()].map((a) => a.id) },
            Object.fromEntries([...rewritten.values()].map((a) => [a.id, a])),
            SECTION_RULES,
            { auxiliaries: 8, goalCorners: snapshot.section!.goalCorners.length },
            SECTION_AUTHORITY,
            options,
          ).ok,
        ).toBe(false);
      }
      expect(proof.quality!.cost).toBeLessThan(baselineCost);
    },
  );
  it('uses the checked equilateral consequence for the native face-diagonal angle', () => {
    const task = findLibraryTask('cube-face-diagonals')!;
    const source = loadLibraryTask(task);
    if (!source.ok) throw Error(source.error);
    const result = solve(task.kind, {
      ...assembleSolveInput({ scene: source.loaded.scene, taskKind: task.kind, slots: source.loaded.slots }),
      method: 'synthetic',
    });
    expect(result.ok).toBe(true);
    if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Missing checked school proof');
    expect(result.diagnostics.proof.applications.some((app) => app.rule === 'metric.pythagoras')).toBe(false);
    expect(result.solution.steps.map((step) => step.note).join(' ')).toMatch(/диагонали равных квадратов|diagonals of congruent squares/u);
    expect(result.diagnostics.proof.applications.some((a) => a.rule === 'angle.equilateral')).toBe(true);
    expect(result.diagnostics.proof.applications.some((a) => a.rule === 'angle.cosine')).toBe(false);
    expect(
      result.solution.steps.some(({ cues }) =>
        cues.some((cue) => cue.kind === 'segment' && /^(B₁D₁|D₁B₁)$/u.test(cue.label ?? '')),
      ),
    ).toBe(true);
  });
});
