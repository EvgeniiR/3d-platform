import { describe, expect, it } from 'vitest';
import { parseExact as n } from '../../math/parse';
import { auxiliaryId, factKey, freezeSnapshot } from '../claim/identity';
import { replayOrdinaryAcyclicProgram as replay } from '../claim/replay';
import { solveOrdinaryFixture } from '../claim/ordinaryFixture.testSupport';
import { holds } from '../claim/truth';
import type { Claim, PointRecord, ProofSnapshot, RuleBinding, RuleSpec } from '../claim/types';
import { v3 } from '../../math/vec3';
import { incidenceTranslationDirection, projectionCommonFoot } from './lateralFaces';
import { orthogonal } from './pilotIncidence';
import { constructionTranslation } from './translation';

const context = { chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false } as const;
const source: RuleSpec = {
  id: 'source.admit',
  revision: 1,
  cost: 0,
  family: 'definition',
  chapter: 'foundations',
  print: 'inline',
  *propose(view) {
    for (const source of Object.keys(view.snapshot.sources).sort()) {
      if (!view.spend()) return;
      yield { binding: { kind: 'source.admit', source }, premises: [] };
    }
  },
  check(snapshot, binding, premises) {
    if (binding.kind !== 'source.admit' || premises.length) return null;
    const entry = snapshot.sources[binding.source];
    return entry && holds(snapshot, entry.claim) ? { outputs: [entry.claim], introduces: [] } : null;
  },
};
const fixed = (x: string, y: string, z = '0'): PointRecord => ({
  origin: 'given',
  definition: { kind: 'fixed', position: v3(n(x), n(y), n(z)) },
});
function seeded(snapshot: ProofSnapshot, premises: readonly Claim[]): ProofSnapshot {
  return freezeSnapshot({
    ...snapshot,
    sources: Object.fromEntries(
      premises.map((claim, at) => [String(at), { claim, origin: { kind: 'template' as const, clause: 'test-stated-premise' } }]),
    ),
  });
}
function assertObligations(rule: RuleSpec, snapshot: ProofSnapshot, binding: RuleBinding, premises: readonly Claim[]) {
  const checked = rule.check(snapshot, binding, premises);
  expect(checked).not.toBeNull();
  expect(checked!.introduces).toEqual([]);
  checked!.outputs.forEach((claim) => expect(holds(snapshot, claim)).toBe(true));
  premises.forEach((_, at) =>
    expect(
      rule.check(
        snapshot,
        binding,
        premises.filter((_, i) => i !== at),
      ),
    ).toBeNull(),
  );
  return checked!.outputs;
}

/** A translation of O by the vector AB, and a plane through O containing a line PQ parallel to AB. */
const definition = { kind: 'translation', origin: 'O', from: 'A', to: 'B' } as const;
function translated(slope = '0') {
  const point = auxiliaryId(definition);
  const snapshot = freezeSnapshot({
    points: {
      O: fixed('0', '3'),
      A: fixed('0', '0'),
      B: fixed('2', '0'),
      P: fixed('0', '5', '1'),
      Q: fixed('2', slope === '0' ? '5' : '6', '1'),
      [point]: { origin: 'auxiliary', definition },
    },
    planes: { other: { triple: ['O', 'P', 'Q'] } },
    sources: {},
    reservedNames: [],
  });
  const equality: Claim = { kind: 'equal-directed-segments', first: ['O', point], second: ['A', 'B'] };
  const parallel: Claim = { kind: 'parallel-directions', first: ['A', 'B'], second: ['P', 'Q'] };
  const members = ['O', 'P', 'Q'].map((id): Claim => ({ kind: 'in-plane', point: id, plane: 'other' }));
  const binding: RuleBinding = {
    kind: 'incidence.translation-direction',
    point,
    origin: 'O',
    from: 'A',
    to: 'B',
    along: ['P', 'Q'],
    plane: 'other',
  };
  return { snapshot, point, equality, parallel, members, binding };
}

describe('incidence.translation-direction', () => {
  it('puts the translated point in the plane only from the directed definition, the parallel line and the memberships', () => {
    const f = translated();
    const [claim] = assertObligations(incidenceTranslationDirection, f.snapshot, f.binding, [f.equality, f.parallel, ...f.members]);
    expect(claim).toEqual({ kind: 'in-plane', point: f.point, plane: 'other' });
  });
  it('accepts the equal directed segment as the parallel relation and either orientation of the line', () => {
    const f = translated();
    const equal: Claim = { kind: 'equal-directed-segments', first: ['A', 'B'], second: ['P', 'Q'] };
    const binding = { ...f.binding, along: ['P', 'Q'] } as RuleBinding;
    expect(incidenceTranslationDirection.check(f.snapshot, binding, [f.equality, equal, ...f.members])).not.toBeNull();
  });
  it('fails closed on a misidentified point, a zero direction, a line outside the plane and a missing plane', () => {
    const f = translated();
    const facts = [f.equality, f.parallel, ...f.members];
    expect(incidenceTranslationDirection.check(f.snapshot, { ...f.binding, point: 'O' } as RuleBinding, facts)).toBeNull();
    expect(incidenceTranslationDirection.check(f.snapshot, { ...f.binding, from: 'B', to: 'A' } as RuleBinding, facts)).toBeNull();
    expect(incidenceTranslationDirection.check(f.snapshot, { ...f.binding, along: ['P', 'P'] } as RuleBinding, facts)).toBeNull();
    expect(incidenceTranslationDirection.check(f.snapshot, { ...f.binding, plane: 'absent' } as RuleBinding, facts)).toBeNull();
  });
  it('finds and independently replays the membership of a constructed translation', () => {
    const f = translated();
    const snapshot = seeded(f.snapshot, [f.parallel, ...f.members]);
    const authority = { validate: (actual: ProofSnapshot) => actual.id === snapshot.id };
    const rules = [source, constructionTranslation, incidenceTranslationDirection];
    const root = { kind: 'in-plane', point: f.point, plane: 'other' } as const;
    const goal = (claim: Claim) => claim.kind === 'in-plane' && claim.point === f.point && claim.plane === 'other';
    const found = solveOrdinaryFixture({ snapshot, rules, authority, context, goal, root });
    expect(found.status).toBe('proved');
    if (found.status !== 'proved') return;
    expect(found.proof.applications.map((app) => app.rule)).toEqual(
      expect.arrayContaining(['construction.translation', 'incidence.translation-direction']),
    );
    expect(replay(snapshot, found.candidate, found.store, rules, undefined, authority, { context }).ok).toBe(true);
    for (let missing = 0; missing < 4; missing++) {
      const incomplete = seeded(
        f.snapshot,
        [f.parallel, ...f.members].filter((_, at) => at !== missing),
      );
      expect(
        solveOrdinaryFixture({ snapshot: incomplete, rules, authority: { validate: (s) => s.id === incomplete.id }, context, goal, root })
          .status,
      ).not.toBe('proved');
    }
  });
});

/** A and C at equal distances from S and B: the same foot H on the line SB. */
function symmetric(cz = '2', bc = 'same') {
  const snapshot = freezeSnapshot({
    points: { S: fixed('0', '0'), B: fixed('4', '0'), A: fixed('1', '2'), C: fixed('1', '0', cz), H: fixed('1', '0') },
    planes: {},
    sources: {},
    reservedNames: [],
  });
  const length = (a: string, b: string, value: string): Claim => ({ kind: 'length-sq', segment: a < b ? [a, b] : [b, a], value: n(value) });
  const carrier = ['B', 'S'] as const;
  const foot: Claim = { kind: 'foot-line', point: 'A', line: carrier, foot: 'H' };
  const premises = [
    foot,
    length('B', 'A', '13'),
    length('B', 'C', bc === 'same' ? '13' : '14'),
    length('S', 'A', '5'),
    length('S', 'C', '5'),
    length('A', 'H', '4'),
  ];
  const binding: RuleBinding = { kind: 'projection.common-foot', point: 'C', other: 'A', line: carrier, foot: 'H' };
  return { snapshot, premises, binding, carrier };
}

describe('projection.common-foot', () => {
  it('gives the second point the foot of the first when both distances to the ends agree', () => {
    const f = symmetric();
    const outputs = assertObligations(projectionCommonFoot, f.snapshot, f.binding, f.premises);
    expect(outputs).toEqual([
      { kind: 'foot-line', point: 'C', line: f.carrier, foot: 'H' },
      orthogonal(['C', 'H'], f.carrier),
      { kind: 'length-sq', segment: ['C', 'H'], value: n('4') },
    ]);
  });
  it('refuses unequal distances, the same point, a point on the line and a foot that is not the first point’s', () => {
    const f = symmetric();
    const unequal = symmetric('2', 'different');
    expect(projectionCommonFoot.check(unequal.snapshot, unequal.binding, unequal.premises)).toBeNull();
    expect(projectionCommonFoot.check(f.snapshot, { ...f.binding, point: 'A' } as RuleBinding, f.premises)).toBeNull();
    expect(projectionCommonFoot.check(f.snapshot, { ...f.binding, point: 'S' } as RuleBinding, f.premises)).toBeNull();
    expect(projectionCommonFoot.check(f.snapshot, { ...f.binding, foot: 'S' } as RuleBinding, f.premises)).toBeNull();
  });
  it('finds and independently replays the common foot; every premise is necessary', () => {
    const f = symmetric();
    const snapshot = seeded(f.snapshot, f.premises);
    const authority = { validate: (actual: ProofSnapshot) => actual.id === snapshot.id };
    const rules = [source, projectionCommonFoot];
    const root = projectionCommonFoot.check(f.snapshot, f.binding, f.premises)!.outputs[0];
    const goal = (claim: Claim) => claim.kind === 'foot-line' && claim.point === 'C';
    const found = solveOrdinaryFixture({ snapshot, rules, authority, context, goal, root });
    expect(found.status).toBe('proved');
    if (found.status !== 'proved') return;
    expect(replay(snapshot, found.candidate, found.store, rules, undefined, authority, { context }).ok).toBe(true);
    for (let missing = 0; missing < f.premises.length; missing++) {
      const incomplete = seeded(
        f.snapshot,
        f.premises.filter((_, at) => at !== missing),
      );
      expect(
        solveOrdinaryFixture({ snapshot: incomplete, rules, authority: { validate: (s) => s.id === incomplete.id }, context, goal, root })
          .status,
      ).not.toBe('proved');
    }
    expect(factKey(f.premises[0])).toBeTruthy();
  });
});
