/** Observe the deployed build through its small manifest, without fetching the application page. */
export function watchSiteVersion(currentBuild: string, onVersion: (version: string | null) => void): () => void {
  let stopped = false;
  let pending: AbortController | null = null;
  let lastCheck = -Infinity;
  const check = async () => {
    if (stopped || pending || document.visibilityState === 'hidden' || Date.now() - lastCheck < 30_000) return;
    lastCheck = Date.now();
    const controller = new AbortController();
    pending = controller;
    const timeout = setTimeout(() => controller.abort(), 10_000);
    try {
      const response = await fetch(new URL('./version.json', location.href), {
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!response.ok) return;
      const data: unknown = await response.json();
      // An old host may return its HTML fallback; neither that nor an outage is an update.
      if (
        !data ||
        typeof data !== 'object' ||
        !('buildId' in data) ||
        typeof data.buildId !== 'string' ||
        !/^[a-zA-Z0-9_-]{1,128}$/.test(data.buildId)
      )
        return;
      if (!stopped) onVersion(data.buildId === currentBuild ? null : data.buildId);
    } catch {
      // Offline work continues; retry on the next interval or return to the page.
    } finally {
      clearTimeout(timeout);
      pending = null;
    }
  };
  const requestCheck = () => {
    void check();
  };
  const online = () => {
    lastCheck = -Infinity;
    requestCheck();
  };
  const timer = setInterval(requestCheck, 5 * 60_000);
  window.addEventListener('focus', requestCheck);
  window.addEventListener('online', online);
  document.addEventListener('visibilitychange', requestCheck);
  requestCheck();
  return () => {
    stopped = true;
    clearInterval(timer);
    pending?.abort();
    window.removeEventListener('focus', requestCheck);
    window.removeEventListener('online', online);
    document.removeEventListener('visibilitychange', requestCheck);
  };
}
