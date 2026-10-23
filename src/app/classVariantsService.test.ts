import { afterEach, describe, expect, it, vi } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import type { ClassVariant, ClassVariantsTask } from '../tasks/classVariants';
import { createClassVariantsService, type ClassVariantsWorker } from './classVariantsService';
import { preparedVariantAnswer } from './classVariantsPresentation';
import type { ClassVariantsCommand, ClassVariantsResponse } from './classVariantsProtocol';

type Payload = ClassVariantsResponse extends infer R
  ? R extends ClassVariantsResponse
    ? Omit<R, 'id' | 'taskToken' | 'selectionKey' | 'locale'>
    : never
  : never;
class ControlledWorker implements ClassVariantsWorker {
  onmessage: ClassVariantsWorker['onmessage'] = null;
  onerror: ClassVariantsWorker['onerror'] = null;
  onmessageerror: ClassVariantsWorker['onmessageerror'] = null;
  commands: ClassVariantsCommand[] = [];
  terminate = vi.fn();
  postMessage(command: ClassVariantsCommand) {
    this.commands.push(structuredClone(command));
  }
  respond(payload: Payload) {
    const { id, taskToken, selectionKey, locale } = this.commands[0];
    this.onmessage?.({ data: structuredClone({ id, taskToken, selectionKey, locale, ...payload }) } as MessageEvent<ClassVariantsResponse>);
  }
}
const stats = { rejectedByStepGate: 0, stepValuesCompared: 3, stepValuesSkipped: 1, secondSweepTried: 0 };
const task = { scene: { exact: 9007199254740993n }, scale: { kind: 'plain' } } as unknown as ClassVariantsTask;
const variant = (value: string): ClassVariant => ({
  number: 1,
  params: { a: value },
  lengths: { a: value },
  task,
  answerTex: value,
  balance: 'strict',
  answerFine: { original: 'integer', variant: 'integer' },
});
function harness() {
  const workers: ControlledWorker[] = [];
  const createWorker = vi.fn(() => {
    const worker = new ControlledWorker();
    workers.push(worker);
    return worker;
  });
  return { workers, createWorker, service: createClassVariantsService(createWorker) };
}
afterEach(() => setAppLocale('ru'));

describe('variant worker lifetime', () => {
  it('detaches exact requests and terminates synchronous work with the latest complete selected checkpoint', async () => {
    const { service, workers } = harness();
    const abort = new AbortController();
    const pending = service.generate(task, { count: 8, signal: abort.signal });
    const worker = workers[0];
    expect(worker.commands[0].task).toEqual(task);
    expect(worker.commands[0].task).not.toBe(task);
    const first = variant('3');
    worker.respond({
      type: 'progress',
      progress: { accepted: 1, target: 8, tried: 4 },
      stats,
      variants: [first],
      presented: [{ variant: first, answer: { answerTex: '3' } }],
    });
    // A strict-bar transition replaces the chosen vector; it must never append to stale loose choices.
    const strict = variant('4');
    worker.respond({
      type: 'progress',
      progress: { accepted: 1, target: 8, tried: 7 },
      stats,
      variants: [strict],
      presented: [{ variant: strict, answer: { answerTex: '4' } }],
    });
    worker.respond({ type: 'progress', progress: { accepted: 1, target: 8, tried: 9 }, stats, presented: [] });
    const queued = worker.onmessage!;
    abort.abort();
    const result = await pending;
    expect(result).toMatchObject({ ok: false, code: 'aborted', found: 1, tried: 9, stats, variants: [{ params: { a: '4' } }] });
    expect(worker.terminate).toHaveBeenCalledTimes(1);
    expect(worker.onmessage).toBeNull();
    expect(preparedVariantAnswer(result.variants![0])).toEqual({ answerTex: '4' });
    queued({ data: { ...worker.commands[0], type: 'error', error: 'late' } } as never);
    expect(worker.terminate).toHaveBeenCalledTimes(1);
  });
  it.each(['id', 'taskToken', 'selectionKey', 'locale'] as const)(
    'ignores a foreign %s before publishing progress or a result',
    async (field) => {
      const { service, workers } = harness();
      const progress = vi.fn();
      const abort = new AbortController();
      const pending = service.generate(task, { count: 4, signal: abort.signal, onProgress: progress });
      const worker = workers[0],
        header = worker.commands[0];
      worker.onmessage!({
        data: {
          id: header.id,
          taskToken: header.taskToken,
          selectionKey: header.selectionKey,
          locale: header.locale,
          [field]: field === 'locale' ? 'en' : 999,
          type: 'progress',
          progress: { accepted: 99, target: 4, tried: 99 },
          stats,
          presented: [],
        },
      } as never);
      expect(progress).not.toHaveBeenCalled();
      abort.abort();
      expect(await pending).toMatchObject({ ok: false, code: 'aborted', found: 0, tried: 0 });
    },
  );
  it('isolates rapid reruns and locale changes from queued progress, completion and errors', async () => {
    const { service, workers } = harness();
    const abort = new AbortController();
    const first = service.generate(task, { count: 4, signal: abort.signal });
    const stale = workers[0].onmessage!,
      staleError = workers[0].onerror!;
    abort.abort();
    await first;
    setAppLocale('en');
    const progress = vi.fn();
    const second = service.generate(task, { count: 2, onProgress: progress });
    stale({ data: { ...workers[0].commands[0], type: 'error', error: 'obsolete' } } as never);
    staleError({ message: 'obsolete' } as ErrorEvent);
    expect(workers[1].commands[0].locale).toBe('en');
    workers[1].respond({
      type: 'result',
      kind: 'generate',
      result: { ok: true, variants: [], requested: 2, tried: 0, stats },
      presented: [],
    });
    expect(await second).toMatchObject({ ok: true, requested: 2 });
    expect(progress).not.toHaveBeenCalled();
    expect(workers[1].terminate).toHaveBeenCalledTimes(1);
  });
  it('retains completed stored checks but drops in-flight checks on cancellation', async () => {
    const { service, workers } = harness();
    const abort = new AbortController(),
      checked = vi.fn();
    const pending = service.validate(
      task,
      [
        { params: { a: '3' }, source: 'generated' },
        { params: { a: '4' }, source: 'generated' },
      ],
      { signal: abort.signal, onChecked: checked },
    );
    workers[0].respond({ type: 'checked', index: 0, checked: { ok: true, variant: variant('3') }, presented: [] });
    const stale = workers[0].onmessage!;
    abort.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    stale({
      data: { ...workers[0].commands[0], type: 'checked', index: 1, checked: { ok: true, variant: variant('4') }, presented: [] },
    } as never);
    expect(checked).toHaveBeenCalledTimes(1);
    expect(workers[0].terminate).toHaveBeenCalledTimes(1);
  });
  it('reports transport failures without mathematical fallback and can start a fresh job', async () => {
    const { service, workers } = harness();
    const failed = service.generate(task, { count: 4 });
    const rejection = expect(failed).rejects.toThrow('broken');
    workers[0].onerror!({ message: 'broken' } as ErrorEvent);
    await rejection;
    const next = service.generate(task, { count: 4 });
    const unreadable = expect(next).rejects.toThrow('could not be read');
    workers[1].onmessageerror!({} as MessageEvent);
    await unreadable;
    expect(workers.every((worker) => worker.terminate.mock.calls.length === 1)).toBe(true);
    const setup = createClassVariantsService(() => {
      throw Error('unavailable');
    });
    await expect(setup.generate(task, { count: 4 })).rejects.toThrow('unavailable');
    const worker = new ControlledWorker();
    worker.postMessage = () => {
      throw Error('uncloneable');
    };
    await expect(createClassVariantsService(() => worker).generate(task, { count: 4 })).rejects.toThrow('uncloneable');
    expect(worker.terminate).toHaveBeenCalledOnce();
  });
  it('refuses late locale-bound results and never reads their answer cache in another language', async () => {
    const { service, workers } = harness();
    const pending = service.generate(task, { count: 2 });
    const rejection = expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    setAppLocale('en');
    const item = variant('3');
    workers[0].respond({
      type: 'result',
      kind: 'generate',
      result: { ok: true, variants: [item], requested: 2, tried: 1, stats },
      presented: [{ variant: item, answer: { answerTex: 'foreign' } }],
    });
    await rejection;
    expect(workers[0].terminate).toHaveBeenCalledOnce();
    expect(preparedVariantAnswer(item)).toBeNull();
  });
  it('does not start an already canceled job and cleans up cancellation during worker creation', async () => {
    const { service, createWorker } = harness();
    const abort = new AbortController();
    abort.abort();
    expect(await service.next(task, { count: 1, setSize: 4, exclude: [], signal: abort.signal })).toMatchObject({
      code: 'aborted',
      found: 0,
    });
    expect(createWorker).not.toHaveBeenCalled();
    const during = new AbortController(),
      worker = new ControlledWorker();
    const pending = createClassVariantsService(() => {
      during.abort();
      return worker;
    }).generate(task, { count: 4, signal: during.signal });
    expect(await pending).toMatchObject({ code: 'aborted', found: 0 });
    expect(worker.terminate).toHaveBeenCalledOnce();
    expect(worker.commands).toHaveLength(0);
  });
});
