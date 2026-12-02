import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { application, candidate, ref } from '../claim/core.testSupport';
import { factKey, freezeSnapshot } from '../claim/identity';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { replay } from '../claim/replay';
import { holds, resolvePoint } from '../claim/truth';
import { vLenSq, vSub } from '../../math/vec3';
import type { Claim, RuleBinding, RuleSpec } from '../claim/types';
import { createFigureSnapshot, FIGURE_AUTHORITY } from './figureSources';
import { definitionRegularBase } from './definitionRegular';
import { sourceAdmit } from './pilotSources';
import { regularCentre } from './regularMetric';
import { regularDiameter, regularDiameterIncidence, regularHexagonDiameter } from './regularDiameter';

function fixture(n: number, a = '2', origin = 'vertex') {
  const scene = templateScene('prism', { n: String(n), a, h: '3', origin });
  const cycle = scene.points.slice(0, n).map((point) => point.id);
  scene.points.push({
    id: 'TeacherCentre',
    name: 'Teacher centre',
    role: 'aux',
    def: { kind: 'midpoint', a: cycle[1], b: cycle[1 + n / 2] },
  });
  const snapshot = createFigureSnapshot(scene, ['TeacherCentre'], {}, {})!;
  const premises: Claim[] = [
    { kind: 'regular-polygon', cycle },
    { kind: 'polygon-centre', cycle, point: 'TeacherCentre' },
  ];
  return { snapshot, cycle, premises };
}

describe('regular diameter incidence', () => {
  it('proves exactly antipodal membership over even cycles, scales, origins and orientations', () => {
    for (const n of [4, 6, 8, 12])
      for (const scale of ['1/3', 'sqrt(2)'])
        for (const origin of ['vertex', 'center']) {
          const f = fixture(n, scale, origin);
          for (const cycle of [f.cycle, [...f.cycle.slice(1), f.cycle[0]].reverse()])
            for (let i = 0; i < n; i++) {
              const binding: RuleBinding = {
                kind: 'regular.diameter-incidence',
                cycle,
                centre: 'TeacherCentre',
                diameter: [cycle[i], cycle[(i + n / 2) % n]],
              };
              const checked = regularDiameterIncidence.check(f.snapshot, binding, f.premises);
              expect(checked).not.toBeNull();
              expect(checked!.outputs).toHaveLength(1);
              expect(checked!.introduces).toEqual([]);
              expect(checked!.outputs[0].kind).toBe('on-line');
              expect(holds(f.snapshot, checked!.outputs[0])).toBe(true);
              for (let missing = 0; missing < 2; missing++)
                expect(
                  regularDiameterIncidence.check(
                    f.snapshot,
                    binding,
                    f.premises.filter((_, i) => i !== missing),
                  ),
                ).toBeNull();
              expect(
                regularDiameterIncidence.check(f.snapshot, { ...binding, diameter: [cycle[i], cycle[(i + 1) % n]] }, f.premises),
              ).toBeNull();
            }
        }
  });
  it('replays through the paid centre and rejects a coincident point without centre ancestry', () => {
    const f = fixture(6),
      apps: ReturnType<typeof application>[] = [];
    const add = (rule: RuleSpec, binding: RuleBinding, parents: readonly ReturnType<typeof ref>[] = []) => {
      const premises = parents.map((p) => apps.find((app) => app.id === p.app)!.outputs[p.output]);
      const result = rule.check(f.snapshot, binding, premises)!;
      expect(result).not.toBeNull();
      const app = application(f.snapshot, binding, parents, result.outputs, result.introduces);
      apps.push(app);
      return app;
    };
    const regular = add(definitionRegularBase, { kind: 'definition.regular-base', cycle: f.cycle, source: 'figure' });
    const division = add(sourceAdmit, { kind: 'source.admit', source: 'definition.TeacherCentre' });
    const centre = add(regularCentre, { kind: 'regular.centre', cycle: f.cycle, centre: 'TeacherCentre' }, [ref(regular), ref(division)]);
    add(
      regularDiameterIncidence,
      { kind: 'regular.diameter-incidence', cycle: f.cycle, centre: 'TeacherCentre', diameter: [f.cycle[0], f.cycle[3]] },
      [ref(regular), ref(centre)],
    );
    const graph = candidate(apps),
      rules = [definitionRegularBase, sourceAdmit, regularCentre, regularDiameterIncidence];
    expect(replay(f.snapshot, graph.candidate, graph.store, rules, undefined, FIGURE_AUTHORITY, { context: PILOT_PROOF_CONTEXT }).ok).toBe(
      true,
    );
    for (const removed of [regular, division, centre]) {
      const store = { ...graph.store };
      delete store[removed.id];
      expect(replay(f.snapshot, graph.candidate, store, rules, undefined, FIGURE_AUTHORITY, { context: PILOT_PROOF_CONTEXT }).ok).toBe(
        false,
      );
    }
    const { id: _, ...data } = f.snapshot;
    const alien = freezeSnapshot({
      ...data,
      points: { ...data.points, Coincident: { origin: 'given', definition: data.points.TeacherCentre.definition } },
    });
    expect(
      regularDiameterIncidence.check(
        alien,
        { kind: 'regular.diameter-incidence', cycle: f.cycle, centre: 'Coincident', diameter: [f.cycle[0], f.cycle[3]] },
        f.premises,
      ),
    ).toBeNull();
  });
  it('charges bounded antipodal proposals and remains deterministic under fact order', () => {
    const f = fixture(12);
    for (const budget of [0, 1, 7, 100]) {
      const run = (reverse: boolean) => {
        let spent = 0;
        const facts = (reverse ? [...f.premises].reverse() : f.premises).map((claim) => ({ key: factKey(claim), claim }));
        const proposals = [...regularDiameterIncidence.propose({ snapshot: f.snapshot, facts, spend: () => ++spent <= budget })];
        expect(spent).toBeLessThanOrEqual(budget + 1);
        expect(proposals.length).toBeLessThanOrEqual(6);
        if (budget === 100) expect(proposals).toHaveLength(6);
        return proposals;
      };
      expect(run(false)).toEqual(run(true));
    }
    expect(regularDiameterIncidence).toMatchObject({ cost: 0, family: 'definition', chapter: 'planimetry', print: 'inline' });
  });
});

describe('regular diameter length', () => {
  it('reads the antipodal hexagon chord from any proved side without a centre construction', () => {
    const {
      snapshot,
      cycle,
      premises: [regular],
    } = fixture(6);
    for (let at = 0; at < cycle.length; at++) {
      const side = [cycle[at], cycle[(at + 1) % cycle.length]] as const;
      const diameter = [cycle[at], cycle[(at + 3) % cycle.length]] as const;
      const length: Claim = {
        kind: 'length-sq',
        segment: side,
        value: vLenSq(vSub(resolvePoint(snapshot, side[0])!, resolvePoint(snapshot, side[1])!)),
      };
      const binding = { kind: 'regular.hexagon-diameter' as const, cycle, diameter, side };
      const checked = regularHexagonDiameter.check(snapshot, binding, [regular, length]);
      expect(checked?.outputs).toHaveLength(1);
      expect(holds(snapshot, checked!.outputs[0])).toBe(true);
      expect(regularHexagonDiameter.check(snapshot, binding, [length])).toBeNull();
      expect(regularHexagonDiameter.check(snapshot, { ...binding, diameter: side }, [regular, length])).toBeNull();
      expect(regularHexagonDiameter.check(snapshot, { ...binding, side: diameter }, [regular, length])).toBeNull();
    }
  });

  it('uses one proved radius for every antipodal segment and rejects adjacent vertices or a missing premise', () => {
    for (const n of [4, 6, 8, 12]) {
      const f = fixture(n);
      for (let at = 0; at < n; at++) {
        const diameter = [f.cycle[at], f.cycle[(at + n / 2) % n]] as const;
        const radius: Claim = {
          kind: 'length-sq',
          segment: ['TeacherCentre', diameter[0]],
          value: vLenSq(vSub(resolvePoint(f.snapshot, diameter[0])!, resolvePoint(f.snapshot, 'TeacherCentre')!)),
        };
        const binding = { kind: 'regular.diameter' as const, cycle: f.cycle, centre: 'TeacherCentre', diameter };
        const premises = [...f.premises, radius];
        const checked = regularDiameter.check(f.snapshot, binding, premises);
        expect(checked?.outputs).toHaveLength(1);
        expect(holds(f.snapshot, checked!.outputs[0])).toBe(true);
        for (let missing = 0; missing < premises.length; missing++)
          expect(
            regularDiameter.check(
              f.snapshot,
              binding,
              premises.filter((_, index) => index !== missing),
            ),
          ).toBeNull();
        expect(regularDiameter.check(f.snapshot, { ...binding, diameter: [f.cycle[at], f.cycle[(at + 1) % n]] }, premises)).toBeNull();
      }
    }
  });
});
