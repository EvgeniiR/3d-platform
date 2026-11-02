import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { parseExact } from '../../math/parse';
import { radAdd, radSquare } from '../../math/rad';
import { factKey } from '../claim/identity';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { replayOrdinaryAcyclicProgram as replay } from '../claim/replay';
import { solveOrdinaryFixture } from '../claim/ordinaryFixture.testSupport';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { definitionBox } from '../rules/definitionBoxPrism';
import { sourceAdmit } from '../rules/pilotSources';
import { metricPythagoras } from '../rules/pilotMetric';

describe('theorem closure from figure definitions', () => {
  it('derives unplanned face diagonals over exact dimensions without any recipe bindings', () => {
    const registry = [sourceAdmit, definitionBox, metricPythagoras];
    for (const a of ['1/3', '2', 'sqrt(2)'])
      for (const b of ['1/2', '3']) {
        const snapshot = createFigureSnapshot(templateScene('box', { a, b, c: '4' }), [], {}, {})!;
        // Neither a geometric configuration nor a Pythagorean binding is proposed by a planner.
        const rules = registry;
        const found = solveOrdinaryFixture({
          snapshot,
          rules,
          root: { kind: 'length-sq', segment: ['A', 'C'] },
          authority: FIGURE_AUTHORITY,
          context: PILOT_PROOF_CONTEXT,
          goal: (claim) => claim.kind === 'length-sq' && factKey(claim) === factKey({ ...claim, segment: ['A', 'C'] }),
        });
        expect(found.status, `${a}, ${b}`).toBe('proved');
        if (found.status !== 'proved') continue;
        const root = found.store[found.candidate.root.app];
        expect(root.rule).toBe('metric.pythagoras');
        expect(root.outputs[found.candidate.root.output]).toEqual({
          kind: 'length-sq',
          segment: ['A', 'C'],
          value: radAdd(radSquare(parseExact(a)), radSquare(parseExact(b))),
        });
        expect(found.proof.applications.some((app) => app.rule === 'definition.box')).toBe(true);
        expect(replay(found.snapshot, found.candidate, found.store, registry, {}, FIGURE_AUTHORITY, { context: PILOT_PROOF_CONTEXT }).ok).toBe(
          true,
        );
      }
  });
});
