import { describe, expect, it } from 'vitest';
import { application, fixed, ref, world, q, R, X, Y } from './core.testSupport';
import { auxiliaryId, freezeSnapshot } from './identity';
import { checkedProofQuality } from './proofQuality';
import { PILOT_PROOF_CONTEXT as context } from './policy';
import { checkedTeachingQuality } from './teachingQuality';
import { metricPythagoras } from '../rules/pilotMetric';
import { constructionMidpoint } from '../rules/pilotSquarePyramid';
import { areaRightTriangle } from '../rules/triangleArea';
import { sectionAreaFan } from '../rules/sectionAreas';
import { metricEqualSegment } from '../rules/parallelTransport';
import type { Application, Claim, ProofSnapshot, ReplayedProof, RuleRegistry } from './types';

/** Small hand-built DAGs: the features must not depend on the legal order of the applications. */
const snapshot: ProofSnapshot = freezeSnapshot({
  ...world(),
  sources: {
    a: { claim: R, origin: { kind: 'template', clause: 'stated-edge' } },
    b: { claim: X, origin: { kind: 'template', clause: 'stated-edge' } },
    c: { claim: Y, origin: { kind: 'template', clause: 'stated-edge' } },
  },
});
const seed = { ...metricPythagoras, id: 'source.admit' as const, family: 'definition' as const, cost: 0 };
const registry: RuleRegistry = [seed, metricPythagoras, areaRightTriangle, sectionAreaFan, metricEqualSegment];
const right: Claim = { kind: 'orthogonal-directions', first: ['A', 'B'], second: ['A', 'C'] };
const given = application(snapshot, { kind: 'source.admit', source: 'a' }, [], [R, X, right, Y]);
const area = (third: 'C' | 'D', slot: 1 | 3) =>
  application(
    snapshot,
    { kind: 'area.right-triangle', triangle: ['A', 'B', third], rightVertex: 'A' },
    [ref(given, 2), ref(given, 0), ref(given, slot)],
    [{ kind: 'triangle-area-sq', triangle: ['A', 'B', third], value: q('1/4') }],
  );
const fan = (parts: readonly Application[], cycle: readonly string[]) =>
  application(
    snapshot,
    {
      kind: 'section.area-fan',
      cycle: cycle as never,
      triangles: parts.map((p) => (p.outputs[0] as never as { triangle: never }).triangle),
    },
    parts.map((p) => ref(p)),
    [{ kind: 'polygon-area-sq', cycle: cycle as never, value: q('1') }],
  );
function proofOf(apps: readonly Application[], root: Application): ReplayedProof {
  return {
    snapshot: snapshot.id,
    root: ref(root),
    applications: apps,
    context,
    cost: apps.length,
    points: {},
    quality: checkedProofQuality(snapshot, { applications: apps, root: ref(root), context }, registry),
  };
}
/** Every legal topological order must yield the same features and signature. */
function orders(apps: readonly Application[], root: Application) {
  const found: ReturnType<typeof checkedTeachingQuality>[] = [];
  const visit = (prefix: Application[], remaining: Application[]) => {
    if (!remaining.length) return void found.push(checkedTeachingQuality(snapshot, proofOf(prefix, root), registry));
    for (const next of remaining)
      if (next.premises.every((p) => prefix.some((a) => a.id === p.app)))
        visit(
          [...prefix, next],
          remaining.filter((a) => a !== next),
        );
  };
  visit([], [...apps]);
  expect(found.length).toBeGreaterThan(0);
  for (const quality of found) {
    expect(quality.features).toEqual(found[0].features);
    expect(quality.signature).toBe(found[0].signature);
  }
  return { quality: found[0], count: found.length };
}

describe('teaching features of small DAGs are order independent and coherent', () => {
  it('counts a lemma shared by two consumers once, in the ideas and in the arithmetic', () => {
    const abc = area('C', 1),
      abd = area('D', 3);
    const single = orders([given, abc], abc).quality;
    const both = orders([given, abc, abd, fan([abc, abd], ['A', 'B', 'C', 'D'])], fan([abc, abd], ['A', 'B', 'C', 'D']));
    expect(both.quality.sharedApplications).toBeGreaterThan(single.sharedApplications);
    // The shared given stays one application: two triangles cost less than twice the single triangle.
    expect(both.quality.features.arithmetic).toBeLessThan(2 * single.features.arithmetic + both.quality.arithmetic.work);
    expect(both.quality.unknown).toEqual([]);
  });

  it('keeps unrelated repeated techniques as separate ideas until a comparison joins them', () => {
    const abc = area('C', 1),
      abd = area('D', 3);
    const apart = orders([given, abc, abd], abd).quality;
    expect(apart.motifs.filter((m) => m.idea === 'area')).toHaveLength(2);
    const joined = fan([abc, abd], ['A', 'B', 'C', 'D']);
    const together = orders([given, abc, abd, joined], joined).quality;
    expect(together.motifs.filter((m) => m.idea === 'area').map((m) => m.events.length)).toContain(2);
    expect(together.features.ideas).toBeLessThan(apart.features.ideas + 2);
  });

  it('groups transitively only along real dependencies, never across unrelated techniques', () => {
    const abc = area('C', 1),
      abd = area('D', 3);
    const pyth = application(
      snapshot,
      { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' },
      [ref(given, 2), ref(given, 0), ref(given, 1)],
      [{ kind: 'length-sq', segment: ['B', 'C'], value: q('2') }],
    );
    const joined = fan([abc, abd], ['A', 'B', 'C', 'D']);
    const quality = orders([given, abc, abd, pyth, joined], joined).quality;
    const ideas = quality.motifs.map((m) => m.idea);
    // The Pythagorean theorem is not absorbed into the area comparison that does not use it.
    expect(ideas.filter((idea) => idea === 'right-triangle')).toHaveLength(1);
    // The two triangle areas are one idea; the fan that sums them is its own technique.
    expect(ideas.filter((idea) => idea === 'area')).toHaveLength(2);
    expect(
      quality.motifs
        .filter((m) => m.idea === 'area')
        .map((m) => m.events.length)
        .sort(),
    ).toEqual([1, 2]);
    expect(quality.motifs.find((m) => m.idea === 'right-triangle')!.applications).toEqual([pyth.id]);
  });

  it('accounts for every consumed output of a multi-output application', () => {
    const abc = area('C', 1);
    const one = checkedTeachingQuality(snapshot, proofOf([given, abc], abc), registry);
    const wider = application(
      snapshot,
      { kind: 'area.right-triangle', triangle: ['A', 'B', 'D'], rightVertex: 'A' },
      [ref(given, 2), ref(given, 0), ref(given, 3)],
      [{ kind: 'triangle-area-sq', triangle: ['A', 'B', 'D'], value: q('1/4') }],
    );
    const both = checkedTeachingQuality(snapshot, proofOf([given, abc, wider], wider), registry);
    // `given` produces four claims; consuming more of them can only add work, never remove it.
    expect(both.features.arithmetic).toBeGreaterThanOrEqual(one.features.arithmetic);
    expect(both.events.length).toBeGreaterThan(one.events.length);
  });

  it('treats a scalar transfer as part of the idea it moves, not as a new idea of its own', () => {
    const equal: Claim = { kind: 'equal-directed-segments', first: ['A', 'B'], second: ['C', 'D'] };
    const source = application(snapshot, { kind: 'source.admit', source: 'a' }, [], [R, equal]);
    const moved = application(
      snapshot,
      { kind: 'metric.equal-segment', first: ['A', 'B'], second: ['C', 'D'] },
      [ref(source, 1), ref(source, 0)],
      [{ kind: 'length-sq', segment: ['C', 'D'], value: R.kind === 'length-sq' ? R.value : q('1') }],
    );
    const quality = orders([source, moved], moved).quality;
    expect(quality.events.map((e) => e.technique)).toEqual(['metric.equal-segment']);
    expect(quality.features.ideas).toBe(1);
  });

  it('keeps two constructions of coinciding points distinct', () => {
    const square = freezeSnapshot({
      points: { A: fixed(0, 0, 0), B: fixed(1, 0, 0), C: fixed(1, 1, 0), D: fixed(0, 1, 0) },
      planes: { base: { triple: ['A', 'B', 'C'] } },
      sources: {},
      reservedNames: [],
    });
    const ac = { kind: 'midpoint' as const, a: 'A', b: 'C' },
      bd = { kind: 'midpoint' as const, a: 'B', b: 'D' };
    const points = {
      ...square.points,
      [auxiliaryId(ac)]: { origin: 'auxiliary' as const, definition: ac },
      [auxiliaryId(bd)]: { origin: 'auxiliary' as const, definition: bd },
    };
    const both = freezeSnapshot({ ...square, points });
    const first = application(
      both,
      { kind: 'construction.midpoint', point: auxiliaryId(ac), a: 'A', b: 'C' },
      [],
      [{ kind: 'division', point: auxiliaryId(ac), a: 'A', b: 'C', t: q('1/2') }],
      [auxiliaryId(ac)],
    );
    const second = application(
      both,
      { kind: 'construction.midpoint', point: auxiliaryId(bd), a: 'B', b: 'D' },
      [],
      [{ kind: 'division', point: auxiliaryId(bd), a: 'B', b: 'D', t: q('1/2') }],
      [auxiliaryId(bd)],
    );
    const rules: RuleRegistry = [constructionMidpoint];
    const apps = [first, second];
    const proof: ReplayedProof = {
      snapshot: both.id,
      root: ref(second),
      applications: apps,
      context,
      cost: 2,
      points: {},
      quality: checkedProofQuality(both, { applications: apps, root: ref(second), context }, rules),
    };
    const quality = checkedTeachingQuality(both, proof, rules);
    expect(quality.events.filter((event) => event.idea === 'construction')).toHaveLength(2);
    expect(quality.motifs.filter((motif) => motif.idea === 'construction')).toHaveLength(2);
  });
});
