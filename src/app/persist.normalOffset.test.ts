import { describe, expect, it } from 'vitest';
import { radToNumber } from '../math/rad';
import { resolveScene } from '../model/resolveScene';
import { DOCUMENT_FORMAT, DOCUMENT_VERSION } from './document';
import { canonicalDocument, parseDocument } from './persist';

/** A cube of edge 4 with the top of a right prism built on its base ABC… as `normal-offset` points. */
function authored(def: Record<string, unknown> = {}, version: number = DOCUMENT_VERSION) {
  return {
    format: DOCUMENT_FORMAT,
    version,
    scene: {
      template: { id: 'cube', params: { a: '4' } },
      extraPoints: [
        {
          name: 'M',
          def: {
            kind: 'normal-offset',
            point: 'A',
            refs: ['A', 'B', 'C'],
            length: { kind: 'to-point', from: 'A', to: 'B' },
            toward: 'A1',
            opposite: true,
            ...def,
          },
        },
      ],
    },
    taskKind: 'angle-lines',
    slots: { l1: ['A', 'C1'], l2: ['B', 'D'] },
    statement: '',
  };
}

describe('the normal-offset point in the document', () => {
  it('round-trips with both kinds of length and keeps the version it needs', () => {
    for (const length of [
      { kind: 'to-point', from: 'A', to: 'B' },
      { kind: 'expr', value: '4' },
    ]) {
      const parsed = parseDocument(authored({ length }));
      if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
      expect(resolveScene(parsed.document.scene).errors).toEqual([]);
      const written = canonicalDocument(parsed.document);
      expect(written.version).toBe(DOCUMENT_VERSION);
      const opened = parseDocument(JSON.parse(JSON.stringify(written)));
      if (!opened.ok) throw new Error(JSON.stringify(opened.errors));
      expect(opened.document.scene).toEqual(written.scene);
      const point = opened.document.scene.points.find((candidate) => candidate.id === 'M')!;
      expect(point.def).toEqual({
        kind: 'normal-offset',
        point: 'A',
        refs: ['A', 'B', 'C'],
        length,
        toward: 'A1',
        opposite: true,
      });
      const position = resolveScene(opened.document.scene).byId.get('M')?.position;
      expect([radToNumber(position!.x), radToNumber(position!.y), radToNumber(position!.z)]).toEqual([0, 0, -4]);
    }
  });

  it('writes the same side without the flag, and a localized value in the common form', () => {
    const parsed = parseDocument(authored({ opposite: undefined, length: { kind: 'expr', value: '2,5' } }));
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
    expect(parsed.document.scene.points.find((point) => point.id === 'M')?.def).toEqual({
      kind: 'normal-offset',
      point: 'A',
      refs: ['A', 'B', 'C'],
      length: { kind: 'expr', value: '2.5' },
      toward: 'A1',
    });
  });

  it.each([
    [{ toward: undefined }, 'scene.extraPoints[0].def', 'сторона перпендикуляра'],
    [{ point: undefined }, 'scene.extraPoints[0].def', 'сторона перпендикуляра'],
    [{ length: undefined }, 'scene.extraPoints[0].def.length', 'нужна длина'],
    [{ length: { kind: 'expr', value: '0' } }, 'scene.extraPoints[0].def.length.value', 'положительной'],
    [{ length: { kind: 'expr', value: '-1' } }, 'scene.extraPoints[0].def.length.value', 'положительной'],
    [{ length: { kind: 'expr', value: 'foo(' } }, 'scene.extraPoints[0].def.length.value', 'не вычисляется'],
    [{ length: { kind: 'expr', value: 4 } }, 'scene.extraPoints[0].def.length.value', 'записанное текстом'],
    [{ length: { kind: 'to-point', from: 'A' } }, 'scene.extraPoints[0].def.length', 'две точки'],
    [{ length: { kind: 'cm', value: '2' } }, 'scene.extraPoints[0].def.length.kind', 'значением или двумя точками'],
    [{ refs: ['A', 'B'] }, 'scene.extraPoints[0].def.refs', ''],
  ])('refuses a malformed definition %j with a path', (patch, path, words) => {
    const parsed = parseDocument(authored(patch));
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    const error = parsed.errors.find((candidate) => candidate.path.startsWith(path));
    expect(error, JSON.stringify(parsed.errors)).toBeDefined();
    expect(error?.message).toContain(words);
  });

  it('opens a v29 document by identity, and an older client boundary is the version itself', () => {
    const old = authored({}, 29);
    const migrated = parseDocument({ ...old, scene: { ...old.scene, extraPoints: [] } });
    if (!migrated.ok) throw new Error(JSON.stringify(migrated.errors));
    expect(migrated.document.version).toBe(DOCUMENT_VERSION);
    expect(migrated.document.version).toBeGreaterThan(old.version);
    expect(parseDocument(authored({}, DOCUMENT_VERSION + 1)).ok).toBe(false);
  });
});
