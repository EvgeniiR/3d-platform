import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { parseExact } from '../../math/parse';
import { radEq } from '../../math/rad';
import { replay } from '../claim/replay';
import { createOrdinaryFamilySession } from '../claim/ordinaryFamilySession';
import type { ClaimPattern, Triple } from '../claim/types';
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
  const { base: snapshot, context } = admitted, goal: ClaimPattern = { kind: 'triangle-area-sq', triangle: c.triangle };
  // This intermediate goal retains the original numeric budget and never supplies derived metric premises.
  const goalPolicy = { id: 'section-area-obligation-test', accept: () => true };
  const session = createOrdinaryFamilySession({ task: { owner: 'section-area-obligation-test', source: snapshot, context, goal },
    rules: SECTION_RULES, authority: SECTION_AUTHORITY, limits: { proposals: 1024 } });
  while (!session.supports.length) {
    session.advance(16);
    const diagnostics = session.diagnostics();
    if (diagnostics.state !== 'running' && diagnostics.extraction.status !== 'running') break;
  }
  expect(session.supports.length, JSON.stringify(session.diagnostics().agenda.caps)).toBeGreaterThan(0);
  const found = session.workspace.materialize(session.supports[0]);
  const checked = replay(session.workspace.snapshot, found.candidate, found.store, SECTION_RULES,
    { proposals: 1024 }, SECTION_AUTHORITY, { context, goalPolicy });
  expect(checked.ok).toBe(true);
  if (!checked.ok) throw Error(checked.error);
  const root = found.store[found.candidate.root.app].outputs[found.candidate.root.output];
  expect(root.kind === 'triangle-area-sq' && radEq(root.value, parseExact(c.expected))).toBe(true);
  expect(replay(session.workspace.snapshot, found.candidate, found.store, SECTION_RULES, {}, SECTION_AUTHORITY, { context, goalPolicy }).ok).toBe(true);
  expect(checked.proof.applications.some((app) => app.rule === 'source.admit')).toBe(true);
  expect(
    checked.proof.applications.some((app) => app.rule !== 'source.admit' && app.outputs.some((output) => output.kind === 'length-sq')),
  ).toBe(true);
  expect(checked.proof.applications.every((app) => SECTION_RULES.some((rule) => rule.id === app.rule))).toBe(true);
  expect(
    replay(
      session.workspace.snapshot,
      { ...found.candidate, applications: found.candidate.applications.slice(1) },
      found.store,
      SECTION_RULES,
      {},
      SECTION_AUTHORITY,
      { context, goalPolicy },
    ).ok,
  ).toBe(false);
});
