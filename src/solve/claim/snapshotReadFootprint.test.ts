import { describe, expect, it, vi } from 'vitest';
import { templateScene } from '../../test/scenes';
import { ordinaryConstructorFrame } from '../planning/ordinaryConstructorFrame';
import { definitionBox } from '../rules/definitionBoxPrism';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { ordinarySourceChecks } from '../rules/ordinarySourceChecks';
import { createExtensibleInferenceWorkspace } from './inferenceWorkspace';
import { PILOT_PROOF_CONTEXT } from './policy';
import { snapshotReadFootprint } from './snapshotReadFootprint';
import type { ProofSnapshot, RuleSpec } from './types';

function source(extended = false) {
  const snapshot = createFigureSnapshot(
    templateScene('cube', { a: '6' }),
    [],
    extended ? { later: { triple: ['A', 'B', 'C'] } } : {},
    {},
    'definition-arena-v1',
  )!;
  return ordinaryConstructorFrame(snapshot)!;
}
const binding = { kind: 'definition.box' as const, source: 'figure' as const, planes: [] };

describe('faithful original-checker observation views', () => {
  it.each(['global-plane-domain', 'negative-plane'] as const)(
    'keeps a wrapped original callback with an added %s read outside the audited original exemption',
    (read) => {
      const initial = source(),
        next = source(true);
      expect(FIGURE_AUTHORITY.validate(initial)).toBe(true);
      expect(FIGURE_AUTHORITY.validate(next)).toBe(true);
      const original = createExtensibleInferenceWorkspace(
        initial,
        PILOT_PROOF_CONTEXT,
        [definitionBox],
        FIGURE_AUTHORITY,
        undefined,
        ordinarySourceChecks([definitionBox]),
      );
      expect(original.intern(binding, [])).not.toBeNull();
      expect(original.extend(next)).toEqual({ ok: true });
      const check = vi.fn(
        (snapshot: ProofSnapshot, actual: Parameters<RuleSpec['check']>[1], premises: Parameters<RuleSpec['check']>[2]) => {
          const applicable =
            read === 'global-plane-domain' ? Object.keys(snapshot.planes).length === 0 : snapshot.planes.later === undefined;
          return applicable ? definitionBox.check(snapshot, actual, premises) : null;
        },
      );
      const wrapped: RuleSpec = { ...definitionBox, check };
      expect(ordinarySourceChecks([wrapped])).not.toContain(check);
      expect(ordinarySourceChecks([wrapped])).not.toContain(definitionBox.check);
      const workspace = createExtensibleInferenceWorkspace(
        initial,
        PILOT_PROOF_CONTEXT,
        [wrapped],
        FIGURE_AUTHORITY,
        undefined,
        ordinarySourceChecks([wrapped]),
      );
      expect(workspace.intern(binding, [])).not.toBeNull();
      expect(workspace.extend(next)).toEqual({ ok: false, reason: 'A checked inference depends on the changed object domain' });
      expect(workspace.authorized).toBe(false);
      expect(workspace.intern(binding, [])).toBeNull();
      // A fresh owner really reevaluates the wrapper's new condition instead of transporting the old original result.
      const fresh = createExtensibleInferenceWorkspace(next, PILOT_PROOF_CONTEXT, [wrapped], FIGURE_AUTHORITY);
      expect(fresh.intern(binding, [])).toBeNull();
      expect(check).toHaveBeenCalledTimes(3);
    },
  );

  it('rejects mutation through every shallow observation surface and preserves the authentic immutable source', () => {
    const initial = source(),
      observed = snapshotReadFootprint(initial),
      view = observed.snapshot;
    const surfaces: readonly object[] = [view, view.points, view.points.A, view.planes, view.sources];
    for (const surface of surfaces) {
      expect(Reflect.set(surface, 'untrusted', 1)).toBe(false);
      expect(Reflect.defineProperty(surface, 'untrusted', { value: 1 })).toBe(false);
      expect(Reflect.deleteProperty(surface, Object.keys(surface)[0] ?? 'untrusted')).toBe(false);
      expect(Reflect.setPrototypeOf(surface, {})).toBe(false);
      expect(Reflect.preventExtensions(surface)).toBe(false);
    }
    expect(() => {
      (view as unknown as { id: string }).id = 'forged';
    }).toThrow(TypeError);
    expect(() => {
      (view.points.A.definition as unknown as { kind: string }).kind = 'forged';
    }).toThrow(TypeError);
    expect(initial).not.toHaveProperty('untrusted');
    expect(initial.points.A.definition.kind).toBe('fixed');
    expect(FIGURE_AUTHORITY.validate(initial)).toBe(true);
  });
});
