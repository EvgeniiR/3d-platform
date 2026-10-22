import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { parseExact } from '../../math/parse';
import { radEq } from '../../math/rad';
import { factShape } from '../claim/factShape';
import { freezeSnapshot } from '../claim/identity';
import { createInferenceWorkspace } from '../claim/inferenceWorkspace';
import { replay } from '../claim/replay';
import { search } from '../claim/search';
import type { ClaimPattern, Triple } from '../claim/types';
import { MetricSpine } from '../planning/metricDemands';
import { focusRules } from '../planning/focus';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { prepareSectionSource } from './prepare';
import { SECTION_RULES } from './registry';
const cases: { shape: string; params: Record<string, string>; refs: Triple; triangle: Triple; expected: string }[] = [
  { shape: 'cube', params: { a: '2' }, refs: ['B', 'D', 'A1'], triangle: ['B', 'D', 'A1'], expected: '12' },
  { shape: 'prism', params: { n: '6', a: '2', h: '3' }, refs: ['A', 'C', 'A1'], triangle: ['A', 'C', 'C1'], expected: '27' },
];
it.each(cases)('discharges an object-specific area obligation in a $shape section with expanded macro premises', (c) => {
  const scene = templateScene(c.shape, c.params);
  const input = { ...assembleSolveInput({ scene, taskKind: 'section', slots: { plane: [...c.refs] } }), method: 'synthetic' as const };
  const admitted = prepareSectionSource(input, 'section');
  if (admitted.status !== 'ready') throw Error(admitted.reason);
  const { base, context } = admitted,
    spine = new MetricSpine(base),
    triangle = c.triangle;
  for (let at = 0; at < 3; at++) expect(spine.ensureLength(triangle[at], triangle[(at + 1) % 3])).toBe(true);
  const snapshot = freezeSnapshot({ ...spine.snapshot }),
    goal: ClaimPattern = { kind: 'triangle-area-sq', triangle };
  const focused = focusRules(snapshot, spine.demands, SECTION_RULES, undefined, { goals: [goal], backward: true });
  // This certifies an intermediate area, not a complete section answer or a weakened section goal policy.
  const goalPolicy = { id: 'section-area-obligation-test', accept: () => true };
  const found = search({
    snapshot,
    context,
    rules: focused,
    authority: SECTION_AUTHORITY,
    goalPolicy,
    workspace: createInferenceWorkspace(snapshot, context, SECTION_RULES, SECTION_AUTHORITY),
    goal: (claim) => factShape(claim) === factShape(goal),
    limits: { proposals: 1024 },
  });
  expect(found.status).toBe('proved');
  if (found.status !== 'proved') return;
  const root = found.store[found.candidate.root.app].outputs[found.candidate.root.output];
  expect(root.kind === 'triangle-area-sq' && radEq(root.value, parseExact(c.expected))).toBe(true);
  expect(replay(snapshot, found.candidate, found.store, SECTION_RULES, {}, SECTION_AUTHORITY, { context, goalPolicy }).ok).toBe(true);
  expect(found.proof.applications.some((app) => app.rule === 'source.admit')).toBe(true);
  expect(
    found.proof.applications.some((app) => app.rule !== 'source.admit' && app.outputs.some((output) => output.kind === 'length-sq')),
  ).toBe(true);
  expect(found.proof.applications.every((app) => SECTION_RULES.some((rule) => rule.id === app.rule))).toBe(true);
  expect(
    replay(
      snapshot,
      { ...found.candidate, applications: found.candidate.applications.slice(1) },
      found.store,
      SECTION_RULES,
      {},
      SECTION_AUTHORITY,
      { context, goalPolicy },
    ).ok,
  ).toBe(false);
});
