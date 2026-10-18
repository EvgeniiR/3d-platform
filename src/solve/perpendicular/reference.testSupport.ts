/** Original authored scenes and explicit teacher certificates; this helper never runs search. */
import { expect } from 'vitest';
import { radToPlain } from '../../math/format';
import { vEq } from '../../math/vec3';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import type { PerpendicularReferenceQuestion } from '../bench/references.future';
import { PERPENDICULAR_FIXTURES, type Phase4Fixture } from '../bench/references.phase4-fixtures';
import { application, ref } from '../claim/core.testSupport';
import { canonicalLine, factKey, stableKey } from '../claim/identity';
import { replay, searchLimits } from '../claim/replay';
import { holds } from '../claim/truth';
import type { Application, Claim, EvidenceRef, LineRef, RuleBinding } from '../claim/types';
import { focusRules } from '../planning/focus';
import type { PreparedDistancePlan } from '../planning/distanceTypes';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { preparePerpendicular } from './prepare';
import { PERPENDICULAR_RULES } from './registry';
import { perpendicularGoalPolicy } from './solve';
import { requestedPerpendicular, type PreparedPerpendicularTask } from './types';

export function originalSceneInput(fixture: Phase4Fixture, question: PerpendicularReferenceQuestion) {
  if (!fixture.source.template) throw new Error('Reference fixture has no authored template');
  const [a, b, c] = fixture.source.dimensions.map(radToPlain);
  const scene = templateScene(fixture.source.template, { a, b, c });
  // Preserve native roles while using the independently retained original identities.
  const names = fixture.source.native;
  for (const point of scene.points) point.id = names[point.id as keyof typeof names];
  const slots: Record<string, string[]> =
    question.kind === 'prove-lines-perpendicular'
      ? { l1: [...question.first], l2: [...question.second] }
      : question.kind === 'prove-line-plane-perpendicular'
        ? { line: [...question.line], plane: [...question.plane] }
        : { plane1: [...question.first], plane2: [...question.second] };
  const input = assembleSolveInput({ scene, slots });
  for (const point of input.allPoints!) expect(vEq(point.position, fixture.points[point.id]), point.id).toBe(true);
  return { ...input, method: 'synthetic' as const };
}

export function readyReference(fixtureId: string, question: PerpendicularReferenceQuestion) {
  const fixture = PERPENDICULAR_FIXTURES.find((f) => f.id === fixtureId)!;
  const input = originalSceneInput(fixture, question),
    task = preparePerpendicular(question.kind, input);
  if (task.status !== 'ready') throw new Error(JSON.stringify(task));
  return { fixture, input, task };
}

/** Assemble the short reference argument directly, and test discovery at each actual prefix. */
export function referenceCertificate(task: PreparedPerpendicularTask, plan: PreparedDistancePlan) {
  const { snapshot, recipe } = plan,
    apps: Application[] = [];
  const facts = new Map<string, { claim: Claim; ref: EvidenceRef }>();
  const focused = focusRules(snapshot, recipe.demands, PERPENDICULAR_RULES, recipe.ruleIds, { finiteOnly: true });
  let proposalWork = 0;
  function add(binding: RuleBinding, premises: readonly Claim[] = []) {
    const rule = PERPENDICULAR_RULES.find((r) => r.id === binding.kind)!;
    const checked = rule.check(snapshot, binding, premises);
    expect(checked, binding.kind).not.toBeNull();
    let spent = 0;
    const discovered = [
      ...focused
        .find((r) => r.id === binding.kind)!
        .propose({
          snapshot,
          facts: [...facts.values()].map(({ claim }) => ({ key: factKey(claim), claim })),
          spend: () => ++spent <= searchLimits().proposals,
        }),
    ];
    expect(spent).toBeLessThanOrEqual(searchLimits().proposals);
    proposalWork += spent;
    expect(
      discovered.some((p) => stableKey(p.binding) === stableKey(binding) && stableKey(p.premises) === stableKey(premises.map(factKey))),
      `Missing focused proposal ${stableKey(binding)}`,
    ).toBe(true);
    for (let i = 0; i < premises.length; i++) {
      const reduced = premises.filter((_, at) => at !== i);
      expect(rule.check(snapshot, binding, reduced)).toBeNull();
      const missing = new Set(reduced.map(factKey));
      const rejected = [
        ...focusRules(snapshot, recipe.demands, PERPENDICULAR_RULES, recipe.ruleIds, { finiteOnly: true })
          .find((r) => r.id === binding.kind)!
          .propose({
            snapshot,
            facts: [...facts.values()]
              .filter(({ claim }) => missing.has(factKey(claim)))
              .map(({ claim }) => ({ key: factKey(claim), claim })),
            spend: () => true,
          }),
      ];
      expect(rejected.some((p) => stableKey(p.binding) === stableKey(binding))).toBe(false);
    }
    const app = application(
      snapshot,
      binding,
      premises.map((c) => {
        const producer = facts.get(factKey(c));
        if (!producer) throw new Error('Missing actual reference producer');
        return producer.ref;
      }),
      checked!.outputs,
      checked!.introduces,
    );
    apps.push(app);
    app.outputs.forEach((claim, i) => facts.set(factKey(claim), { claim, ref: ref(app, i) }));
    return app;
  }
  add({ kind: 'definition.box', source: 'figure' });
  const contained = (line: LineRef, plane: string) => {
    const members: Claim[] = line.map((point) => ({ kind: 'in-plane', point, plane }));
    for (const member of members)
      if (!facts.has(factKey(member)))
        add({
          kind: 'incidence.definition',
          point: (member as Extract<Claim, { kind: 'in-plane' }>).point,
          carrier: { kind: 'plane', plane },
        });
    add({ kind: 'incidence.line-in-plane', line, plane }, members);
    return { kind: 'line-in-plane', line, plane } as const;
  };
  const q = task.question;
  if (q.kind === 'prove-lines-perpendicular' && ![...facts.values()].some(({ claim }) => requestedPerpendicular(q, claim))) {
    if (recipe.id === 'perpendicular.parallel-transfer') {
      // The independent reference says: replace the second edge by its parallel through the first edge's endpoint.
      const first = canonicalLine(q.first),
        second = canonicalLine(q.second);
      const parallel = [...facts.values()]
        .map((f) => f.claim)
        .find(
          (c): c is Extract<Claim, { kind: 'parallel-directions' }> =>
            c.kind === 'parallel-directions' &&
            [c.first, c.second].some((line) => stableKey(canonicalLine(line)) === stableKey(second)) &&
            [c.first, c.second].some((line) => line.includes(first[0])),
        )!;
      const support = canonicalLine(parallel.first.includes(first[0]) ? parallel.first : parallel.second);
      add({ kind: 'parallel.perpendicular-transfer', first: support, second, normal: first }, [
        parallel,
        { kind: 'orthogonal-directions', first: support, second: first },
      ]);
    } else {
      const normal = [...facts.values()]
        .map((f) => f.claim)
        .find(
          (c): c is Extract<Claim, { kind: 'line-perp-plane' }> =>
            c.kind === 'line-perp-plane' &&
            stableKey(canonicalLine(c.line)) === stableKey(canonicalLine(q.first)) &&
            holds(snapshot, { kind: 'line-in-plane', line: q.second, plane: c.plane }),
        )!;
      const member = contained(canonicalLine(q.second), normal.plane);
      add({ kind: 'perpendicular.plane-direction', normal: canonicalLine(q.first), line: member.line, plane: normal.plane }, [
        normal,
        member,
      ]);
    }
  } else if (q.kind === 'prove-planes-perpendicular') {
    const declared = recipe.demands.map((demand) => demand.binding).find((binding) => binding.kind === 'perpendicular.planes');
    if (declared?.kind !== 'perpendicular.planes') throw Error('Reference plan has no plane criterion');
    const normal = [...facts.values()]
      .map((f) => f.claim)
      .find(
        (c): c is Extract<Claim, { kind: 'line-perp-plane' }> =>
          c.kind === 'line-perp-plane' &&
          c.plane === declared.second &&
          stableKey(canonicalLine(c.line)) === stableKey(canonicalLine(declared.line)) &&
          holds(snapshot, { kind: 'line-in-plane', line: c.line, plane: declared.first }),
      )!;
    const member = contained(canonicalLine(normal.line), declared.first);
    add({ kind: 'perpendicular.planes', first: declared.first, second: declared.second, line: member.line }, [member, normal]);
  }
  const root = [...facts.values()].find(({ claim }) => requestedPerpendicular(q, claim));
  if (!root) throw new Error('Reference certificate has no requested root');
  const store = Object.fromEntries(apps.map((app) => [app.id, app]));
  const candidate = { root: root.ref, applications: apps.map((app) => app.id) };
  const options = { context: task.context, goalPolicy: perpendicularGoalPolicy(snapshot, q) };
  const checked = replay(snapshot, candidate, store, PERPENDICULAR_RULES, undefined, FIGURE_AUTHORITY, options);
  expect(checked).toMatchObject({ ok: true });
  if (!checked.ok) throw new Error(checked.error);
  return { snapshot, candidate, store, proof: checked.proof, options, proposalWork };
}
