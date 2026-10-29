import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { factKey } from '../claim/identity';
import type { ClaimPattern, ProofContext, RuleRegistry } from '../claim/types';
import { createFigureSnapshot } from '../rules/figureSources';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { metricSourcePrerequisites } from './metricSourcePrerequisites';

const context = { chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false } as const;
it('offers checked square diagonal prerequisites without a centre, preserving checker and curriculum ablations', () => {
  for (const a of ['1/3', '6', 'sqrt(2)']) {
    const snapshot = createFigureSnapshot(templateScene('cube', { a }), [], {}, {})!;
    const expand = (rules: RuleRegistry, policy: ProofContext = context) => {
      const provider = metricSourcePrerequisites(snapshot, policy, rules).program;
      expect(provider).not.toBeNull();
      const goal: ClaimPattern = { kind: 'orthogonal-directions', first: ['A', 'C'], second: ['B', 'D'] };
      return [...provider!.expand({ snapshot, goal, points: Object.keys(snapshot.points), spend: () => true })].filter(
        ({ binding }) => binding.kind === 'square.diagonal-directions',
      );
    };
    const requests = expand(POINT_PLANE_RULES);
    expect(requests).toHaveLength(1);
    expect(requests[0].premises).toHaveLength(1);
    expect(requests[0].premises[0].kind).toBe('square');
    const rule = POINT_PLANE_RULES.find((r) => r.id === 'square.diagonal-directions')!;
    const result = rule.check(snapshot, requests[0].binding, requests[0].premises as Parameters<typeof rule.check>[2]);
    expect(result?.outputs.map(factKey)).toContain(factKey({ kind: 'orthogonal-directions', first: ['A', 'C'], second: ['B', 'D'] }));
    expect(expand(POINT_PLANE_RULES.filter((r) => r !== rule))).toEqual([]);
    expect(expand(POINT_PLANE_RULES.map((r) => (r === rule ? { ...r, check: () => null } : r)))).toEqual([]);
    expect(
      expand(POINT_PLANE_RULES, { ...context, curriculum: { provenance: 'explicit', chapters: ['foundations', 'perpendicularity'] } }),
    ).toEqual([]);
  }
  const rectangle = createFigureSnapshot(templateScene('box', { a: '2', b: '3', c: '5' }), [], {}, {})!;
  const provider = metricSourcePrerequisites(rectangle, context, POINT_PLANE_RULES).program!;
  expect(
    [
      ...provider.expand({
        snapshot: rectangle,
        goal: { kind: 'orthogonal-directions', first: ['A', 'C'], second: ['B', 'D'] },
        points: Object.keys(rectangle.points),
        spend: () => true,
      }),
    ].some(({ binding }) => binding.kind === 'square.diagonal-directions'),
  ).toBe(false);
});
