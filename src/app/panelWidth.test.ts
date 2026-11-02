import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PANEL_MIN,
  clampPanelWidth,
  defaultPanelWidth,
  effectivePanelWidth,
  panelLimits,
  readStoredPanelWidths,
  storePanelWidth,
  type PanelMode,
} from './panelWidth';
const WINDOWS = [320, 390, 599, 600, 760, 900, 1024, 1280, 1366, 1536, 1920, 2560, 3840];
const MODES: PanelMode[] = ['wide', 'drawer', 'solutionWide', 'solutionDrawer'];
const EMPTY = { wide: null, drawer: null, solutionWide: null, solutionDrawer: null };
describe('responsive work panel widths', () => {
  it('keeps every default and effective width inside the same rendered range', () => {
    for (const mode of MODES)
      for (const width of WINDOWS)
        for (const coarse of [false, true]) {
          const { min, max } = panelLimits(mode, width);
          expect(min).toBeLessThanOrEqual(max);
          const value = effectivePanelWidth(null, mode, width, coarse);
          expect(value).toBe(defaultPanelWidth(mode, width, coarse));
          expect(value).toBeGreaterThanOrEqual(min);
          expect(value).toBeLessThanOrEqual(max);
        }
  });
  it('allows more than half of laptop and wide-desktop widths while retaining a480px drawing', () => {
    for (const mode of ['wide', 'solutionWide'] as const)
      for (const width of WINDOWS.filter((width) => width >= 960)) {
        const { max } = panelLimits(mode, width);
        expect(max).toBe(Math.min(Math.floor(width * 0.6), width - 480));
        expect(max).toBeGreaterThanOrEqual(width / 2);
        expect(width - max).toBeGreaterThanOrEqual(480);
      }
    expect(panelLimits('wide', 2560).max).toBe(1536);
  });
  it('uses wider authoring defaults and a separate reading default', () => {
    expect(defaultPanelWidth('wide', 1024)).toBe(440);
    expect(defaultPanelWidth('wide', 1366)).toBe(500);
    expect(defaultPanelWidth('wide', 1920)).toBe(560);
    expect(defaultPanelWidth('wide', 1920, true)).toBe(600);
    expect(defaultPanelWidth('wide', 900)).toBe(420);
    expect(defaultPanelWidth('solutionWide', 1366)).toBe(614);
    expect(defaultPanelWidth('solutionWide', 1920)).toBe(704);
    expect(defaultPanelWidth('solutionWide', 1920, true)).toBe(712);
  });
  it('retains the notebook reading room after the single resize strip', () => {
    expect(defaultPanelWidth('solutionWide', 1366)).toBe(614);
    expect(defaultPanelWidth('solutionWide', 1366, true)).toBe(688);
  });
  it('keeps more than 45 percent of every adjacent notebook for the drawing by default', () => {
    for (let viewport = 900; viewport <= 1600; viewport++) {
      for (const coarse of [false, true]) {
        const width = defaultPanelWidth('solutionWide', viewport, coarse);
        expect((viewport - width) / viewport).toBeGreaterThan(0.45);
        expect(viewport - width).toBeGreaterThanOrEqual(480);
      }
    }
    expect(defaultPanelWidth('solutionWide', 1200, true)).toBe(648);
    expect(defaultPanelWidth('solutionWide', 1199, true)).toBe(647);
    // A teacher's explicit choice retains the existing 480 px drawing allowance.
    expect(effectivePanelWidth(688, 'solutionWide', 1200, true)).toBe(688);
  });
  it('budgets wide-screen formula text while retaining at least 480 px for the drawing', () => {
    for (const viewport of [1920, 2560, 3840]) {
      for (const coarse of [false, true]) {
        const width = defaultPanelWidth('solutionWide', viewport, coarse);
        expect(width - (coarse ? 48 : 40) - 64).toBeGreaterThanOrEqual(600);
        expect(viewport - width).toBeGreaterThanOrEqual(480);
        expect(width).toBeLessThanOrEqual(coarse ? 736 : 720);
      }
    }
  });
  it('does not reserve a phantom resizing strip in drawer or stacked layouts', () => {
    for (const coarse of [false, true]) {
      for (const viewport of WINDOWS) {
        const nominal = coarse ? 640 : Math.min(640, Math.max(520, viewport * 0.42));
        expect(defaultPanelWidth('solutionDrawer', viewport, coarse)).toBe(clampPanelWidth(nominal, 'solutionDrawer', viewport));
        if (viewport < 900)
          expect(defaultPanelWidth('solutionWide', viewport, coarse)).toBe(clampPanelWidth(nominal, 'solutionWide', viewport));
      }
    }
  });
  it('preserves every explicit reading width rather than adding the default strip budget', () => {
    for (const coarse of [false, true]) {
      for (const mode of ['solutionWide', 'solutionDrawer'] as const) {
        for (const stored of [520, 640, 720, 1200])
          expect(effectivePanelWidth(stored, mode, 1920, coarse)).toBe(clampPanelWidth(stored, mode, 1920));
      }
    }
  });
  it('clamps and rounds without an old480/640/720 storage or reading ceiling', () => {
    expect(clampPanelWidth(10, 'wide', 1920)).toBe(PANEL_MIN);
    expect(clampPanelWidth(5000, 'wide', 1920)).toBe(1152);
    expect(clampPanelWidth(1200.4, 'solutionWide', 2560)).toBe(1200);
    expect(panelLimits('solutionDrawer', 1024)).toEqual({ min: 520, max: 976 });
    expect(panelLimits('drawer', 390)).toEqual({ min: 390, max: 390 });
  });
});
describe('stored panel widths', () => {
  const data = new Map<string, string>();
  beforeEach(() => {
    data.clear();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key, value),
      removeItem: (key: string) => data.delete(key),
    });
  });
  afterEach(() => vi.unstubAllGlobals());
  it('preserves old explicit choices and new wide choices in separate authoring and reading keys', () => {
    data.set('panelWidth.wide', '400');
    data.set('panelWidth.drawer', '460');
    expect(readStoredPanelWidths()).toEqual({ ...EMPTY, wide: 400, drawer: 460 });
    storePanelWidth('wide', 1536);
    storePanelWidth('solutionWide', 1400);
    expect(readStoredPanelWidths()).toEqual({ ...EMPTY, wide: 1536, drawer: 460, solutionWide: 1400 });
    expect(effectivePanelWidth(1536, 'wide', 1366)).toBe(819);
    expect(readStoredPanelWidths().wide).toBe(1536);
    storePanelWidth('wide', null);
    expect(readStoredPanelWidths().wide).toBeNull();
    expect(readStoredPanelWidths().solutionWide).toBe(1400);
  });
  it('rejects malformed values without rejecting a valid wider-screen preference', () => {
    data.set('panelWidth.drawer', '12');
    data.set('panelWidth.wide', 'Infinity');
    data.set('panelWidth.solution.wide', 'NaN');
    expect(readStoredPanelWidths()).toEqual(EMPTY);
  });
  it('uses defaults when storage is denied', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    });
    expect(readStoredPanelWidths()).toEqual(EMPTY);
    expect(() => storePanelWidth('wide', 1500)).not.toThrow();
  });
});
