import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { emptySketch } from '../model/sketch';
import type { Sketch } from '../model/types';
import { SketchInspector } from './SketchInspector';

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
});
