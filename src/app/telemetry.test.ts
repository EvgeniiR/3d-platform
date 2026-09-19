import { describe, expect, it, vi } from 'vitest';

import { createTelemetryReporter } from './telemetry';

describe('anonymous telemetry reporter', () => {
  it('sends each fixed event once without credentials or identifiers', async () => {
    const request = vi.fn(async () => new Response(null, { status: 204 }));
    const report = createTelemetryReporter(true, request);

    report('application-opened');
    report('application-opened');
    report('scene-edited');
    await Promise.resolve();

    expect(request).toHaveBeenCalledTimes(2);
    expect(request).toHaveBeenNthCalledWith(1, '/api/telemetry', expect.objectContaining({
      method: 'POST', body: '{"event":"application-opened"}', credentials: 'omit', keepalive: true,
    }));
    expect(request).toHaveBeenNthCalledWith(2, '/api/telemetry', expect.objectContaining({
      body: '{"event":"scene-edited"}', credentials: 'omit', keepalive: true,
    }));
  });

  it('does nothing in an offline build and ignores a failed best-effort request', async () => {
    const disabled = vi.fn(async () => new Response(null, { status: 204 }));
    createTelemetryReporter(false, disabled)('application-opened');
    expect(disabled).not.toHaveBeenCalled();

    const failed = vi.fn(async () => { throw new Error('offline'); });
    createTelemetryReporter(true, failed)('application-opened');
    await Promise.resolve();
    expect(failed).toHaveBeenCalledOnce();
  });
});
