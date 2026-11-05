// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ClassVariantsSet } from '../../app/document';
import { argumentProgressTask } from '../../app/solutionProgress.argument.testSupport';
import type { ClassVariantsTask } from '../../tasks/classVariants';
import { useDialogCore, type DialogCore } from './dialogCore';

let root: Root, host: HTMLDivElement;
beforeEach(() => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe('the task the class variants dialog holds', () => {
  const { state, publication } = argumentProgressTask();
  const task: ClassVariantsTask = { ...state, argument: publication.intent, documentToken: 'document:1' };
  const stored = {
    basis: 'basis',
    preservation: { profile: 'selected-argument-series-v1', original: publication.intent },
    count: 1,
    variants: [],
    excluded: [],
  } as unknown as ClassVariantsSet;

  const core: { current: DialogCore | null } = { current: null };
  function Probe({ set }: { set: ClassVariantsSet | null }) {
    core.current = useDialogCore(task, set);
    return null;
  }
  const render = (set: ClassVariantsSet | null) => act(() => root.render(<Probe set={set} />));

  it('keeps what was under way when its own first write gives the set its preservation policy', () => {
    render(null);
    const searched = core.current!.task;
    act(() => {
      core.current!.send({ type: 'store-expected', set: stored });
    });
    render(stored);
    expect(core.current!.task).not.toBe(searched);
    expect(core.current!.task.preservation).toBe(stored.preservation);
    expect(core.current!.adopted).toBe(true);
  });

  it('keeps the checked variants through its own first write and forgets them with another task', () => {
    render(null);
    const searched = core.current!.cache;
    act(() => {
      core.current!.send({ type: 'store-expected', set: stored });
    });
    render(stored);
    expect(core.current!.cache).toBe(searched);
    render(null);
    expect(core.current!.cache).not.toBe(searched);
  });

  it('treats a set that arrives from elsewhere as another task', () => {
    render(null);
    render(stored);
    expect(core.current!.task.preservation).toBe(stored.preservation);
    expect(core.current!.adopted).toBe(false);
  });
});
