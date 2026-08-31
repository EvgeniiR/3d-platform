import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { emptySketch } from '../model/sketch';
import type { Sketch } from '../model/types';
import { SketchArtwork } from './SketchArtwork';

describe('SketchArtwork masks', () => {
  it('shares plane masks, uses safe fragment ids and derives bounds from the drawing', () => {
    const sketch: Sketch = {
      ...emptySketch(),
      points: [
        { id: 'a', name: 'A', x: 19_995, y: 0 },
        { id: 'b', name: 'B', x: 20_005, y: 0 },
        { id: 'c', name: 'C', x: 19_995, y: 2 },
      ],
      blobs: [{
        id: 'plane ) # unsafe',
        label: 'α',
        path: [[19_998, -2], [20_002, -2], [20_002, 3], [19_998, 3]],
      }],
      lines: [
        { id: 'line ) # unsafe', a: 'a', b: 'b', dashed: false, equalMarks: 0, parallelMarks: 0, occludedBy: ['plane ) # unsafe'] },
        { id: 'other', a: 'c', b: 'b', dashed: false, equalMarks: 0, parallelMarks: 0, occludedBy: ['plane ) # unsafe'] },
      ],
    };

    const markup = renderToStaticMarkup(<svg><SketchArtwork sketch={sketch} /></svg>);
    expect(markup.match(/<mask /g)).toHaveLength(2);
    expect(markup.match(/<use /g)).toHaveLength(2);
    expect(markup).not.toContain('url(#line ) # unsafe');
    expect(markup).not.toContain('href="#plane ) # unsafe');
    expect(markup).toMatch(/<mask[^>]+x="1999[0-9.]+"/);
  });
});
