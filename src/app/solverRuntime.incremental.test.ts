/** Actual mathematical owner identity across the production shared-runtime command channels. */
import { expect, it } from 'vitest';
import { createSolverRuntimeExecution } from './solverRuntimeExecution';
import type { SolverRuntimeResponse } from './solverRuntimeProtocol';
import { createSolverExecutor } from './solverExecution';
import { createExplorationExecutor } from './explorationExecution';
import { createSearchExecution } from './explorationSearchExecution';
import { incrementalGeometryFixtures } from '../solve/planning/incrementalGeometryFixtures.testSupport';
import { prepareAngle } from '../solve/angles/prepare';
import { angleSessionRequest } from '../solve/angles/incrementalSession';
import { ordinaryFamilySession } from '../solve/claim/ordinaryFamilySession';
import { ANGLE_RULES } from '../solve/angles/registry';

it.each(incrementalGeometryFixtures)(
  'retains the same real source job across quick, worksheet and research ports for $id',
  async (fixture) => {
    const timers = new Set<() => void>();
    const responses: SolverRuntimeResponse[] = [];
    const runtime = createSolverRuntimeExecution({
      load: async () => ({
        createSolver: createSolverExecutor,
        createExploration: createExplorationExecutor,
        createSearch: createSearchExecution,
      }),
      post: (response) => responses.push(structuredClone(response)),
      schedule: (callback) => {
        timers.add(callback);
        return callback;
      },
      cancel: (timer) => {
        timers.delete(timer as () => void);
      },
    });
    const input = fixture.input(),
      key = `real-shared-${fixture.id}`;
    await runtime.handle({
      type: 'command',
      port: 1,
      channel: 'solver',
      locale: 'ru',
      command: { id: 1, request: { key, locale: 'ru', kind: 'angle-planes', input: structuredClone(input) } },
    });
    const selected = responses.find((entry) => entry.channel === 'solver' && entry.response.type === 'selected');
    if (selected?.channel !== 'solver' || selected.response.type !== 'selected' || !selected.response.outcome.ok)
      throw Error('No quick publication');
    const observation = selected.response.outcome.search?.lifecycle;
    expect(observation).toBeDefined();
    const task = prepareAngle('angle-planes', input);
    if (task.status !== 'ready') throw Error('No source frame');
    // The published session is the default one, or the session of the order that admits every tool at once when the structure-first
    // search proves nothing. A proof that beat the first one came from a rival session of the same question; the other ports then
    // continue the default session of the source.
    const request0 = angleSessionRequest(task, { rules: ANGLE_RULES });
    const variants = [undefined, 0].map((structureFirst) =>
      ordinaryFamilySession(structureFirst === undefined ? request0 : { ...request0, structureFirst }),
    );
    const owner = variants.find((candidate) => candidate.id === observation!.id) ?? variants[0];
    const beforeWorksheet = owner.diagnostics();
    const request = {
      key,
      locale: 'ru' as const,
      kind: 'angle-planes' as const,
      input: structuredClone(input),
      constraints: { method: 'synthetic' as const },
    };
    await runtime.handle({
      type: 'command',
      port: 2,
      channel: 'exploration',
      locale: 'ru',
      command: { type: 'create', key, epoch: 1, sequence: 1, request },
    });
    const worksheet = responses.find((entry) => entry.channel === 'exploration' && entry.response.type === 'view');
    if (worksheet?.channel !== 'exploration' || worksheet.response.type !== 'view' || !worksheet.response.search)
      throw Error('No worksheet');
    expect(worksheet.response.view.argument).toBeDefined();
    expect(owner.diagnostics().id).toBe(owner.id);
    expect(owner.diagnostics().turns).toBe(beforeWorksheet.turns);
    const beforeSearch = owner.diagnostics();
    await runtime.handle({
      type: 'command',
      port: 3,
      channel: 'search',
      locale: 'ru',
      command: { type: 'search', key, epoch: 1, job: 1, request, spec: structuredClone(worksheet.response.search), wave: 1, quiet: 0 },
    });
    const first = timers.values().next().value!;
    timers.delete(first);
    first();
    const continued = owner.diagnostics();
    expect(continued.id).toBe(owner.id);
    expect(continued.turns).toBeGreaterThan(beforeSearch.turns);
    expect(continued.inference.checked).toBeGreaterThanOrEqual(beforeSearch.inference.checked);
    await runtime.handle({ type: 'command', port: 3, channel: 'search', locale: 'ru', command: { type: 'pause', key, epoch: 1, job: 1 } });
    expect(timers.size).toBe(0);
    expect(owner.diagnostics().turns).toBe(continued.turns);
    await runtime.handle({ type: 'command', port: 3, channel: 'search', locale: 'ru', command: { type: 'resume', key, epoch: 1, job: 1 } });
    expect(timers.size).toBe(1);
    const second = timers.values().next().value!;
    timers.delete(second);
    second();
    expect(owner.diagnostics().turns).toBeGreaterThan(continued.turns);
    await runtime.handle({ type: 'release', port: 3 });
    expect(timers.size).toBe(0);
    expect(owner.diagnostics().id).toBe(owner.id);
    runtime.dispose();
  },
);
