import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { auxiliaryId } from '../claim/identity';
import { application, candidate, ref } from '../claim/core.testSupport';
import { factKey } from '../claim/identity';
import { replay } from '../claim/replay';
import { holds } from '../claim/truth';
import type { Claim } from '../claim/types';
import { regularCentre } from './regularMetric';
import { constructionMidpoint } from './pilotSquarePyramid';
import { regularHexagonCentreDirections } from './regularHexagon';
import { definitionRegularBase } from './definitionRegular';
import { createFigureSnapshot, FIGURE_AUTHORITY } from './figureSources';
import { regularHexagonDirections } from './regularHexagon';

describe('regular hexagon directed chord theorem', () => {
  it('sweeps scale, base, cyclic order and reversal with independent exact truth and replay', () => {
    for (const scale of ['1/3', 'sqrt(2)', '7']) {
      const base = createFigureSnapshot(templateScene('prism', { n: '6', a: scale, h: '5' }), [], {}, {})!;
      if (base.figure?.kind !== 'regular-prism') throw Error('Expected regular prism');
      for (const original of [base.figure.bottom, base.figure.top])
        for (let start = 0; start < 6; start++)
          for (const direction of [1, -1]) {
            const cycle = original.map((_, i) => original[(start + direction * i + 6) % 6]);
            const premise: Claim = { kind: 'regular-polygon', cycle };
            const binding = { kind: 'regular.hexagon-directions', cycle } as const;
            const conclusion = regularHexagonDirections.check(base, binding, [premise]);
            expect(conclusion).not.toBeNull();
            conclusion!.outputs.forEach((claim) => expect(holds(base, claim), factKey(claim)).toBe(true));
            const definition = { kind: 'definition.regular-base', source: 'figure', cycle: original } as const;
            const given = application(base, definition, [], definitionRegularBase.check(base, definition, [])!.outputs);
            const at = given.outputs.findIndex((claim) => factKey(claim) === factKey(premise));
            expect(at).toBeGreaterThanOrEqual(0);
            const derived = application(base, binding, [ref(given, at)], conclusion!.outputs);
            expect(
              replay(
                base,
                candidate([given, derived], derived).candidate,
                { [given.id]: given, [derived.id]: derived },
                [definitionRegularBase, regularHexagonDirections],
                undefined,
                FIGURE_AUTHORITY,
                { context: { method: 'synthetic', chapter: 'planimetry', allowBeyondSyllabus: false } },
              ),
            ).toMatchObject({ ok: true });
            expect(regularHexagonDirections.check(base, binding, [])).toBeNull();
          }
    }
  });

  it('retains the constructed centre and proves every diameter bisection and side-radius direction', () => {
    for (const scale of ['1/3', 'sqrt(2)', '7']) {
      const scene = templateScene('prism', { n: '6', a: scale, h: '5' });
      const initial = createFigureSnapshot(scene, [], {}, {})!;
      if (initial.figure?.kind !== 'regular-prism') throw Error('Expected regular prism');
      const cycle = initial.figure.bottom;
      const definition = { kind: 'midpoint', a: cycle[0], b: cycle[3] } as const;
      const centre = auxiliaryId(definition);
      const snapshot = createFigureSnapshot(scene, [], {}, { [centre]: { origin: 'auxiliary', definition, preferredName: 'O' } })!;
      const baseBinding = { kind: 'definition.regular-base', source: 'figure', cycle } as const;
      const base = application(snapshot, baseBinding, [], definitionRegularBase.check(snapshot, baseBinding, [])!.outputs);
      const midpointBinding = { kind: 'construction.midpoint', point: centre, a: definition.a, b: definition.b } as const;
      const midpoint = application(snapshot, midpointBinding, [], constructionMidpoint.check(snapshot, midpointBinding, [])!.outputs, [
        centre,
      ]);
      const regularIndex = base.outputs.findIndex((c) => c.kind === 'regular-polygon');
      const centreBinding = { kind: 'regular.centre', cycle, centre } as const;
      const inputs = [base.outputs[regularIndex], midpoint.outputs[0]];
      const centreApp = application(
        snapshot,
        centreBinding,
        [ref(base, regularIndex), ref(midpoint)],
        regularCentre.check(snapshot, centreBinding, inputs)!.outputs,
      );
      const at = centreApp.outputs.findIndex((c) => c.kind === 'polygon-centre');
      const binding = { kind: 'regular.hexagon-centre-directions', cycle, centre } as const;
      const result = regularHexagonCentreDirections.check(snapshot, binding, [base.outputs[regularIndex], centreApp.outputs[at]])!;
      expect(result).not.toBeNull();
      result.outputs.forEach((claim) => expect(holds(snapshot, claim), factKey(claim)).toBe(true));
      const final = application(snapshot, binding, [ref(base, regularIndex), ref(centreApp, at)], result.outputs);
      const proof = candidate([base, midpoint, centreApp, final]);
      expect(
        replay(
          snapshot,
          proof.candidate,
          proof.store,
          [definitionRegularBase, constructionMidpoint, regularCentre, regularHexagonCentreDirections],
          undefined,
          FIGURE_AUTHORITY,
          { context: { method: 'synthetic', chapter: 'planimetry', allowBeyondSyllabus: false } },
        ),
      ).toMatchObject({ ok: true });
      expect(regularHexagonCentreDirections.check(snapshot, binding, [base.outputs[regularIndex]])).toBeNull();
    }
  });

  it('rejects a non-hexagon, repeated vertices and a changed cyclic premise', () => {
    const base = createFigureSnapshot(templateScene('prism', { n: '6', a: '2', h: '5' }), [], {}, {})!;
    if (base.figure?.kind !== 'regular-prism') throw Error('Expected regular prism');
    const cycle = base.figure.bottom,
      premise: Claim = { kind: 'regular-polygon', cycle };
    for (const invalid of [cycle.slice(0, 4), [cycle[0], ...cycle.slice(0, 5)], [cycle[0], cycle[2], cycle[1], ...cycle.slice(3)]])
      expect(regularHexagonDirections.check(base, { kind: 'regular.hexagon-directions', cycle: invalid }, [premise])).toBeNull();
  });
});
