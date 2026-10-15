import { renderToStaticMarkup } from 'react-dom/server';
import { Window } from 'happy-dom';
import { afterAll, describe, expect, it } from 'vitest';
import { emptySketch } from '../../model/sketch';
import type { Sketch } from '../../model/types';
import { SketchArtwork } from './SketchArtwork';

const window = new Window();
const document = window.document;

afterAll(() => window.close());

function placedSketch(): Sketch {
  return {
    ...emptySketch(),
    points: [
      { id: 'v', name: 'V', x: 0, y: 0, labelPlacement: { offset: [2, 3] } },
      { id: 'a', name: 'A', x: 2, y: 0 },
      { id: 'b', name: 'B', x: 0, y: 2 },
    ],
    lines: [
      {
        id: 'line',
        a: 'v',
        b: 'a',
        dashed: false,
        equalMarks: 0,
        parallelMarks: 0,
        caption: 'caption',
        labelPlacement: { offset: [-1, 2] },
      },
    ],
    blobs: [
      {
        id: 'blob',
        label: 'plane',
        path: [
          [-2, -2],
          [2, -2],
          [2, 2],
        ],
        labelPlacement: { hidden: true },
      },
    ],
    angles: [
      {
        id: 'angle',
        vertex: 'v',
        a: 'a',
        b: 'b',
        label: 'angle',
        square: false,
        arcs: 1,
        labelPlacement: { offset: [4, 5] },
      },
    ],
  };
}

function mount(sketch: Sketch): SVGSVGElement {
  document.body.innerHTML = renderToStaticMarkup(
    <svg>
      <SketchArtwork sketch={sketch} />
    </svg>,
  );
  return document.querySelector('svg') as unknown as SVGSVGElement;
}

describe('SketchArtwork anchored label placement', () => {
  it('renders point and line offsets in SVG coordinates and omits hidden text', () => {
    const svg = mount(placedSketch());
    const name = svg.querySelector('[data-testid="sketch-point-name"]');
    expect(Number(name?.getAttribute('x'))).toBeCloseTo(2.18, 9);
    expect(Number(name?.getAttribute('y'))).toBeCloseTo(-3.18, 9);

    const caption = svg.querySelector('[data-testid="sketch-line-caption"]');
    expect(Number(caption?.getAttribute('x'))).toBeCloseTo(0, 9);
    expect(Number(caption?.getAttribute('y'))).toBeCloseTo(-2.372, 9);
    expect(svg.querySelector('[data-testid="sketch-blob-label"]')).toBeNull();
  });

  it('moves angle text by the same offset and keeps the angle mark fixed', () => {
    const placed = placedSketch();
    const automatic = {
      ...placed,
      angles: placed.angles.map(({ labelPlacement: _ignored, ...angle }) => angle),
    };
    const baseSvg = mount(automatic);
    const base = baseSvg.querySelector('[data-testid="sketch-angle-label"]');
    const baseAt = [Number(base?.getAttribute('x')), Number(base?.getAttribute('y'))];
    const movedSvg = mount(placed);
    const moved = movedSvg.querySelector('[data-testid="sketch-angle-label"]');
    expect(Number(moved?.getAttribute('x')) - baseAt[0]).toBeCloseTo(4, 9);
    expect(Number(moved?.getAttribute('y')) - baseAt[1]).toBeCloseTo(-5, 9);
    expect(movedSvg.querySelector('[data-testid="sketch-angle"] path')).not.toBeNull();
  });

  it('applies plane-label offsets and hides text without hiding its owners', () => {
    const placed = placedSketch();
    const base = {
      ...placed,
      blobs: placed.blobs.map(({ labelPlacement: _ignored, ...blob }) => blob),
    };
    const baseLabel = mount(base).querySelector('[data-testid="sketch-blob-label"]');
    const baseAt = [Number(baseLabel?.getAttribute('x')), Number(baseLabel?.getAttribute('y'))];
    const moved = {
      ...placed,
      blobs: placed.blobs.map((blob) => ({ ...blob, labelPlacement: { offset: [2, 3] as [number, number] } })),
    };
    const movedLabel = mount(moved).querySelector('[data-testid="sketch-blob-label"]');
    expect(Number(movedLabel?.getAttribute('x')) - baseAt[0]).toBeCloseTo(2, 9);
    expect(Number(movedLabel?.getAttribute('y')) - baseAt[1]).toBeCloseTo(-3, 9);

    const hidden = {
      ...placed,
      points: placed.points.map((point) => ({ ...point, labelPlacement: { hidden: true as const } })),
      lines: placed.lines.map((line) => ({ ...line, labelPlacement: { hidden: true as const } })),
      angles: placed.angles.map((angle) => ({ ...angle, labelPlacement: { hidden: true as const } })),
    };
    const svg = mount(hidden);
    expect(svg.querySelector('[data-testid="sketch-point-name"]')).toBeNull();
    expect(svg.querySelector('[data-testid="sketch-line-caption"]')).toBeNull();
    expect(svg.querySelector('[data-testid="sketch-angle-label"]')).toBeNull();
    expect(svg.querySelector('[data-testid="sketch-blob-label"]')).toBeNull();
    expect(svg.querySelector('[data-testid="sketch-point"] circle')).not.toBeNull();
    expect(svg.querySelector('[data-testid="sketch-line"] line')).not.toBeNull();
    expect(svg.querySelector('[data-testid="sketch-angle"] path')).not.toBeNull();
    expect(svg.querySelector('[data-testid="sketch-blob"] path')).not.toBeNull();
  });

  it('does not render trim-empty object-owned text or invisible offset ink', () => {
    const base = placedSketch();
    const whitespace: Sketch = {
      ...base,
      points: base.points.map((point) => ({ ...point, name: '   ', labelPlacement: { offset: [100, 100] } })),
      lines: base.lines.map((line) => ({ ...line, caption: ' \t ', labelPlacement: { offset: [100, 100] } })),
      blobs: base.blobs.map((blob) => ({ ...blob, label: '  ', labelPlacement: { offset: [100, 100] } })),
      angles: base.angles.map((angle) => ({ ...angle, label: '\n ', labelPlacement: { offset: [100, 100] } })),
    };
    const svg = mount(whitespace);
    expect(svg.querySelector('[data-testid="sketch-point-name"]')).toBeNull();
    expect(svg.querySelector('[data-testid="sketch-line-caption"]')).toBeNull();
    expect(svg.querySelector('[data-testid="sketch-blob-label"]')).toBeNull();
    expect(svg.querySelector('[data-testid="sketch-angle-label"]')).toBeNull();
  });
});
