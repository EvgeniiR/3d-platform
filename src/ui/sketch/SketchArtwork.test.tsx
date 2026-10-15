import { renderToStaticMarkup } from 'react-dom/server';
import { Window } from 'happy-dom';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { emptySketch } from '../../model/sketch';
import type { Sketch } from '../../model/types';
import { applicationStyles } from '../stylesheets.testSupport';
import { SketchArtwork } from './SketchArtwork';

const styles = applicationStyles();
const testWindow = new Window();
const testDocument = testWindow.document;

function mountMarkup(markup: string): SVGSVGElement {
  testDocument.body.innerHTML = markup;
  const svg = testDocument.querySelector('svg');
  if (!svg) throw new Error('Sketch test did not render an SVG root.');
  return svg as unknown as SVGSVGElement;
}

function maskedSketch(): Sketch {
  return {
    ...emptySketch(),
    points: [
      { id: 'a', name: 'A', x: 19_995, y: 0 },
      { id: 'b', name: 'B', x: 20_005, y: 0 },
      { id: 'c', name: 'C', x: 19_995, y: 2 },
    ],
    blobs: [
      {
        id: 'plane ) # unsafe',
        label: 'α',
        path: [
          [19_998, -2],
          [20_002, -2],
          [20_002, 3],
          [19_998, 3],
        ],
      },
    ],
    lines: [
      {
        id: 'line ) # unsafe',
        a: 'a',
        b: 'b',
        dashed: false,
        equalMarks: 1,
        parallelMarks: 1,
        caption: 'very long visible caption',
        occludedBy: ['plane ) # unsafe'],
        perpendicularTo: { blobId: 'plane ) # unsafe', at: 'a' },
      },
      { id: 'other', a: 'c', b: 'b', dashed: false, equalMarks: 0, parallelMarks: 0, occludedBy: ['plane ) # unsafe'] },
    ],
    areas: [{ id: 'area', points: ['a', 'b', 'c'], style: 'hatch' }],
  };
}

beforeEach(() => {
  testDocument.head.replaceChildren();
  testDocument.body.replaceChildren();
  const style = testDocument.createElement('style');
  style.textContent = styles;
  testDocument.head.append(style);
});

afterAll(() => testWindow.close());

describe('SketchArtwork masks and paint servers', () => {
  it('shares plane masks, uses safe fragment ids and derives bounds from the drawing', () => {
    const markup = renderToStaticMarkup(
      <svg>
        <SketchArtwork sketch={maskedSketch()} />
      </svg>,
    );
    const svg = mountMarkup(markup);
    expect(svg.querySelectorAll('mask')).toHaveLength(2);
    expect(svg.querySelectorAll('use')).toHaveLength(2);
    expect(markup).not.toContain('url(#line ) # unsafe');
    expect(markup).not.toContain('href="#plane ) # unsafe');
    const mask = svg.querySelector('mask');
    expect(Number(mask?.getAttribute('x'))).toBeGreaterThan(19_980);
  });

  it('keeps a hatch as the computed fill instead of letting the area class override it', () => {
    const markup = renderToStaticMarkup(
      <svg>
        <SketchArtwork sketch={maskedSketch()} />
      </svg>,
    );
    const area = mountMarkup(markup).querySelector<SVGPathElement>('[data-testid="sketch-area"]');
    expect(area).not.toBeNull();
    expect(area!.style.fill).toContain('url(');
    expect(testWindow.getComputedStyle(area as never).fill).toContain('url(');
  });

  it('keeps line captions outside fragment masks', () => {
    const markup = renderToStaticMarkup(
      <svg>
        <SketchArtwork sketch={maskedSketch()} />
      </svg>,
    );
    const caption = mountMarkup(markup).querySelector('[data-testid="sketch-line-caption"]');
    expect(caption).not.toBeNull();
    expect(caption!.closest('[mask]')).toBeNull();
  });

  it('splits relation marks with the line and keeps the hidden copies dashed', () => {
    const markup = renderToStaticMarkup(
      <svg>
        <SketchArtwork sketch={maskedSketch()} />
      </svg>,
    );
    const svg = mountMarkup(markup);
    const hiddenGroup = svg.querySelector('[data-testid="sketch-line-hidden-marks"]');
    expect(hiddenGroup?.getAttribute('mask')).toContain('-inside)');
    for (const testId of ['sketch-equal-mark-hidden', 'sketch-parallel-mark-hidden', 'sketch-perpendicular-mark-hidden']) {
      const mark = svg.querySelector(`[data-testid="${testId}"]`);
      expect(mark).not.toBeNull();
      expect(mark?.classList.contains('sketch-mark--dashed')).toBe(true);
    }
    for (const testId of ['sketch-equal-mark', 'sketch-parallel-mark', 'sketch-perpendicular-mark']) {
      expect(svg.querySelector(`[data-testid="${testId}"]`)?.classList.contains('sketch-mark--dashed')).toBe(false);
    }
  });

  it('dashes every relation mark when the whole line is hidden', () => {
    const source = maskedSketch();
    const sketch = {
      ...source,
      lines: source.lines.map((line, index) => (index === 0 ? { ...line, dashed: true, occludedBy: undefined } : line)),
    };
    const svg = mountMarkup(
      renderToStaticMarkup(
        <svg>
          <SketchArtwork sketch={sketch} />
        </svg>,
      ),
    );
    for (const testId of ['sketch-equal-mark', 'sketch-parallel-mark', 'sketch-perpendicular-mark']) {
      expect(svg.querySelector(`[data-testid="${testId}"]`)?.classList.contains('sketch-mark--dashed')).toBe(true);
    }
  });

  it('allocates independent ids when more than one artwork is mounted', () => {
    const sketch = maskedSketch();
    const markup = renderToStaticMarkup(
      <svg>
        <SketchArtwork sketch={sketch} />
        <SketchArtwork sketch={sketch} />
      </svg>,
    );
    const svg = mountMarkup(markup);
    const ids = [...svg.querySelectorAll<SVGElement>('[id]')].map((element) => element.id);
    expect(ids.length).toBeGreaterThan(8);
    expect(new Set(ids).size).toBe(ids.length);
    const known = new Set(ids);
    for (const use of svg.querySelectorAll('use')) {
      expect(known.has((use.getAttribute('href') ?? '').replace(/^#/, ''))).toBe(true);
    }
  });
});
