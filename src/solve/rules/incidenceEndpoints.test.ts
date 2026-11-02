import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { parseExact } from '../../math/parse';
import { application, candidate, ref } from '../claim/core.testSupport';
import { factKey, freezeSnapshot } from '../claim/identity';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { replay } from '../claim/replay';
import type { Application, Claim, LineRef, RuleBinding, RuleSpec, RuleView } from '../claim/types';
import { createFigureSnapshot, FIGURE_AUTHORITY } from './figureSources';
import { incidenceAffine, incidenceDefinition } from './pilotIncidence';
import { sourceAdmit } from './pilotSources';
import { distanceToLine } from './distanceReadings';

function fixture(t: string) {
  const scene = templateScene('cube', { a: '3/2' });
  scene.points.push({ id: 'P', name: 'P', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t } });
  return createFigureSnapshot(scene, ['P'], { base: { triple: ['A', 'B', 'C'] } }, {})!;
}
describe('authored endpoint incidence without aliasing', () => {
  it('replays the applicable endpoint on another carrier, while preserving the selected point ID', () => {
    for (const [t, endpoint, carrier] of [
      ['0', 'A', ['A', 'D']],
      ['1', 'B', ['B', 'C']],
    ] as const) {
      const snapshot = fixture(t),
        apps: Application[] = [];
      const add = (rule: RuleSpec, binding: RuleBinding, references: ReturnType<typeof ref>[] = []) => {
        const inputs = references.map((reference) => apps.find((app) => app.id === reference.app)!.outputs[reference.output]);
        const checked = rule.check(snapshot, binding, inputs);
        expect(checked).not.toBeNull();
        const app = application(snapshot, binding, references, checked!.outputs, checked!.introduces);
        apps.push(app);
        return app;
      };
      const division = add(sourceAdmit, { kind: 'source.admit', source: 'definition.P' });
      const member = add(incidenceDefinition, { kind: 'incidence.definition', point: endpoint, carrier: { kind: 'line', line: carrier } });
      const binding = { kind: 'incidence.affine', point: 'P', carrier: { kind: 'line', line: carrier } } as const;
      const result = add(incidenceAffine, binding, [ref(division), ref(member)]);
      expect(result.outputs).toEqual([{ kind: 'on-line', point: 'P', line: carrier }]);
      expect(incidenceAffine.check(snapshot, binding, [member.outputs[0]])).toBeNull();
      expect(incidenceAffine.check(snapshot, binding, [division.outputs[0]])).toBeNull();
      expect(
        incidenceAffine.check(snapshot, binding, [
          division.outputs[0],
          { kind: 'on-line', point: endpoint === 'A' ? 'B' : 'A', line: carrier },
        ]),
      ).toBeNull();
      expect(incidenceAffine.check(snapshot, binding, [division.outputs[0], member.outputs[0], member.outputs[0]])).toBeNull();
      add(distanceToLine, { kind: 'distance.to-line', point: 'P', line: carrier, foot: 'P' }, [ref(result)]);
      const graph = candidate(apps),
        rules = [sourceAdmit, incidenceDefinition, incidenceAffine, distanceToLine];
      const checked = replay(snapshot, graph.candidate, graph.store, rules, undefined, FIGURE_AUTHORITY, { context: PILOT_PROOF_CONTEXT });
      expect(checked.ok).toBe(true);
      expect(apps.at(-1)!.outputs[0]).toEqual({ kind: 'distance-to-line-sq', point: 'P', line: carrier, value: parseExact('0') });
      const { [division.id]: _removed, ...missingDivision } = graph.store;
      expect(
        replay(snapshot, graph.candidate, missingDivision, rules, undefined, FIGURE_AUTHORITY, { context: PILOT_PROOF_CONTEXT }).ok,
      ).toBe(false);
    }
  });

  it('selects the division supported by the requested carrier from the actual union of checked facts', () => {
    const scene = templateScene('cube', { a: '2' });
    scene.points.push({ id: 'O', name: 'O', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'C' } });
    const snapshot = createFigureSnapshot(scene, ['O'], { diagonal: { triple: ['A', 'C', 'A1'] } }, {})!;
    const ac: Claim = { kind: 'division', point: 'O', a: 'A', b: 'C', t: parseExact('1/2') };
    const bd: Claim = { kind: 'division', point: 'O', a: 'B', b: 'D', t: parseExact('1/2') };
    const bindings: Extract<RuleBinding, { kind: 'incidence.affine' }>[] = [
      { kind: 'incidence.affine', point: 'O', carrier: { kind: 'line', line: ['A', 'C'] } },
      { kind: 'incidence.affine', point: 'O', carrier: { kind: 'line', line: ['B', 'D'] } },
      { kind: 'incidence.affine', point: 'O', carrier: { kind: 'plane', plane: 'diagonal' } },
    ];
    const premises = bindings.map((binding, i): Claim[] => {
      const division = i === 1 ? bd : ac;
      return [
        division,
        ...[division.a, division.b].map((point): Claim =>
          binding.carrier.kind === 'line'
            ? { kind: 'on-line', point, line: binding.carrier.line }
            : { kind: 'in-plane', point, plane: binding.carrier.plane },
        ),
      ];
    });
    for (const facts of [premises.flat(), premises.flat().reverse()]) {
      const proposals = [
        ...bindings.flatMap((binding) => [
          ...incidenceAffine.boundDiscovery!.propose(
            { snapshot, facts: facts.map((claim) => ({ key: factKey(claim), claim })), spend: () => true },
            binding,
          ),
        ]),
      ];
      for (let i = 0; i < bindings.length; i++) {
        expect(proposals).toContainEqual({ binding: bindings[i], premises: premises[i].map(factKey) });
        expect(incidenceAffine.check(snapshot, bindings[i], premises[i])).not.toBeNull();
        for (let omitted = 0; omitted < premises[i].length; omitted++)
          expect(
            incidenceAffine.check(
              snapshot,
              bindings[i],
              premises[i].filter((_, at) => at !== omitted),
            ),
          ).toBeNull();
      }
    }
  });

  it('keeps the exact old three-premise endpoint schema and rejects unrelated extra facts', () => {
    for (const t of ['0', '1']) {
      const snapshot = fixture(t),
        carrier: LineRef = ['A', 'B'];
      const division = snapshot.sources['definition.P'].claim;
      const first: Claim = { kind: 'on-line', point: 'A', line: carrier },
        second: Claim = { kind: 'on-line', point: 'B', line: carrier };
      const binding = { kind: 'incidence.affine', point: 'P', carrier: { kind: 'line', line: carrier } } as const;
      expect(incidenceAffine.check(snapshot, binding, [division, first, second])).not.toBeNull();
      expect(incidenceAffine.check(snapshot, binding, [division, t === '0' ? first : second])).not.toBeNull();
      expect(
        incidenceAffine.check(snapshot, binding, [division, first, second, { kind: 'in-plane', point: 'A', plane: 'base' }]),
      ).toBeNull();
      const source = application(snapshot, { kind: 'source.admit', source: 'definition.P' }, [], [division]);
      const memberships = [first, second].map((claim) =>
        application(snapshot, { kind: 'incidence.definition', point: claim.point, carrier: { kind: 'line', line: carrier } }, [], [claim]),
      );
      const affine = application(
        snapshot,
        binding,
        [ref(source), ...memberships.map((app) => ref(app))],
        [{ kind: 'on-line', point: 'P', line: carrier }],
      );
      const graph = candidate([source, ...memberships, affine]);
      expect(
        replay(snapshot, graph.candidate, graph.store, [sourceAdmit, incidenceDefinition, incidenceAffine], undefined, FIGURE_AUTHORITY, {
          context: PILOT_PROOF_CONTEXT,
        }).ok,
      ).toBe(true);
    }
  });

  it('reuses immutable definition roles while new auxiliary witnesses activate their ordered ports', () => {
    const { id: _id, ...base } = fixture('1/3');
    const snapshot = freezeSnapshot({
      ...base,
      points: { ...base.points, H: { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'A', b: 'B' } } },
      planes: { ...base.planes, cut: { triple: ['H', 'C', 'C1'] } },
    });
    const witness: Claim = { kind: 'division', point: 'H', a: 'A', b: 'B', t: parseExact('1/2') };
    const added = { claim: witness, key: factKey(witness) };
    const readFacts = [added].filter((entry) => incidenceDefinition.theorem!.reads!.includes(entry.claim.kind));
    const run = (delta: boolean) => [
      ...incidenceDefinition.propose({ snapshot, facts: readFacts, ...(delta ? { changedFacts: readFacts } : {}), spend: () => true }),
    ];
    const full = run(false),
      delta = run(true);
    expect(delta).toEqual(full.filter((proposal) => proposal.premises.includes(added.key)));
    expect(delta.length).toBeGreaterThan(0);
    for (const proposal of delta)
      expect(
        incidenceDefinition.check(
          snapshot,
          proposal.binding,
          proposal.premises.map(() => witness),
        ),
      ).not.toBeNull();
    const { id: _nextId, ...next } = snapshot;
    const extended = freezeSnapshot({ ...next, planes: { ...next.planes, other: { triple: ['A', 'D', 'D1'] } } });
    expect(
      [...incidenceDefinition.propose({ snapshot: extended, facts: [added], spend: () => true })].some(
        (proposal) =>
          proposal.binding.kind === 'incidence.definition' &&
          proposal.binding.carrier.kind === 'plane' &&
          proposal.binding.carrier.plane === 'other',
      ),
    ).toBe(true);
  });
  it('adds charged endpoint carrier proposals without changing nonendpoint enumeration', () => {
    for (const t of ['0', '1/3']) {
      const snapshot = fixture(t);
      const claims: Claim[] = [
        snapshot.sources['definition.P'].claim,
        { kind: 'on-line', point: 'A', line: ['A', 'B'] },
        { kind: 'on-line', point: 'B', line: ['A', 'B'] },
        { kind: 'on-line', point: 'A', line: ['A', 'D'] },
      ];
      let spent = 0;
      const view: RuleView = {
        snapshot,
        facts: claims.map((claim) => ({ key: factKey(claim), claim })),
        requestedLines: [['A', 'D']],
        spend: () => {
          spent++;
          return true;
        },
      };
      const proposals = [...incidenceAffine.propose(view)];
      if (t === '0') {
        expect(proposals).toContainEqual({
          binding: { kind: 'incidence.affine', point: 'P', carrier: { kind: 'line', line: ['A', 'D'] } },
          premises: [factKey(claims[0]), factKey(claims[3])],
        });
        expect(spent).toBeGreaterThan(claims.length);
      } else {
        expect(proposals).toHaveLength(1);
        expect(proposals[0].premises).toEqual(claims.slice(0, 3).map(factKey));
        expect(spent).toBe(2);
      }
    }
  });
});
