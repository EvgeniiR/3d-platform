// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { Highlights, hitKeyText, selectionKey, type HighlightHost, type HitKey } from './highlights';
import type { SceneObjectSelection } from '../app/selection';
import { polyhedronEdgeId } from '../model/polyhedra';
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

function setup(initialFigure: RenderFigure = figure, axesShown = true) {
  let currentFigure = initialFigure;
  const groups = new SceneGroups();
  const kit = new LineKit(() => ({ drawScale: 1, unit: 1, width: 800, height: 600 }));
  const selectedPoints: string[] = [];
  const host: HighlightHost = {
    groups,
    kit,
    dashing: { outline: () => undefined } as unknown as DashedLines,
    figure: () => currentFigure,
    unit: () => 1,
    drawScale: () => 1,
    fillShown: () => true,
    lineSpan: (_segment, from, to) => [from, to],
    pointSelected: (id) => selectedPoints.includes(id),
    axisSpan: (axis) => (axesShown ? [[0, 0, 0], axis === 'x' ? [3, 0, 0] : axis === 'y' ? [0, 3, 0] : [0, 0, 3]] : null),
  };
  return {
    groups,
    highlights: new Highlights(host),
    selectedPoints,
    setFigure: (next: RenderFigure) => {
      currentFigure = next;
    },
  };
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
    ['an axis', { kind: 'axis', axis: 'y' }],
  ])('lights %s under the pointer', (_name, key) => {
    const { groups, highlights } = setup();
    expect(highlights.setHovered(key)).toBe(true);
    expect(groups.hover.children.length).toBeGreaterThan(0);
    expect(highlights.setHovered(key)).toBe(false);
    highlights.setHovered(null);
    expect(groups.hover.children).toHaveLength(0);
  });

  it('hints that a chosen plane goes on past its window, and only a plane, and only when chosen', () => {
    const { groups, highlights, setFigure } = setup();
    highlights.setSelection([{ kind: 'section', id: 's1' }]);
    const section = groups.selection.children.length;
    highlights.setSelection([]);
    setFigure({ ...figure, sections: figure.sections.map((candidate) => ({ ...candidate, window: true as const })) });
    highlights.setSelection([{ kind: 'section', id: 's1' }]);
    expect(groups.selection.children.length).toBe(section + 2);
    highlights.setSelection([]);
    highlights.setHovered({ kind: 'section', id: 's1' });
    expect(groups.hover.children.length).toBe(section);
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

  it('names an axis selection and lights nothing for an axis that is not drawn', () => {
    expect(selectionKey({ kind: 'axis', axis: 'z' })).toEqual({ kind: 'axis', axis: 'z' });
    expect(hitKeyText({ kind: 'axis', axis: 'x' })).not.toBe(hitKeyText({ kind: 'axis', axis: 'y' }));
    const shown = setup(figure, true);
    shown.highlights.setSelection([{ kind: 'axis', axis: 'x' }]);
    expect(shown.groups.selection.children.length).toBeGreaterThan(0);
    expect(shown.highlights.anchorOf({ kind: 'axis', axis: 'x' })?.toArray()).toEqual([1.5, 0, 0]);
    const hidden = setup(figure, false);
    hidden.highlights.setSelection([{ kind: 'axis', axis: 'x' }]);
    hidden.highlights.setHovered({ kind: 'axis', axis: 'x' });
    expect(hidden.groups.selection.children).toHaveLength(0);
    expect(hidden.groups.hover.children).toHaveLength(0);
    expect(hidden.highlights.anchorOf({ kind: 'axis', axis: 'x' })).toBeNull();
  });

  it('puts the menu of an object at its middle', () => {
    const { highlights } = setup();
    expect(highlights.anchorOf({ kind: 'segment', id: 'topology-AB' })?.toArray()).toEqual([0.5, 0, 0]);
    expect(highlights.anchorOf({ kind: 'segment', id: 'missing' })).toBeNull();
  });
});

const lifecycleFigure: RenderFigure = {
  ...figure,
  segments: [...figure.segments, { ...figure.segments[0], id: polyhedronEdgeId('p1', 'AB') }],
  bodies: [{ id: 'b1', solid: { kind: 'sphere', center: [0, 0, 0], radius: 1 }, color: 0 }],
};
const emptyFigure: RenderFigure = { ...figure, points: [], segments: [], faces: [], circles: [], sections: [], bodies: [] };
const lifecycleSelections: Exclude<SceneObjectSelection, { kind: 'figure' }>[] = [
  { kind: 'point', id: 'A' },
  { kind: 'segment', id: 'topology-AB', pointIds: ['A', 'B'] },
  { kind: 'face', ids: ['A', 'B', 'C'] },
  { kind: 'circle', id: 'c1' },
  { kind: 'section', id: 's1' },
  { kind: 'polyhedron', id: 'p1' },
  { kind: 'body', id: 'b1' },
];

describe('highlight render-object lifecycle', () => {
  it.each(lifecycleSelections)('clears and restores $kind halos when its render object disappears', (selection) => {
    const errors = vi.spyOn(console, 'error');
    try {
      const { groups, highlights, setFigure } = setup(lifecycleFigure);
      const key = selectionKey(selection);
      highlights.setSelection([selection]);
      expect(groups.selection.children.length).toBeGreaterThan(0);
      const previousSelection = [...groups.selection.children];
      // Hiding, deletion and figure replacement all remove objects from the render record.
      setFigure(emptyFigure);
      highlights.rebuild();
      expect(groups.selection.children).toHaveLength(0);
      expect(previousSelection.every((part) => part.parent === null)).toBe(true);
      expect(highlights.anchorOf(key)).toBeNull();
      setFigure(lifecycleFigure);
      highlights.rebuild();
      expect(groups.selection.children.length).toBeGreaterThan(0);
      highlights.setSelection([]);
      highlights.setHovered(key);
      expect(groups.hover.children.length).toBeGreaterThan(0);
      const previousHover = [...groups.hover.children];
      setFigure(emptyFigure);
      highlights.rebuild();
      expect(groups.hover.children).toHaveLength(0);
      expect(previousHover.every((part) => part.parent === null)).toBe(true);
      setFigure(lifecycleFigure);
      highlights.rebuild();
      expect(groups.hover.children.length).toBeGreaterThan(0);
      // A reloaded hidden object can already be absent when selection or hover arrives.
      const reloaded = setup(emptyFigure);
      reloaded.highlights.setSelection([selection]);
      reloaded.highlights.setSelection([]);
      reloaded.highlights.setHovered(key);
      expect(reloaded.groups.selection.children).toHaveLength(0);
      expect(reloaded.groups.hover.children).toHaveLength(0);
      expect(errors).not.toHaveBeenCalled();
    } finally {
      errors.mockRestore();
    }
  });
});
