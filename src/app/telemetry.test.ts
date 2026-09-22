import { describe, expect, it, vi } from 'vitest';

import { createTelemetryReporter } from './telemetry';

const BROWSER_ID = '96311f90-8d5f-4f16-afc2-fd0269db5c3f';

describe('anonymous telemetry reporter', () => {
  it('sends each fixed event once per day with the random browser token', async () => {
    const request = vi.fn(async () => new Response(null, { status: 204 }));
    const browserId = vi.fn(() => BROWSER_ID);
    const report = createTelemetryReporter(true, request, browserId, () => new Date('2026-09-22T10:00:00Z'));

    report('application-opened');
    report('application-opened');
    report('scene-edited');
    await Promise.resolve();

    expect(request).toHaveBeenCalledTimes(2);
    expect(request).toHaveBeenNthCalledWith(1, '/api/telemetry', expect.objectContaining({
      method: 'POST', body: `{"event":"application-opened","browserId":"${BROWSER_ID}"}`, credentials: 'omit', keepalive: true,
    }));
    expect(request).toHaveBeenNthCalledWith(2, '/api/telemetry', expect.objectContaining({
      body: `{"event":"scene-edited","browserId":"${BROWSER_ID}"}`, credentials: 'omit', keepalive: true,
    }));
  });

  it('reports again after UTC midnight from a page left open', async () => {
    const request = vi.fn(async () => new Response(null, { status: 204 }));
    let now = new Date('2026-09-22T23:59:00Z');
    const report = createTelemetryReporter(true, request, () => BROWSER_ID, () => now);

    report('scene-edited');
    now = new Date('2026-09-22T23:59:59Z');
    report('scene-edited');
    now = new Date('2026-09-23T00:00:00Z');
    report('scene-edited');
    await Promise.resolve();

    expect(request).toHaveBeenCalledTimes(2);
  });

  it('still counts the event when the browser keeps no token', async () => {
    const request = vi.fn(async () => new Response(null, { status: 204 }));
    createTelemetryReporter(true, request, () => null)('application-opened');
    await Promise.resolve();

    expect(request).toHaveBeenCalledWith('/api/telemetry', expect.objectContaining({ body: '{"event":"application-opened"}' }));
  });

  it('does nothing in an offline build and ignores a failed best-effort request', async () => {
    const disabled = vi.fn(async () => new Response(null, { status: 204 }));
    createTelemetryReporter(false, disabled)('application-opened');
    expect(disabled).not.toHaveBeenCalled();

    const failed = vi.fn(async () => { throw new Error('offline'); });
    createTelemetryReporter(true, failed, () => BROWSER_ID)('scene-edited');
    await Promise.resolve();
    expect(failed).toHaveBeenCalledOnce();
  });
});
