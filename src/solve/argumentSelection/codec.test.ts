import { describe, expect, it } from 'vitest';
import { parseArgumentIntent, validStoredBinding, validStoredDefinition, validStoredBindingV2, validOutputRoleV2 } from './codec';
import { ARGUMENT_LIMITS, ARGUMENT_PROFILE } from './types';

describe('bounded closed argument data', () => {
  it('keeps the expanded structural wire grammar separate from original theorem authority', () => {
    const binding = { kind: 'construction.parallel-plane-intersection', point: 'P', through: 'A', direction: ['B', 'C'], plane: 'base' };
    expect(validStoredBinding(binding)).toBe(false);
    expect(validStoredBindingV2(binding)).toBe(true);
    expect(validOutputRoleV2({ kind: 'solid-surface-area', vertices: ['A', 'B', 'C', 'D'] })).toBe(true);
    expect(validOutputRoleV2({ kind: 'solid-surface-area', vertices: ['A', 'B', 'C', 'D'], terms: [] })).toBe(false);
    const value = {
      profile: ARGUMENT_PROFILE,
      kind: 'section',
      context: { chapter: 'polyhedra', method: 'synthetic', allowBeyondSyllabus: false },
      route: null,
      sourceFingerprint: 'current-source',
      owner: {
        family: 'section',
        plan: 'ordinary.section.semantic-v1',
        argument: 'section',
        requiredChapters: [],
        points: ['A', 'B', 'C', 'D'],
        givenDefinitions: [],
        auxiliaries: [],
        sources: [],
        planes: [{ id: 'base', definition: { definition: { form: 'parallel-plane', point: 'A', reference: ['B', 'C', 'D'] } } }],
        section: { goalCorners: [] },
      },
      nodes: [
        {
          rule: binding.kind,
          revision: 1,
          binding,
          premises: [],
          outputs: [{ kind: 'in-plane', point: 'P', plane: 'base' }],
          introduces: ['P'],
        },
      ],
      root: { producer: 0, output: 0 },
      goal: { kind: 'in-plane', point: 'P', plane: 'base' },
    };
    // Data admission issues no source, constructor, rule or goal certificate; fresh reconstruction checks all of them.
    expect(parseArgumentIntent(value).status).toBe('ready');
    for (const revision of [1, 2, 65535])
      expect(parseArgumentIntent({ ...value, nodes: value.nodes.map((node) => ({ ...node, revision })) }).status).toBe('ready');
    for (const revision of [0, -1, 1.5, Number.NaN, 65536])
      expect(parseArgumentIntent({ ...value, nodes: value.nodes.map((node) => ({ ...node, revision })) }).status).toBe('invalid');

    // The forty-vertex figure scope does not cap authored definition inventory metadata.
    expect(
      parseArgumentIntent({ ...value, owner: { ...value.owner, points: Array.from({ length: 41 }, (_, index) => `P${index}`) } }).status,
    ).toBe('ready');
    expect(parseArgumentIntent({ ...value, profile: 'ordinary-school-argument-v1' }).status).toBe('invalid');
  });
  it('requires every invisible binding field and rejects extra fields', () => {
    const complete = {
      kind: 'volume.base-height',
      tetra: ['S', 'A', 'B', 'C'],
      apex: 'S',
      base: ['A', 'B', 'C'],
      basePlane: 'p',
      foot: 'H',
    };
    expect(validStoredBinding(complete)).toBe(true);
    const { foot: _foot, ...missing } = complete;
    expect(validStoredBinding(missing)).toBe(false);
    expect(validStoredBinding({ ...complete, estimatedHeight: 4 })).toBe(false);
    expect(validStoredBinding({ kind: 'regular.centre', cycle: ['A', 'B', 'C', 'D'], centre: 'O', medianMidpoint: 'M' })).toBe(true);
    expect(validStoredBinding({ kind: 'regular.centre', cycle: ['A', 'B', 'C', 'D'], centre: 'O', hiddenWitness: 'M' })).toBe(false);
  });
  it('stores no geometric distance root, so no saved argument names a point-plane recipe whose proof ends in a foot', () => {
    // Their proofs end in one of these theorems (the retired projection recipes in `distance.from-foot`); only the volume reading `distance.from-volume` is part of the stored language.
    for (const kind of ['distance.from-foot', 'distance.zero', 'distance.share-scale'])
      expect(validStoredBinding({ kind, point: 'A', foot: 'H', plane: 'p' })).toBe(false);
    expect(validStoredBinding({ kind: 'distance.from-volume', point: 'A', plane: 'p', base: ['B', 'C', 'D'] })).toBe(true);
  });
  it('keeps literal same-source choices in a canonical rational/radical codec', () => {
    const binding = { kind: 'construction.division', point: 'P', a: 'A', b: 'B', t: { terms: [{ r: '1', n: '1', d: '3' }] } };
    expect(validStoredBinding(binding)).toBe(true);
    expect(validStoredDefinition({ kind: 'division', a: 'A', b: 'B', t: binding.t })).toBe(true);
    for (const terms of [
      [{ r: '1', n: '2', d: '6' }],
      [{ r: '4', n: '1', d: '3' }],
      [{ r: '1', n: '0', d: '1' }],
      [{ r: '1', n: '1', d: '0' }],
      [{ r: '1', n: '01', d: '3' }],
    ])
      expect(validStoredBinding({ ...binding, t: { terms } })).toBe(false);
    expect(
      validStoredBinding({
        ...binding,
        t: {
          terms: [
            { r: '2', n: '-1', d: '3' },
            { r: '3', n: '2', d: '5' },
          ],
        },
      }),
    ).toBe(true);
  });
  it('rejects sparse or exotic arrays and hidden accessors before schema traversal', () => {
    let invoked = 0;
    const proto = Object.create(Array.prototype);
    Object.defineProperty(proto, '0', {
      get() {
        invoked++;
        return 'A';
      },
    });
    const sparse = new Array(2);
    Object.setPrototypeOf(sparse, proto);
    sparse[1] = 'B';
    expect(parseArgumentIntent({ line: sparse }).status).toBe('invalid');
    expect(invoked).toBe(0);
    const exotic = ['A', 'B'];
    Object.setPrototypeOf(
      exotic,
      Object.create(Array.prototype, {
        every: {
          get() {
            invoked++;
            return Array.prototype.every;
          },
        },
      }),
    );
    expect(parseArgumentIntent({ line: exotic }).status).toBe('invalid');
    expect(invoked).toBe(0);
    expect(parseArgumentIntent({ line: new Array(2) }).status).toBe('invalid');
    const hidden = Object.defineProperty({}, 'x', {
      get() {
        invoked++;
        return 1;
      },
    });
    expect(parseArgumentIntent(hidden).status).toBe('invalid');
    expect(invoked).toBe(0);
    const property: any = ['A', 'B'];
    property.extra = 'C';
    expect(parseArgumentIntent(property).status).toBe('invalid');
  });
  it('preflights hostile depth, bytes, cycles and accessors before allocating owned data', () => {
    const deep: any = {};
    let cursor = deep;
    for (let i = 0; i < ARGUMENT_LIMITS.depth + 1; i++) {
      cursor.x = {};
      cursor = cursor.x;
    }
    expect(parseArgumentIntent(deep).status).toBe('capacity');
    expect(parseArgumentIntent({ profile: 'ordinary-school-argument-v1', x: 'x'.repeat(ARGUMENT_LIMITS.string + 1) }).status).toBe(
      'capacity',
    );
    const cyclic: any = {};
    cyclic.x = cyclic;
    expect(parseArgumentIntent(cyclic).status).toBe('invalid');
    let invoked = false;
    const accessor = Object.defineProperty({}, 'x', {
      enumerable: true,
      get() {
        invoked = true;
        return null;
      },
    });
    expect(parseArgumentIntent(accessor).status).toBe('invalid');
    expect(invoked).toBe(false);
    expect(parseArgumentIntent({ profile: 'future-profile' })).toMatchObject({ status: 'unsupported', reason: 'profile' });
  });
});
