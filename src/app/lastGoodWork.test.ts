import { describe, expect, it, vi } from 'vitest';

import { publishShownWork, shownWork, type ShownWork } from './lastGoodWork';

function work(stored: boolean, title = 'Урок'): ShownWork & { file: ReturnType<typeof vi.fn> } {
  return {
    stored,
    file: vi.fn(),
    download() {
      this.file(title);
    },
  };
}

describe('last shown work', () => {
  it('is empty until a board reports', () => {
    expect(shownWork()).toBeNull();
  });

  it('keeps the latest report and builds the file only when asked', () => {
    const first = work(true, 'Первый');
    const withdrawFirst = publishShownWork(first);
    const second = work(false, 'Второй');
    const withdrawSecond = publishShownWork(second);

    expect(shownWork()).toBe(second);
    expect(first.file).not.toHaveBeenCalled();
    expect(second.file).not.toHaveBeenCalled();
    shownWork()?.download();
    expect(second.file).toHaveBeenCalledExactlyOnceWith('Второй');
    expect(first.file).not.toHaveBeenCalled();

    withdrawFirst();
    withdrawSecond();
  });

  it('withdraws only its own report', () => {
    const older = work(true, 'Прежняя сессия');
    const withdrawOlder = publishShownWork(older);
    const newer = work(true, 'Новая сессия');
    const withdrawNewer = publishShownWork(newer);

    // An unmounting workspace must not erase the report of the one that replaced it.
    withdrawOlder();
    expect(shownWork()).toBe(newer);

    withdrawNewer();
    expect(shownWork()).toBeNull();
  });

  it('follows a commit-by-commit republish: each commit replaces the one before', () => {
    const states = [work(false, 'r1'), work(true, 'r1'), work(false, 'r2')];
    let withdraw = (): void => {};
    for (const state of states) {
      withdraw();
      withdraw = publishShownWork(state);
      expect(shownWork()).toBe(state);
    }
    expect(shownWork()?.stored).toBe(false);
    withdraw();
    expect(shownWork()).toBeNull();
  });
});
