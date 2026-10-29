/** Distinct geometric ideas must survive ordinary discovery and complete through issued public choices. */
import { expect, it } from 'vitest';
import { yieldSweep } from '../../test/sweep';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { parseExact } from '../../math/parse';
import { canonicalLine, stableKey } from '../claim/identity';
import { adoptSchoolProofs, schoolProofSearchJob } from './index';
import { searchStateOf, searchWave } from './schoolProofSearch';
import { expectOk, openSession, walkToCompletion, type SchoolView } from './schoolProofExploration.testSupport';
import type { ExplorationRequest } from './types';

const sameLine = (first: readonly [string, string], second: readonly [string, string]) =>
  stableKey(canonicalLine(first)) === stableKey(canonicalLine(second));
const ways = (view: SchoolView) => ({
  volume: view.choices.find(({ action }) => action.rule === 'distance.from-volume'),
  section: view.choices.find(({ action }) => action.rule === 'distance.from-foot'),
  diagonal: view.choices.find(
    ({ action, requires }) =>
      action.rule === 'distance.perpendicular' &&
      requires.some(({ claim }) => claim.kind === 'foot-line' && claim.point === 'A1' && sameLine(claim.line, ['A', 'C1'])),
  ),
});

it('discovers and completes volume, normal-section and body-diagonal arguments in one ordinary synthetic session', async () => {
  // Ordinary slots on an existing template: no task-book route, injected theorem, or family solver substitution.
  const scene = templateScene('cube', { a: '6' }),
    original = structuredClone(scene),
    request: ExplorationRequest = {
      kind: 'distance-point-plane',
      input: { ...assembleSolveInput({ scene, slots: { point: ['A'], plane: ['B', 'D', 'A1'] } }), method: 'synthetic' },
      constraints: { method: 'synthetic' },
    },
    { session, view } = openSession(request),
    job = expectOk(schoolProofSearchJob(session, view.state)),
    state = searchStateOf(job);
  let current = view;
  for (let slice = 1; slice <= 1024; slice++) {
    const outcome = searchWave(request, job, state, slice);
    if (outcome.found.length) {
      const adopted = expectOk(adoptSchoolProofs(session, view.state, structuredClone([...outcome.found])));
      expect(adopted.adoption.refused).toEqual([]);
      current = adopted.view;
    }
    if (Object.values(ways(current)).every(Boolean) || outcome.end) break;
    if (slice % 16 === 0) await yieldSweep();
  }
  const offered = ways(current);
  expect(
    Object.values(offered).every(Boolean),
    `All three actual public methods must become available within the bounded search: ${JSON.stringify({ offered: Object.keys(offered).filter((key) => !!offered[key as keyof typeof offered]), search: { pending: state.session.pending, jobs: state.session.jobs, capacity: state.session.capacityReached }, plans: [...state.preparations.keys()].length })}`,
  ).toBe(true);
  const root = current.state,
    answers: string[] = [];
  for (const [strategy, choice] of Object.entries(offered)) {
    if (!choice) throw Error(`Missing ${strategy}`);
    current = expectOk(session.view());
    if (current.state !== root) current = expectOk(session.backtrack(current.state, root));
    // Resolve a fresh issued handle after backtracking, preserving the selected public mathematical way.
    const fresh = current.choices.find(({ way }) => way === choice.way);
    if (!fresh) throw Error(`Lost public ${strategy} choice`);
    const chosen = expectOk(session.choose(current.state, fresh.ref)),
      done = walkToCompletion(session, chosen);
    expect(done.status).toBe('complete');
    const completion = expectOk(session.complete(done.state)),
      proof = completion.evidence.proof,
      applications = proof.applications,
      rules = applications.map(({ rule }) => rule),
      target = applications.find(({ id }) => id === proof.root.app)!.outputs[proof.root.output];
    if (target.kind !== 'distance-sq') throw Error('Completion does not conclude the requested point-plane distance');
    expect(completion.evidence.derivation?.gaps).toEqual([]);
    expect(target).toMatchObject({ kind: 'distance-sq', point: 'A', value: parseExact('12') });
    expect(new Set(completion.solution.steps.map(({ title }) => title)).size).toBe(completion.solution.steps.length);
    answers.push(completion.solution.answerTex);
    const stepCeiling = strategy === 'volume' ? 4 : strategy === 'section' ? 8 : 7;
    expect(completion.solution.steps.length).toBeLessThanOrEqual(stepCeiling);
    expect(proof.quality).toBeDefined();
    for (const step of completion.solution.steps) {
      expect(step.lines.reduce((rows, line) => rows + 1 + (line.match(/\\\\/g)?.length ?? 0), 0)).toBeLessThanOrEqual(9);
      expect(step.note?.length ?? 0).toBeLessThanOrEqual(340);
    }
    if (strategy === 'volume') {
      expect(rules).toEqual(expect.arrayContaining(['volume.trirectangular', 'distance.from-volume']));
      expect(rules).not.toContain('perpendicular.plane-section');
    } else if (strategy === 'section') {
      expect(rules).toEqual(
        expect.arrayContaining([
          'construction.midpoint',
          'section.diagonal-midpoints',
          'square.diagonal-directions',
          'perpendicular.planes',
          'perpendicular.plane-section',
          'distance.from-foot',
        ]),
      );
      expect(rules).not.toContain('distance.from-volume');
    } else {
      expect(rules).toContain('incidence.normal-projection');
      expect(
        applications.some(
          ({ binding }) => binding.kind === 'construction.foot-line' && binding.point === 'A1' && sameLine(binding.line, ['A', 'C1']),
        ),
      ).toBe(true);
      expect(
        applications.some(
          ({ binding, outputs }) =>
            binding.kind === 'perpendicular.two-directions' &&
            sameLine(binding.line, ['A', 'C1']) &&
            outputs.some((claim) => claim.kind === 'line-perp-plane' && sameLine(claim.line, ['A', 'C1']) && claim.plane === target.plane),
        ),
      ).toBe(true);
      expect(rules).not.toContain('perpendicular.plane-section');
      expect(rules).not.toContain('distance.from-volume');
    }
  }
  expect(new Set(answers).size).toBe(1);
  expect(scene).toEqual(original);
}, 120_000);
