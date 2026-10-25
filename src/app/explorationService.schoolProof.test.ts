import { describe, expect, it, vi } from 'vitest';
import type { ExplorationCommand, ExplorationResponse, ExplorationSearchCommand, ExplorationSearchResponse } from './explorationProtocol';
import { createExplorationService, type ExplorationSearchWorker, type ExplorationWorker } from './explorationService';
import { areaGoal, handle, heronAction, schoolChoice, schoolIntent, schoolRequest, schoolView } from './explorationSchoolProof.testSupport';

const JOB = {
  primary: 'competition',
  root: 'goal',
  performed: [],
  required: [],
  known: [],
  offered: [],
  retention: { witnesses: 1, macros: 1, bytes: 1 },
};
const RETENTION = { witnesses: 1, macros: 1, bytes: 1 };
const PROOF = { competition: 'competition', signature: 'signature' } as never;

type Payload = ExplorationResponse extends infer Response
  ? Response extends ExplorationResponse
    ? Omit<Response, 'key' | 'epoch' | 'sequence'>
    : never
  : never;

/** The proofs an adopt command carries. */
const batchOf = (command: ExplorationCommand | undefined): readonly unknown[] => (command?.type === 'adopt' ? command.proofs : []);

class ControlledWorker implements ExplorationWorker {
  onmessage: ExplorationWorker['onmessage'] = null;
  onerror: ExplorationWorker['onerror'] = null;
  onmessageerror: ExplorationWorker['onmessageerror'] = null;
  commands: ExplorationCommand[] = [];
  terminate = vi.fn();
  postMessage(command: ExplorationCommand) {
    this.commands.push(structuredClone(command));
  }
  respond(payload: Payload) {
    const command = this.commands.at(-1)!;
    this.onmessage?.({
      data: { key: command.key, epoch: command.epoch, sequence: command.sequence, ...payload },
    } as MessageEvent<ExplorationResponse>);
  }
}
type SearchPayload = ExplorationSearchResponse extends infer Response
  ? Response extends ExplorationSearchResponse
    ? Omit<Response, 'key' | 'epoch' | 'job'>
    : never
  : never;
class ControlledSearcher implements ExplorationSearchWorker {
  onmessage: ExplorationSearchWorker['onmessage'] = null;
  onerror: ExplorationSearchWorker['onerror'] = null;
  onmessageerror: ExplorationSearchWorker['onmessageerror'] = null;
  commands: ExplorationSearchCommand[] = [];
  terminate = vi.fn();
  postMessage(command: ExplorationSearchCommand) {
    this.commands.push(structuredClone(command));
  }
  respond(payload: SearchPayload) {
    const command = this.commands.at(-1)!;
    this.onmessage?.({
      data: { key: command.key, epoch: command.epoch, job: command.job, ...payload },
    } as MessageEvent<ExplorationSearchResponse>);
  }
}
function harness() {
  const workers: ControlledWorker[] = [];
  const searchers: ControlledSearcher[] = [];
  const service = createExplorationService(
    () => {
      const worker = new ControlledWorker();
      workers.push(worker);
      return worker;
    },
    {
      createSearchWorker: () => {
        const searcher = new ControlledSearcher();
        searchers.push(searcher);
        return searcher;
      },
    },
  );
  return { service, workers, searchers };
}

describe('generic school-proof exploration client', () => {
  it('offers the entry on a shape probe alone, also for a section outside the native profile, and creates the session only when it is requested', () => {
    const { service, workers } = harness();
    service.bind(schoolRequest('task', 'section'));
    expect(service.getSnapshot()).toMatchObject({ status: 'candidate', unsupported: null });
    expect(workers).toHaveLength(0);
    service.prepare();
    expect(workers[0].commands.map((command) => command.type)).toEqual(['create']);
    workers[0].respond({ type: 'view', view: schoolView(), restoring: false });
    expect(service.getSnapshot()).toMatchObject({ status: 'supported', busy: false, root: 'root' });
    service.dispose();
  });

  it('shows the honest unavailable state when the provider refuses a probed task', () => {
    const { service, workers } = harness();
    service.bind(schoolRequest());
    service.prepare();
    workers[0].respond({ type: 'unsupported', reason: 'profile' });
    expect(service.getSnapshot()).toMatchObject({ status: 'unsupported', unsupported: 'profile', view: null });
    service.dispose();
  });

  it('refuses a non-synthetic request without a worker and keeps the reason', () => {
    const { service, workers } = harness();
    service.bind({ ...schoolRequest(), constraints: { method: 'coordinate' }, input: { slots: {}, faces: [], method: 'coordinate' } });
    expect(service.getSnapshot()).toMatchObject({ status: 'unsupported', unsupported: 'method' });
    expect(workers).toHaveLength(0);
    service.dispose();
  });

  it('chooses with the same busy and sequence discipline as other commands', () => {
    const { service, workers } = harness();
    service.bind(schoolRequest());
    service.prepare();
    workers[0].respond({ type: 'view', view: schoolView(), restoring: false });
    expect(service.choose('choice')).toBe(true);
    expect(service.choose('choice')).toBe(false);
    expect(workers[0].commands.at(-1)).toMatchObject({ type: 'choose', choice: 'choice' });
    service.dispose();
  });

  it('terminates nothing and starts no search while the surface has not been opened', () => {
    const { service, workers, searchers } = harness();
    service.bind(schoolRequest());
    service.prepare();
    workers[0].respond({ type: 'view', view: schoolView(), restoring: false, search: JOB });
    expect(searchers).toHaveLength(0);
    expect(service.getSnapshot().search).toBe('running');
    service.dispose();
  });

  describe('the search', () => {
    function searching(name = 'task') {
      const context = harness();
      context.service.bind(schoolRequest(name));
      context.service.prepare();
      context.workers[0].respond({ type: 'view', view: schoolView({ choices: [] }), restoring: false, root: 'root', search: JOB });
      context.service.attend(true, true);
      return context;
    }

    it('starts one search worker for the open surface, from the first wave', () => {
      const { service, searchers } = searching();
      expect(searchers).toHaveLength(1);
      expect(searchers[0].commands[0]).toMatchObject({ type: 'search', key: 'task', wave: 1, quiet: 0, spec: JOB });
      expect(service.getSnapshot()).toMatchObject({ search: 'running', busy: false });
      service.dispose();
    });

    it('sends found proofs to the session in small batches and keeps looking while they are adopted', () => {
      const { service, workers, searchers } = searching();
      searchers[0].respond({ type: 'wave', wave: 2, quiet: 0, found: [PROOF, PROOF, PROOF, PROOF, PROOF], retention: RETENTION });
      expect(workers[0].commands.at(-1)).toMatchObject({ type: 'adopt', state: 'root', job: 1 });
      expect(batchOf(workers[0].commands.at(-1))).toHaveLength(4);
      expect(service.getSnapshot().search).toBe('running');
      workers[0].respond({
        type: 'adopted',
        job: 1,
        stale: false,
        adopted: 4,
        saturated: false,
        restoring: false,
        view: schoolView(),
        search: JOB,
      });
      expect(batchOf(workers[0].commands.at(-1))).toHaveLength(1);
      workers[0].respond({
        type: 'adopted',
        job: 1,
        stale: false,
        adopted: 1,
        saturated: false,
        restoring: false,
        view: schoolView({ choices: [schoolChoice('a'), schoolChoice('b')] }),
        search: JOB,
      });
      expect(service.getSnapshot().view?.choices).toHaveLength(2);
      expect(service.getSnapshot().search).toBe('running');
      service.dispose();
    });

    it('shows the search as exhausted when it finishes, and never as failed when the search worker errors', () => {
      const { service, searchers } = searching();
      searchers[0].respond({ type: 'finished', end: 'quiet', wave: 3, quiet: 2 });
      expect(service.getSnapshot()).toMatchObject({ status: 'supported', search: 'exhausted', rejection: null });
      expect(searchers[0].terminate).toHaveBeenCalledOnce();
      service.dispose();
      const second = searching('other');
      second.searchers[0].respond({ type: 'error', error: 'boom' });
      expect(second.service.getSnapshot()).toMatchObject({ status: 'supported', search: 'exhausted', rejection: null });
      second.service.dispose();
    });

    it('stops at the teacher request, keeps the shown ways, and continues from the wave it reached', () => {
      const { service, searchers } = searching();
      searchers[0].respond({ type: 'wave', wave: 3, quiet: 1, found: [], retention: RETENTION });
      expect(service.stopSearch()).toBe(true);
      expect(searchers[0].terminate).toHaveBeenCalledOnce();
      expect(service.getSnapshot()).toMatchObject({ status: 'supported', search: 'stopped' });
      expect(service.stopSearch()).toBe(false);
      expect(service.resumeSearch()).toBe(true);
      expect(service.getSnapshot().search).toBe('running');
      expect(searchers).toHaveLength(2);
      expect(searchers[1].commands[0]).toMatchObject({ type: 'search', wave: 3, quiet: 1 });
      service.dispose();
    });

    it('pauses when the tab is hidden or the surface is left, and resumes where it was left', () => {
      const { service, searchers } = searching();
      searchers[0].respond({ type: 'wave', wave: 2, quiet: 0, found: [], retention: RETENTION });
      service.attend(true, false);
      expect(searchers[0].terminate).toHaveBeenCalledOnce();
      // Paused is not stopped: the card keeps showing that the search is going on.
      expect(service.getSnapshot().search).toBe('running');
      service.attend(true, true);
      expect(searchers).toHaveLength(2);
      expect(searchers[1].commands[0]).toMatchObject({ wave: 2, quiet: 0 });
      service.attend(false, true);
      expect(searchers[1].terminate).toHaveBeenCalledOnce();
      service.attend(true, true);
      expect(searchers).toHaveLength(3);
      service.dispose();
    });

    it('does not restart a search that already runs', () => {
      const { service, searchers } = searching();
      service.attend(true, true);
      service.attend(true, true);
      expect(searchers).toHaveLength(1);
      service.dispose();
    });

    it('discards what a search found for a path that is no longer active, and restarts for the new path', () => {
      const { service, workers, searchers } = searching();
      const late = searchers[0].onmessage!;
      const command = searchers[0].commands[0];
      // The teacher chooses; the session answers with a view of a new state.
      service.focus('goal');
      workers[0].respond({
        type: 'view',
        view: schoolView({ state: 'next', choices: [] }),
        restoring: false,
        root: 'root',
        search: JOB,
      });
      expect(searchers[0].terminate).toHaveBeenCalledOnce();
      expect(searchers).toHaveLength(2);
      expect(searchers[1].commands[0]).toMatchObject({ wave: 1, quiet: 0 });
      const sent = workers[0].commands.length;
      late({
        data: {
          key: command.key,
          epoch: command.epoch,
          job: command.job,
          type: 'wave',
          wave: 2,
          quiet: 0,
          found: [PROOF],
          retention: RETENTION,
        },
      } as MessageEvent<never>);
      expect(workers[0].commands).toHaveLength(sent);
      expect(service.getSnapshot().view?.state.id).toBe('next');
      service.dispose();
    });

    it('sends the batches of one wave one at a time, each after the session answered the previous', () => {
      const { service, workers, searchers } = searching();
      searchers[0].respond({ type: 'wave', wave: 2, quiet: 0, found: Array(8).fill(PROOF), retention: RETENTION });
      expect(workers[0].commands.at(-1)).toMatchObject({ type: 'adopt' });
      // The adoption answers stale: the session moved on.
      workers[0].respond({ type: 'adopted', job: 1, stale: true, adopted: 0, saturated: false, restoring: false });
      expect(workers[0].commands.filter((command) => command.type === 'adopt')).toHaveLength(2);
      service.dispose();
    });

    it('stops searching when the session reports that its accounting has no room left', () => {
      const { service, workers, searchers } = searching();
      searchers[0].respond({ type: 'wave', wave: 2, quiet: 0, found: [PROOF], retention: RETENTION });
      workers[0].respond({
        type: 'adopted',
        job: 1,
        stale: false,
        adopted: 1,
        saturated: true,
        restoring: false,
        view: schoolView(),
        search: JOB,
      });
      expect(searchers[0].terminate).toHaveBeenCalledOnce();
      expect(service.getSnapshot().search).toBe('exhausted');
      service.dispose();
    });

    it('lets a teacher move wait only behind the batch being adopted, and sends it right after', () => {
      const { service, workers, searchers } = searching();
      searchers[0].respond({ type: 'wave', wave: 2, quiet: 0, found: [PROOF], retention: RETENTION });
      const adopt = workers[0].commands.length;
      expect(service.focus('goal')).toBe(true);
      expect(workers[0].commands).toHaveLength(adopt);
      expect(service.getSnapshot().busy).toBe(true);
      workers[0].respond({
        type: 'adopted',
        job: 1,
        stale: false,
        adopted: 1,
        saturated: false,
        restoring: false,
        view: schoolView(),
        search: JOB,
      });
      expect(workers[0].commands.at(-1)).toMatchObject({ type: 'focus', goal: 'goal' });
      service.dispose();
    });

    it('ends the search of a surface that is disposed', () => {
      const { service, searchers } = searching();
      service.dispose();
      expect(searchers[0].terminate).toHaveBeenCalledOnce();
    });

    it('does not start a search for a view that needs none', () => {
      const { service, workers, searchers } = harness();
      service.bind(schoolRequest());
      service.prepare();
      workers[0].respond({ type: 'view', view: schoolView({ status: 'complete' }), restoring: false, root: 'root', search: null });
      service.attend(true, true);
      expect(searchers).toHaveLength(0);
      expect(service.getSnapshot().search).toBe('idle');
      service.dispose();
    });
  });

  describe('restoring a saved path', () => {
    function restoring() {
      const context = harness();
      context.service.bind(schoolRequest(), schoolIntent());
      context.workers[0].respond({
        type: 'view',
        view: schoolView({ choices: [] }),
        restoring: true,
        root: 'root',
        search: JOB,
      });
      return context;
    }

    it('replays the saved intent through a fresh session at binding', () => {
      const { service, workers } = harness();
      const saved = schoolIntent();
      service.bind(schoolRequest(), saved);
      expect(service.getSnapshot()).toMatchObject({ status: 'checking', restoring: true });
      expect(workers[0].commands[0]).toMatchObject({
        type: 'create',
        resume: saved.history.map(({ kind, target, action }) => ({ kind, target, action })),
        focus: areaGoal,
      });
      expect(JSON.stringify(workers[0].commands[0])).not.toContain('handle');
      service.dispose();
    });

    it('keeps searching, with the surface closed, until the saved choice appears', () => {
      const { service, workers, searchers } = restoring();
      expect(service.getSnapshot()).toMatchObject({ status: 'supported', restoring: true, search: 'running' });
      expect(searchers).toHaveLength(1);
      searchers[0].respond({ type: 'wave', wave: 2, quiet: 0, found: [PROOF], retention: RETENTION });
      workers[0].respond({
        type: 'adopted',
        job: 1,
        stale: false,
        adopted: 1,
        saturated: false,
        restoring: false,
        view: schoolView({ choices: [] }),
        search: JOB,
      });
      expect(service.getSnapshot()).toMatchObject({ restoring: false, status: 'supported' });
      service.dispose();
    });

    it('does not search for a hidden tab while restoring, and goes on when it is visible again', () => {
      const { service, searchers } = restoring();
      service.attend(false, false);
      expect(searchers[0].terminate).toHaveBeenCalledOnce();
      service.attend(false, true);
      expect(searchers).toHaveLength(2);
      service.dispose();
    });

    it('shows the stale path, and keeps the saved intent for the retry, when the search ends without the choice', () => {
      const { service, workers, searchers } = restoring();
      searchers[0].respond({ type: 'finished', end: 'quiet', wave: 3, quiet: 2 });
      expect(service.getSnapshot()).toMatchObject({ status: 'error', restoring: false, rejection: 'no-continuation', search: 'idle' });
      service.retry();
      expect(workers[1].commands[0]).toMatchObject({
        type: 'create',
        resume: expect.arrayContaining([expect.objectContaining({ action: heronAction })]),
      });
      service.dispose();
    });

    it('shows the stale path, keeping the saved intent, when the teacher stops the search', () => {
      const { service, workers, searchers } = restoring();
      expect(service.stopSearch()).toBe(true);
      expect(searchers[0].terminate).toHaveBeenCalledOnce();
      expect(service.getSnapshot()).toMatchObject({ restoring: false, search: 'idle' });
      service.retry();
      expect(workers[1].commands[0]).toMatchObject({ type: 'create', resume: expect.any(Array) });
      service.dispose();
    });

    it('waits for the batch in flight before showing the stale path of an exhausted search', () => {
      const { service, workers, searchers } = restoring();
      searchers[0].respond({ type: 'wave', wave: 2, quiet: 0, found: [PROOF], retention: RETENTION });
      searchers[0].onmessage?.({
        data: { key: 'task', epoch: searchers[0].commands[0].epoch, job: 1, type: 'finished', end: 'quiet', wave: 3, quiet: 2 },
      } as MessageEvent<never>);
      expect(service.getSnapshot()).toMatchObject({ status: 'supported', restoring: true, search: 'running' });
      workers[0].respond({
        type: 'adopted',
        job: 1,
        stale: false,
        adopted: 1,
        saturated: false,
        restoring: true,
        view: schoolView({ choices: [] }),
        search: JOB,
      });
      expect(service.getSnapshot()).toMatchObject({ status: 'error', rejection: 'no-continuation' });
      service.dispose();
    });
  });

  it('refuses a session of another language than the saved intent', () => {
    const { service, workers } = harness();
    service.bind(schoolRequest(), schoolIntent());
    const generic = schoolView();
    workers[0].respond({
      type: 'view',
      view: { ...generic, binding: { ...generic.binding, profile: 'native-section-area-exploration-v1' } } as never,
      restoring: true,
    });
    expect(service.getSnapshot()).toMatchObject({ status: 'error' });
    service.dispose();
  });

  it('refuses a saved language of the native provider on a generic request without a worker', () => {
    const { service, workers } = harness();
    service.bind(schoolRequest(), { kind: 'native' });
    expect(service.getSnapshot()).toMatchObject({ status: 'unsupported', unsupported: 'profile' });
    expect(workers).toHaveLength(0);
    service.dispose();
  });

  describe('the moves of the redesigned card', () => {
    function opened() {
      const context = harness();
      context.service.bind(schoolRequest());
      context.service.prepare();
      context.workers[0].respond({
        type: 'view',
        view: schoolView({ choices: [schoolChoice('a')] }),
        restoring: false,
        root: 'root',
        search: JOB,
      });
      context.service.attend(true, true);
      return context;
    }
    const adopted = (view: ReturnType<typeof schoolView>) =>
      ({ type: 'adopted', job: 1, stale: false, adopted: 1, saturated: false, restoring: false, view, search: JOB }) as const;

    it('sends a chained choose and a forced run as ordinary operations with the session sequence', () => {
      const { service, workers } = opened();
      expect(service.choose('a', { through: 'perform' })).toBe(true);
      expect(workers[0].commands.at(-1)).toMatchObject({ type: 'choose', choice: 'a', through: 'perform', state: 'root' });
      workers[0].respond({ type: 'view', view: schoolView({ state: 's1' }), restoring: false, search: JOB });
      expect(service.forced()).toBe(true);
      expect(workers[0].commands.at(-1)).toMatchObject({ type: 'forced', state: 's1' });
      expect(service.forced()).toBe(false);
      service.dispose();
    });

    it('completes a proved root at once, once per state, and keeps the completion', () => {
      const { service, workers } = opened();
      const done = schoolView({ state: 'done', choices: [], status: 'complete' });
      workers[0].respond({ type: 'view', view: done, restoring: false, search: null });
      expect(workers[0].commands.at(-1)).toMatchObject({ type: 'complete', state: 'done' });
      expect(service.getSnapshot().busy).toBe(true);
      workers[0].respond({ type: 'rejected', reason: 'capacity' });
      // A refusal is not asked again for the state, even when a view of it arrives later.
      const commands = workers[0].commands.length;
      workers[0].respond({ type: 'view', view: done, restoring: false, search: null });
      expect(workers[0].commands).toHaveLength(commands);
      expect(service.getSnapshot()).toMatchObject({ completion: null, busy: false });
      const finished = schoolView({ state: 'end', choices: [], status: 'complete' });
      workers[0].respond({ type: 'view', view: finished, restoring: false, search: null });
      expect(workers[0].commands.at(-1)).toMatchObject({ type: 'complete', state: 'end' });
      const completion = { binding: finished.binding } as never;
      workers[0].respond({ type: 'completed', completion, view: finished, search: null });
      expect(service.getSnapshot()).toMatchObject({ completion, busy: false });
      expect(workers[0].commands.at(-1)).toMatchObject({ type: 'complete' });
      const count = workers[0].commands.length;
      // Returning to the path of a proved root brings its argument back.
      service.resumePrefix();
      expect(workers[0].commands.length).toBe(count + 1);
      expect(workers[0].commands.at(-1)).toMatchObject({ type: 'complete', state: 'end' });
      service.dispose();
    });

    it('counts the ways the search adds at the shown goal and marks them new until the teacher acts', () => {
      const { service, workers, searchers } = opened();
      expect(service.getSnapshot()).toMatchObject({ searchFound: 0, searchNew: [], searchOutcome: 'none' });
      searchers[0].respond({ type: 'wave', wave: 2, quiet: 0, found: [PROOF], retention: RETENTION });
      workers[0].respond(adopted(schoolView({ choices: [schoolChoice('a'), schoolChoice('b')] })));
      expect(service.getSnapshot()).toMatchObject({ searchFound: 1, searchNew: ['way-b'], searchOutcome: 'none', search: 'running' });
      searchers[0].respond({ type: 'finished', end: 'quiet', wave: 3, quiet: 2 });
      expect(service.getSnapshot()).toMatchObject({ search: 'exhausted', searchFound: 1, searchOutcome: 'found' });
      // The same ways again are not new, and the teacher's next command clears the marks.
      workers[0].respond(adopted(schoolView({ choices: [schoolChoice('a'), schoolChoice('b'), schoolChoice('c')] })));
      expect(service.getSnapshot()).toMatchObject({ searchFound: 2, searchNew: ['way-b', 'way-c'] });
      expect(service.focus('goal')).toBe(true);
      expect(service.getSnapshot()).toMatchObject({ searchFound: 2, searchNew: [] });
      service.dispose();
    });

    it('reports a search that ended without a new way as such', () => {
      const { service, searchers } = opened();
      searchers[0].respond({ type: 'finished', end: 'quiet', wave: 3, quiet: 2 });
      expect(service.getSnapshot()).toMatchObject({ search: 'exhausted', searchFound: 0, searchOutcome: 'none' });
      service.dispose();
    });

    it('steps back over the pair of events one press made', () => {
      const { service, workers } = opened();
      const event = (kind: 'choose-method' | 'perform', state: string) =>
        ({
          state: handle('state', state),
          kind,
          target: areaGoal,
          action: heronAction,
          automatic: false,
          ...(kind === 'perform' ? { explanation: { note: '', premises: [], lines: [] } } : {}),
        }) as never;
      workers[0].respond({
        type: 'view',
        view: { ...schoolView({ state: 's2' }), history: [event('choose-method', 's1'), event('perform', 's2')] },
        restoring: false,
        root: 'root',
        search: JOB,
      });
      expect(service.stepBack()).toBe(true);
      expect(workers[0].commands.at(-1)).toMatchObject({ type: 'backtrack', state: 's2', ancestor: 'root' });
      service.dispose();
    });
  });
});
