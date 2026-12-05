import { describe, expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { radEq, radMul } from '../../math/rad';
import { templateScene } from '../../test/scenes';
import { application, candidate, ref } from '../claim/core.testSupport';
import { factKey, freezeSnapshot } from '../claim/identity';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { replay } from '../claim/replay';
import { holds } from '../claim/truth';
import type { Application, Claim, EvidenceRef, ProofSnapshot, RuleBinding, RuleSpec } from '../claim/types';
import { definitionRegularBase } from './definitionRegular';
import { createFigureSnapshot, FIGURE_AUTHORITY } from './figureSources';
import { line } from './pilotIncidence';
import { sourceAdmit } from './pilotSources';
import { regularCentre, regularRadius } from './regularMetric';
import { regularCentralAngle, regularChord } from './regularPolygon';
import { regularShortChordFrame, regularShortChords } from './regularShortChords';

function fixture(n: number, a = '2', origin = 'vertex') {
  const scene = templateScene('prism', { n: String(n), a, h: '3', origin });
  const cycle = scene.points.slice(0, n).map((point) => point.id);
  scene.points.push({ id: 'O', name: 'O', role: 'aux', def: { kind: 'midpoint', a: cycle[0], b: cycle[n / 2] } });
  scene.points.push({ id: 'SideMidpoint', name: 'SideMidpoint', role: 'aux', def: { kind: 'midpoint', a: cycle[0], b: cycle[1] } });
  const snapshot = createFigureSnapshot(scene, ['O', 'SideMidpoint'], {}, {})!;
  const regular: Claim = { kind: 'regular-polygon', cycle };
  const division = snapshot.sources['definition.O'].claim;
  const centre: Claim = { kind: 'polygon-centre', cycle, point: 'O' };
  const side = Object.values(snapshot.sources)
    .map((entry) => entry.claim)
    .find((claim) => claim.kind === 'length-sq' && factKey(claim) === factKey({ ...claim, segment: line(cycle[0], cycle[1]) }))!;
  return { snapshot, cycle, regular, division, centre, side };
}
function checked(rule: RuleSpec, snapshot: ProofSnapshot, binding: RuleBinding, premises: readonly Claim[]) {
  const output = rule.check(snapshot, binding, premises);
  expect(output, binding.kind).not.toBeNull();
  for (const claim of output!.outputs) expect(holds(snapshot, claim), factKey(claim)).toBe(true);
  for (let i = 0; i < premises.length; i++)
    expect(
      rule.check(
        snapshot,
        binding,
        premises.filter((_claim, at) => at !== i),
      ),
      `${binding.kind}: missing ${i}`,
    ).toBeNull();
  return output!.outputs[0];
}

describe('regular central angles and derived radii/chords', () => {
  it('proves the three alternate short chords from one side across scales and cyclic orders', () => {
    for (const length of ['1/3', '2', 'sqrt(3)']) {
      const f = fixture(6, length);
      for (const cycle of [f.cycle, [...f.cycle.slice(1), f.cycle[0]].reverse()])
        for (const start of cycle.slice(0, 2)) {
          const binding = { kind: 'regular.hexagon-short-chords' as const, cycle, start };
          const frame = regularShortChordFrame(binding)!;
          const side = Object.values(f.snapshot.sources)
            .map(({ claim }) => claim)
            .find((claim) => claim.kind === 'length-sq' && factKey(claim) === factKey({ ...claim, segment: frame.side }))!;
          const outputs = regularShortChords.check(f.snapshot, binding, [f.regular, side])?.outputs ?? [];
          expect(outputs).toHaveLength(3);
          expect(new Set(outputs.map(factKey)).size).toBe(3);
          expect(outputs.every((claim) => holds(f.snapshot, claim))).toBe(true);
          expect(regularShortChords.check(f.snapshot, binding, [side])).toBeNull();
          expect(regularShortChords.check(f.snapshot, binding, [f.regular])).toBeNull();
        }
    }
  });

  it('derives n8/12 radii from a proved centre, adjacent angle and independently admitted side over exact scales and origins', () => {
    for (const n of [8, 12])
      for (const a of ['1/3', '2', 'sqrt(3)'])
        for (const origin of ['vertex', 'center']) {
          const f = fixture(n, a, origin);
          checked(regularCentre, f.snapshot, { kind: 'regular.centre', cycle: f.cycle, centre: 'O' }, [f.regular, f.division]);
          const angle = checked(
            regularCentralAngle,
            f.snapshot,
            { kind: 'regular.central-angle', cycle: f.cycle, centre: 'O', first: f.cycle[0], second: f.cycle[1] },
            [f.regular, f.centre],
          );
          const radius = checked(regularRadius, f.snapshot, { kind: 'regular.radius', cycle: f.cycle, centre: 'O', vertex: f.cycle[0] }, [
            f.regular,
            f.centre,
            angle,
            f.side,
          ]);
          expect(radius.kind).toBe('length-sq');
          if (radius.kind === 'length-sq')
            expect(radEq(radius.value, radMul(radMul(q(a), q(a)), q(n === 8 ? '(2+sqrt(2))/2' : '2+sqrt(3)')))).toBe(true);
          const midpoint = f.snapshot.sources['definition.SideMidpoint'].claim;
          const withMidpoint = regularRadius.check(
            f.snapshot,
            { kind: 'regular.radius', cycle: f.cycle, centre: 'O', vertex: f.cycle[0], sideMidpoint: 'SideMidpoint' },
            [f.regular, f.centre, midpoint, angle, f.side],
          );
          expect(withMidpoint).not.toBeNull();
          expect(withMidpoint!.outputs).toHaveLength(3);
          withMidpoint!.outputs.forEach((claim) => expect(holds(f.snapshot, claim)).toBe(true));
          // A side cannot stand in for the prior radius, even when the carrier is relabelled.
          const chordBinding = { kind: 'regular.chord' as const, cycle: f.cycle, centre: 'O', first: f.cycle[0], second: f.cycle[1] };
          expect(regularChord.check(f.snapshot, chordBinding, [f.regular, f.centre, angle, f.side])).toBeNull();
        }
  });

  it('keeps every central chord and its signed angle exact under cyclic reversal and rotation', () => {
    for (const n of [8, 12]) {
      const f = fixture(n);
      const adjacent = checked(
        regularCentralAngle,
        f.snapshot,
        { kind: 'regular.central-angle', cycle: f.cycle, centre: 'O', first: f.cycle[0], second: f.cycle[1] },
        [f.regular, f.centre],
      );
      for (const reversed of [false, true]) {
        const rotated = [...f.cycle.slice(1), f.cycle[0]],
          cycle = reversed ? rotated.reverse() : rotated;
        for (let i = 0; i < n; i++) {
          const radius = checked(regularRadius, f.snapshot, { kind: 'regular.radius', cycle: f.cycle, centre: 'O', vertex: cycle[i] }, [
            f.regular,
            f.centre,
            adjacent,
            f.side,
          ]);
          for (let j = i + 1; j < n; j++) {
            const binding = { cycle, centre: 'O', first: cycle[i], second: cycle[j] };
            const angle = checked(regularCentralAngle, f.snapshot, { kind: 'regular.central-angle', ...binding }, [f.regular, f.centre]);
            checked(regularChord, f.snapshot, { kind: 'regular.chord', ...binding }, [f.regular, f.centre, angle, radius]);
            if (angle.kind !== 'angle') throw new Error('Angle expected');
            expect(angle.value.cosSign).toBe(j - i === n / 4 || j - i === (3 * n) / 4 ? 0 : j - i > n / 4 && j - i < (3 * n) / 4 ? -1 : 1);
          }
        }
      }
      const crossed = [...f.cycle];
      [crossed[1], crossed[2]] = [crossed[2], crossed[1]];
      expect(
        regularCentralAngle.check(
          f.snapshot,
          { kind: 'regular.central-angle', cycle: crossed, centre: 'O', first: crossed[0], second: crossed[1] },
          [
            { kind: 'regular-polygon', cycle: crossed },
            { kind: 'polygon-centre', cycle: crossed, point: 'O' },
          ],
        ),
      ).toBeNull();
    }
  });

  it('replays a side-to-radius-to-chord chain and rejects a metric with its source ancestry removed', () => {
    for (const n of [8, 12]) {
      const f = fixture(n),
        apps: Application[] = [],
        evidence = new Map<string, EvidenceRef>();
      const add = (rule: RuleSpec, binding: RuleBinding, premises: readonly Claim[]) => {
        const result = rule.check(f.snapshot, binding, premises);
        if (!result) throw new Error(`Rejected ${binding.kind}`);
        const refs = premises.map((claim) => {
          const found = evidence.get(factKey(claim));
          if (!found) throw new Error(`Missing ${factKey(claim)}`);
          return found;
        });
        const app = application(f.snapshot, binding, refs, result.outputs, result.introduces);
        apps.push(app);
        result.outputs.forEach((claim, at) => evidence.set(factKey(claim), ref(app, at)));
        return result.outputs[0];
      };
      const source = Object.entries(f.snapshot.sources).find(([, entry]) => factKey(entry.claim) === factKey(f.side))![0];
      add(sourceAdmit, { kind: 'source.admit', source }, []);
      add(sourceAdmit, { kind: 'source.admit', source: 'definition.O' }, []);
      add(definitionRegularBase, { kind: 'definition.regular-base', source: 'figure', cycle: f.cycle }, []);
      add(regularCentre, { kind: 'regular.centre', cycle: f.cycle, centre: 'O' }, [f.regular, f.division]);
      const adjacent = add(
        regularCentralAngle,
        { kind: 'regular.central-angle', cycle: f.cycle, centre: 'O', first: f.cycle[0], second: f.cycle[1] },
        [f.regular, f.centre],
      );
      const radius = add(regularRadius, { kind: 'regular.radius', cycle: f.cycle, centre: 'O', vertex: f.cycle[0] }, [
        f.regular,
        f.centre,
        adjacent,
        f.side,
      ]);
      const angle = add(
        regularCentralAngle,
        { kind: 'regular.central-angle', cycle: f.cycle, centre: 'O', first: f.cycle[0], second: f.cycle[3] },
        [f.regular, f.centre],
      );
      add(regularChord, { kind: 'regular.chord', cycle: f.cycle, centre: 'O', first: f.cycle[0], second: f.cycle[3] }, [
        f.regular,
        f.centre,
        angle,
        radius,
      ]);
      const rules = [sourceAdmit, definitionRegularBase, regularCentre, regularCentralAngle, regularRadius, regularChord];
      const graph = candidate(apps);
      expect(
        replay(f.snapshot, graph.candidate, graph.store, rules, undefined, FIGURE_AUTHORITY, { context: PILOT_PROOF_CONTEXT }).ok,
      ).toBe(true);
      const { [apps[0].id]: _removed, ...withoutSide } = graph.store;
      expect(
        replay(f.snapshot, graph.candidate, withoutSide, rules, undefined, FIGURE_AUTHORITY, { context: PILOT_PROOF_CONTEXT }).ok,
      ).toBe(false);
    }
  });

  it('charges finite candidate enumeration and preserves bounded choices under record reordering', () => {
    const f = fixture(12);
    const angle = checked(
      regularCentralAngle,
      f.snapshot,
      { kind: 'regular.central-angle', cycle: f.cycle, centre: 'O', first: f.cycle[0], second: f.cycle[3] },
      [f.regular, f.centre],
    );
    const adjacent = checked(
      regularCentralAngle,
      f.snapshot,
      { kind: 'regular.central-angle', cycle: f.cycle, centre: 'O', first: f.cycle[0], second: f.cycle[1] },
      [f.regular, f.centre],
    );
    const radius = checked(regularRadius, f.snapshot, { kind: 'regular.radius', cycle: f.cycle, centre: 'O', vertex: f.cycle[0] }, [
      f.regular,
      f.centre,
      adjacent,
      f.side,
    ]);
    const secondRadius = checked(regularRadius, f.snapshot, { kind: 'regular.radius', cycle: f.cycle, centre: 'O', vertex: f.cycle[3] }, [
      f.regular,
      f.centre,
      adjacent,
      f.side,
    ]);
    checked(regularChord, f.snapshot, { kind: 'regular.chord', cycle: f.cycle, centre: 'O', first: f.cycle[0], second: f.cycle[3] }, [
      f.regular,
      f.centre,
      angle,
      secondRadius,
    ]);
    const claims = [f.regular, f.centre, angle, radius];
    for (const rule of [regularCentralAngle, regularChord])
      for (const limit of [0, 5, 12, 30]) {
        const enumerate = (reverse: boolean) => {
          let spent = 0;
          const { id: _id, ...data } = f.snapshot;
          const snapshot = reverse
            ? freezeSnapshot({ ...data, points: Object.fromEntries(Object.entries(data.points).reverse()) })
            : f.snapshot;
          const facts = (reverse ? [...claims].reverse() : claims).map((claim) => ({ key: factKey(claim), claim }));
          const proposals = [...rule.propose({ snapshot, facts, spend: () => ++spent <= limit })];
          expect(spent).toBeLessThanOrEqual(limit + 1);
          return proposals;
        };
        expect(enumerate(false)).toEqual(enumerate(true));
      }
  });
});
