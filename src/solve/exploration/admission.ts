/** Bounded data admission and the explicit first guided-provider domain. */
import { appLocale } from '../../i18n/locale';
import { parseExact } from '../../math/parse';
import { RAD_ONE, radSign, radSub } from '../../math/rad';
import { finiteMetadataEnvelope } from '../claim/finitePlanCatalogue';
import { immutable } from '../claim/identity';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { MEASURE_RULES } from '../measures/registry';
import { EXPLORATION_LIMITS, type ExplorationAdmission, type ExplorationLimits, type ExplorationRequest } from './types';

type Refusal = Extract<ExplorationAdmission, { status: 'unsupported' }>['reason'];
/** @public Result of the shape-only exploration support probe. */
export type ExplorationSupport = { readonly supported: true } | { readonly supported: false; readonly reason: Refusal };

/** Shape-only support hint; source mathematics is independently admitted by the provider. */
export function probeSolutionExploration(request: ExplorationRequest): ExplorationSupport {
  try {
    finiteMetadataEnvelope(request);
    if (request.kind !== 'triangle-area') return { supported: false, reason: 'task' };
    if (request.constraints?.method !== 'synthetic' || request.input.method !== 'synthetic') return { supported: false, reason: 'method' };
    if (request.input.route !== undefined) return { supported: false, reason: 'route' };
    const input = request.input,
      scene = input.scene,
      selected = input.slots?.tri;
    if (!scene || scene.template?.id !== 'tetrahedron' || scene.points.length !== 6 || selected?.length !== 3)
      return { supported: false, reason: 'profile' };
    const vertices = scene.points.filter((p) => p.role === 'vertex');
    const selectedPoints = selected.map((p) => scene.points.find((point) => point.id === p.id));
    if (vertices.length !== 4 || new Set(scene.points.map((p) => p.id)).size !== 6 || selectedPoints.some((p) => !p))
      return { supported: false, reason: 'input' };
    const native = selectedPoints.filter((p) => p!.role === 'vertex');
    const divisions = selectedPoints.filter((p) => p!.role === 'aux');
    if (native.length !== 1 || divisions.length !== 2) return { supported: false, reason: 'profile' };
    const vertexIds = new Set(vertices.map((p) => p.id));
    const endpoints = divisions
      .map((p) => p!.def)
      .map((def) => {
        if (def.kind !== 'on-line' || !vertexIds.has(def.a) || !vertexIds.has(def.b)) return undefined;
        const share = parseExact(def.t);
        if (radSign(share) <= 0 || radSign(radSub(RAD_ONE, share)) <= 0) return undefined;
        const anchor = native[0]!.id;
        return def.a === anchor ? def.b : def.b === anchor ? def.a : undefined;
      });
    if (endpoints.some((p) => !p) || endpoints[0] === endpoints[1]) return { supported: false, reason: 'profile' };
    const scale = input.scale;
    if (
      scale &&
      !(
        scale.kind === 'plain' ||
        (scale.kind === 'symbol' && scale.symbol === 'a') ||
        (scale.kind === 'unit' && ['mm', 'cm', 'dm', 'm'].includes(scale.unit))
      )
    )
      return { supported: false, reason: 'input' };
    if (input.surfaceError || Object.keys(input.unresolved ?? {}).length || Object.keys(input.planes ?? {}).length)
      return { supported: false, reason: 'input' };
    if (
      Object.keys(request.constraints).some((key) => key !== 'method') ||
      Object.keys(request.options ?? {}).some((key) => key !== 'limits')
    )
      return { supported: false, reason: 'constraints' };
    admittedLimits(request);
    return { supported: true };
  } catch {
    return { supported: false, reason: 'input' };
  }
}

export function admittedLimits(request: ExplorationRequest): Readonly<ExplorationLimits> {
  const limits = { ...EXPLORATION_LIMITS };
  for (const [key, value] of Object.entries(request.options?.limits ?? {})) {
    if (!Object.hasOwn(limits, key) || !Number.isSafeInteger(value) || value < 0 || value > limits[key as keyof ExplorationLimits])
      throw Error('Invalid exploration limit');
    if (key === 'states' && value < 1) throw Error('A session requires one root state');
    limits[key as keyof ExplorationLimits] = value;
  }
  return Object.freeze(limits);
}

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
