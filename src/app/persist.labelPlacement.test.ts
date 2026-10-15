import { describe, expect, it } from 'vitest';
import { emptySketch } from '../model/sketch';
import type { Sketch } from '../model/types';
import { DOCUMENT_VERSION } from './document';
import { parseDocument } from './persist';
import { applyDocumentState, createInitialState, reducer, toDocumentState } from './store';

function placedSketch(): Sketch {
  return {
    ...emptySketch(),
    points: [
      { id: 'a', name: 'A', x: 0, y: 0, labelPlacement: { offset: [1, 2] } },
      { id: 'b', name: 'B', x: 2, y: 0 },
      { id: 'c', name: 'C', x: 0, y: 2 },
    ],
    lines: [
      {
        id: 'line',
        a: 'a',
        b: 'b',
        dashed: false,
        equalMarks: 0,
        parallelMarks: 0,
        caption: 'a',
        labelPlacement: { offset: [-1, 0.5], hidden: true },
      },
    ],
    blobs: [
      {
        id: 'blob',
        label: 'α',
        path: [
          [-1, -1],
          [1, -1],
          [1, 1],
        ],
        labelPlacement: { hidden: true },
      },
    ],
    angles: [
      {
        id: 'angle',
        vertex: 'a',
        a: 'b',
        b: 'c',
        label: 'β',
        square: false,
        arcs: 1,
        labelPlacement: { offset: [3, -4] },
      },
    ],
  };
}

function documentWith(sketch: Sketch) {
  const document = toDocumentState(createInitialState());
  return { ...document, scene: { ...document.scene, sketch } };
}

describe('document v15 anchored label placement', () => {
  it('round-trips offsets and hidden labels for every supported owner', () => {
    const parsed = parseDocument(documentWith(placedSketch()));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.version).toBe(DOCUMENT_VERSION);
    expect(parsed.document.scene.sketch.points[0].labelPlacement).toEqual({ offset: [1, 2] });
    expect(parsed.document.scene.sketch.lines[0].labelPlacement).toEqual({ offset: [-1, 0.5], hidden: true });
    expect(parsed.document.scene.sketch.blobs[0].labelPlacement).toEqual({ hidden: true });
    expect(parsed.document.scene.sketch.angles[0].labelPlacement).toEqual({ offset: [3, -4] });
  });

  it('normalizes imported offsets to display precision so a focus/blur commit is identity', () => {
    const sketch = placedSketch();
    const precise: Sketch = {
      ...sketch,
      points: [{ ...sketch.points[0], labelPlacement: { offset: [1.23456, -2.34567] } }, ...sketch.points.slice(1)],
    };
    const parsed = parseDocument(documentWith(precise));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.scene.sketch.points[0].labelPlacement?.offset).toEqual([1.235, -2.346]);

    const opened = applyDocumentState(createInitialState(), parsed.document);
    const blurred = reducer(opened, {
      type: 'set-sketch-label-offset',
      kind: 'point',
      id: 'a',
      offset: [1.235, -2.346],
      axis: 'x',
      editKey: 'focus-1',
    });
    expect(blurred).toBe(opened);
  });

  it('migrates v14 by identity and rejects documents newer than the supported version', () => {
    const current = documentWith(emptySketch());
    const older = { ...current, version: 14 };
    const migrated = parseDocument(older);
    expect(migrated.ok).toBe(true);
    if (migrated.ok) expect(migrated.document.version).toBe(DOCUMENT_VERSION);

    const future = parseDocument({ ...current, version: DOCUMENT_VERSION + 1 });
    expect(future.ok).toBe(false);
    if (!future.ok) expect(future.errors[0]).toMatchObject({ path: 'version' });
  });

  it.each([{ offset: [0, Number.POSITIVE_INFINITY] }, { offset: [1] }, { hidden: false }])(
    'clears a malformed sketch instead of accepting non-canonical placement %#',
    (labelPlacement) => {
      const sketch = placedSketch();
      const malformed = {
        ...sketch,
        points: [{ ...sketch.points[0], labelPlacement }, ...sketch.points.slice(1)],
      };
      const parsed = parseDocument(documentWith(malformed as Sketch));
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) return;
      expect(parsed.document.scene.sketch).toEqual(emptySketch());
      expect(parsed.warnings.some((warning) => warning.message.includes('labelPlacement'))).toBe(true);
    },
  );
});
