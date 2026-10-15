import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { emptySketch } from '../../model/sketch';
import type { Sketch } from '../../model/types';
import { SketchInspector } from './SketchInspector';

const sketch: Sketch = {
  ...emptySketch(),
  points: [
    { id: 'a', name: 'A', x: 0, y: 0 },
    { id: 'b', name: 'B', x: 4, y: 0 },
  ],
  lines: [
    { id: 'forward', a: 'a', b: 'b', kind: 'ray', dashed: false, equalMarks: 0, parallelMarks: 0 },
    { id: 'backward', a: 'b', b: 'a', kind: 'ray', dashed: false, equalMarks: 0, parallelMarks: 0 },
    { id: 'segment', a: 'a', b: 'b', dashed: false, equalMarks: 0, parallelMarks: 0 },
  ],
};

describe('SketchInspector line collision feedback', () => {
  it('disables a colliding type and reverse action with an explicit reason', () => {
    const markup = renderToStaticMarkup(
      <SketchInspector
        sketch={sketch}
        selection={{ kind: 'line', id: 'forward' }}
        onSelect={() => undefined}
        brand={null}
        dispatch={() => undefined}
      />,
    );

    expect(markup).toContain('Недоступный тип уже существует между этими точками');
    expect(markup).toContain('Обратное направление уже занято другой линией того же типа.');
    expect(markup).toContain('Развернуть нельзя: линия того же типа в обратном направлении уже есть.');
    expect(markup).toMatch(/<button[^>]*disabled=""[^>]*>Отрезок<\/button>/);
    expect(markup).toMatch(/<button[^>]*disabled=""[^>]*>Развернуть направление<\/button>/);
  });
});
