import { describe, expect, it, vi } from 'vitest';

import { createTelemetryReporter } from './telemetry';

const BROWSER_ID = '96311f90-8d5f-4f16-afc2-fd0269db5c3f';

describe('anonymous telemetry reporter', () => {
  it('sends each fixed event once and identifies only meaningful activity by a random browser token', async () => {
    const request = vi.fn(async () => new Response(null, { status: 204 }));
    const browserId = vi.fn(() => BROWSER_ID);
    const report = createTelemetryReporter(true, request, browserId);

    report('application-opened');
    report('application-opened');
    report('scene-edited');
    await Promise.resolve();

    expect(request).toHaveBeenCalledTimes(2);
    expect(request).toHaveBeenNthCalledWith(1, '/api/telemetry', expect.objectContaining({
      method: 'POST', body: '{"event":"application-opened"}', credentials: 'omit', keepalive: true,
    }));
    expect(request).toHaveBeenNthCalledWith(2, '/api/telemetry', expect.objectContaining({
      body: `{"event":"scene-edited","browserId":"${BROWSER_ID}"}`, credentials: 'omit', keepalive: true,
    }));
    expect(browserId).toHaveBeenCalledOnce();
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
