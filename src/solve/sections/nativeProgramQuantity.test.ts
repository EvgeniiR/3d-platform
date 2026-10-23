import { describe, expect, it } from 'vitest';
import type { MeasureScale } from '../../math/dimension';
import { readNativeProgramQuantity } from './nativeProgramQuantity';

const scales: MeasureScale[] = [
  { kind: 'plain' },
  { kind: 'symbol', symbol: 'a' },
  ...(['mm', 'cm', 'dm', 'm'] as const).map((unit) => ({
    kind: 'unit' as const,
    unit,
  })),
];

describe('native program quantity admission', () => {
  it('admits exactly the existing scales with distinct stable dimensional identities', () => {
    const identities = [];
    for (const scale of scales) {
      const result = readNativeProgramQuantity(scale);
      expect(result.status).toBe('ready');
      if (result.status !== 'ready') throw Error(result.reason);
      expect(result.quantity).toEqual(scale);
      expect(result.quantity).not.toBe(scale);
      expect(result.identity).toBe(scale.kind === 'unit' ? `unit:${scale.unit}` : scale.kind === 'symbol' ? 'symbol:a' : 'plain');
      expect(result.normalization).toBe(scale.kind === 'symbol' ? 'positive-common-scale' : 'none');
      identities.push(result.identity);
      const nullPrototype = Object.assign(Object.create(null), scale);
      expect(readNativeProgramQuantity(nullPrototype)).toEqual(result);
      expect(readNativeProgramQuantity(Object.freeze({ ...scale }))).toEqual(result);
    }
    expect(new Set(identities).size).toBe(6);
  });

  it('defaults only absent quantities to plain', () => {
    const plain = readNativeProgramQuantity({ kind: 'plain' });
    expect(readNativeProgramQuantity(undefined)).toEqual(plain);
    expect(readNativeProgramQuantity(null)).toEqual(plain);
    for (const invalid of [false, true, 0, 1, '', 'plain', [], {}, { kind: undefined }, { kind: null }])
      expect(readNativeProgramQuantity(invalid).status).toBe('unsupported');
  });

  it('refuses independent parameters, localized units and extra numerical or power conventions', () => {
    const invalid: unknown[] = [
      { kind: 'symbol', symbol: 'b' },
      { kind: 'symbol', symbol: 'a', value: -1 },
      { kind: 'symbol', symbol: 'a', positive: false },
      { kind: 'unit', unit: 'см' },
      { kind: 'unit', unit: 'km' },
      { kind: 'unit', unit: ['cm'] },
      { kind: 'unit' },
      { kind: 'symbol' },
      { kind: 'plain', unit: 'cm' },
      { kind: 'unit', unit: 'cm', symbol: 'a' },
    ];
    for (const scale of scales) {
      invalid.push({ ...scale, locale: 'ru' });
      for (const [field, wrongPower] of [
        ['lengthSquaredPower', 1],
        ['areaSquaredPower', 2],
        ['publicAreaPower', 4],
      ] as const)
        invalid.push({ ...scale, [field]: wrongPower });
    }
    for (const value of invalid) expect(readNativeProgramQuantity(value).status).toBe('unsupported');
  });

  it('reads no accessors and rejects inherited, hidden, symbolic and reflective schemas', () => {
    let reads = 0;
    for (const key of ['kind', 'unit', 'symbol']) {
      const value = { kind: key === 'symbol' ? 'symbol' : 'unit', unit: 'cm' };
      if (key === 'symbol') delete (value as { unit?: string }).unit;
      Object.defineProperty(value, key, {
        enumerable: true,
        get: () => {
          reads++;
          throw Error('Getter must not run');
        },
      });
      expect(readNativeProgramQuantity(value).status).toBe('unsupported');
    }
    expect(reads).toBe(0);
    for (const value of [
      Object.create({ kind: 'plain' }),
      Object.assign(Object.create({ other: 1 }), { kind: 'plain' }),
      Object.defineProperty({}, 'kind', { value: 'plain' }),
      Object.defineProperty({ kind: 'plain' }, 'extra', { value: undefined }),
      { kind: 'plain', [Symbol('quantity')]: true },
      new (class {
        kind = 'plain';
      })(),
    ])
      expect(readNativeProgramQuantity(value).status).toBe('unsupported');
    const revoked = Proxy.revocable({ kind: 'plain' }, {});
    revoked.revoke();
    expect(readNativeProgramQuantity(revoked.proxy).status).toBe('unsupported');
  });

  it('detaches and freezes quantity data so caller mutation cannot alter a retained binding', () => {
    const original = { kind: 'unit', unit: 'cm' };
    const retained = readNativeProgramQuantity(original);
    expect(retained.status).toBe('ready');
    if (retained.status !== 'ready') throw Error(retained.reason);
    original.unit = 'm';
    expect(retained.quantity).toEqual({ kind: 'unit', unit: 'cm' });
    expect(retained.identity).toBe('unit:cm');
    expect(readNativeProgramQuantity(original)).toMatchObject({
      status: 'ready',
      identity: 'unit:m',
    });
    expect(Object.isFrozen(retained)).toBe(true);
    expect(Object.isFrozen(retained.quantity)).toBe(true);
    expect(Reflect.set(retained.quantity, 'unit', 'm')).toBe(false);
    expect(Reflect.set(retained, 'areaSquaredPower', 2)).toBe(false);
    expect(retained.areaSquaredPower).toBe(4);
  });

  it('keeps squared lengths, squared areas and published areas at degrees two, four and two', () => {
    for (const scale of scales) {
      const result = readNativeProgramQuantity(scale);
      expect(result).toMatchObject({
        status: 'ready',
        lengthSquaredPower: 2,
        areaSquaredPower: 4,
        publicAreaPower: 2,
      });
      if (result.status !== 'ready') throw Error(result.reason);
      expect(result.areaSquaredPower).toBe(2 * result.publicAreaPower);
      // Reassembly uses only locale-independent data; no text, coefficient or source capability is retained.
      expect(readNativeProgramQuantity(JSON.parse(JSON.stringify(result.quantity)))).toEqual(result);
      expect(Object.keys(result).sort()).toEqual([
        'areaSquaredPower',
        'identity',
        'lengthSquaredPower',
        'normalization',
        'publicAreaPower',
        'quantity',
        'status',
      ]);
    }
  });
});
