import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { application, candidate, ref } from '../claim/core.testSupport';
import { factKey } from '../claim/identity';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { replay } from '../claim/replay';
import { holds } from '../claim/truth';
import type { Claim, RuleBinding } from '../claim/types';
import { definitionRegularBase } from './definitionRegular';
import { createFigureSnapshot, FIGURE_AUTHORITY } from './figureSources';
import { regularInscribedRightAngle } from './regularInscribed';

function fixture(n: number, a = '2', origin = 'vertex') {
  const scene = templateScene('prism', { n: String(n), a, h: '3', origin });
  const cycle = scene.points.slice(0, n).map((point) => point.id);
  return { snapshot: createFigureSnapshot(scene, [], {}, {})!, cycle };
}

describe('right inscribed angles in an admitted regular polygon', () => {
  it('sweeps every diameter and other vertex, both cycle orientations, origins and exact scales', () => {
    for (const n of [4, 6, 8, 12])
      for (const a of ['1/3', '7/2', 'sqrt(2)'])
        for (const origin of ['vertex', 'center']) {
          const f = fixture(n, a, origin);
          for (const cycle of [f.cycle, [...f.cycle.slice(1), f.cycle[0]].reverse()]) {
            const regular: Claim = { kind: 'regular-polygon', cycle };
            for (let i = 0; i < n; i++)
              for (const vertex of cycle) {
                const diameter = [cycle[i], cycle[(i + n / 2) % n]] as const;
                const binding: RuleBinding = { kind: 'regular.inscribed-right-angle', cycle, diameter, vertex };
                const checked = regularInscribedRightAngle.check(f.snapshot, binding, [regular]);
                if (diameter.includes(vertex)) {
                  expect(checked).toBeNull();
                  continue;
                }
                expect(checked).not.toBeNull();
                expect(checked!.introduces).toEqual([]);
                expect(checked!.outputs.map((claim) => claim.kind)).toEqual(['orthogonal-directions', 'angle']);
                for (const claim of checked!.outputs) expect(holds(f.snapshot, claim)).toBe(true);
                expect(regularInscribedRightAngle.check(f.snapshot, binding, [])).toBeNull();
                expect(regularInscribedRightAngle.check(f.snapshot, { ...binding, vertex: `${vertex}1` }, [regular])).toBeNull();
                expect(
                  regularInscribedRightAngle.check(f.snapshot, { ...binding, diameter: [cycle[i], cycle[(i + 1) % n]] }, [regular]),
                ).toBeNull();
              }
          }
        }
  });

  it('requires the admitted cyclic order rather than coordinates, missing premises or duplicate vertices', () => {
    const f = fixture(6);
    const binding: RuleBinding = { kind: 'regular.inscribed-right-angle', cycle: f.cycle, diameter: ['A', 'D'], vertex: 'C' };
    const regular: Claim = { kind: 'regular-polygon', cycle: f.cycle };
    const sourceBinding = { kind: 'definition.regular-base' as const, cycle: f.cycle, source: 'figure' as const };
    const admitted = definitionRegularBase.check(f.snapshot, sourceBinding, [])!;
    const source = application(f.snapshot, sourceBinding, [], admitted.outputs);
    const output = regularInscribedRightAngle.check(f.snapshot, binding, [regular])!;
    const theorem = application(f.snapshot, binding, [ref(source)], output.outputs);
    const graph = candidate([source, theorem]);
    const rules = [definitionRegularBase, regularInscribedRightAngle];
    const fresh = () => structuredClone({ snapshot: f.snapshot, candidate: graph.candidate, store: graph.store });
    const cloned = fresh();
    expect(
      replay(cloned.snapshot, cloned.candidate, cloned.store, rules, undefined, FIGURE_AUTHORITY, { context: PILOT_PROOF_CONTEXT }).ok,
    ).toBe(true);
    const missing = { ...graph.store };
    delete missing[source.id];
    expect(replay(f.snapshot, graph.candidate, missing, rules, undefined, FIGURE_AUTHORITY, { context: PILOT_PROOF_CONTEXT }).ok).toBe(
      false,
    );
    expect(
      replay(f.snapshot, graph.candidate, graph.store, rules, undefined, { validate: () => false }, { context: PILOT_PROOF_CONTEXT }).ok,
    ).toBe(false);
    const crossed = ['A', 'C', 'B', 'D', 'E', 'F'];
    // The regular fact of a different cycle cannot establish this binding's cyclic-order premise.
    expect(regularInscribedRightAngle.check(f.snapshot, { ...binding, cycle: crossed }, [regular])).toBeNull();
    expect(definitionRegularBase.check(f.snapshot, { ...sourceBinding, cycle: crossed }, [])).toBeNull();
    const forgedSource = application(f.snapshot, { ...sourceBinding, cycle: crossed }, [], [{ kind: 'regular-polygon', cycle: crossed }]);
    const forgedTheorem = application(f.snapshot, { ...binding, cycle: crossed }, [ref(forgedSource)], output.outputs);
    const forged = candidate([forgedSource, forgedTheorem]);
    expect(
      replay(f.snapshot, forged.candidate, forged.store, rules, undefined, FIGURE_AUTHORITY, { context: PILOT_PROOF_CONTEXT }).ok,
    ).toBe(false);
    expect(regularInscribedRightAngle.check(f.snapshot, { ...binding, cycle: ['A', 'B', 'C', 'D', 'E', 'E'] }, [regular])).toBeNull();
    for (const n of [3, 5]) {
      const cycle = Array.from({ length: n }, (_, i) => String.fromCharCode(65 + i));
      expect(regularInscribedRightAngle.check(f.snapshot, { ...binding, cycle }, [{ kind: 'regular-polygon', cycle }])).toBeNull();
    }
  });

  it('charges and deterministically bounds its proposals without introducing points', () => {
    const f = fixture(12);
    const claims: Claim[] = [
      { kind: 'regular-polygon', cycle: f.cycle },
      { kind: 'on-line', point: 'A', line: ['A', 'B'] },
    ];
    for (const budget of [0, 1, 7, 1000]) {
      const run = (reverse: boolean) => {
        let spent = 0;
        const facts = (reverse ? [...claims].reverse() : claims).map((claim) => ({ key: factKey(claim), claim }));
        const proposals = [...regularInscribedRightAngle.propose({ snapshot: f.snapshot, facts, spend: () => ++spent <= budget })];
        expect(spent).toBeLessThanOrEqual(budget + 1);
        expect(proposals.length).toBeLessThanOrEqual(60);
        if (budget === 1000) expect(proposals).toHaveLength(60);
        return proposals;
      };
      expect(run(false)).toEqual(run(true));
    }
    expect(regularInscribedRightAngle).toMatchObject({ family: 'planimetry', chapter: 'planimetry', cost: 1 });
  });
});
