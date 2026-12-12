import { afterEach, describe, expect, it, vi } from 'vitest';

import { LANGUAGE_CHANGE_EVENT, PROJECT_EVENTS } from '../analytics/contract';
import { appLocale, setAppLocale } from '../i18n/locale';
import { createTelemetryReporter, markOperatorBrowser } from './telemetry';

const BROWSER_ID = '96311f90-8d5f-4f16-afc2-fd0269db5c3f';
const ORIGINAL_LOCALE = appLocale();

function memoryStorage(): Pick<Storage, 'getItem' | 'setItem'> {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
  };
}

afterEach(() => {
  setAppLocale(ORIGINAL_LOCALE);
  vi.unstubAllGlobals();
});

describe('anonymous telemetry reporter', () => {
  it('sends only the fixed fields on every Stereometry workflow and avoids storage on repeated inputs', () => {
    const request = vi.fn<typeof fetch>(async () => new Response(null, { status: 204 }));
    const silenced = vi.fn(() => false);
    const report = createTelemetryReporter({ enabled: true, request, browserId: () => BROWSER_ID, silenced });
    for (const event of PROJECT_EVENTS.stereometry) {
      report(event);
      report(event);
    }
    const expected = PROJECT_EVENTS.stereometry.flatMap((event) =>
      event === 'application-opened' || event === 'scene-edited' ? [event] : [event, event],
    );
    expect(silenced).toHaveBeenCalledTimes(expected.length);
    expect(request.mock.calls).toEqual(
      expected.map((event) => [
        '/api/telemetry/stereometry',
        expect.objectContaining({
          method: 'POST',
          credentials: 'omit',
          cache: 'no-store',
          keepalive: true,
          referrerPolicy: 'no-referrer',
          body: JSON.stringify({ event, browserId: BROWSER_ID, locale: event === 'application-opened' ? appLocale() : undefined }),
        }),
      ]),
    );
  });

  it('does not consume a daily sample while offline or let a blocking extension interrupt the lesson', () => {
    const request = vi.fn(() => {
      throw new Error('blocked');
    });
    const report = createTelemetryReporter({ enabled: true, request, browserId: () => null });
    vi.stubGlobal('navigator', { onLine: false });
    report('application-opened');
    report('lesson-saved');
    expect(request).not.toHaveBeenCalled();
    vi.stubGlobal('navigator', { onLine: true });
    report('application-opened');
    report('application-opened');
    report('lesson-saved');
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('samples visits and edits once per day and sends each confirmed action', async () => {
    setAppLocale('en');
    const request = vi.fn(async () => new Response(null, { status: 204 }));
    const browserId = vi.fn(() => BROWSER_ID);
    const report = createTelemetryReporter({
      enabled: true,
      request,
      browserId,
      now: () => new Date('2026-09-22T10:00:00Z'),
      silenced: () => false,
    });

    report('application-opened');
    report('application-opened');
    report('scene-edited');
    report('scene-edited');
    report('solution-prepared');
    report('solution-prepared');
    await Promise.resolve();

    expect(request).toHaveBeenCalledTimes(4);
    expect(request).toHaveBeenNthCalledWith(
      1,
      '/api/telemetry/stereometry',
      expect.objectContaining({
        method: 'POST',
        body: `{"event":"application-opened","browserId":"${BROWSER_ID}","locale":"en"}`,
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        keepalive: true,
      }),
    );
    expect(request).toHaveBeenNthCalledWith(
      2,
      '/api/telemetry/stereometry',
      expect.objectContaining({
        body: `{"event":"scene-edited","browserId":"${BROWSER_ID}"}`,
        credentials: 'omit',
        keepalive: true,
      }),
    );
    for (const call of request.mock.calls.slice(2)) {
      expect(call).toEqual([
        '/api/telemetry/stereometry',
        expect.objectContaining({
          body: `{"event":"solution-prepared","browserId":"${BROWSER_ID}"}`,
        }),
      ]);
    }
  });

  it('reports again after UTC midnight from a page left open', async () => {
    const request = vi.fn(async () => new Response(null, { status: 204 }));
    let now = new Date('2026-09-22T23:59:00Z');
    const report = createTelemetryReporter({ enabled: true, request, browserId: () => BROWSER_ID, now: () => now, silenced: () => false });

    report('scene-edited');
    now = new Date('2026-09-22T23:59:59Z');
    report('scene-edited');
    now = new Date('2026-09-23T00:00:00Z');
    report('scene-edited');
    await Promise.resolve();

    expect(request).toHaveBeenCalledTimes(2);
  });

  it('still counts the opening event when the browser keeps no token', async () => {
    setAppLocale('ru');
    const request = vi.fn(async () => new Response(null, { status: 204 }));
    createTelemetryReporter({ enabled: true, request, browserId: () => null, silenced: () => false })('application-opened');
    await Promise.resolve();

    expect(request).toHaveBeenCalledWith('/api/telemetry/stereometry', expect.objectContaining({ body: '{"event":"application-opened"}' }));
  });

  it('does nothing in an offline build and ignores a failed best-effort request', async () => {
    const disabled = vi.fn(async () => new Response(null, { status: 204 }));
    createTelemetryReporter({ enabled: false, request: disabled, silenced: () => false })('application-opened');
    expect(disabled).not.toHaveBeenCalled();

    const failed = vi.fn(async () => {
      throw new Error('offline');
    });
    createTelemetryReporter({ enabled: true, request: failed, browserId: () => BROWSER_ID, silenced: () => false })('scene-edited');
    await Promise.resolve();
    expect(failed).toHaveBeenCalledOnce();
  });

  it('reports a manual switch with a browser token and no destination language', () => {
    const request = vi.fn(async () => new Response(null, { status: 204 }));
    const options = { enabled: true, request, silenced: () => false };
    createTelemetryReporter({ ...options, browserId: () => BROWSER_ID })(LANGUAGE_CHANGE_EVENT);
    createTelemetryReporter({ ...options, browserId: () => null })(LANGUAGE_CHANGE_EVENT);

    expect(request).toHaveBeenCalledExactlyOnceWith(
      '/api/telemetry/stereometry',
      expect.objectContaining({
        body: JSON.stringify({ event: LANGUAGE_CHANGE_EVENT, browserId: BROWSER_ID }),
        keepalive: true,
        credentials: 'omit',
      }),
    );
  });

  it('stays silent in the operator browser from the moment the dashboard marks it', async () => {
    vi.stubGlobal('localStorage', memoryStorage());
    const request = vi.fn(async () => new Response(null, { status: 204 }));
    const report = createTelemetryReporter({ enabled: true, request, browserId: () => BROWSER_ID });

    report('application-opened');
    markOperatorBrowser();
    report('scene-edited');
    report('share-created');
    await Promise.resolve();

    expect(request).toHaveBeenCalledOnce();
    expect(request).toHaveBeenCalledWith(
      '/api/telemetry/stereometry',
      expect.objectContaining({ body: expect.stringContaining('application-opened') }),
    );
  });

  it('stays silent in a browser driven by automation', async () => {
    const request = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal('localStorage', memoryStorage());
    vi.stubGlobal('navigator', { webdriver: true });
    createTelemetryReporter({ enabled: true, request, browserId: () => BROWSER_ID })('application-opened');
    await Promise.resolve();
    expect(request).not.toHaveBeenCalled();
  });
});
