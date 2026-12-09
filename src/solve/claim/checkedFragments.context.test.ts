import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { definitionBox } from '../rules/definitionBoxPrism';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { application, ref } from './core.testSupport';
import { createCheckedFragmentScope } from './checkedFragments.testSupport';
import { factKey, semanticPlaneId, stableKey } from './identity';
import { PILOT_PROOF_CONTEXT as context } from './policy';
import type { ProofSnapshot, RuleSpec, Triple } from './types';

const planes: readonly Triple[] = [
  ['B', 'C1', 'D'],
  ['A', 'C', 'C1'],
  ['A', 'B', 'C'],
  ['B', 'B1', 'C'],
  ['B', 'B1', 'C1'],
  ['A', 'A1', 'D'],
];
const binding = { kind: 'definition.box' as const, source: 'figure' as const };
function snapshot(indices: readonly number[]): ProofSnapshot {
  const declarations = Object.fromEntries(
    indices.map((index) => {
      const record = { triple: planes[index] };
      return [semanticPlaneId(record), record];
    }),
  );
  const result = createFigureSnapshot(templateScene('cube', { a: '1' }), [], declarations, {});
  if (!result) throw Error('Native cube source refused');
  return result;
}
function program(snapshot: ProofSnapshot, rule: RuleSpec = definitionBox) {
  const checked = rule.check(snapshot, binding, []);
  if (!checked) throw Error('Original source definition refused');
  const app = application(snapshot, binding, [], checked.outputs, checked.introduces);
  return { app, data: { snapshot, context, applications: [app], outputs: [ref(app)] } };
}

describe('checked fragment context-dependent theorem bundles', () => {
  it('rechecks the original box definition across four and six plane aliases and transports every old slot', () => {
    const narrow = snapshot([0, 1, 2, 3]),
      wide = snapshot([0, 1, 2, 3, 4, 5]);
    const left = program(narrow),
      right = program(wide);
    expect(left.app.outputs).toHaveLength(76);
    expect(right.app.outputs).toHaveLength(86);
    const scope = createCheckedFragmentScope({ snapshot: narrow, context, rules: [definitionBox], authority: FIGURE_AUTHORITY });
    const a = scope.check(left.data),
      b = scope.check(right.data);
    expect(a.ok).toBe(true);
    expect(b.ok).toBe(true);
    if (!a.ok || !b.ok) return;
    const merged = scope.compose([a.fragment, b.fragment]);
    expect(merged.ok, merged.ok ? '' : merged.error).toBe(true);
    if (!merged.ok) return;
    const view = scope.inspect(merged.fragment);
    expect(view.applications).toHaveLength(1);
    expect(view.applications[0].outputs).toEqual(right.app.outputs);
    expect(view.applications[0].id).toBe(right.app.id);
    for (const [output, claim] of left.app.outputs.entries()) {
      const mapped = merged.rebindings.find(({ from }) => stableKey(from) === stableKey(ref(left.app, output)));
      expect(mapped).toBeDefined();
      expect(factKey(view.applications[0].outputs[mapped!.to.output])).toBe(factKey(claim));
    }
    expect(merged.stats.applications).toBeGreaterThanOrEqual(4);
  });

  it('refuses a context reconstruction that loses an old conclusion', () => {
    const narrow = snapshot([0, 1, 2, 3]),
      wide = snapshot([0, 1, 2, 3, 4, 5]);
    const lost = factKey(program(narrow).app.outputs[0]);
    const rule: RuleSpec = {
      ...definitionBox,
      check(snapshot, binding, premises) {
        const checked = definitionBox.check(snapshot, binding, premises);
        return checked && Object.keys(snapshot.planes).length === 6
          ? { ...checked, outputs: checked.outputs.filter((claim) => factKey(claim) !== lost) }
          : checked;
      },
    };
    const scope = createCheckedFragmentScope({ snapshot: narrow, context, rules: [rule], authority: FIGURE_AUTHORITY });
    const a = scope.check(program(narrow, rule).data),
      b = scope.check(program(wide, rule).data);
    expect(a.ok).toBe(true);
    expect(b.ok).toBe(true);
    if (!a.ok || !b.ok) return;
    expect(scope.compose([a.fragment, b.fragment])).toMatchObject({ ok: false, error: 'Rebuilt context loses an original conclusion' });
  });

  it('refuses ambiguous slots emitted only in the reconstructed union context', () => {
    const base = snapshot([0, 1, 2, 3]),
      other = snapshot([0, 1, 2, 4, 5]);
    const rule: RuleSpec = {
      ...definitionBox,
      check(snapshot, binding, premises) {
        const checked = definitionBox.check(snapshot, binding, premises);
        return checked && Object.keys(snapshot.planes).length === 6
          ? { ...checked, outputs: [...checked.outputs, checked.outputs[0]] }
          : checked;
      },
    };
    const scope = createCheckedFragmentScope({ snapshot: base, context, rules: [rule], authority: FIGURE_AUTHORITY });
    expect(scope.check(program(other, rule).data)).toMatchObject({ ok: false, error: 'Ambiguous rebuilt output bundle' });
  });
});
