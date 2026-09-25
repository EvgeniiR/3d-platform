import { describe, expect, it } from 'vitest';
import { reconcileProgress } from './steps';

const base = ['coords', 'direction-vectors', 'dot-product', 'lengths', 'cos-angle'];

describe('reconcileProgress', () => {
  it('тот же набор шагов ничего не меняет', () => {
    expect(reconcileProgress(base, base, { revealed: 3, activeStepId: 'dot-product', stage: 'full' })).toEqual({
      revealed: 3,
      activeStepId: 'dot-product',
      stage: 'full',
      dropped: false,
    });
  });

  it('вставленный в начало шаг масштаба сдвигает счётчик, а не сворачивает показанное', () => {
    const next = ['scale-normalization', ...base];
    expect(reconcileProgress(base, next, { revealed: 2, activeStepId: 'direction-vectors', stage: 'full' })).toEqual({
      revealed: 3,
      activeStepId: 'direction-vectors',
      stage: 'full',
      dropped: false,
    });
  });

  it('добавленный в конец шаг счётчик не трогает', () => {
    const next = [...base, 'scale-restore'];
    expect(reconcileProgress(base, next, { revealed: 2, activeStepId: null, stage: 'full' })).toEqual({
      revealed: 2,
      activeStepId: null,
      stage: 'full',
      dropped: false,
    });
  });

  it('обратный переход — выключение масштаба — тоже сохраняет показанное', () => {
    const previous = ['scale-normalization', ...base];
    expect(reconcileProgress(previous, base, { revealed: 3, activeStepId: 'direction-vectors', stage: 'full' })).toEqual({
      revealed: 2,
      activeStepId: 'direction-vectors',
      stage: 'full',
      dropped: false,
    });
  });

  it('исчезнувший активный шаг снимает подсветку и требует объяснения', () => {
    const next = base.filter((id) => id !== 'dot-product');
    const result = reconcileProgress(base, next, { revealed: 4, activeStepId: 'dot-product', stage: 'full' });
    expect(result.activeStepId).toBeNull();
    expect(result.dropped).toBe(true);
    // Остальные показанные шаги остаются раскрытыми.
    expect(result.revealed).toBe(3);
  });

  it('исчезнувший шаг без подсветки сообщением не сопровождается', () => {
    // Список шагов у учителя перед глазами, и он сам этого добивался: сообщение
    // на каждую такую правку было бы шумом.
    const next = base.filter((id) => id !== 'dot-product');
    expect(reconcileProgress(base, next, { revealed: 4, activeStepId: null, stage: 'full' })).toEqual({
      revealed: 3,
      activeStepId: null,
      stage: 'full',
      dropped: false,
    });
  });

  it('другая ветка решения сворачивает всё и говорит об этом', () => {
    const result = reconcileProgress(base, ['section-polygon', 'section-area'], {
      revealed: 3,
      activeStepId: 'lengths',
      stage: 'full',
    });
    expect(result).toEqual({ revealed: 0, activeStepId: null, stage: 'full', dropped: true });
  });

  it('нераскрытое решение остаётся нераскрытым', () => {
    expect(reconcileProgress(base, base, { revealed: 0, activeStepId: null, stage: 'full' })).toEqual({
      revealed: 0,
      activeStepId: null,
      stage: 'full',
      dropped: false,
    });
  });
});

describe('reconcileProgress carries the question stage of the last revealed step', () => {
  it('keeps a step waiting at its question when it is still the last revealed one', () => {
    expect(reconcileProgress(base, base, { revealed: 3, activeStepId: 'dot-product', stage: 'question' })).toEqual({
      revealed: 3,
      activeStepId: 'dot-product',
      stage: 'question',
      dropped: false,
    });
    // A scale step inserted in front shifts the counter; the waiting step still waits.
    const scaled = ['scale-normalization', ...base];
    expect(reconcileProgress(base, scaled, { revealed: 3, activeStepId: 'dot-product', stage: 'question' }).stage)
      .toBe('question');
  });

  it('opens in full a step that was already opened in full, whatever became of the waiting one', () => {
    // The waiting step vanished: the range now ends on a step the class has read in full.
    const next = base.filter((id) => id !== 'dot-product');
    expect(reconcileProgress(base, next, { revealed: 3, activeStepId: 'dot-product', stage: 'question' })).toEqual({
      revealed: 2,
      activeStepId: null,
      stage: 'full',
      dropped: true,
    });
  });

  it('never leaves a stage without a revealed step', () => {
    expect(reconcileProgress(base, ['other'], { revealed: 2, activeStepId: null, stage: 'question' }).stage).toBe('full');
    expect(reconcileProgress(base, base, { revealed: 0, activeStepId: null, stage: 'question' }).stage).toBe('full');
  });

  it('keeps every stage of a sweep over the same list, and moves none', () => {
    for (let revealed = 0; revealed <= base.length; revealed += 1) {
      for (const stage of ['question', 'full'] as const) {
        const result = reconcileProgress(base, base, { revealed, activeStepId: null, stage });
        expect(result.revealed).toBe(revealed);
        expect(result.stage).toBe(revealed > 0 ? stage : 'full');
      }
    }
  });
});
