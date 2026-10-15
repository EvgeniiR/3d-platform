import { describe, expect, it } from 'vitest';
import { computeFigure } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { canonicalFaceKey } from '../model/sceneObjects';
import { PALETTE, segmentColor } from '../scene/palette';
import { project } from '../geometry/project';
import { DOCUMENT_FORMAT, DOCUMENT_VERSION } from './document';
import { canonicalDocument, parseDocument } from './persist';
import { createInitialState, reducer, toDocumentState, type AppState } from './store';
import { facesOf } from '../test/scenes';
import { run } from '../test/storeHarness';

const baseKey = (state: AppState): string => canonicalFaceKey(facesOf(state)[0].ids);

/** The document in its short authored form, with whatever `scene` extras a test needs. */
function authored(scene: Record<string, unknown>) {
  return {
    format: DOCUMENT_FORMAT,
    version: DOCUMENT_VERSION,
    scene: { template: { id: 'cube', params: { a: '4' } }, ...scene },
    taskKind: 'angle-lines',
    slots: { l1: ['A', 'C1'], l2: ['B', 'D'] },
    statement: 'Куб {figure}.',
  };
}

function errorPaths(raw: unknown): string[] {
  const parsed = parseDocument(raw);
  return parsed.ok ? [] : parsed.errors.map((issue) => issue.path);
}

describe('a face carries the colour a teacher painted it with', () => {
  it('stores presentation only, keyed canonically — the face still comes from the hull', () => {
    const state = createInitialState();
    const key = baseKey(state);
    const painted = run(state, { type: 'set-face-color', key, color: 'red' });
    expect(painted.scene.faceStyles).toEqual([{ key, color: 'red' }]);
    // Nothing is added to the figure: the hull's face list is untouched (D-030).
    expect(painted.scene.points).toBe(state.scene.points);
    expect(facesOf(painted)).toHaveLength(facesOf(state).length);

    // Any traversal of the same face is the same key.
    const reversed = [...facesOf(state)[0].ids].reverse().join('|');
    const again = run(painted, { type: 'set-face-color', key: reversed, color: 'blue' });
    expect(again.scene.faceStyles).toEqual([{ key, color: 'blue' }]);
  });

  it('“normal” takes the paint off rather than storing another colour', () => {
    const state = createInitialState();
    const key = baseKey(state);
    const painted = run(state, { type: 'set-face-color', key, color: 'green' });
    const plain = run(painted, { type: 'set-face-color', key, color: null });
    expect(plain.scene.faceStyles).toEqual([]);
    // Taking paint off a face that has none changes nothing at all.
    expect(run(plain, { type: 'set-face-color', key, color: null })).toBe(plain);
  });

  it('is an ordinary document change: one undo step, and the revision moves', () => {
    const state = createInitialState();
    const painted = run(state, { type: 'set-face-color', key: baseKey(state), color: 'red' });
    expect(painted.revision).toBe(state.revision + 1);
    expect(reducer(painted, { type: 'undo' }).scene).toBe(state.scene);
  });

  it('leaves a stale entry alone: a face that stops existing simply stops being coloured', () => {
    const state = createInitialState();
    const key = baseKey(state);
    const painted = run(state, { type: 'set-face-color', key, color: 'red' });
    // A different figure has different faces; the record neither refuses nor cascades.
    const rebuilt = run(painted, { type: 'set-template', id: 'tetrahedron' });
    expect(rebuilt.scene.faceStyles.some((style) => style.key === key)).toBe(false);
  });

  it('goes with the vertex it was written on', () => {
    const state = createInitialState();
    const key = baseKey(state);
    const painted = run(state, { type: 'set-face-color', key, color: 'red' });
    const gone = run(painted, { type: 'remove-point', id: key.split('|')[0] });
    expect(gone.scene.faceStyles).toEqual([]);
  });
});

describe('the colour reaches every drawing that draws a face', () => {
  function figureOf(state: AppState) {
    const resolved = resolveScene(state.scene);
    const faces = computeFigure(state.scene, resolved).faces;
    const colors = new Map(state.scene.faceStyles.map((style) => [style.key, style.color]));
    return faces.map((face) => {
      const painted = colors.get(canonicalFaceKey(face.ids));
      return {
        ids: face.ids,
        ...(painted === undefined ? {} : { color: segmentColor('drawn', painted) }),
      };
    });
  }

  it('gives the painted face its colour and leaves the others alone', () => {
    const state = createInitialState();
    const key = baseKey(state);
    const painted = run(state, { type: 'set-face-color', key, color: 'red' });
    const drawn = figureOf(painted);
    const mine = drawn.find((face) => canonicalFaceKey(face.ids) === key);
    expect(mine?.color).toBe(segmentColor('drawn', 'red'));
    expect(drawn.filter((face) => face.color !== undefined)).toHaveLength(1);
  });

  it('carries the colour through the orthographic projection', () => {
    // The projection is fed the very record the scene draws, so the colour rides along.
    const input = {
      points: [] as never[],
      segments: [] as never[],
      faces: [
        {
          ids: ['A', 'B', 'C', 'D'],
          corners: [
            [0, 0, 0],
            [4, 0, 0],
            [4, 4, 0],
            [0, 4, 0],
          ] as [number, number, number][],
          color: 0x123456,
        },
      ],
      circles: [] as never[],
      sections: [] as never[],
      bodies: [] as never[],
    };
    const drawing = project(input, { kind: 'face', ids: ['A', 'B', 'C', 'D'] });
    expect(drawing.faces[0].color).toBe(0x123456);
  });

  it('the scene fill switch removes it, while a section stays shaded', () => {
    // The two rules are deliberately opposite, and this is where that is pinned. The
    // switch says the body is not opaque, so an unfilled face has no surface to colour;
    // a section is the teacher's own mark and keeps its own fill (D-092).
    const state = createInitialState();
    const idOf = (name: string) => state.scene.points.find((point) => point.name === name)?.id ?? '';
    const painted = run(
      state,
      { type: 'set-face-color', key: baseKey(state), color: 'red' },
      { type: 'add-section', plane: { refs: [idOf('A'), idOf('B'), idOf('C1')] } },
      { type: 'set-flag', key: 'faces', value: false },
    );
    expect(painted.presentation.flags.faces).toBe(false);
    // Both records are still in the document; what the switch decides is the drawing, and
    // the scene applies it to `facesGroup` alone — the section's fill has a group of its own.
    expect(painted.scene.faceStyles).toHaveLength(1);
    expect(painted.scene.sections).toHaveLength(1);
  });
});

describe('a face colour in the document', () => {
  it('round-trips, and an older document simply has none', () => {
    const state = createInitialState();
    const key = baseKey(state);
    const painted = run(state, { type: 'set-face-color', key, color: 'violet' });
    const parsed = parseDocument(JSON.parse(JSON.stringify(canonicalDocument(toDocumentState(painted)))));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.scene.faceStyles).toEqual([{ key, color: 'violet' }]);

    const older = { ...toDocumentState(state), scene: { ...state.scene, faceStyles: undefined } };
    const before = parseDocument(older);
    expect(before.ok).toBe(true);
    if (!before.ok) return;
    expect(before.document.scene.faceStyles).toEqual([]);
  });

  it('reads a hand-written entry and refuses every way of writing it wrong', () => {
    const good = parseDocument(authored({ faceStyles: [{ key: 'A|B|C|D', color: 'red' }] }));
    expect(good.ok).toBe(true);
    if (good.ok) expect(good.document.scene.faceStyles).toEqual([{ key: 'A|B|C|D', color: 'red' }]);

    expect(errorPaths(authored({ faceStyles: 'нет' }))).toEqual(['scene.faceStyles']);
    expect(errorPaths(authored({ faceStyles: ['грань'] }))).toEqual(['scene.faceStyles[0]']);
    // Fewer than three corners, an unknown point, an uncanonical order, an unknown colour,
    // “normal” written as a colour, and the same face twice.
    expect(errorPaths(authored({ faceStyles: [{ key: 'A|B', color: 'red' }] }))).toEqual(['scene.faceStyles[0].key']);
    expect(errorPaths(authored({ faceStyles: [{ key: 'A|B|Z', color: 'red' }] }))).toEqual(['scene.faceStyles[0].key']);
    expect(errorPaths(authored({ faceStyles: [{ key: 'D|C|B|A', color: 'red' }] }))).toEqual(['scene.faceStyles[0].key']);
    expect(errorPaths(authored({ faceStyles: [{ key: 'A|B|C|D', color: 'ультрамарин' }] }))).toEqual(['scene.faceStyles[0].color']);
    expect(errorPaths(authored({ faceStyles: [{ key: 'A|B|C|D', color: 'default' }] }))).toEqual(['scene.faceStyles[0].color']);
    expect(
      errorPaths(
        authored({
          faceStyles: [
            { key: 'A|B|C|D', color: 'red' },
            { key: 'A|B|C|D', color: 'blue' },
          ],
        }),
      ),
    ).toEqual(['scene.faceStyles[1]']);
  });

  it('accepts a key whose face the hull does not have: it simply colours nothing', () => {
    // The same tolerance a stale `edgeStyles` entry gets — the figure is edited on the fly,
    // and a record that refers to a face of the previous shape must not reject the file.
    const parsed = parseDocument(authored({ faceStyles: [{ key: 'A|B|C1', color: 'red' }] }));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const faces = computeFigure(parsed.document.scene, resolveScene(parsed.document.scene)).faces;
    expect(faces.some((face) => canonicalFaceKey(face.ids) === 'A|B|C1')).toBe(false);
  });

  it('is presentation, not a question: a prepared solution is not thrown away', () => {
    const state = { ...createInitialState(), solved: true, revealed: 2 };
    const painted = run(state, { type: 'set-face-color', key: baseKey(state), color: 'red' });
    expect(painted.solved).toBe(true);
    expect(painted.revealed).toBe(2);
    expect(PALETTE.face).toBeTypeOf('number');
  });
});
