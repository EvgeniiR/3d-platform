import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CatalogBackend } from './catalog';
import { publicationViewToken, recordAcceptedPublication } from './catalogViews';

afterEach(() => vi.unstubAllGlobals());

describe('accepted publication view delivery', () => {
  it('keeps tokens scoped to a publication and UTC day even when browser storage is denied', () => {
    vi.stubGlobal('localStorage', {
      getItem() {
        throw new Error('denied');
      },
      setItem() {
        throw new Error('denied');
      },
    });
    const today = new Date('2026-09-10T23:59:59Z');
    const token = publicationViewToken('views-task-one', today);
    expect(publicationViewToken('views-task-one', today)).toBe(token);
    expect(publicationViewToken('views-task-two', today)).not.toBe(token);
    expect(publicationViewToken('views-task-one', new Date('2026-09-11T00:00:00Z'))).not.toBe(token);
  });

  it('retries a lost response with the same receipt and never rejects the accepted lesson', async () => {
    const recordView = vi.fn().mockRejectedValueOnce(new Error('connection dropped')).mockResolvedValue({ counted: false, views: 1 });
    await expect(recordAcceptedPublication({ recordView } as unknown as CatalogBackend, 'accepted-scene')).resolves.toBeUndefined();
    expect(recordView).toHaveBeenCalledTimes(2);
    expect(recordView.mock.calls[1]).toEqual(recordView.mock.calls[0]);
  });

  it.each([400, 401, 403, 404, 429])('does not retry authoritative response %s', async (status) => {
    const recordView = vi.fn().mockRejectedValue({ status });
    await expect(recordAcceptedPublication({ recordView } as unknown as CatalogBackend, 'rejected-metric')).resolves.toBeUndefined();
    expect(recordView).toHaveBeenCalledTimes(1);
  });
});
