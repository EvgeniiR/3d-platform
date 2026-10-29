/** Bounded data admission: the owned, frozen copy of a request and the guard that detects any later change. */
import { appLocale } from '../../i18n/locale';
import { immutable } from '../claim/identity';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { ANGLE_RULES } from '../angles/registry';
import { MEASURE_RULES } from '../measures/registry';
import type { ExplorationRequest } from './types';

/** Capture descriptors before copying. Guards inspect descriptors, never caller getters or methods. */
export function ownExplorationRequest(original: ExplorationRequest) {
  const locale = appLocale();
  const seals: { object: object; prototype: object | null; descriptors: PropertyDescriptorMap }[] = [];
  const seen = new WeakSet<object>();
  const visit = (value: unknown, data = false): void => {
    if (!value || typeof value !== 'object' || seen.has(value)) return;
    seen.add(value);
    const descriptors = Object.getOwnPropertyDescriptors(value);
    seals.push({ object: value, prototype: Object.getPrototypeOf(value), descriptors });
    for (const [key, descriptor] of Object.entries(descriptors)) {
      if (data && !descriptor.enumerable && !(Array.isArray(value) && key === 'length')) throw Error('Expected enumerable source data');
      if ('value' in descriptor) visit(descriptor.value, data);
    }
  };
  visit(original, true);
  // Registry and authority are fixed provider inputs, including nested metadata and callback references.
  visit(MEASURE_RULES);
  if (original.kind === 'angle-planes') visit(ANGLE_RULES);
  visit(FIGURE_AUTHORITY);
  const request = immutable(original);
  return {
    request,
    locale,
    assertCurrent() {
      if (appLocale() !== locale) throw Error('Exploration locale changed');
      for (const seal of seals) {
        const current = Object.getOwnPropertyDescriptors(seal.object),
          keys = Reflect.ownKeys(seal.descriptors);
        if (
          Object.getPrototypeOf(seal.object) !== seal.prototype ||
          Reflect.ownKeys(current).length !== keys.length ||
          keys.some((key) => {
            const before = Reflect.get(seal.descriptors, key) as PropertyDescriptor;
            const after = Reflect.get(current, key) as PropertyDescriptor | undefined;
            return (
              !after ||
              ['value', 'get', 'set', 'writable', 'enumerable', 'configurable'].some(
                (field) => Reflect.get(before, field) !== Reflect.get(after, field),
              )
            );
          })
        )
          throw Error('Exploration source or policy changed');
      }
    },
  };
}
