import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { METRIC_RULES } from '../rules/metricRegistry';
import { ordinaryConstructorFrame } from '../planning/ordinaryConstructorFrame';
import { createOrdinaryFamilySession } from './ordinaryFamilySession';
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
  owner.widenResearch({ proposals: 2 });
  expect(owner.limits.depth).toBe(2);
  expect(owner.diagnostics().agenda.work).toBe(1);
  owner.widenResearch(undefined);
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
    producers: [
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
    ordinary: { state: 'bounded', producers: { entries: [{ state: 'resource', caps: ['finite-enumeration'] }] } },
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
  expect(result.status, JSON.stringify(result.ordinary)).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(radEq(result.value.cosSquared, parseExact('1/3'))).toBe(true);
});
