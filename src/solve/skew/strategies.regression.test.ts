import { describe, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { serialize } from 'node:v8';
import { templateScene } from '../../test/scenes';
import type { Scene } from '../../model/types';
import { radDiv, radEq, radSquare } from '../../math/rad';
import { vCross, vDot, vLenSq, vSub } from '../../math/vec3';
import { factKey, stableKey } from '../claim/identity';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { replay, searchLimits } from '../claim/replay';
import { search } from '../claim/search';
import { compete } from '../claim/competition';
import { skewMethodPolicy } from './methodPolicy';
import { resolvePoint } from '../claim/truth';
import type { LineRef, RuleRegistry } from '../claim/types';
import { focusRules } from '../planning/focus';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { SKEW_RULES } from './registry';
import { planSkew } from './strategies';
import type { SkewQuestion } from './types';

const rules: RuleRegistry = SKEW_RULES;
const question = (first: LineRef, second: LineRef): SkewQuestion => ({ kind: 'distance-skew-lines', first, second });
function prepare(scene: Scene, target: SkewQuestion) {
  const base = createFigureSnapshot(scene, [...target.first, ...target.second], {}, {})!;
  expect(base).not.toBeNull();
  return { base, recipes: planSkew({ base, question: target, context: PILOT_PROOF_CONTEXT }) };
}
function certify(name: string, scene: Scene, target: SkewQuestion) {
  const { base, recipes } = prepare(scene, target);
  expect(new Set(recipes.map((recipe) => recipe.argument))).toEqual(new Set(['geometry', 'volume']));
  const recipe = recipes[0];
  expect(recipe.argument).toBe('geometry');
  expect(recipe.auxiliaryAllowance).toBeUndefined();
  expect(Object.keys(recipe.auxiliaries).length).toBeLessThanOrEqual(3);
  const snapshot = createFigureSnapshot(scene, base.admission!.selected, recipe.planes, recipe.auxiliaries)!;
  const found = search({
    snapshot,
    context: PILOT_PROOF_CONTEXT,
    authority: FIGURE_AUTHORITY,
    rules: focusRules(snapshot, recipe.demands, rules, recipe.ruleIds),
    goal: (claim) =>
      claim.kind === 'distance-between-lines-sq' && factKey(claim) === factKey({ ...claim, first: target.first, second: target.second }),
  });
  const cache = process.env.SKEW_CERTIFICATE_DIR;
  if (cache) writeFileSync(`${cache}/${name}.bin`, serialize({ target, recipe, snapshot, context: PILOT_PROOF_CONTEXT, found }));
  expect(found.status, JSON.stringify(found.stats)).toBe('proved');
  if (found.status !== 'proved') throw new Error(found.reason);
  expect(replay(snapshot, found.candidate, found.store, rules, undefined, FIGURE_AUTHORITY, { context: PILOT_PROOF_CONTEXT }).ok).toBe(
    true,
  );
  expect(
    replay(snapshot, found.candidate, found.store, rules, undefined, { validate: () => false }, { context: PILOT_PROOF_CONTEXT }).ok,
  ).toBe(false);
  const root = found.store[found.candidate.root.app].outputs[found.candidate.root.output];
  expect(root.kind).toBe('distance-between-lines-sq');
  const [a, b, c, d] = [...target.first, ...target.second].map((id) => resolvePoint(snapshot, id)!);
  const normal = vCross(vSub(b, a), vSub(d, c));
  const exact = radDiv(radSquare(vDot(vSub(c, a), normal)), vLenSq(normal));
  expect(root.kind === 'distance-between-lines-sq' && root.value).toEqual(exact);
  const app = found.store[found.candidate.root.app],
    rule = rules.find((entry) => entry.id === app.rule)!;
  const premises = app.premises.map((ref) => found.store[ref.app].outputs[ref.output]);
  for (let missing = 0; missing < premises.length; missing++)
    expect(
      rule.check(
        snapshot,
        app.binding,
        premises.filter((_value, i) => i !== missing),
      ),
    ).toBeNull();
  if (app.rule === 'distance.lines-plane') {
    expect(found.proof.applications.some((app) => app.outputs.some((claim) => claim.kind === 'angle'))).toBe(false);
    expect(premises.some((claim) => claim.kind === 'not-parallel-directions')).toBe(true);
    expect(
      rule.check(
        snapshot,
        app.binding,
        premises.map((claim) => (claim.kind === 'not-parallel-directions' ? { ...claim, second: claim.first } : claim)),
      ),
    ).toBeNull();
  }
  return { recipe, found };
}

describe('finite synthetic skew recipes', () => {
  it('keeps native reversal and line exchange in one deterministic recipe without search', () => {
    for (const [scene, first, second] of [
      [templateScene('cube', { a: '4' }), ['A', 'B1'], ['B', 'C1']],
      [templateScene('box', { a: '2', b: '3', c: '5' }), ['A', 'B1'], ['B', 'C1']],
      [templateScene('box', { a: '5', b: '2', c: '3' }), ['A', 'B1'], ['B', 'C1']],
      [templateScene('pyramid', { n: '3', a: '6', h: '9' }), ['A', 'B'], ['C', 'S']],
      [templateScene('pyramid', { n: '3', a: '6', h: '2' }), ['B', 'C'], ['A', 'S']],
      [templateScene('pyramid', { n: '3', a: '2', h: '9' }), ['A', 'C'], ['B', 'S']],
      [templateScene('tetrahedron', { a: '6' }), ['A', 'B'], ['C', 'D']],
    ] as const) {
      const expected = stableKey(prepare(scene, question(first, second)).recipes);
      for (const reverseFirst of [false, true])
        for (const reverseSecond of [false, true])
          for (const exchange of [false, true]) {
            const a: LineRef = reverseFirst ? [first[1], first[0]] : first;
            const b: LineRef = reverseSecond ? [second[1], second[0]] : second;
            const target = question(...((exchange ? [b, a] : [a, b]) as [LineRef, LineRef])),
              { base, recipes } = prepare(scene, target);
            expect(stableKey(recipes)).toBe(expected);
            expect(new Set(recipes.map((recipe) => recipe.argument))).toEqual(new Set(['geometry', 'volume']));
            expect(planSkew({ base, question: target, context: { ...PILOT_PROOF_CONTEXT, method: 'volume' } })).toEqual(
              recipes.filter((recipe) => recipe.argument === 'volume'),
            );
            expect(recipes.every((recipe) => Object.keys(recipe.auxiliaries).length <= 3 && recipe.auxiliaryAllowance === undefined)).toBe(
              true,
            );
          }
    }
  });
  it('keeps nonnative, intersecting, parallel and pinned routes outside before search', () => {
    const scene = templateScene('box', { a: '2', b: '3', c: '5' });
    scene.points.push({ id: 'M', name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B1' } });
    for (const target of [question(['M', 'B1'], ['B', 'C1']), question(['A', 'B'], ['A', 'D']), question(['A', 'B'], ['D', 'C'])])
      expect(prepare(scene, target).recipes).toEqual([]);
    const target = question(['A', 'B1'], ['B', 'C1']),
      { base } = prepare(scene, target);
    expect(
      new Set(planSkew({ base, question: target, context: { ...PILOT_PROOF_CONTEXT, method: 'volume' } }).map((recipe) => recipe.argument)),
    ).toEqual(new Set(['volume']));
    expect(planSkew({ base, question: target, context: PILOT_PROOF_CONTEXT, route: { kind: 'plane', points: ['A', 'B', 'C'] } })).toEqual(
      [],
    );
  });
  for (const [name, dimensions] of [
    ['cube', { a: '4', b: '4', c: '4' }],
    ['box-short', { a: '2', b: '3', c: '5' }],
    ['box-tall', { a: '5', b: '2', c: '3' }],
  ] as const)
    it(`proves the native parallel-plane orbit for ${name}`, () => {
      const { recipe, found } = certify(name, templateScene('box', dimensions), question(['A', 'B1'], ['B', 'C1']));
      expect(Object.keys(recipe.auxiliaries)).toHaveLength(0);
      expect(found.proof.applications.some((app) => app.rule === 'volume.base-height')).toBe(true);
      expect(found.proof.applications.some((app) => app.rule === 'section.parallelogram')).toBe(true);
    });
  for (const [name, a, h] of [
    ['pyramid-short', '6', '2'],
    ['pyramid-tall', '2', '9'],
    ['pyramid-balanced', '6', '6'],
  ] as const)
    it(`proves the axial common perpendicular for ${name}`, () => {
      const { recipe } = certify(name, templateScene('pyramid', { n: '3', a, h }), question(['B', 'A'], ['S', 'C']));
      expect(Object.keys(recipe.auxiliaries)).toHaveLength(3);
    });
  for (const edge of ['2', '6'])
    it(`proves the two-midpoint tetrahedron argument at edge ${edge}`, () => {
      const { recipe } = certify(`tetrahedron-${edge}`, templateScene('tetrahedron', { a: edge }), question(['D', 'C'], ['B', 'A']));
      expect(Object.keys(recipe.auxiliaries)).toHaveLength(2);
    });
});

describe('independent skew volume competition', () => {
  for (const [name, scene, target] of [
    ['cube', templateScene('cube', { a: '4' }), question(['B1', 'A'], ['C1', 'B'])],
    ['pyramid', templateScene('pyramid', { n: '3', a: '6', h: '6' }), question(['S', 'C'], ['B', 'A'])],
    ['tetrahedron', templateScene('tetrahedron', { a: '6' }), question(['D', 'C'], ['B', 'A'])],
    ['box-rotated', templateScene('box', { a: '2', b: '3', c: '5' }), question(['C', 'A'], ['C1', 'B'])],
    ['pyramid-rotated', templateScene('pyramid', { n: '3', a: '2', h: '9' }), question(['S', 'A'], ['C', 'B'])],
    ['tetrahedron-rotated', templateScene('tetrahedron', { a: '2' }), question(['D', 'B'], ['C', 'A'])],
  ] as const)
    it(`checks every retained argument under the shared budget for ${name}`, () => {
      const { base, recipes } = prepare(scene, target);
      expect(new Set(recipes.map((recipe) => recipe.argument))).toEqual(new Set(['geometry', 'volume']));
      const plans = recipes.map((recipe) => {
        const snapshot = createFigureSnapshot(scene, base.admission!.selected, recipe.planes, recipe.auxiliaries)!;
        return {
          id: recipe.id,
          snapshot,
          rules: focusRules(snapshot, recipe.demands, rules, recipe.ruleIds),
          goalPolicy: skewMethodPolicy(snapshot, target, recipe.argument),
          goal: (claim: import('../claim/types').Claim) =>
            claim.kind === 'distance-between-lines-sq' &&
            factKey(claim) === factKey({ ...claim, first: target.first, second: target.second }),
        };
      });
      const result = compete({
        plans,
        context: PILOT_PROOF_CONTEXT,
        registry: rules,
        authority: FIGURE_AUTHORITY,
        renderPolicy: { id: 'skew-mathematical-proof', split: (block) => [block.applications.map((app) => app.id)] },
        readValue: (_plan, claim) => (claim.kind === 'distance-between-lines-sq' ? claim.value : null),
        equalValues: radEq,
      });
      const cache = process.env.SKEW_CERTIFICATE_DIR;
      if (cache)
        writeFileSync(
          `${cache}/b2-${name}.bin`,
          serialize({ target, base, recipes, snapshots: plans.map((plan) => plan.snapshot), context: PILOT_PROOF_CONTEXT, result }),
        );
      expect(result.status, JSON.stringify(result.stats)).toBe('proved');
      if (result.status !== 'proved') throw new Error(result.status);
      expect(result.attempts.length).toBeLessThanOrEqual(plans.length);
      expect(result.stats.proposals).toBeLessThanOrEqual(searchLimits().proposals);
      expect(result.candidates!.unsearchedPlanIds).toEqual(
        expect.arrayContaining(plans.filter((plan) => !result.attempts.some((attempt) => attempt.id === plan.id)).map((plan) => plan.id)),
      );
      expect(result.attempts.every((attempt) => attempt.allocatedLimits.auxiliaries === 3)).toBe(true);
      const [a, b, c, d] = [...target.first, ...target.second].map((id) => resolvePoint(result.snapshot, id)!);
      const normal = vCross(vSub(b, a), vSub(d, c));
      expect(result.value).toEqual(radDiv(radSquare(vDot(vSub(c, a), normal)), vLenSq(normal)));
      expect(result.attempts.every((attempt) => attempt.found.status === 'proved')).toBe(true);
      const volumeAttempt = result.attempts.find((attempt) => recipes.find((recipe) => recipe.id === attempt.id)?.argument === 'volume')!;
      const volume = volumeAttempt.found;
      if (volume.status !== 'proved') throw new Error(volume.reason);
      const snapshot = plans.find((plan) => plan.id === volumeAttempt.id)!.snapshot;
      const context = { ...PILOT_PROOF_CONTEXT, method: 'volume' as const };
      const publicRecipes = planSkew({ base, question: target, context });
      expect(publicRecipes).toEqual(recipes.filter((recipe) => recipe.argument === 'volume'));
      const checked = replay(snapshot, volume.candidate, volume.store, rules, undefined, FIGURE_AUTHORITY, {
        context,
        goalPolicy: skewMethodPolicy(snapshot, target, 'volume'),
      });
      expect(checked.ok).toBe(true);
      const root = volume.store[volume.candidate.root.app];
      expect(root.binding.kind).toBe('distance.lines-volume');
      expect(volume.proof.applications.some((app) => app.rule === 'volume.base-height')).toBe(true);
      const rule = rules.find((entry) => entry.id === root.rule)!;
      const premises = root.premises.map((ref) => volume.store[ref.app].outputs[ref.output]);
      for (let omitted = 0; omitted < premises.length; omitted++)
        expect(
          rule.check(
            snapshot,
            root.binding,
            premises.filter((_claim, i) => i !== omitted),
          ),
        ).toBeNull();
      expect(
        replay(
          snapshot,
          volume.candidate,
          volume.store,
          rules,
          undefined,
          { validate: () => false },
          { context, goalPolicy: skewMethodPolicy(snapshot, target, 'volume') },
        ).ok,
      ).toBe(false);
    });
});
