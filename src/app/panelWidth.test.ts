import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PANEL_CEILING,
  PANEL_DEFAULT,
  PANEL_MIN,
  clampPanelWidth,
  effectivePanelWidth,
  panelLimits,
  readStoredPanelWidths,
  storePanelWidth,
} from './panelWidth';

const WINDOWS = [760, 900, 1024, 1366, 1400, 1401, 1440, 1600, 1920, 2560, 3840];

describe('panel width limits', () => {
  it('always contain the default and keep the range ordered, at every window width', () => {
    for (const mode of ['wide', 'drawer'] as const) {
      for (const width of WINDOWS) {
        const { min, max } = panelLimits(mode, width);
        expect(min).toBe(PANEL_MIN);
        expect(max).toBeGreaterThanOrEqual(PANEL_DEFAULT[mode]);
        expect(max).toBeLessThanOrEqual(PANEL_CEILING);
        expect(effectivePanelWidth(null, mode, width)).toBe(PANEL_DEFAULT[mode]);
      }
    }
  });

  it('leave the wide layout a drawing of at least 480 px and a drawer 40 % of the window', () => {
    for (const width of WINDOWS.filter((w) => w > 1400)) {
      const max = panelLimits('wide', width).max;
      expect(width - 348 - 48 - max).toBeGreaterThanOrEqual(480);
    }
    for (const width of WINDOWS) {
      expect(width - panelLimits('drawer', width).max).toBeGreaterThanOrEqual(Math.min(width * 0.4, width - PANEL_DEFAULT.drawer) - 1);
    }
  });

  it('clamp a width from both sides and round it', () => {
    expect(clampPanelWidth(10, 'wide', 1920)).toBe(PANEL_MIN);
    expect(clampPanelWidth(5000, 'wide', 1920)).toBe(PANEL_CEILING);
    expect(clampPanelWidth(500.4, 'drawer', 1366)).toBe(500);
  });
});

describe('stored panel width', () => {
  const data = new Map<string, string>();
  beforeEach(() => {
    data.clear();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => {
        data.set(key, value);
      },
      removeItem: (key: string) => {
        data.delete(key);
      },
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('round-trips per mode and forgets on null', () => {
    expect(readStoredPanelWidths()).toEqual({ wide: null, drawer: null });
    storePanelWidth('wide', 520);
    expect(readStoredPanelWidths()).toEqual({ wide: 520, drawer: null });
    storePanelWidth('wide', null);
    expect(readStoredPanelWidths().wide).toBeNull();
  });

  it('ignores a value out of range or not a number', () => {
    localStorage.setItem('panelWidth.drawer', '12');
    localStorage.setItem('panelWidth.wide', 'wide');
    expect(readStoredPanelWidths()).toEqual({ wide: null, drawer: null });
  });
});

describe('stored panel width without storage', () => {
  it('falls back to the default instead of throwing', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    });
    expect(readStoredPanelWidths()).toEqual({ wide: null, drawer: null });
    expect(() => storePanelWidth('wide', 500)).not.toThrow();
    vi.unstubAllGlobals();
  });
});
