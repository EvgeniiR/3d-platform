/** Construction uses the same checked boundary as area and classification, without opening a metric goal. */
import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { solve } from '../solvers';
import { sectionConstructionGoalPolicy } from './goalPolicy';

describe('ordinary section construction', () => {
  it.each(['2', '4', 'sqrt(2)'])('publishes the complete source triangle at scale %s without a metric continuation', (a) => {
    const scene = templateScene('cube', { a });
    scene.points.forEach((point, at) => {
      point.name = `Teacher${at}`;
    });
    const input = {
      ...assembleSolveInput({ scene, taskKind: 'construct-section', slots: { plane: ['B', 'D', 'A1'] } }),
      method: 'traces' as const,
    };
    const result = solve('construct-section', input);
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Missing checked school construction');
    const { proof, snapshot } = result.diagnostics;
    if (!snapshot) throw Error('Missing construction source');
    expect(sectionConstructionGoalPolicy(snapshot, proof.context).accept(snapshot, proof)).toBe(true);
    const root = proof.applications.find((app) => app.id === proof.root.app)!.outputs[proof.root.output];
    expect(root.kind).toBe('section-boundary');
    expect(proof.applications.some((app) => /^(metric|area|angle)\./.test(app.rule))).toBe(false);
    expect(result.solution.argument).toBe('school');
    expect(result.diagnostics.derivation?.gaps).toEqual([]);
    expect(result.solution.route).toEqual({ kind: 'traces', sections: [] });
    expect(result.solution.answerText).toContain('Teacher');
    expect(result.solution.steps.at(-1)?.lines.join(' ')).toContain(result.solution.answerTex);
  });
});
