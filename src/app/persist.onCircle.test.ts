import { describe, expect, it } from 'vitest';
import { DOCUMENT_FORMAT, DOCUMENT_VERSION } from './document';
import { canonicalDocument, parseDocument } from './persist';
import { circleId } from '../model/definitions';
import { resolveScene } from '../model/resolveScene';

const refs = ['A', 'B', 'C', 'D'];
const supportId = circleId('face-circumcircle', refs);
function authored(def: Record<string, unknown> = {}) {
  return {
    format: DOCUMENT_FORMAT,
    version: DOCUMENT_VERSION,
    scene: {
      template: { id: 'cube', params: { a: '4' } },
      circles: [{ kind: 'face-circumcircle', refs }],
      extraPoints: [{ name: 'M', def: { kind: 'on-circle', circleId: supportId, chart: 'negative', u: '1/4', ...def } }],
      segments: [{ a: 'M', b: 'A1' }],
    },
    taskKind: 'angle-lines',
    slots: { l1: ['A', 'C1'], l2: ['B', 'D'] },
    statement: '',
  };
}

describe('face-circle point document persistence', () => {
  it('round-trips a chart point, its circle reference and its segment', () => {
    const parsed = parseDocument(authored());
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
    expect(resolveScene(parsed.document.scene).errors).toEqual([]);
    const canonical = canonicalDocument(parsed.document);
    const opened = parseDocument(JSON.parse(JSON.stringify(canonical)));
    if (!opened.ok) throw new Error(JSON.stringify(opened.errors));
    expect(opened.document.scene).toEqual(canonical.scene);
    expect(opened.document.scene.points.find((point) => point.id === 'M')?.def).toEqual({
      kind: 'on-circle',
      circleId: supportId,
      chart: 'negative',
      u: '1/4',
    });
  });

  it.each([
    [{ circleId: 'missing' }, 'несуществующую окружность'],
    [{ circleId: '' }, 'имя окружности'],
    [{ chart: 'wrong' }, 'положение точки на окружности'],
    [{ chart: undefined }, 'положение точки на окружности'],
    [{ u: 'sqrt(2)' }, 'рациональным числом'],
    [{ u: '1/0' }, 'нуль'],
    [{ u: NaN }, 'записанное текстом'],
  ])('rejects malformed chart coordinates or missing support: %j', (patch, reason) => {
    const parsed = parseDocument(authored(patch));
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.errors.some((error) => error.message.includes(reason))).toBe(true);
    expect(parsed.errors.every((error) => error.path.startsWith('scene'))).toBe(true);
  });

  it('canonicalizes localized numeric entry at the document boundary', () => {
    const parsed = parseDocument(authored({ u: '0,25' }));
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
    expect(parsed.document.scene.points.find((point) => point.id === 'M')?.def).toMatchObject({ u: '0.25' });
  });

  it('migrates existing v15 scenes without changing existing point definitions', () => {
    const old = authored();
    const raw = { ...old, version: 15, scene: { ...old.scene, extraPoints: [], segments: [] } };
    const parsed = parseDocument(raw);
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
    expect(parsed.document.version).toBe(DOCUMENT_VERSION);
    expect(parsed.document.scene.points.every((point) => point.def.kind === 'coords')).toBe(true);
    expect(parsed.document.scene.circles[0].id).toBe(supportId);
  });
});

describe('line-circle intersection document persistence', () => {
  it('round-trips both directed branches without converting them to free points', () => {
    for (const branch of ['first', 'second']) {
      const parsed = parseDocument(authored({ kind: 'cross-circle', a: 'A', b: 'C', branch }));
      if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
      expect(resolveScene(parsed.document.scene).errors).toEqual([]);
      const opened = parseDocument(JSON.parse(JSON.stringify(canonicalDocument(parsed.document))));
      if (!opened.ok) throw new Error(JSON.stringify(opened.errors));
      expect(opened.document.scene.points.find((point) => point.id === 'M')?.def).toEqual({
        kind: 'cross-circle',
        circleId: supportId,
        a: 'A',
        b: 'C',
        branch,
      });
    }
  });

  it.each([
    [{ circleId: 'missing' }, 'несуществующую окружность'],
    [{ a: 'missing' }, 'несуществующую точку'],
    [{ a: 'C' }, 'различные точки'],
    [{ b: undefined }, 'две точки'],
    [{ branch: 'third' }, 'неизвестная точка'],
    [{ branch: undefined }, 'неизвестная точка'],
  ])('rejects missing line/circle dependencies and invalid branches: %j', (patch, reason) => {
    const parsed = parseDocument(authored({ kind: 'cross-circle', a: 'A', b: 'C', branch: 'first', ...patch }));
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.errors.some((error) => error.message.includes(reason))).toBe(true);
  });
});

describe('common face-circle centre document persistence', () => {
  it('round-trips the joint assertion and references without weakening either property', () => {
    const raw = authored({ kind: 'face-common-circle-center', refs });
    const parsed = parseDocument(raw);
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
    expect(resolveScene(parsed.document.scene).errors).toEqual([]);
    const reopened = parseDocument(JSON.parse(JSON.stringify(canonicalDocument(parsed.document))));
    if (!reopened.ok) throw new Error(JSON.stringify(reopened.errors));
    expect(reopened.document.scene.points.find((point) => point.id === 'M')?.def).toEqual({
      kind: 'face-common-circle-center',
      refs,
    });
  });

  it.each([[['A', 'B']], [['A', 'B', 'missing']]])('rejects malformed shared-centre references %j', (face) => {
    expect(parseDocument(authored({ kind: 'face-common-circle-center', refs: face })).ok).toBe(false);
  });
});
