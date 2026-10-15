import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import { createInitialState, reducer, type AppState } from '../../app/store';
import { emptySketch, normalizeSketchGeometryValue } from '../../model/sketch';
import type { Sketch } from '../../model/types';
import { nextSketchGeometryEditVisit } from './inspector/GeometryNumber';
import { sketchObjectPickerItems } from './inspector/SketchObjectPicker';
import { SketchInspector } from './SketchInspector';

const sketch: Sketch = {
  ...emptySketch(),
  points: [
    { id: 'v', name: 'V', x: 0, y: 0 },
    { id: 'a', name: 'A', x: 2, y: 0 },
    { id: 'b', name: 'B', x: 0, y: 2 },
  ],
  lines: [{ id: 'line', a: 'v', b: 'a', dashed: false, equalMarks: 0, parallelMarks: 0, caption: 'a' }],
  blobs: [
    {
      id: 'blob',
      label: 'α',
      path: [
        [-1, -1],
        [1, -1],
        [1, 1],
      ],
    },
  ],
  angles: [{ id: 'angle', vertex: 'v', a: 'a', b: 'b', label: 'β', square: false, arcs: 1 }],
};

function render(kind: 'point' | 'line' | 'blob' | 'angle', id: string, value = sketch): string {
  return renderToStaticMarkup(
    <SketchInspector sketch={value} selection={{ kind, id }} onSelect={() => undefined} brand={null} dispatch={() => undefined} />,
  );
}

describe('SketchInspector label placement controls', () => {
  it('normalizes geometry and label offsets to the displayed precision', () => {
    expect(normalizeSketchGeometryValue(1.23456)).toBe(1.235);
    expect(normalizeSketchGeometryValue(normalizeSketchGeometryValue(1.23456))).toBe(1.235);
  });

  it('keeps focus-visit keys unique when an inspector field is unmounted and remounted', () => {
    const beforeUnmount = nextSketchGeometryEditVisit();
    const afterRemount = nextSketchGeometryEditVisit();
    expect(afterRemount).not.toBe(beforeUnmount);
  });

  it.each<{ kind: 'circle' | 'blob'; rawSketch: Sketch }>([
    {
      kind: 'circle',
      rawSketch: {
        ...emptySketch(),
        circles: [
          {
            id: 'raw-circle',
            cx: 0.123456,
            cy: -0.654321,
            rx: 0.617283,
            ry: 0.432198,
            rotation: 12.34567,
            style: 'solid' as const,
          },
        ],
      },
    },
    {
      kind: 'blob',
      rawSketch: {
        ...emptySketch(),
        blobs: [
          {
            id: 'raw-blob',
            label: 'α',
            path: [
              [-0.713, -1.124],
              [1.483, 0.272],
              [0.921, 1.438],
              [-1.275, 0.357],
            ] as [number, number][],
          },
        ],
      },
    },
  ])('does not rewrite untouched raw $kind geometry on focus and blur', async ({ kind, rawSketch }) => {
    const testWindow = new Window({ url: 'http://localhost/' });
    const globals = [
      'window',
      'document',
      'navigator',
      'HTMLElement',
      'HTMLInputElement',
      'Event',
      'FocusEvent',
      'Node',
      'requestAnimationFrame',
      'cancelAnimationFrame',
      'IS_REACT_ACT_ENVIRONMENT',
    ] as const;
    const previous = new Map(globals.map((key) => [key, Reflect.get(globalThis, key)]));
    Reflect.set(globalThis, 'window', testWindow);
    Reflect.set(globalThis, 'document', testWindow.document);
    Reflect.set(globalThis, 'navigator', testWindow.navigator);
    Reflect.set(globalThis, 'HTMLElement', testWindow.HTMLElement);
    Reflect.set(globalThis, 'HTMLInputElement', testWindow.HTMLInputElement);
    Reflect.set(globalThis, 'Event', testWindow.Event);
    Reflect.set(globalThis, 'FocusEvent', testWindow.FocusEvent);
    Reflect.set(globalThis, 'Node', testWindow.Node);
    Reflect.set(globalThis, 'requestAnimationFrame', testWindow.requestAnimationFrame.bind(testWindow));
    Reflect.set(globalThis, 'cancelAnimationFrame', testWindow.cancelAnimationFrame.bind(testWindow));
    Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

    const base = createInitialState();
    const initial: AppState = { ...base, scene: { ...base.scene, sketch: rawSketch } };
    let current = initial;
    const container = testWindow.document.createElement('div');
    testWindow.document.body.append(container);
    const root = createRoot(container as unknown as HTMLElement);
    try {
      await act(async () => {
        root.render(
          <SketchInspector
            sketch={initial.scene.sketch}
            selection={{ kind, id: kind === 'circle' ? 'raw-circle' : 'raw-blob' }}
            onSelect={() => undefined}
            brand={null}
            dispatch={(action) => {
              current = reducer(current, action);
            }}
          />,
        );
      });
      const width = testWindow.document.querySelector('[aria-label="Ширина"]') as unknown as HTMLInputElement | null;
      expect(width).not.toBeNull();
      await act(async () => {
        width!.focus();
        width!.blur();
      });
      expect(current).toBe(initial);
      expect(current.revision).toBe(initial.revision);
      expect(current.history).toBe(initial.history);
    } finally {
      await act(async () => root.unmount());
      testWindow.close();
      for (const key of globals) {
        const value = previous.get(key);
        if (value === undefined) Reflect.deleteProperty(globalThis, key);
        else Reflect.set(globalThis, key, value);
      }
    }
  });

  it.each([
    ['point', 'v'],
    ['line', 'line'],
    ['blob', 'blob'],
    ['angle', 'angle'],
  ] as const)('offers visibility, X/Y and reset for a %s label', (kind, id) => {
    const markup = render(kind, id);
    expect(markup).toContain('Показывать подпись');
    expect(markup).toContain('Смещение X');
    expect(markup).toContain('Смещение Y');
    expect(markup).toContain('Сбросить положение');
  });

  it('does not show placement controls before a line has actual caption text', () => {
    const withoutCaption = { ...sketch, lines: [{ ...sketch.lines[0], caption: undefined }] };
    expect(render('line', 'line', withoutCaption)).not.toContain('Размещение подписи');
  });

  it('disambiguates repeated point, dependent-line and angle names for assistive technology', () => {
    const repeated: Sketch = {
      ...sketch,
      points: sketch.points.map((point, index) => ({ ...point, name: ['A', ' A ', 'A  '][index] })),
      lines: [
        { ...sketch.lines[0], id: 'line-one' },
        { ...sketch.lines[0], id: 'line-two' },
      ],
      angles: [
        { ...sketch.angles[0], id: 'angle-one' },
        { ...sketch.angles[0], id: 'angle-two' },
      ],
      blobs: [
        { ...sketch.blobs[0], id: 'blob-one', label: 'α' },
        { ...sketch.blobs[0], id: 'blob-two', label: '  α  ' },
      ],
    };
    const items = sketchObjectPickerItems(repeated);
    const names = items.map((item) => item.accessibleLabel);
    expect(names).toContain('Точка A · 1/3');
    expect(names).toContain('Точка A · 3/3');
    expect(names).toContain('Отрезок AA · 1/2');
    expect(names).toContain('Отрезок AA · 2/2');
    expect(names).toContain('Угол AAA · 1/2');
    expect(names).toContain('Угол AAA · 2/2');
    expect(names).toContain('Плоскость α · 1/2');
    expect(names).toContain('Плоскость α · 2/2');
    expect(items.every((item) => item.label === item.accessibleLabel)).toBe(true);
  });
});
