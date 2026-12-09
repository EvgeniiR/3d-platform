import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { METRIC_RULES } from '../rules/metricRegistry';
import { ordinaryConstructorFrame } from '../planning/ordinaryConstructorFrame';
import { createOrdinaryFamilySession, ordinaryFamilySession } from './ordinaryFamilySession';
import { solveOrdinaryFamily } from './ordinaryFamily';
import { factKey } from './identity';
import { proofContext } from './policy';
import type { Claim } from './types';
import { ANGLE_RULES } from '../angles/registry';
import { createAngleRenderPolicy, renderAngleSolution } from '../angles/templates';
import { finalizePresentation } from './presentationFinalize';
import { factShape } from './factShape';
import { radEq } from '../../math/rad';
import { parseExact } from '../../math/parse';
import { angleMethodPolicy } from '../angles/methodPolicy';
import { prepareAngle } from '../angles/prepare';
import { assembleSolveInput } from '../../tasks/taskSolveInput';

function task(owner: string) {
  return {
    owner,
    source: ordinaryConstructorFrame(createFigureSnapshot(templateScene('cube', { a: '6' }), [], {}, {}, 'definition-arena-v1')!)!,
    context: proofContext({ chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false }),
  };
}

it('inspects each newly checked root candidate once and retries an interrupted inspection after widening', () => {
  const seen: string[] = [];
  let interrupted = false;
  const owner = createOrdinaryFamilySession({
    task: task('root-delta-contract'),
    rules: METRIC_RULES,
    authority: FIGURE_AUTHORITY,
    limits: { proposals: 1, depth: 2 },
    rootGoals(_snapshot, facts, spend) {
      expect(facts).toHaveLength(1);
      if (!spend() || !spend()) {
        interrupted = true;
        return [];
      }
      seen.push(factKey(facts[0]));
      return [];
    },
  });
  expect(owner.workspace.intern({ kind: 'definition.box', source: 'figure', planes: [] }, [])).not.toBeNull();
  owner.agenda.observeCheckedFacts();
  owner.advance(1);
  expect(interrupted).toBe(true);
  expect(owner.diagnostics().agenda.work).toBe(1);
  const before = [...owner.workspace.edges];
  owner.widenLimits({ proposals: 2 });
  expect(owner.limits.depth).toBe(2);
  expect(owner.diagnostics().agenda.work).toBe(1);
  owner.widenLimits(undefined);
  owner.advance(1);
  expect(seen).toEqual(owner.workspace.facts.map(factKey));
  expect(new Set(seen).size).toBe(seen.length);
  owner.advance(4);
  expect(seen).toHaveLength(owner.workspace.facts.length);
  before.forEach((edge) => expect(owner.workspace.edges[edge.id]).toBe(edge));
});

it('reports a source-owned producer resource stop instead of claiming mathematical closure', () => {
  const result = solveOrdinaryFamily<Claim>({
    task: task('finite-producer-resource-contract'),
    rules: METRIC_RULES,
    authority: FIGURE_AUTHORITY,
    discoveryProducers: [
      {
        id: 'bounded-exact-producer',
        progress: () => ({ state: 'resource', caps: ['finite-enumeration'] }),
        *acquire() {
          return;
        },
      },
    ],
    goalPolicy: () => ({ id: 'no-root', accept: () => false }),
    renderPolicy: () => ({ id: 'no-root', split: () => [] }),
    finalize() {
      throw Error('A resource stop has no publication');
    },
    readValue: () => null,
    equalValues: () => false,
  });
  expect(result).toMatchObject({
    status: 'not-found',
    reason: 'budget',
    ordinary: { state: 'bounded', agenda: { providerCaps: ['bounded-exact-producer:finite-enumeration'] } },
  });
});

it('keeps a checked ordinary argument available when an optional teaching partition refuses it', () => {
  const prepared = prepareAngle('angle-lines', {
    ...assembleSolveInput({ scene: templateScene('cube', { a: '6' }), slots: { l1: ['A', 'B'], l2: ['A', 'C1'] } }),
    method: 'synthetic',
  });
  if (prepared.status !== 'ready' || !prepared.incremental) throw Error('Missing authentic angle source');
  const source = { owner: 'optional-render-group-contract', source: prepared.incremental.source, context: prepared.context };
  const question = {
    kind: 'angle-lines' as const,
    target: { kind: 'lines' as const, first: ['A', 'B'] as const, second: ['A', 'C1'] as const },
  };
  const goal = { kind: 'angle' as const, target: question.target };
  const result = solveOrdinaryFamily({
    task: { ...source, goal, question },
    rules: ANGLE_RULES,
    authority: FIGURE_AUTHORITY,
    goalPolicy: (snapshot) => angleMethodPolicy(snapshot, question, 'geometry'),
    renderPolicy: (snapshot) => ({
      ...createAngleRenderPolicy(snapshot, ANGLE_RULES, question),
      split() {
        throw Error('Optional teaching group does not support this assembly');
      },
    }),
    readValue: (claim) => (claim.kind === 'angle' && factShape(claim) === factShape(goal) ? claim.value : null),
    equalValues: (a, b) => a.cosSign === b.cosSign && radEq(a.cosSquared, b.cosSquared),
    finalize: (snapshot, proof, plan) =>
      finalizePresentation(renderAngleSolution(snapshot, proof, ANGLE_RULES, question, plan), proof, snapshot),
  });
  expect(
    result.status,
    JSON.stringify(result.ordinary, (_key, value) => (typeof value === 'bigint' ? value.toString() : value)),
  ).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(radEq(result.value.cosSquared, parseExact('1/3'))).toBe(true);
});

it.each([0, 1])('enforces the retained completed-support ceiling %i across repeated calls and resumes only after widening', (goals) => {
  const owner = createOrdinaryFamilySession({
    task: task(`hard-support-cap-${goals}`),
    rules: METRIC_RULES,
    authority: FIGURE_AUTHORITY,
    acceptsRoot: (claim) => claim.kind === 'length-sq',
    limits: { goals },
  });
  for (let at = 0; at < 256; at++) owner.advance(1);
  expect(owner.supports).toHaveLength(goals);
  expect(owner.diagnostics().retentionReached).toBe(true);
  const before = owner.diagnostics();
  for (let at = 0; at < 32; at++) owner.advance(1);
  expect(owner.diagnostics()).toEqual(before);
  owner.widenLimits({ goals: 3 });
  owner.advance(1024);
  expect(owner.supports).toHaveLength(3);
  expect(owner.diagnostics().retentionReached).toBe(true);
});

it('keeps exact source truth unavailable without its original admission rule', () => {
  const owner = createOrdinaryFamilySession({
    task: { ...task('no-implicit-truth'), goal: { kind: 'length-sq', segment: ['A', 'B'] } },
    rules: [],
    authority: FIGURE_AUTHORITY,
    *discovery() {},
    limits: { proposals: 512 },
  });
  owner.advance(1024);
  expect(owner.workspace.facts).toEqual([]);
  expect(owner.supports).toEqual([]);
});
it('lets a wider extraction allowance resume a stopped extraction without changing its resident proof profile', () => {
  const owner = createOrdinaryFamilySession({
    task: { ...task('widened-extraction'), goal: { kind: 'length-sq', segment: ['A', 'B'] } },
    rules: METRIC_RULES,
    authority: FIGURE_AUTHORITY,
    limits: { proposals: 128, expansions: 1 },
  });
  owner.advance(1024);
  expect(owner.diagnostics().extraction.status).toBe('resource');
  expect(owner.supports).toEqual([]);
  const { alternatives, goals } = owner.limits;
  owner.widenLimits({ proposals: 128, expansions: 4096 });
  for (let at = 0; at < 1024 && !owner.supports.length; at++) owner.advance(1);
  expect(owner.supports).toHaveLength(1);
  expect(owner.diagnostics().extraction.stats.work).toBeGreaterThan(1);
  expect(owner.limits).toMatchObject({ alternatives, goals });
});

it('continues original discovery when a matched fact has no permitted root producer', () => {
  let acquisitions = 0;
  const owner = createOrdinaryFamilySession({
    task: { ...task('delayed-qualified-root'), rootRules: ['measure.trace-meeting'] },
    rules: METRIC_RULES,
    authority: FIGURE_AUTHORITY,
    acceptsRoot: () => true,
    discoveryProducers: [
      {
        id: 'later-original-source',
        *acquire() {
          acquisitions++;
        },
      },
    ],
  });
  expect(owner.workspace.intern({ kind: 'definition.box', source: 'figure', planes: [] }, [])).not.toBeNull();
  owner.agenda.observeCheckedFacts();
  for (let at = 0; at < 128 && !acquisitions; at++) owner.advance(1);
  expect(acquisitions).toBeGreaterThan(0);
  expect(owner.supports).toHaveLength(0);
});

it('replaces a source job when its original proposer changes', () => {
  const options = { task: task('proposer-cache-contract'), rules: METRIC_RULES, authority: FIGURE_AUTHORITY };
  const original = ordinaryFamilySession(options);
  const first = METRIC_RULES[0];
  const rules = [
    {
      ...first,
      *propose() {
        return;
      },
    },
    ...METRIC_RULES.slice(1),
  ];
  const changed = ordinaryFamilySession({ ...options, rules });
  expect(changed.id).not.toBe(original.id);
  expect(original.diagnostics().cancelled).toBe(true);
  expect(ordinaryFamilySession({ ...options, rules })).toBe(changed);
});

it('keeps the primary source job when rival slots fill and evicts old source groups together', () => {
  const options = { task: task('group-cache-contract'), rules: METRIC_RULES, authority: FIGURE_AUTHORITY };
  const primary = ordinaryFamilySession(options);
  const rivals = ['one', 'two', 'three'].map((variant) => ordinaryFamilySession({ ...options, variant }));
  const fourth = ordinaryFamilySession({ ...options, variant: 'four' });
  expect(primary.diagnostics().cancelled).toBe(false);
  expect(rivals[0].diagnostics().cancelled).toBe(true);
  const next = ordinaryFamilySession({ ...options, task: task('next-group-cache-contract') });
  expect(next.diagnostics().cancelled).toBe(false);
  for (const owner of [primary, ...rivals, fourth]) expect(owner.diagnostics().cancelled).toBe(true);
});

it('reports slice progress that equals the full diagnostics after every advance', () => {
  const owner = createOrdinaryFamilySession({
    task: task('progress-contract'),
    rules: METRIC_RULES,
    authority: FIGURE_AUTHORITY,
    limits: { proposals: 64, depth: 2 },
  });
  for (let slice = 0; slice < 24; slice++) {
    const returned = owner.advance(3);
    const full = owner.diagnostics();
    expect(returned).toEqual(owner.progress());
    expect(returned).toEqual({
      work: full.work,
      agendaWork: full.agenda.work,
      checkedTuples: full.agenda.checkedTuples,
      extractionWork: full.extraction.stats.work,
      revision: full.revision,
      retentionReached: full.retentionReached,
      toolHolds: full.agenda.toolHolds.held,
      extraction: full.extraction.status,
      state: full.state,
    });
  }
});
