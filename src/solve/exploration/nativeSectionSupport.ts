/** Main-thread shape hint only. Native source and proof admission stay in the existing worker. */
import type { AppLocale } from '../../i18n/locale';
import type { ExplorationAdmission, ExplorationRequest } from './types';

export interface NativeSectionExplorationJobBinding {
  readonly requestKey: string;
  readonly workerEpoch: number;
  readonly sequence: number;
  readonly locale: AppLocale;
}

type Refusal = Extract<ExplorationAdmission, { status: 'unsupported' }>['reason'];
export type NativeSectionExplorationSupport =
  | { readonly status: 'candidate'; readonly admission: 'source-check-required' }
  | { readonly status: 'unsupported'; readonly reason: Refusal };

/** Reject accessors before inspecting a caller's shape; this function performs no geometric search. */
function boundedData(value: unknown): void {
  const pending = [value],
    seen = new Set<object>();
  let fields = 0,
    bytes = 0;
  while (pending.length) {
    const next = pending.pop();
    if (typeof next === 'string') bytes += 2 * next.length;
    if (bytes > 2 * 1024 * 1024) throw Error('Native exploration input size');
    if (!next || typeof next !== 'object' || seen.has(next)) continue;
    seen.add(next);
    const prototype = Object.getPrototypeOf(next);
    if (prototype !== Object.prototype && prototype !== null && prototype !== Array.prototype)
      throw Error('Native exploration requires data');
    for (const key of Reflect.ownKeys(next)) {
      if (typeof key !== 'string' || ++fields > 32_768) throw Error('Native exploration input fields');
      const descriptor = Object.getOwnPropertyDescriptor(next, key)!;
      if (!('value' in descriptor)) throw Error('Native exploration input accessor');
      pending.push(descriptor.value);
    }
  }
}

/** Candidate means that a fresh checked-source job can be attempted, never that a method exists. */
export function probeNativeSectionExploration(request: ExplorationRequest): NativeSectionExplorationSupport {
  try {
    boundedData(request);
    if (request.kind !== 'section') return { status: 'unsupported', reason: 'task' };
    if (request.constraints?.method !== 'synthetic' || request.input?.method !== 'synthetic')
      return { status: 'unsupported', reason: 'method' };
    if (request.input.route !== undefined) return { status: 'unsupported', reason: 'route' };
    if (
      Object.keys(request.constraints).some((key) => key !== 'method') ||
      Object.keys(request.options ?? {}).some((key) => key !== 'limits')
    )
      return { status: 'unsupported', reason: 'constraints' };
    const input = request.input,
      scene = input.scene,
      plane = input.slots?.plane;
    if (
      !scene ||
      !['box', 'cube'].includes(scene.template?.id ?? '') ||
      scene.points.length !== 8 ||
      scene.points.some((point) => point.role !== 'vertex') ||
      new Set(scene.points.map((point) => point.id)).size !== 8 ||
      plane?.length !== 3 ||
      new Set(plane.map((point) => point.id)).size !== 3 ||
      plane.some((point) => !scene.points.some((source) => source.id === point.id))
    )
      return { status: 'unsupported', reason: 'profile' };
    if (
      (input.scale?.kind ?? 'plain') !== 'plain' ||
      input.surfaceError ||
      Object.keys(input.unresolved ?? {}).length ||
      Object.keys(input.planes ?? {}).length ||
      (input.targets?.section !== undefined && input.targets.section !== 'figure') ||
      (input.targetSlots?.target !== undefined && input.targetSlots.target !== 'figure')
    )
      return { status: 'unsupported', reason: 'input' };
    return { status: 'candidate', admission: 'source-check-required' };
  } catch {
    return { status: 'unsupported', reason: 'input' };
  }
}
