// @vitest-environment happy-dom
import { act, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { classVariantsService } from '../../app/classVariantsService';
import { createVariantDocument } from '../../app/classVariantDocument';
import { argumentProgressTask } from '../../app/solutionProgress.argument.testSupport';
import type { DocumentState } from '../../app/document';
import type { VariantResults } from '../../app/classVariantsProtocol';
import { setAppLocale } from '../../i18n/locale';
import { classVariantsEligibility, type ClassVariantsTask, type ClassVariant } from '../../tasks/classVariants';
import { useClassVariantsTask } from '../useClassVariantsTask';
import { solutionSourceScene } from '../../app/solutionProgress';
import { reconstructArgument, createArgumentOperation } from '../../solve/argumentSelection';
import { taskSolveInput } from '../../tasks/taskSolveInput';
import type { SetEntry } from '../../tasks/classVariantsSet';
import type { DialogCore } from './dialogCore';
import { useClassVariantOpen } from './useClassVariantOpen';
import { ClassVariantsModal } from '../ClassVariantsModal';

let task: ClassVariantsTask, variant: ClassVariant, opened: DocumentState;
let root: Root, host: HTMLDivElement;
beforeAll(() => {
  const { state, publication } = argumentProgressTask();
  task = { ...state, argument: publication.intent, documentToken: 'document:1' };
  variant = {
    number: 1,
    task,
    params: state.scene.template!.params,
    lengths: {},
    balance: 'strict',
    answerFine: { original: 'rational', variant: 'rational' },
    answerTex: publication.solution.answerTex,
    argument: publication.intent,
    seriesArgument: publication.intent,
  };
  const document = createVariantDocument(task, publication);
  if (!document.ok) throw Error(document.reason);
  opened = document.document;
});
beforeEach(() => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  setAppLocale('ru');
  vi.restoreAllMocks();
});
function Harness({ current, rows, onOpen }: { current: ClassVariantsTask; rows: SetEntry[]; onOpen: (document: DocumentState) => void }) {
  const latest = useRef({ task: current });
  latest.current = { task: current };
  // The controlled UI shell supplies no mathematical authority; the deferred worker boundary is the subject.
  const core = { task: current, latest } as unknown as DialogCore;
  const state = useClassVariantOpen(core, rows, onOpen);
  return <button onClick={() => state.openVariant(0)}>Open checked row</button>;
}
const flush = async () => {
  await act(async () => {
    await Promise.resolve();
  });
};

describe('checked variant document adoption', () => {
  it.each(['document', 'locale', 'selector'] as const)('ignores a late Open response after %s changes', async (change) => {
    let resolve!: (result: VariantResults['open']) => void;
    vi.spyOn(classVariantsService, 'open').mockImplementation(
      () =>
        new Promise((ready) => {
          resolve = ready;
        }),
    );
    const adopted = vi.fn();
    const rows: SetEntry[] = [{ variant, source: 'generated' }];
    await act(async () => root.render(<Harness current={task} rows={rows} onOpen={adopted} />));
    await act(async () => host.querySelector('button')!.click());
    if (change === 'locale') setAppLocale('en');
    else {
      const current = change === 'document' ? { ...task, documentToken: 'document:2' } : task;
      const next =
        change === 'selector'
          ? [{ ...rows[0], variant: { ...variant, argument: { ...variant.argument!, sourceFingerprint: 'other' } } }]
          : rows;
      await act(async () => root.render(<Harness current={current} rows={next} onOpen={adopted} />));
    }
    resolve({ ok: true, document: opened, payloadBytes: 1 });
    await flush();
    expect(adopted).not.toHaveBeenCalled();
  });

  it('uses the solver question membership for eligibility and opening while preserving current names', async () => {
    const { state } = argumentProgressTask();
    const drawn = {
      ...state,
      scene: {
        ...state.scene,
        points: [
          ...state.scene.points.map((point) => (point.id === 'A' ? { ...point, name: 'X' } : point)),
          { id: 'lesson-extra', name: 'W', role: 'aux' as const, def: { kind: 'coords' as const, x: '1000', y: '1000', z: '1000' } },
        ],
      },
    };
    const source = solutionSourceScene(drawn, state.solutionProgress!.source);
    let derived: ClassVariantsTask | undefined;
    function Projection() {
      derived = useClassVariantsTask(drawn, null, undefined, source);
      return null;
    }
    await act(async () => root.render(<Projection />));
    expect(classVariantsEligibility(derived!).ok).toBe(true);
    expect(derived!.scene.points.some((point) => point.id === 'lesson-extra')).toBe(false);
    expect(derived!.scene.points.find((point) => point.id === 'A')!.name).toBe('X');
    const publication = reconstructArgument(
      'distance-point-plane',
      { ...taskSolveInput(derived!)!, method: derived!.solutionMethod, scale: derived!.scale },
      derived!.argument!,
      createArgumentOperation(),
    );
    expect(publication.status).toBe('published');
    if (publication.status !== 'published') return;
    expect(publication.solution.question).toContain('X');
    const document = createVariantDocument(derived!, publication);
    expect(document.ok).toBe(true);
    if (document.ok) expect(document.document.scene.points.some((point) => point.id === 'lesson-extra')).toBe(false);
  });

  it('binds unsaved Replace to the captured series original instead of optimizing the current original again', async () => {
    const { argument: _chosen, ...automatic } = task;
    vi.spyOn(classVariantsService, 'generate').mockResolvedValue({
      ok: true,
      variants: [variant],
      requested: 10,
      tried: 1,
      stats: { rejectedByStepGate: 0, stepValuesCompared: 1, stepValuesSkipped: 0, secondSweepTried: 0 },
      preservation: { profile: 'selected-argument-series-v1', original: variant.seriesArgument! },
    });
    const next = vi.spyOn(classVariantsService, 'next').mockImplementation(() => new Promise(() => {}));
    await act(async () =>
      root.render(<ClassVariantsModal task={automatic} title="Variants" stored={null} onStore={vi.fn()} onClose={vi.fn()} />),
    );
    await flush();
    const replace = host.querySelector<HTMLButtonElement>('[aria-label="Заменить вариант 1"]');
    expect(replace).not.toBeNull();
    await act(async () => replace!.click());
    expect(next).toHaveBeenCalledTimes(1);
    expect(next.mock.calls[0][0].preservation?.original).toEqual(variant.seriesArgument);
  });

  it('hands the fresh document to the existing replacement callback only for the current row', async () => {
    let resolve!: (result: VariantResults['open']) => void;
    vi.spyOn(classVariantsService, 'open').mockImplementation(
      () =>
        new Promise((ready) => {
          resolve = ready;
        }),
    );
    const adopted = vi.fn();
    const rows: SetEntry[] = [{ variant, source: 'generated' }];
    await act(async () => root.render(<Harness current={task} rows={rows} onOpen={adopted} />));
    await act(async () => host.querySelector('button')!.click());
    resolve({ ok: true, document: opened, payloadBytes: JSON.stringify(opened).length });
    await flush();
    expect(adopted).toHaveBeenCalledWith(opened);
  });
});
