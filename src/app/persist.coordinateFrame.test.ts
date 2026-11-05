import { describe, expect, it } from 'vitest';
import { radToNumber } from '../math/rad';
import { resolveScene } from '../model/resolveScene';
import { DOCUMENT_FORMAT, DOCUMENT_VERSION } from './document';
import { canonicalDocument, parseDocument } from './persist';

/** A cube of edge 4 with the named extra points, in order. */
function authored(
  extraPoints: { name: string; def: Record<string, unknown> }[],
  extra: Record<string, unknown> = {},
  version: number = DOCUMENT_VERSION,
) {
  return {
    format: DOCUMENT_FORMAT,
    version,
    scene: { template: { id: 'cube', params: { a: '4' } }, extraPoints },
    taskKind: 'angle-lines',
    slots: { l1: ['A', 'C1'], l2: ['B', 'D'] },
    statement: '',
    ...extra,
  };
}

const M = { name: 'M', def: { kind: 'coords', x: '3', y: '-2', z: 'sqrt(2)' } };

const FRAME_DEFS: [string, { name: string; def: Record<string, unknown> }[]][] = [
  ['the origin', [{ name: 'O', def: { kind: 'origin' } }]],
  ['a point on an axis', [{ name: 'P', def: { kind: 'on-line', axis: 'y', t: '-3/2' } }]],
  ['a projection onto an axis', [M, { name: 'N', def: { kind: 'foot-line', point: 'M', axis: 'z' } }]],
  ['a projection onto a coordinate plane', [M, { name: 'N', def: { kind: 'foot-plane', point: 'M', refs: [], form: 'coordinate-zx' } }]],
  [
    'a projection onto the plane through a point perpendicular to an axis',
    [M, { name: 'N', def: { kind: 'foot-plane', point: 'A1', refs: ['M'], form: 'axis-perpendicular-x' } }],
  ],
];

function reopen(raw: unknown) {
  const parsed = parseDocument(raw);
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
  const written = canonicalDocument(parsed.document);
  expect(written.version).toBe(DOCUMENT_VERSION);
  const opened = parseDocument(JSON.parse(JSON.stringify(written)));
  if (!opened.ok) throw new Error(JSON.stringify(opened.errors));
  expect(opened.document.scene).toEqual(written.scene);
  return opened.document;
}

function findings(raw: unknown) {
  const parsed = parseDocument(raw);
  return parsed.ok ? [] : parsed.errors;
}

describe('the coordinate frame in a document of the current version', () => {
  it('is version 39', () => {
    expect(DOCUMENT_VERSION).toBe(39);
  });

  it.each(FRAME_DEFS)('round-trips %s', (_, points) => {
    const document = reopen(authored(points));
    expect(resolveScene(document.scene).errors).toEqual([]);
    for (const { name, def } of points) {
      expect(document.scene.points.find((point) => point.name === name)?.def).toEqual(def);
    }
  });

  it('resolves what it stores: the foot of M(3; -2; √2) on Oz is (0; 0; √2)', () => {
    const document = reopen(authored([M, { name: 'N', def: { kind: 'foot-line', point: 'M', axis: 'z' } }]));
    const position = resolveScene(document.scene).byId.get('N')!.position!;
    expect([radToNumber(position.x), radToNumber(position.y), radToNumber(position.z)]).toEqual([0, 0, Math.SQRT2]);
  });

  it('writes the exponent of a coordinate on an axis in the common form', () => {
    const document = reopen(authored([{ name: 'P', def: { kind: 'on-line', axis: 'x', t: '2,5' } }]));
    expect(document.scene.points.find((point) => point.name === 'P')?.def).toEqual({ kind: 'on-line', axis: 'x', t: '2.5' });
  });

  it('migrates a version 37 document and keeps every earlier definition', () => {
    const old = authored([{ name: 'P', def: { kind: 'on-line', a: 'A', b: 'B', t: '1/2' } }], {}, 37);
    const parsed = parseDocument(old);
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
    expect(parsed.document.version).toBe(DOCUMENT_VERSION);
    expect(parsed.document.scene.points.find((point) => point.name === 'P')?.def).toEqual({ kind: 'on-line', a: 'A', b: 'B', t: '1/2' });
  });

  it('refuses a document of the version after this one, which an older reader cannot hold either', () => {
    expect(parseDocument(authored([], {}, DOCUMENT_VERSION + 1)).ok).toBe(false);
  });
});

describe('a malformed frame reference is refused under its path', () => {
  const path = 'scene.extraPoints[1].def';
  const at = (def: Record<string, unknown>) => findings(authored([M, { name: 'N', def }]));

  it.each([
    ['an unknown axis code', { kind: 'foot-line', point: 'M', axis: 'w' }, `${path}.axis`, 'ось'],
    ['an unknown axis code on a line', { kind: 'on-line', axis: 'X', t: '1' }, `${path}.axis`, 'ось'],
    ['both ends and an axis on a line', { kind: 'on-line', a: 'A', b: 'B', axis: 'x', t: '1' }, path, 'не вместе'],
    ['one end and an axis on a foot', { kind: 'foot-line', point: 'M', a: 'A', axis: 'x' }, path, 'не вместе'],
    ['no end and no axis', { kind: 'on-line', t: '1' }, path, 'концы прямой'],
    [
      'a coordinate form with points',
      { kind: 'foot-plane', point: 'M', refs: ['A'], form: 'coordinate-xy' },
      `${path}.refs`,
      'не задаётся точками',
    ],
    [
      'an axis-perpendicular form without a point',
      { kind: 'foot-plane', point: 'M', refs: [], form: 'axis-perpendicular-z' },
      `${path}.refs`,
      'одной точкой',
    ],
    [
      'an axis-perpendicular form with two points',
      { kind: 'foot-plane', point: 'M', refs: ['A', 'B'], form: 'axis-perpendicular-z' },
      `${path}.refs`,
      'одной точкой',
    ],
    [
      'a coordinate form in a reflection',
      { kind: 'reflect-plane', point: 'M', refs: [], form: 'coordinate-yz' },
      `${path}.form`,
      'плоскостью в пространстве',
    ],
    [
      'a coordinate form in a normal offset',
      { kind: 'normal-offset', point: 'A', refs: [], form: 'coordinate-xy', length: { kind: 'expr', value: '1' }, toward: 'A1' },
      `${path}.form`,
      'плоскостью в пространстве',
    ],
  ])('%s', (_, def, expectedPath, words) => {
    const errors = at(def);
    const error = errors.find((candidate) => candidate.path.startsWith(expectedPath));
    expect(error, JSON.stringify(errors)).toBeDefined();
    expect(error?.message).toContain(words);
  });

  it('accepts a coordinate form in a cross-plane: the point where a line meets a plane of the frame', () => {
    const line = [M, { name: 'N', def: { kind: 'cross-plane', a: 'A', b: 'C1', refs: [], form: 'coordinate-xy' } }];
    expect(findings(authored(line))).toEqual([]);
    const through = [M, { name: 'N', def: { kind: 'cross-plane', a: 'A', b: 'C1', refs: ['M'], form: 'axis-perpendicular-z' } }];
    expect(findings(authored(through))).toEqual([]);
    expect(
      findings(authored([M, { name: 'N', def: { kind: 'cross-plane', a: 'A', b: 'C1', refs: ['M'], form: 'coordinate-xy' } }])).length,
    ).toBeGreaterThan(0);
  });

  it('refuses a coordinate form in a section, with the path of the section', () => {
    const raw = authored([], { scene: { template: { id: 'cube', params: { a: '4' } }, sections: [{ plane: [], form: 'coordinate-xy' }] } });
    const errors = findings(raw);
    expect(errors.map((issue) => issue.path)).toContain('scene.sections[0].form');
    expect(errors.find((issue) => issue.path === 'scene.sections[0].form')?.message).toContain('плоскостью в пространстве');
  });

  it('refuses a coordinate form in a task field that accepts plane constructions', () => {
    const raw = authored([], { taskKind: 'angle-line-plane', slots: { line: ['A', 'C1'], plane: { refs: [], form: 'coordinate-xy' } } });
    const errors = findings(raw);
    expect(errors.map((issue) => issue.path)).toContain('slots.plane.form');
  });

  it('reports a dangling reference of an axis-perpendicular plane as a missing point', () => {
    const errors = at({ kind: 'foot-plane', point: 'M', refs: ['Zz'], form: 'axis-perpendicular-z' });
    expect(errors).toEqual([{ path: 'scene → N', message: 'определение ссылается на несуществующую точку «Zz»' }]);
  });
});

describe('the coordinate-system entry in a document', () => {
  it('keeps the template id and the points typed in, and reopens with the same figureless scene', () => {
    const raw = {
      format: DOCUMENT_FORMAT,
      version: DOCUMENT_VERSION,
      scene: {
        template: { id: 'coordinate-system', params: {} },
        extraPoints: [M, { name: 'N', def: { kind: 'foot-plane', point: 'M', refs: [], form: 'coordinate-xy' } }],
      },
      taskKind: 'angle-lines',
      slots: {},
      statement: '',
    };
    const document = reopen(raw);
    expect(document.scene.template).toEqual({ id: 'coordinate-system', params: {} });
    expect(document.scene.points.map((point) => point.name)).toEqual(['M', 'N']);
    expect(resolveScene(document.scene).errors).toEqual([]);
  });
});

describe('the numbers on the axes switch in the presentation', () => {
  const withFlags = (flags: Record<string, unknown>) => parseDocument({ ...authored([]), presentation: { flags } });

  it('is off for a document that does not say, and for a malformed value, which is reported', () => {
    const missing = withFlags({ axes: true });
    expect(missing.ok && missing.document.presentation.flags.axisNumbers).toBe(false);
    const malformed = withFlags({ axisNumbers: 'да' });
    expect(malformed.ok && malformed.document.presentation.flags.axisNumbers).toBe(false);
    expect(malformed.ok && malformed.warnings.some((warning) => warning.path.endsWith('flags.axisNumbers'))).toBe(true);
  });

  it('is kept when on, through writing and reading', () => {
    const parsed = withFlags({ axisNumbers: true });
    if (!parsed.ok) throw new Error('refused');
    const reopened = parseDocument(JSON.parse(JSON.stringify(canonicalDocument(parsed.document))));
    expect(reopened.ok && reopened.document.presentation.flags.axisNumbers).toBe(true);
  });
});

describe('the coordinate vectors switch in the presentation', () => {
  const withFlags = (flags: Record<string, unknown>) => parseDocument({ ...authored([]), presentation: { flags } });

  it('is off for a document that does not say, and for a malformed value, which is reported', () => {
    const missing = withFlags({ axes: true });
    expect(missing.ok && missing.document.presentation.flags.unitVectors).toBe(false);
    const malformed = withFlags({ unitVectors: 'да' });
    expect(malformed.ok && malformed.document.presentation.flags.unitVectors).toBe(false);
    expect(malformed.ok && malformed.warnings.some((warning) => warning.path.endsWith('flags.unitVectors'))).toBe(true);
  });

  it('is kept when on, through writing and reading at the current version', () => {
    const parsed = withFlags({ unitVectors: true });
    if (!parsed.ok) throw new Error('refused');
    expect(parsed.document.presentation.flags.unitVectors).toBe(true);
    const written = canonicalDocument(parsed.document);
    const reopened = parseDocument(JSON.parse(JSON.stringify(written)));
    expect(reopened.ok && reopened.document.presentation.flags.unitVectors).toBe(true);
  });
});
