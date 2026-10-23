import { classVariantsSelectionKey } from './classVariantsProtocol';
import { describe, expect, it } from 'vitest';
import { createInitialState, reducer } from './store';
import { LIBRARY } from '../tasks/library';
import {
  classVariantFromParams,
  checkTeacherVariant,
  generateClassVariants,
  nextClassVariants,
  solveVariant,
  type ClassVariantsCheckpoint,
} from '../tasks/classVariants';
import { executeClassVariantsCommand } from './classVariantsExecution';
import type { ClassVariantsCommand, ClassVariantsResponse } from './classVariantsProtocol';
const task = reducer(createInitialState(), { type: 'load-library-task', task: LIBRARY.find((entry) => entry.id === 'pyramid4-volume')! });
const command = (operation: ClassVariantsCommand['operation']): ClassVariantsCommand => ({
  id: 7,
  taskToken: 3,
  selectionKey: classVariantsSelectionKey(task),
  locale: 'ru',
  task,
  operation,
});
async function execute(operation: ClassVariantsCommand['operation']) {
  const messages: ClassVariantsResponse[] = [];
  await executeClassVariantsCommand(command(operation), (message) => messages.push(structuredClone(message)));
  const last = messages.at(-1)!;
  if (last.type !== 'result') throw Error('Missing result');
  return { messages, last };
}
describe('variant worker execution parity', () => {
  it('returns the unchanged complete generation result and exact card answers', async () => {
    const expected = await generateClassVariants(task, { count: 4 });
    const { messages, last } = await execute({ kind: 'generate', count: 4 });
    expect(last.result).toEqual(expected);
    expect(
      messages
        .filter((message) => message.type === 'progress')
        .every(
          (message) => message.type !== 'progress' || message.progress.accepted === (message.variants?.length ?? message.progress.accepted),
        ),
    ).toBe(true);
    expect(last.presented.map(({ answer }) => answer)).toEqual(expected.variants!.map(solveVariant));
    expect(
      last.presented.every(({ variant }) => (last.result as typeof expected).variants!.some((item) => item.task === variant.task)),
    ).toBe(true);
  });
  it('uses exact chooseSet checkpoints for cooperative stop as well as worker interruption', async () => {
    const abort = new AbortController();
    let checkpoint: ClassVariantsCheckpoint | undefined;
    const result = await generateClassVariants(task, {
      count: 8,
      signal: abort.signal,
      onCheckpoint: (current) => {
        if (current.variants.length === 2) {
          checkpoint = structuredClone(current);
          abort.abort();
        }
      },
    });
    expect(result).toMatchObject({ ok: false, code: 'aborted', found: 2 });
    expect(result.variants).toEqual(checkpoint!.variants);
    expect(result.stats).toEqual(checkpoint!.stats);
  });
  it('preserves next/exclusion and first-failure stored validation semantics', async () => {
    const initial = await generateClassVariants(task, { count: 4 });
    const operation = { kind: 'next' as const, count: 2, setSize: 6, exclude: initial.variants!.map((variant) => variant.params) };
    expect((await execute(operation)).last.result).toEqual(await nextClassVariants(task, operation));
    const params = [initial.variants![0].params, { a: '-1', h: '-1' }, initial.variants![1].params];
    const { messages, last } = await execute({ kind: 'validate', variants: params.map((params) => ({ params, source: 'generated' })) });
    expect(last.result).toEqual(params.slice(0, 2).map((value) => classVariantFromParams(task, value)));
    expect(messages.filter((message) => message.type === 'checked')).toHaveLength(2);
  });
  it('keeps teacher checks and only requested warning recalculations unchanged', async () => {
    const initial = await generateClassVariants(task, { count: 4 });
    const variant = initial.variants![0];
    const expected = checkTeacherVariant(task, variant.params, [], []);
    expect((await execute({ kind: 'teacher', params: variant.params, existing: [], known: [] })).last.result).toEqual(expected);
    const entries = initial.variants!.map((variant) => ({ variant, source: 'teacher' as const }));
    const others = entries.slice(1).map(({ variant }) => variant);
    const checked = checkTeacherVariant(
      task,
      variant.params,
      others.map((variant) => variant.params),
      others,
    );
    expect((await execute({ kind: 'warnings', entries, indexes: [0] })).last.result).toEqual([
      { index: 0, warnings: checked.ok ? checked.warnings : [] },
    ]);
  });
});
