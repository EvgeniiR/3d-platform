import { expect, it } from 'vitest';
import { parseExact } from '../math/parse';
import { radEq } from '../math/rad';
import { addPoint } from '../model/sceneObjects';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { templateScene } from '../test/scenes';
import type { RouteCode } from './routes';
import { solve } from './solvers';

it('carries a checked median crossing to the target side along the given direction', () => {
  let scene = templateScene('tetrahedron', { a: '7/2' });
  scene = addPoint(scene, { name: 'U', role: 'aux', def: { kind: 'ratio', a: 'C', b: 'B', m: '3', n: '3' } }).scene;
  scene = addPoint(scene, { name: 'V', role: 'aux', def: { kind: 'midpoint', a: 'D', b: 'B' } }).scene;
  const taskKind = 'segment-plane-ratio';
  const route: RouteCode = { kind: 'traces', sections: [['A', 'C', 'V']] };
  const faces: RouteCode = { kind: 'traces', sections: [] };
  for (const method of ['synthetic', 'traces'] as const) {
    const reversed = method === 'traces';
    const input = assembleSolveInput({
      scene,
      taskKind,
      slots: {
        plane: { form: 'parallel-line', refs: reversed ? ['U', 'D', 'V', 'A'] : ['D', 'U', 'A', 'V'] },
        from: [reversed ? 'C' : 'A'],
        to: [reversed ? 'A' : 'C'],
      },
    });
    const outcome = solve(taskKind, { ...input, method, route });
    if (!outcome.ok || outcome.diagnostics?.kind !== 'semantic-proof')
      throw Error(`Expected a checked median transfer (${method}): ${JSON.stringify(outcome.search)}`);
    expect(outcome.solution.route, JSON.stringify(outcome.solution.routes)).toEqual(route);
    expect(outcome.solution.routes?.map(({ code }) => code)).toContainEqual(faces);
    expect(outcome.solution.answerTex).toMatch(reversed ? /= 2:1$/ : /= 1:2$/);
    const rules = outcome.diagnostics.proof.applications.map(({ rule }) => rule);
    expect(rules).toEqual(
      expect.arrayContaining([
        'centre.medians-nonparallel',
        'centre.medians-cross',
        'construction.parallel-intersection',
        'section.thales',
      ]),
    );
    expect(rules).not.toContain('section.menelaus');
    expect(rules).not.toContain('section.thales-converse');
    expect(outcome.diagnostics.derivation?.gaps).toEqual([]);
    const automatic = solve(taskKind, { ...input, method });
    expect(automatic.ok && automatic.solution.route).toEqual(route);
    expect(automatic.ok && automatic.solution.steps).toHaveLength(2);
    if (!automatic.ok || automatic.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a checked default route');
    const { proof } = automatic.diagnostics;
    const ratio = proof.applications.find(({ id }) => id === proof.root.app)?.outputs[proof.root.output];
    expect(ratio?.kind === 'length-ratio-sq' && radEq(ratio.value, parseExact(reversed ? '4' : '1/4'))).toBe(true);
    expect(automatic.solution.routes?.[0]).toMatchObject({ code: route, cost: proof.quality?.cost ?? proof.cost });
  }
});
