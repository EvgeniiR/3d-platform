import { describe, expect, it } from 'vitest';
import { application, ref, world, q, R, X } from './core.testSupport';
import { freezeSnapshot } from './identity';
import { PILOT_PROOF_CONTEXT as context } from './policy';
import { checkedProofQuality } from './proofQuality';
import { domainWeights, enrolledObjective, TEACHING_ENROLLMENT, TEACHING_DOMAINS, withTeachingActivation } from './teachingEnrollment';
import { teachingObjective, TEACHING_OBJECTIVE_VERSION, type TeachingObjectivePlan } from './teachingObjective';
import { SECTION_TEACHING_WEIGHTS, TEACHING_WEIGHTS } from './teachingQuality';
import { metricPythagoras } from '../rules/pilotMetric';
import { areaRightTriangle } from '../rules/triangleArea';
import { sectionAreaFan } from '../rules/sectionAreas';
import type { Application, ReplayedProof, RuleRegistry, RuleSpec } from './types';

function fixture(rule: 'area.right-triangle' | 'area.unpriced' = 'area.right-triangle') {
  const snapshot = freezeSnapshot({
    ...world(),
    sources: {
      a: { claim: R, origin: { kind: 'template', clause: 'stated-edge' } },
      b: { claim: X, origin: { kind: 'template', clause: 'stated-edge' } },
    },
  });
  const given = application(
    snapshot,
    { kind: 'source.admit', source: 'a' },
    [],
    [R, X, { kind: 'orthogonal-directions', first: ['A', 'B'], second: ['A', 'C'] }],
  );
  const base = application(
    snapshot,
    { kind: 'area.right-triangle', triangle: ['A', 'B', 'C'], rightVertex: 'A' },
    [ref(given, 2), ref(given, 0), ref(given, 1)],
    [{ kind: 'triangle-area-sq', triangle: ['A', 'B', 'C'], value: q('1/4') }],
  );
  const computed = { ...base, rule: rule as Application['rule'] };
  const seed = { ...metricPythagoras, id: 'source.admit' as const, family: 'definition' as const, cost: 0 };
  const registry: RuleRegistry = [
    seed,
    metricPythagoras,
    areaRightTriangle,
    { ...areaRightTriangle, id: 'area.unpriced' as RuleSpec['id'] },
    sectionAreaFan,
  ];
  const apps = [given, computed];
  const proof: ReplayedProof = {
    snapshot: snapshot.id,
    root: ref(computed),
    applications: apps,
    context,
    cost: 1,
    points: {},
    quality: checkedProofQuality(snapshot, { applications: apps, root: ref(computed), context }, registry),
  };
  return { snapshot, proof, registry };
}

describe('shared teaching objective', () => {
  const plan = (f: ReturnType<typeof fixture>, id = 'only', goal = 'goal-a'): TeachingObjectivePlan => ({
    id,
    snapshot: f.snapshot,
    goalPolicy: { id: goal, accept: () => true },
  });

  it('prices a measured proof with the shared weights and keeps rating independent of the registry subset the engine passes', () => {
    const f = fixture();
    const objective = teachingObjective({ context, registry: f.registry, plans: [plan(f)] });
    const full = objective.rank({ id: 'only', snapshot: f.snapshot }, f.proof, f.registry);
    const focused = objective.rank({ id: 'only', snapshot: f.snapshot }, f.proof, []);
    expect(full).toMatchObject({ measured: true });
    expect(focused).toBe(full);
    expect(objective.id).toBe(TEACHING_OBJECTIVE_VERSION);
    expect(objective.measurement?.()).toMatchObject({ rated: 1, measured: 1, unmeasured: 0, rejected: 0 });
  });
  it('caches by plan, goal obligations, snapshot and checked proof, and by nothing a rendering could change', () => {
    const f = fixture();
    const calls: string[] = [];
    const rating = (plans: readonly TeachingObjectivePlan[]) =>
      teachingObjective({
        context,
        registry: f.registry,
        plans,
        admits: (owner) => (calls.push(owner.id + ':' + owner.goalPolicy?.id), true),
      });
    const shared = rating([plan(f, 'first'), plan(f, 'second')]);
    shared.rank({ id: 'first', snapshot: f.snapshot }, f.proof, f.registry);
    shared.rank({ id: 'first', snapshot: f.snapshot }, f.proof, f.registry);
    shared.rank({ id: 'second', snapshot: f.snapshot }, f.proof, f.registry);
    expect(calls).toEqual(['first:goal-a', 'second:goal-a']);
    // Same plan id, another goal obligation: a separate objective instance never shares the cache of the first.
    const other = rating([plan(f, 'first', 'goal-b')]);
    other.rank({ id: 'first', snapshot: f.snapshot }, f.proof, f.registry);
    expect(calls.at(-1)).toBe('first:goal-b');
    expect(calls).toHaveLength(3);
  });
  it('rejects a candidate of no competing plan, of another snapshot, of another context or one the caller cannot publish', () => {
    const f = fixture();
    const objective = teachingObjective({ context, registry: f.registry, plans: [plan(f)] });
    const rejected = (value: unknown) => (value && typeof value === 'object' && 'rejected' in value ? String(value.rejected) : '');
    expect(rejected(objective.rank({ id: 'stranger', snapshot: f.snapshot }, f.proof, f.registry))).toContain('no competing plan');
    const elsewhere = freezeSnapshot({ ...world(), sources: {}, reservedNames: [] });
    expect(rejected(objective.rank({ id: 'only', snapshot: elsewhere }, f.proof, f.registry))).toContain('no competing plan');
    expect(
      rejected(
        objective.rank({ id: 'only', snapshot: f.snapshot }, { ...f.proof, context: { ...context, chapter: 'volumes' } }, f.registry),
      ),
    ).toContain('proof context');
    const refusing = teachingObjective({ context, registry: f.registry, plans: [plan(f)], admits: () => false });
    expect(rejected(refusing.rank({ id: 'only', snapshot: f.snapshot }, f.proof, f.registry))).toContain('Not admitted');
    expect(refusing.measurement?.()).toMatchObject({ rated: 0, rejected: 1 });
  });
  it('refuses duplicate plan identities', () => {
    const f = fixture();
    expect(() => teachingObjective({ context, registry: f.registry, plans: [plan(f), plan(f)] })).toThrow('distinct identities');
  });
  it('marks work the ledger cannot price as unmeasured, names it, and tiers it behind every priced candidate', () => {
    const priced = fixture(),
      unpriced = fixture('area.unpriced');
    // The tampered application keeps the identity of the original, so each rating needs its own objective (cache identity is the id).
    const make = () => teachingObjective({ context, registry: priced.registry, plans: [plan(priced)], incomplete: 'measured-first' });
    const objective = make();
    const good = objective.rank({ id: 'only', snapshot: priced.snapshot }, priced.proof, priced.registry);
    const second = make();
    const bad = second.rank({ id: 'only', snapshot: unpriced.snapshot }, unpriced.proof, unpriced.registry);
    expect(good).toMatchObject({ measured: true });
    expect(bad).toMatchObject({ measured: false });
    expect('cost' in good && 'cost' in bad && bad.cost > good.cost + 1e8).toBe(true);
    expect(objective.incomplete).toBe('measured-first');
    expect(objective.measurement?.()).toMatchObject({ measured: 1, unmeasured: 0 });
    expect(second.measurement?.()).toMatchObject({ measured: 0, unmeasured: 1 });
    expect(second.measurement?.().unknown.length).toBeGreaterThan(0);
  });
});

describe('teaching enrollment', () => {
  it('ranks the section domains by their family profile and every other domain by the shared weights', () => {
    expect(domainWeights('section')).toBe(SECTION_TEACHING_WEIGHTS);
    expect(domainWeights('section-kind')).toBe(SECTION_TEACHING_WEIGHTS);
    expect(domainWeights('angle-lines')).toBeUndefined();
  });
  it('lists a reason for every domain and enrolls only the audited ones', () => {
    for (const domain of TEACHING_DOMAINS) expect(TEACHING_ENROLLMENT[domain].reason.length).toBeGreaterThan(10);
    const f = fixture();
    const setup = { context, registry: f.registry, plans: [{ id: 'only', snapshot: f.snapshot }] };
    expect(enrolledObjective('section', setup)).toBeDefined();
    expect(enrolledObjective('section', setup, null)).toBeUndefined();
    expect(enrolledObjective('angle-lines', setup, TEACHING_WEIGHTS)).toBeDefined();
    withTeachingActivation(
      () => 'teaching',
      () => expect(enrolledObjective('angle-lines', setup)).toBeDefined(),
    );
    withTeachingActivation(
      () => 'control',
      () => expect(enrolledObjective('section', setup)).toBeUndefined(),
    );
  });
});
