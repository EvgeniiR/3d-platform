import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { emptySketch } from '../model/sketch';
import type { Sketch } from '../model/types';
import {
  nextSketchGeometryEditVisit,
  normalizeSketchGeometryValue,
  sketchObjectPickerItems,
  SketchInspector,
} from './SketchInspector';

const sketch: Sketch = {
  ...emptySketch(),
  points: [
    { id: 'v', name: 'V', x: 0, y: 0 },
    { id: 'a', name: 'A', x: 2, y: 0 },
    { id: 'b', name: 'B', x: 0, y: 2 },
  ],
  lines: [{ id: 'line', a: 'v', b: 'a', dashed: false, equalMarks: 0, parallelMarks: 0, caption: 'a' }],
  blobs: [{ id: 'blob', label: 'α', path: [[-1, -1], [1, -1], [1, 1]] }],
  angles: [{ id: 'angle', vertex: 'v', a: 'a', b: 'b', label: 'β', square: false, arcs: 1 }],
};

function render(kind: 'point' | 'line' | 'blob' | 'angle', id: string, value = sketch): string {
  return renderToStaticMarkup(
    <SketchInspector
      sketch={value}
      selection={{ kind, id }}
      onSelect={() => undefined}
      brand={null}
      dispatch={() => undefined}
    />,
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

  it.each([
    ['point', 'v'], ['line', 'line'], ['blob', 'blob'], ['angle', 'angle'],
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
      points: sketch.points.map((point) => ({ ...point, name: 'A' })),
      lines: [
        { ...sketch.lines[0], id: 'line-one' },
        { ...sketch.lines[0], id: 'line-two' },
      ],
      angles: [
        { ...sketch.angles[0], id: 'angle-one' },
        { ...sketch.angles[0], id: 'angle-two' },
      ],
    };
    const names = sketchObjectPickerItems(repeated).map((item) => item.accessibleLabel);
    expect(names).toContain('Точка A, 1 из 3');
    expect(names).toContain('Точка A, 3 из 3');
    expect(names).toContain('Отрезок AA, 1 из 2');
    expect(names).toContain('Отрезок AA, 2 из 2');
    expect(names).toContain('Угол AAA, 1 из 2');
    expect(names).toContain('Угол AAA, 2 из 2');
  });
});
