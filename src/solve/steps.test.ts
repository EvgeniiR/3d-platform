import { describe, expect, it } from 'vitest';
import { reconcileProgress } from './steps';

const base = ['coords', 'direction-vectors', 'dot-product', 'lengths', 'cos-angle'];

describe('reconcileProgress', () => {
  it('тот же набор шагов ничего не меняет', () => {
    expect(reconcileProgress(base, base, { revealed: 3, activeStepId: 'dot-product' })).toEqual({
      revealed: 3,
      activeStepId: 'dot-product',
      dropped: false,
    });
  });

  it('вставленный в начало шаг масштаба сдвигает счётчик, а не сворачивает показанное', () => {
    const next = ['scale-normalization', ...base];
    expect(reconcileProgress(base, next, { revealed: 2, activeStepId: 'direction-vectors' })).toEqual({
      revealed: 3,
      activeStepId: 'direction-vectors',
      dropped: false,
    });
  });

  it('добавленный в конец шаг счётчик не трогает', () => {
    const next = [...base, 'scale-restore'];
    expect(reconcileProgress(base, next, { revealed: 2, activeStepId: null })).toEqual({
      revealed: 2,
      activeStepId: null,
      dropped: false,
    });
  });

  it('обратный переход — выключение масштаба — тоже сохраняет показанное', () => {
    const previous = ['scale-normalization', ...base];
    expect(reconcileProgress(previous, base, { revealed: 3, activeStepId: 'direction-vectors' })).toEqual({
      revealed: 2,
      activeStepId: 'direction-vectors',
      dropped: false,
    });
  });

  it('исчезнувший активный шаг снимает подсветку и требует объяснения', () => {
    const next = base.filter((id) => id !== 'dot-product');
    const result = reconcileProgress(base, next, { revealed: 4, activeStepId: 'dot-product' });
    expect(result.activeStepId).toBeNull();
    expect(result.dropped).toBe(true);
    // Остальные показанные шаги остаются раскрытыми.
    expect(result.revealed).toBe(3);
  });

  it('исчезнувший шаг без подсветки сообщением не сопровождается', () => {
    // Список шагов у учителя перед глазами, и он сам этого добивался: сообщение
    // на каждую такую правку было бы шумом.
    const next = base.filter((id) => id !== 'dot-product');
    expect(reconcileProgress(base, next, { revealed: 4, activeStepId: null })).toEqual({
      revealed: 3,
      activeStepId: null,
      dropped: false,
    });
  });

  it('другая ветка решения сворачивает всё и говорит об этом', () => {
    const result = reconcileProgress(base, ['section-polygon', 'section-area'], {
      revealed: 3,
      activeStepId: 'lengths',
    });
    expect(result).toEqual({ revealed: 0, activeStepId: null, dropped: true });
  });

  it('нераскрытое решение остаётся нераскрытым', () => {
    expect(reconcileProgress(base, base, { revealed: 0, activeStepId: null })).toEqual({
      revealed: 0,
      activeStepId: null,
      dropped: false,
    });
  });
});
