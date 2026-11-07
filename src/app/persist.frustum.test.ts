import { describe, expect, it } from 'vitest';
import { resolveBodies } from '../model/bodies';
import { resolveScene } from '../model/resolveScene';
import { DOCUMENT_FORMAT, DOCUMENT_VERSION } from './document';
import { canonicalDocument, parseDocument } from './persist';

const document = (bodies: Record<string, unknown>[], version: number = DOCUMENT_VERSION) => ({
  format: DOCUMENT_FORMAT,
  version,
  scene: {
    template: { id: 'empty', params: {} },
    extraPoints: [
      { name: 'O', def: { kind: 'coords', x: '0', y: '0', z: '0' } },
      { name: 'P', def: { kind: 'coords', x: '0', y: '0', z: '3' } },
    ],
    bodies,
  },
  taskKind: 'angle-lines',
  slots: {},
  statement: '',
});

const FRUSTUM = { kind: 'frustum', base: 'O', top: 'P', radius: { kind: 'expr', value: '4' }, topRadius: { kind: 'expr', value: '2' } };

describe('a frustum of a cone in a document', () => {
  it('is read, named by its whole definition, resolved and written back unchanged', () => {
    const parsed = parseDocument(document([FRUSTUM]));
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
    const [body] = parsed.document.scene.bodies;
    expect(body.kind).toBe('frustum');
    // The two radii are both in the name: a cylinder on the same axis is another body.
    expect(body.id).toBe('b:frustum:O|P:expr(4):expr(2)');
    const written = canonicalDocument(parsed.document);
    expect(written.version).toBe(DOCUMENT_VERSION);
    const again = parseDocument(JSON.parse(JSON.stringify(written)));
    if (!again.ok) throw new Error(JSON.stringify(again.errors));
    expect(again.document.scene).toEqual(written.scene);
    const geometry = resolveBodies(parsed.document.scene, resolveScene(parsed.document.scene))[0].geometry;
    expect(geometry?.kind).toBe('frustum');
  });

  it('refuses a frustum without its upper radius, with a path, and a document of the version before cannot hold one', () => {
    const { topRadius: _omitted, ...incomplete } = FRUSTUM;
    const parsed = parseDocument(document([incomplete]));
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.errors.map((error) => error.path)).toContain('scene.bodies[0].topRadius');
    // A version 40 document opens unchanged: it simply has no frustum.
    expect(parseDocument(document([{ kind: 'cone', base: 'O', apex: 'P', radius: { kind: 'expr', value: '2' } }], 40)).ok).toBe(true);
  });

  it('refuses radii that follow each other in a circle through the upper radius', () => {
    const parsed = parseDocument(
      document([
        { id: 'body-1', ...FRUSTUM, topRadius: { kind: 'body-radius', bodyId: 'body-2' } },
        { id: 'body-2', kind: 'cylinder', base: 'O', top: 'P', radius: { kind: 'body-radius', bodyId: 'body-1' } },
      ]),
    );
    expect(parsed.ok).toBe(false);
  });

  it('reports a frustum whose upper radius is not smaller in the body itself, not in the document', () => {
    const parsed = parseDocument(document([{ ...FRUSTUM, topRadius: { kind: 'expr', value: '5' } }]));
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
    const [resolved] = resolveBodies(parsed.document.scene, resolveScene(parsed.document.scene));
    expect(resolved.geometry).toBeNull();
    expect(resolved.error).toContain('меньше');
  });
});
