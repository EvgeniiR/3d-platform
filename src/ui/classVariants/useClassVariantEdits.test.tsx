// @vitest-environment happy-dom
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { classVariantsService } from '../../app/classVariantsService';
import type { ClassVariantsSet } from '../../app/document';
import { createInitialState } from '../../app/store';
import { classVariantsBasis, type ClassVariant } from '../../tasks/classVariants';
import { DEFAULT_CLASS_VARIANTS_SETTINGS } from '../../tasks/classVariantsSet';
import { useDialogCore } from './dialogCore';
import { useClassVariantEdits } from './useClassVariantEdits';

it.each([false, true])(
  'retains newer print settings when a replacement worker returns with initially stored=%s',
  async (initiallyStored) => {
    Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
    const task = createInitialState();
    const variant = (a: string): ClassVariant => ({
      number: 1,
      params: { a },
      lengths: { a },
      task,
      answerTex: `d=${a}`,
      balance: 'strict',
      answerFine: { original: 'rational', variant: 'rational' },
    });
    const variants = [variant('3'), variant('4'), variant('5')];
    const original: ClassVariantsSet = {
      ...DEFAULT_CLASS_VARIANTS_SETTINGS,
      basis: classVariantsBasis(task),
      count: 2,
      excluded: [],
      variants: variants.slice(0, 2).map((value) => ({ params: value.params, source: 'generated' })),
    };
    let finish!: (result: Awaited<ReturnType<typeof classVariantsService.next>>) => void;
    const next = vi.spyOn(classVariantsService, 'next').mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    let current: ReturnType<typeof useClassVariantEdits>,
      saved: ClassVariantsSet | null = initiallyStored ? original : null;
    function Harness() {
      const [stored, store] = useState<ClassVariantsSet | null>(initiallyStored ? original : null);
      saved = stored;
      const core = useDialogCore(task, stored);
      current = useClassVariantEdits(
        core,
        (stored?.variants ?? original.variants).map((row, index) => ({
          variant: { ...variants.find((value) => value.params.a === row.params.a)!, number: index + 1 },
          source: row.source,
        })),
        (value) => {
          if (value) store(value);
        },
      );
      return null;
    }
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    try {
      await act(async () => root.render(<Harness />));
      await act(async () => current!.replaceVariant(0));
      expect(next).toHaveBeenCalledTimes(1);
      await act(async () => current!.applySettings({ drawing: false, decimals: true, print: 'answers' }));
      await act(async () =>
        finish({
          ok: true,
          variants: [variants[2]],
          requested: 1,
          exhausted: false,
          tried: 1,
          stats: { rejectedByStepGate: 0, stepValuesCompared: 0, stepValuesSkipped: 0, secondSweepTried: 0 },
        }),
      );
      expect(saved?.variants[0].params).toEqual({ a: '5' });
      expect(saved).toMatchObject({ drawing: false, decimals: true, print: 'answers' });
    } finally {
      act(() => root.unmount());
      host.remove();
      next.mockRestore();
    }
  },
);
