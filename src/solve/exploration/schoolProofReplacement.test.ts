/** Real ordinary publications exercise the whole retained-proof replacement path. */
import { expect, it } from 'vitest';
import { yieldSweep } from '../../test/sweep';
import { appLocale } from '../../i18n/locale';
import { captureExplorationProgress } from '../../app/solutionProgressIntent';
import { createExplorationExecutor } from '../../app/explorationExecution';
import { createExplorationService, type ExplorationWorker, type ExplorationSearchWorker } from '../../app/explorationService';
import type { ExplorationCommand } from '../../app/explorationProtocol';
import { isStoredSchoolProofExplorationProgress } from '../../app/solutionProgressTypes';
import { createSearchExecution } from '../../app/explorationSearchExecution';
import { answerKey } from '../types';
import { schoolProofProviderOf } from './schoolProofProvider';
import { adoptSchoolProofs, schoolProofSearchJob } from './index';
import { expectOk, libraryRequest, openSession, searchUntil, walkToCompletion } from './schoolProofExploration.testSupport';

// This complete worker round trip deliberately rediscovers a non-default argument
// after replacement; its execution budget is separate from theorem/search limits.
it('replaces an interior diagonal proof while retaining the completed angle and earlier worksheet', { timeout: 120_000 }, async () => {
  const request = libraryRequest('school-box-diagonal-base');
  const { session, view } = openSession(request);
  expect(view.capabilities.generativeContinuation).toBe('checked-ordinary-continuation');
  expect(view.capabilities.construction).toBe('unsupported');
  expect(view.capabilities.arbitraryTheorem).toBe('unsupported');
  const job = expectOk(schoolProofSearchJob(session, view.state));
  let adopted = 0;
  const found = await searchUntil(request, job, (batch) => {
    if (batch.length) adopted += expectOk(adoptSchoolProofs(session, view.state, structuredClone([...batch]))).adoption.adopted;
    const provider = schoolProofProviderOf(session)!;
    const methods = new Map<string, Set<string>>();
    for (const witness of provider.witnesses)
      for (const macro of witness.projection.macros) {
        const claim = witness.projection.valuefreegoals[macro.target]?.claim;
        if (claim?.kind === 'length-sq' && claim.segment.includes('B') && claim.segment.includes('C1'))
          methods.set(macro.target, (methods.get(macro.target) ?? new Set()).add(provider.choiceKey(macro)));
      }
    return adopted > 0 && [...methods.values()].some((keys) => keys.size > 1);
  });
  expect(found.length).toBeGreaterThan(0);
  expect(adopted).toBeGreaterThan(0);
  const retained = expectOk(session.view(view.state));
  const distanceReading = retained.choices.find(({ action }) => action.rule === 'angle.line-plane-distance');
  expect(distanceReading).toBeDefined();
  // Keep this replacement journey on the public argument that measures the body
  // diagonal through B; the ordinary winner may read the angle in another triangle.
  const done = walkToCompletion(session, expectOk(session.choose(retained.state, distanceReading!.ref)), (current) => {
    const throughB = current.choices.findIndex(
      ({ action: { binding } }) =>
        binding.kind === 'metric.pythagoras' &&
        binding.at === 'B' &&
        [binding.a, binding.b].includes('A') &&
        [binding.a, binding.b].includes('C1'),
    );
    return throughB < 0 ? 0 : throughB;
  });
  const before = expectOk(session.complete(done.state));
  const nodes = done.outline!.nodes.filter((node) => node.replaceable);
  expect(nodes.length).toBeGreaterThan(0);
  const target = nodes.find(
    (node) =>
      node.quantity.claim.kind === 'length-sq' && node.quantity.claim.segment.includes('B') && node.quantity.claim.segment.includes('C1'),
  )!;
  expect(target, JSON.stringify(nodes.map((node) => node.quantity))).toBeDefined();
  expect(target.goal).not.toBe(done.outline!.root);
  const rootStep = done.outline!.nodes.find((node) => node.goal === done.outline!.root)!.step!;
  const focused = expectOk(session.view(done.state, target.goal));
  expect(focused.status).toBe('complete');
  expect(focused.openGoals).toHaveLength(0);
  expect(focused.choices.length).toBeGreaterThan(0);
  expect(focused.choices.every((choice) => choice.kind === 'replace-method')).toBe(true);
  const replaced = expectOk(session.choose(focused.state, focused.choices[0].ref));
  expect(replaced.status).toBe('complete');
  expect(replaced.history.slice(0, done.history.length)).toEqual(done.history);
  const event = replaced.history.at(-1)!;
  expect(event.kind).toBe('replace');
  if (event.kind !== 'replace') throw Error('Missing replacement event');
  expect(event.explanation.lines.length).toBeGreaterThan(0);
  expect(replaced.superseded).toContain(event.replaces);
  expect(replaced.proofOrder).toContain(replaced.history.length - 1);
  expect(replaced.proofOrder).not.toContain(event.replaces);
  expect(replaced.proofOrder).toContain(rootStep);
  expect(replaced.proofOrder!.indexOf(replaced.history.length - 1)).toBeLessThan(replaced.proofOrder!.indexOf(rootStep));
  expect(new Set(replaced.proofOrder).size).toBe(replaced.proofOrder!.length);
  const after = expectOk(session.complete(replaced.state));
  expect(answerKey(after.solution)).toBe(answerKey(before.solution));
  expect(after.evidence.derivation?.gaps).toEqual([]);
  expect(schoolProofProviderOf(session)!.prefix.record).toBeTypeOf('function');

  const stored = JSON.parse(JSON.stringify(captureExplorationProgress(replaced)));
  if (!isStoredSchoolProofExplorationProgress(stored)) throw Error('Invalid durable replacement intent');
  const executor = createExplorationExecutor();
  const commands: ExplorationCommand[] = [],
    searches: {
      readonly worker: ExplorationSearchWorker;
      readonly execution: ReturnType<typeof createSearchExecution>;
      paused: boolean;
    }[] = [],
    sent: ExplorationCommand[] = [];
  const worker: ExplorationWorker = {
    onmessage: null,
    onerror: null,
    onmessageerror: null,
    postMessage(command) {
      const copy = structuredClone(command);
      commands.push(copy);
      sent.push(copy);
    },
    terminate() {},
  };
  const service = createExplorationService(() => worker, {
    createSearchWorker() {
      const searcher: ExplorationSearchWorker = {
        onmessage: null,
        onerror: null,
        onmessageerror: null,
        postMessage(command) {
          if (command.type === 'search')
            searches.push({
              worker: searcher,
              execution: createSearchExecution(structuredClone(command), (response) =>
                searcher.onmessage?.({ data: structuredClone(response) } as MessageEvent),
              ),
              paused: false,
            });
          else {
            const search = searches.find((entry) => entry.worker === searcher);
            if (search) search.paused = command.type === 'pause';
          }
        },
        terminate() {},
      };
      return searcher;
    },
  });
  try {
    service.bind({ ...request, key: 'replacement-reload', locale: appLocale() }, stored);
    expect(sent[0]).toMatchObject({ type: 'create', resume: stored.history });
    let restoredOnAdoption = false;
    for (let delivery = 0; delivery < 2000 && !service.getSnapshot().completion; delivery++) {
      if (delivery % 16 === 0) await yieldSweep();
      const command = commands.shift();
      if (command) {
        if (command.type === 'native-action' || command.type === 'native-create' || command.type === 'optimize-section')
          throw Error('A semantic replacement used another worker profile');
        const response = executor(command);
        if (response.type === 'adopted' && !response.restoring && response.view?.status === 'complete') restoredOnAdoption = true;
        worker.onmessage?.({ data: structuredClone(response) } as MessageEvent);
      } else {
        const search = searches.find((entry) => !entry.paused && entry.worker.onmessage);
        if (!search) throw Error('Restored argument stalled without a publication or rediscovery command');
        if (!search.execution.advance()) searches.splice(searches.indexOf(search), 1);
      }
    }
    const restored = service.getSnapshot();
    expect(restoredOnAdoption).toBe(true);
    expect(restored).toMatchObject({ status: 'supported', restoring: false, busy: false, rejection: null });
    expect(restored.view?.history.map((entry) => entry.kind)).toEqual(replaced.history.map((entry) => entry.kind));
    expect(restored.view?.history.at(-1)?.kind).toBe('replace');
    expect(sent.filter((command) => command.type === 'complete')).toHaveLength(1);
    expect(restored.completion).not.toBeNull();
    expect(answerKey(restored.completion!.solution)).toBe(answerKey(before.solution));
    expect(restored.completion!.evidence.derivation?.gaps).toEqual([]);
  } finally {
    service.dispose();
  }
});
