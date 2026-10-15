// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { Highlights, hitKeyText, selectionKey, type HighlightHost, type HitKey } from './highlights';
import { SceneGroups } from './groups';
import { LineKit } from './lineKit';
import type { DashedLines } from './dashing';
import type { RenderFigure } from './renderFigure';

const figure = {
  points: [{ id: 'A', name: 'A', xyz: [0, 0, 0] }],
  segments: [{ id: 'topology-AB', aId: 'A', bId: 'B', a: [0, 0, 0], b: [1, 0, 0], kind: 'edge', color: 0 }],
  faces: [
    {
      ids: ['B', 'A', 'C'],
      corners: [
        [0, 0, 0],
        [1, 0, 0],
        [0, 1, 0],
      ],
    },
  ],
  circles: [{ id: 'c1', faceIds: [], center: [0, 0, 0], normal: [0, 0, 1], radius: 1, color: 0 }],
  sections: [
    {
      id: 's1',
      corners: [
        [0, 0, 0],
        [1, 0, 0],
        [0, 1, 0],
      ],
      color: 0,
    },
  ],
  bodies: [],
} as unknown as RenderFigure;

function setup() {
  const groups = new SceneGroups();
  const kit = new LineKit(() => ({ drawScale: 1, unit: 1, width: 800, height: 600 }));
  const selectedPoints: string[] = [];
  const host: HighlightHost = {
    groups,
    kit,
    dashing: { outline: () => undefined } as unknown as DashedLines,
    figure: () => figure,
    unit: () => 1,
    drawScale: () => 1,
    fillShown: () => true,
    lineSpan: (_segment, from, to) => [from, to],
    pointSelected: (id) => selectedPoints.includes(id),
  };
  return { groups, highlights: new Highlights(host), selectedPoints };
}

describe('Highlights', () => {
  it('names the object of an inspector selection independently of how it was chosen', () => {
    expect(selectionKey({ kind: 'edge', key: 'AB', pointIds: ['A', 'B'] })).toEqual({ kind: 'segment', id: 'topology-AB' });
    expect(selectionKey({ kind: 'face', ids: ['C', 'A', 'B'] })).toEqual(selectionKey({ kind: 'face', ids: ['A', 'B', 'C'] }));
    expect(hitKeyText({ kind: 'body', id: 'b', surface: 'side' })).not.toBe(hitKeyText({ kind: 'body', id: 'b' }));
  });

  it.each<[string, HitKey]>([
    ['a point', { kind: 'point', id: 'A' }],
    ['a segment', { kind: 'segment', id: 'topology-AB' }],
    ['a face', selectionKey({ kind: 'face', ids: ['A', 'B', 'C'] })],
    ['a circle', { kind: 'circle', id: 'c1' }],
    ['a section', { kind: 'section', id: 's1' }],
  ])('lights %s under the pointer', (_name, key) => {
    const { groups, highlights } = setup();
    expect(highlights.setHovered(key)).toBe(true);
    expect(groups.hover.children.length).toBeGreaterThan(0);
    expect(highlights.setHovered(key)).toBe(false);
    highlights.setHovered(null);
    expect(groups.hover.children).toHaveLength(0);
  });

  it('leaves the hover of an object that is already selected to its selection halo', () => {
    const { groups, highlights } = setup();
    highlights.setSelection([{ kind: 'circle', id: 'c1' }]);
    expect(groups.selection.children.length).toBeGreaterThan(0);
    highlights.setHovered({ kind: 'circle', id: 'c1' });
    expect(groups.hover.children).toHaveLength(0);
    highlights.setSelection([]);
    expect(groups.hover.children.length).toBeGreaterThan(0);
  });

  it('does not light a hovered point that the points selection already marks', () => {
    const { groups, highlights, selectedPoints } = setup();
    selectedPoints.push('A');
    highlights.setHovered({ kind: 'point', id: 'A' });
    expect(groups.hover.children).toHaveLength(0);
  });

  it('puts the menu of an object at its middle', () => {
    const { highlights } = setup();
    expect(highlights.anchorOf({ kind: 'segment', id: 'topology-AB' })?.toArray()).toEqual([0.5, 0, 0]);
    expect(highlights.anchorOf({ kind: 'segment', id: 'missing' })).toBeNull();
  });
});
