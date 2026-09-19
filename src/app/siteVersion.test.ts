// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { watchSiteVersion } from './siteVersion';

describe('deployed site version', () => {
  let stop: () => void;
  const fetchVersion = vi.fn();
  const changed = vi.fn();
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', fetchVersion);
    vi.stubGlobal('location', { protocol: 'https:', href: 'https://example.test/stereometry/?x=1#lesson' });
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    fetchVersion.mockReset().mockResolvedValue(new Response(JSON.stringify({ buildId: 'current' })));
    changed.mockReset();
    stop = () => {};
  });
  afterEach(() => { stop(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('compares with the embedded build, bypasses caches and resolves the hosted subdirectory', async () => {
    stop = watchSiteVersion('current', changed);
    await vi.advanceTimersByTimeAsync(0);
    expect(changed).toHaveBeenLastCalledWith(null);
    expect(String(fetchVersion.mock.calls[0][0])).toBe('https://example.test/stereometry/version.json');
    expect(fetchVersion.mock.calls[0][1]).toMatchObject({ cache: 'no-store' });
    fetchVersion.mockResolvedValue(new Response(JSON.stringify({ buildId: 'next' })));
    await vi.advanceTimersByTimeAsync(300_000);
    expect(changed).toHaveBeenLastCalledWith('next');
    fetchVersion.mockResolvedValue(new Response(JSON.stringify({ buildId: 'current' })));
    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(0);
    expect(changed).toHaveBeenLastCalledWith(null);
  });

  it.each([null, {}, { buildId: '' }, { buildId: 3 }, { buildId: ' '.repeat(5) }, { buildId: 'x'.repeat(129) }, '<html>fallback</html>'])('ignores invalid manifests: %j', async (body) => {
    fetchVersion.mockResolvedValue(new Response(typeof body === 'string' ? body : JSON.stringify(body)));
    stop = watchSiteVersion('current', changed);
    await vi.advanceTimersByTimeAsync(0);
    expect(changed).not.toHaveBeenCalled();
  });

  it('recovers quietly from offline and server failures', async () => {
    fetchVersion.mockRejectedValueOnce(new TypeError('offline'))
      .mockResolvedValueOnce(new Response('{}', { status: 503 }))
      .mockResolvedValue(new Response(JSON.stringify({ buildId: 'next' })));
    stop = watchSiteVersion('current', changed);
    await vi.advanceTimersByTimeAsync(300_000);
    expect(changed).not.toHaveBeenCalled();
    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(0);
    expect(changed).toHaveBeenLastCalledWith('next');
  });

  it('pauses in the background and throttles focus and visibility events', async () => {
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    stop = watchSiteVersion('current', changed);
    await vi.advanceTimersByTimeAsync(300_000);
    expect(fetchVersion).not.toHaveBeenCalled();
    visibility.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    for (let i = 0; i < 5; i++) window.dispatchEvent(new Event('focus'));
    expect(fetchVersion).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(30_000);
    fetchVersion.mockResolvedValue(new Response(JSON.stringify({ buildId: 'next' })));
    window.dispatchEvent(new Event('focus'));
    await vi.advanceTimersByTimeAsync(0);
    expect(changed).toHaveBeenLastCalledWith('next');
  });

  it('aborts stalled checks, retries, and removes its listeners on cleanup', async () => {
    fetchVersion.mockImplementationOnce((_url, options: RequestInit) => new Promise((_resolve, reject) => {
      options.signal?.addEventListener('abort', () => reject(new Error('aborted')));
    }));
    stop = watchSiteVersion('current', changed);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fetchVersion.mock.calls[0][1].signal.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(290_000);
    expect(fetchVersion).toHaveBeenCalledTimes(2);
    stop();
    await vi.advanceTimersByTimeAsync(300_000);
    window.dispatchEvent(new Event('online'));
    window.dispatchEvent(new Event('focus'));
    document.dispatchEvent(new Event('visibilitychange'));
    expect(fetchVersion).toHaveBeenCalledTimes(2);
  });

  it('does not request anything for a standalone file', async () => {
    vi.stubGlobal('location', { protocol: 'file:', href: 'file:///tmp/app.html' });
    stop = watchSiteVersion('current', changed);
    await vi.advanceTimersByTimeAsync(600_000);
    expect(fetchVersion).not.toHaveBeenCalled();
  });
});
