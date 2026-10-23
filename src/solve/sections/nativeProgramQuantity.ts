/** Inert dimensional data; source admission, coefficient arithmetic and presentation stay with their owners. */
import type { MeasureScale } from '../../math/dimension';

export type NativeProgramQuantityIdentity = 'plain' | 'symbol:a' | 'unit:mm' | 'unit:cm' | 'unit:dm' | 'unit:m';

export interface NativeProgramQuantity {
  readonly quantity: Readonly<MeasureScale>;
  readonly identity: NativeProgramQuantityIdentity;
  readonly lengthSquaredPower: 2;
  readonly areaSquaredPower: 4;
  readonly publicAreaPower: 2;
  readonly normalization: 'none' | 'positive-common-scale';
}

export type NativeProgramQuantityResult =
  ({ readonly status: 'ready' } & NativeProgramQuantity) | { readonly status: 'unsupported'; readonly reason: string };

const unsupported = Object.freeze({
  status: 'unsupported' as const,
  reason: 'Unsupported native program quantity',
});

function ready(quantity: MeasureScale, identity: NativeProgramQuantityIdentity): NativeProgramQuantityResult {
  return Object.freeze({
    status: 'ready',
    quantity: Object.freeze(quantity),
    identity,
    lengthSquaredPower: 2,
    areaSquaredPower: 4,
    publicAreaPower: 2,
    normalization: quantity.kind === 'symbol' ? 'positive-common-scale' : 'none',
  });
}

/**
 * Read only the finite MeasureScale schema. Nullish input follows SolveInput's plain default.
 * Powers describe dimensions of unchanged coefficients: in particular area squared has degree four.
 * The symbol denotes the existing one positive common a, not a supplied value or a new algebra.
 * A canonical copy is safe to retain as data; neither this copy nor its identity authenticates a source.
 */
export function readNativeProgramQuantity(value: unknown): NativeProgramQuantityResult {
  if (value === undefined || value === null) return ready({ kind: 'plain' }, 'plain');
  if (typeof value !== 'object') return unsupported;
  try {
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) return unsupported;
    const keys = Reflect.ownKeys(value);
    if (keys.length < 1 || keys.length > 2) return unsupported;
    const fields = new Map<string, unknown>();
    for (const key of keys) {
      if (typeof key !== 'string') return unsupported;
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor || !descriptor.enumerable || !('value' in descriptor)) return unsupported;
      fields.set(key, descriptor.value);
    }
    const field = (key: string): unknown => fields.get(key);
    const kind = field('kind');
    if (kind === 'plain' && keys.length === 1) return ready({ kind: 'plain' }, 'plain');
    if (kind === 'symbol' && keys.length === 2 && field('symbol') === 'a') return ready({ kind: 'symbol', symbol: 'a' }, 'symbol:a');
    if (kind === 'unit' && keys.length === 2) {
      const unit = field('unit');
      if (unit === 'mm' || unit === 'cm' || unit === 'dm' || unit === 'm') return ready({ kind: 'unit', unit }, `unit:${unit}`);
    }
    return unsupported;
  } catch {
    return unsupported;
  }
}
