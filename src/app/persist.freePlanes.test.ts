import { describe, expect, it } from 'vitest';
import { v3int } from '../math/vec3';
import { resolveScene } from '../model/resolveScene';
import { DOCUMENT_FORMAT, DOCUMENT_VERSION } from './document';
import { canonicalDocument, parseDocument } from './persist';

const POINTS = [
  { name: 'A', def: { kind: 'coords', x: '0', y: '0', z: '0' } },
  { name: 'B', def: { kind: 'coords', x: '4', y: '0', z: '0' } },
  { name: 'C', def: { kind: 'coords', x: '0', y: '3', z: '0' } },
  { name: 'D', def: { kind: 'coords', x: '1', y: '1', z: '5' } },
];

/** A figureless document with the points typed in and the given sections, as the file holds them. */
function authored(
  extraPoints: { name: string; def: Record<string, unknown> }[],
  sections: Record<string, unknown>[],
  extra: Record<string, unknown> = {},
  version: number = DOCUMENT_VERSION,
) {
  return {
    format: DOCUMENT_FORMAT,
    version,
    scene: { template: { id: 'empty', params: {} }, extraPoints, sections },
    taskKind: 'angle-lines',
    slots: {},
    statement: '',
    ...extra,
  };
}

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

const SPACE = 'space';

describe('planes in space in a document of the current version', () => {
  it('refuses a document of the version after the current one', () => {
    expect(parseDocument(authored([], [], {}, DOCUMENT_VERSION + 1)).ok).toBe(false);
  });

  it('migrates a version 38 document unchanged', () => {
    const old = authored(POINTS, [], {}, 38);
    const parsed = parseDocument(old);
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
    expect(parsed.document.version).toBe(DOCUMENT_VERSION);
    expect(parsed.document.scene.points.map((point) => point.name)).toEqual(['A', 'B', 'C', 'D']);
  });

  it('round-trips a plane through three points, with its letter, colour and hidden flag', () => {
    const document = reopen(authored(POINTS, [{ plane: ['A', 'B', 'C'], target: SPACE, name: 'π', color: 'blue', hidden: true }]));
    expect(document.scene.sections).toHaveLength(1);
    expect(document.scene.sections[0]).toMatchObject({ plane: ['A', 'B', 'C'], target: SPACE, name: 'π', color: 'blue', hidden: true });
  });

  it.each([
    ['a line and a point', ['A', 'B', 'C'], 'parallel-line'],
    ['two lines', ['A', 'B', 'C', 'D', 'A'], 'parallel-lines'],
    ['a parallel plane', ['D', 'A', 'B', 'C'], 'parallel-plane'],
    ['a perpendicular line', ['D', 'A', 'B'], 'perpendicular-line'],
  ])('round-trips a plane given by %s', (_, plane, form) => {
    const refsOf = form === 'parallel-line' ? ['C', 'A', 'B', 'D'] : plane;
    const document = reopen(authored(POINTS, [{ plane: refsOf, form, target: SPACE, name: 'α' }]));
    expect(document.scene.sections[0]).toMatchObject({ plane: refsOf, form, target: SPACE });
  });

  it.each([
    ['a coordinate plane', [], 'coordinate-xy'],
    ['another coordinate plane', [], 'coordinate-zx'],
    ['the plane through a point perpendicular to an axis', ['D'], 'axis-perpendicular-y'],
  ])('round-trips %s as a plane in space', (_, plane, form) => {
    const document = reopen(authored(POINTS, [{ plane, form, target: SPACE, name: 'β' }]));
    expect(document.scene.sections[0]).toMatchObject({ plane, form, target: SPACE });
    expect(resolveScene(document.scene).errors).toEqual([]);
  });

  it('round-trips a point on a plane and a translated point, and resolves them exactly', () => {
    const points = [
      ...POINTS,
      { name: 'E', def: { kind: 'on-plane', refs: ['A', 'B', 'D'], solve: 'y', first: '2', second: '1' } },
      { name: 'F', def: { kind: 'on-plane', refs: [], form: 'coordinate-xy', solve: 'z', first: '3', second: '-2' } },
      { name: 'G', def: { kind: 'on-plane', refs: ['D'], form: 'axis-perpendicular-x', solve: 'x', first: '2', second: '-1' } },
      { name: 'H', def: { kind: 'translate', point: 'D', a: 'A', b: 'B' } },
    ];
    const document = reopen(authored(points, []));
    for (const { name, def } of points) expect(document.scene.points.find((point) => point.name === name)?.def).toEqual(def);
    expect(resolveScene(document.scene).errors).toEqual([]);
  });

  it('round-trips exact equation planes and their dependent definitions', () => {
    const form = 'equation';
    const equation = ['-2', '-2', '-2', '-6'];
    const plane = { form, equation, refs: [] };
    const document = reopen(
      authored(
        [
          ...POINTS,
          { name: 'F', def: { kind: 'foot-plane', point: 'A', ...plane } },
          { name: 'I', def: { kind: 'cross-axis-plane', axis: 'z', plane } },
          { name: 'K', def: { kind: 'cross-planes', planes: [plane, { refs: [], form: 'coordinate-xy' }], offset: 0 } },
          { name: 'N', def: { kind: 'on-plane', ...plane, solve: 'x', first: '2', second: '0' } },
        ],
        [{ form, equation, plane: [], target: SPACE, name: 'β' }],
      ),
    );
    const positions = resolveScene(document.scene).byId;
    expect(document.scene.sections[0].equation).toEqual(['1', '1', '1', '3']);
    expect(positions.get('F')?.position).toEqual(v3int(1, 1, 1));
    expect(positions.get('I')?.position).toEqual(v3int(0, 0, 3));
    expect(positions.get('N')?.position).toEqual(v3int(1, 2, 0));
    expect(positions.get('K')?.position).not.toBeNull();
  });

  it('treats two proportional equations as a duplicate plane', () => {
    const equation = (coefficients: string[]) => ({ plane: [], target: SPACE, form: 'equation', equation: coefficients });
    const errors = findings(authored([], [equation(['2', '2', '2', '6']), equation(['-1', '-1', '-1', '-3'])]));
    expect(errors.map((issue) => issue.path)).toContain('scene.sections[1]');
  });

  it('keeps a plane in space and the points built on it when the figure beside it is a polyhedron', () => {
    const raw = {
      ...authored([], [{ plane: ['A', 'B', 'C'], target: SPACE, name: 'α' }]),
      scene: { template: { id: 'cube', params: { a: '4' } }, sections: [{ plane: ['A', 'B', 'C'], target: SPACE, name: 'α' }] },
      taskKind: 'angle-lines',
      slots: { l1: ['A', 'C1'], l2: ['B', 'D'] },
    };
    const document = reopen(raw);
    expect(document.scene.sections[0].target).toBe(SPACE);
  });
});

describe('a malformed plane record is refused under its path', () => {
  const path = 'scene.sections[0]';
  const section = (record: Record<string, unknown>) => findings(authored(POINTS, [record]));

  it.each([
    ['an unknown form', { plane: ['A', 'B', 'C'], form: 'parallel-everything', target: SPACE }, `${path}.form`],
    ['a coordinate form with a point', { plane: ['A'], form: 'coordinate-xy', target: SPACE }, `${path}.plane`],
    ['a perpendicular-to-axis form with no point', { plane: [], form: 'axis-perpendicular-z', target: SPACE }, `${path}.plane`],
    ['a perpendicular-to-axis form with two points', { plane: ['A', 'B'], form: 'axis-perpendicular-z', target: SPACE }, `${path}.plane`],
    ['a point that does not exist', { plane: ['A', 'B', 'Zz'], target: SPACE }, `${path}.plane`],
    ['a coordinate plane that is not a plane in space', { plane: [], form: 'coordinate-xy' }, `${path}.form`],
    [
      'an equation plane with a zero normal',
      { plane: [], form: 'equation', equation: ['0', '0', '0', '2'], target: SPACE },
      `${path}.equation`,
    ],
    ['a missing equation', { plane: [], form: 'equation', target: SPACE }, `${path}.equation`],
    ['a plane equation cutting a body', { plane: [], form: 'equation', equation: ['1', '0', '0', '2'] }, `${path}.form`],
    ['a coordinate plane cutting a body', { plane: ['A'], form: 'axis-perpendicular-x', target: 'no-such-body' }, `${path}.form`],
  ])('refuses %s', (_, record, wanted) => {
    expect(section(record).map((issue) => issue.path)).toContain(wanted);
  });

  it('refuses the same plane written twice', () => {
    const errors = findings(
      authored(POINTS, [
        { plane: [], form: 'coordinate-xy', target: SPACE },
        { plane: [], form: 'coordinate-xy', target: SPACE },
      ]),
    );
    expect(errors.map((issue) => issue.path)).toContain('scene.sections[1]');
  });

  const point = (def: Record<string, unknown>) => findings(authored([...POINTS, { name: 'E', def }], []));

  it.each([
    ['a point on a plane with no solved axis', { kind: 'on-plane', refs: ['A', 'B', 'C'], first: '1', second: '2' }, 'solve'],
    ['a point on a plane with an unknown axis', { kind: 'on-plane', refs: ['A', 'B', 'C'], solve: 'w', first: '1', second: '2' }, 'solve'],
    [
      'a point on a plane with a coordinate that is not a number',
      { kind: 'on-plane', refs: ['A', 'B', 'C'], solve: 'z', first: 7, second: '2' },
      'first',
    ],
    [
      'a point on a coordinate plane with a point listed',
      { kind: 'on-plane', refs: ['A'], form: 'coordinate-xy', solve: 'z', first: '1', second: '2' },
      'refs',
    ],
  ])('refuses %s', (_, def, field) => {
    const errors = point(def);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors.some((issue) => issue.path.includes(field) || issue.path.endsWith('def'))).toBe(true);
  });

  it('keeps a point on a plane whose coordinate does not evaluate, and says so', () => {
    const parsed = parseDocument(
      authored([...POINTS, { name: 'E', def: { kind: 'on-plane', refs: ['A', 'B', 'C'], solve: 'z', first: 'x+', second: '2' } }], []),
    );
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.warnings.some((issue) => issue.path.includes('first'))).toBe(true);
  });

  it('refuses a translation by a vector with equal ends and one with a missing point', () => {
    expect(point({ kind: 'translate', point: 'D', a: 'A', b: 'A' }).length).toBeGreaterThan(0);
    expect(point({ kind: 'translate', point: 'D', a: 'A' }).length).toBeGreaterThan(0);
  });
});

describe('the base of the offset drawing', () => {
  const withBase = (projectionBase: unknown) =>
    authored(POINTS, [{ plane: ['A', 'B', 'C'], target: SPACE, name: 'α' }], { presentation: { projectionBase } });

  it.each([
    [{ kind: 'coordinate-plane', plane: 'xy' }],
    [{ kind: 'coordinate-plane', plane: 'yz' }],
    [{ kind: 'coordinate-plane', plane: 'zx' }],
    [{ kind: 'plane', id: 'some-section' }],
    [{ kind: 'vertex', id: 'A' }],
  ])('round-trips %j', (base) => {
    expect(reopen(withBase(base)).presentation.projectionBase).toEqual(base);
  });

  it.each([
    [{ kind: 'coordinate-plane', plane: 'xx' }],
    [{ kind: 'coordinate-plane' }],
    [{ kind: 'plane' }],
    [{ kind: 'plane', id: '' }],
    [{ kind: 'plane', id: 7 }],
    [{ kind: 'hyperplane', id: 'a' }],
  ])('drops %j with a warning and keeps the document', (base) => {
    const parsed = parseDocument(withBase(base));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.presentation.projectionBase).toBeNull();
    expect(parsed.warnings.length).toBeGreaterThan(0);
  });
});
