import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { freezeSnapshot } from '../claim/identity';
import { factShape } from '../claim/factShape';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { replay } from '../claim/replay';
import { search } from '../claim/search';
import type { ClaimPattern, RuleRegistry } from '../claim/types';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { SKEW_RULES } from '../skew/registry';
import { POINT_LINE_RULES } from '../pointLine/registry';
import { ANGLE_RULES } from '../angles/registry';
import { PERPENDICULAR_RULES } from '../perpendicular/registry';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { focusRules } from './focus';
import {
  constructPointLineGoals,
  constructLineAngleGoals,
  constructPointPlaneGoals,
  constructSkewGoals,
  constructLinePlaneAngleGoals,
  constructPlaneAngleGoals,
  constructPerpendicularGoals,
} from './goalConstructions';

const scene = templateScene('box', { a: '2', b: '3', c: '4' });
const base = createFigureSnapshot(
  scene,
  ['A', 'B', 'C', 'A1'],
  { base: { triple: ['A', 'B', 'C'] }, front: { triple: ['A', 'B', 'B1'] } },
  {},
)!;

describe('bounded shared school construction generation', () => {
  it.each([
    [
      'point-line',
      () => constructPointLineGoals(base, 'A1', ['B', 'C']),
      POINT_LINE_RULES,
      { kind: 'distance-to-line-sq', point: 'A1', line: ['B', 'C'] },
    ],
    [
      'line-angle',
      () => constructLineAngleGoals(base, { kind: 'lines', first: ['A', 'B'], second: ['A', 'C'] }),
      ANGLE_RULES,
      { kind: 'angle', target: { kind: 'lines', first: ['A', 'B'], second: ['A', 'C'] } },
    ],
    [
      'translated-line-angle',
      () => constructLineAngleGoals(base, { kind: 'lines', first: ['A', 'B1'], second: ['B', 'C1'] }),
      ANGLE_RULES,
      { kind: 'angle', target: { kind: 'lines', first: ['A', 'B1'], second: ['B', 'C1'] } },
    ],
    [
      'skew-distance',
      () => constructSkewGoals(base, ['A', 'B'], ['C', 'C1']),
      SKEW_RULES,
      { kind: 'distance-between-lines-sq', first: ['A', 'B'], second: ['C', 'C1'] },
    ],
    [
      'line-plane-angle',
      () => constructLinePlaneAngleGoals(base, { kind: 'line-plane', line: ['A', 'C1'], plane: 'base' }),
      ANGLE_RULES,
      { kind: 'angle', target: { kind: 'line-plane', line: ['A', 'C1'], plane: 'base' } },
    ],
    [
      'point-plane',
      () => constructPointPlaneGoals(base, 'A1', 'base'),
      POINT_PLANE_RULES,
      { kind: 'distance-sq', point: 'A1', plane: 'base' },
    ],
    [
      'plane-angle',
      () => constructPlaneAngleGoals(base, { kind: 'planes', first: 'base', second: 'front' }),
      ANGLE_RULES,
      { kind: 'angle', target: { kind: 'planes', first: 'base', second: 'front' } },
    ],
    [
      'dihedral-angle',
      () => constructPlaneAngleGoals(base, { kind: 'dihedral', edge: ['A', 'B'], first: 'C', second: 'B1' }),
      ANGLE_RULES,
      { kind: 'angle', target: { kind: 'dihedral', edge: ['A', 'B'], first: 'C', second: 'B1' } },
    ],
    [
      'perpendicular',
      () => constructPerpendicularGoals(base, { kind: 'orthogonal-directions', first: ['A', 'A1'], second: ['A', 'B'] }),
      PERPENDICULAR_RULES,
      { kind: 'orthogonal-directions', first: ['A', 'A1'], second: ['A', 'B'] },
    ],
  ] as const)(
    'generates and freshly replays %s with all specialized planners absent',
    (_kind, generate, registry: RuleRegistry, target) => {
      const generated = generate();
      expect(generated.diagnostics.attempted).toBeLessThanOrEqual(8);
      expect(generated.plans.length).toBeGreaterThan(0);
      expect(generated.plans.length).toBeLessThanOrEqual(8);
      const recipe = generated.plans[0];
      expect(Object.keys(recipe.auxiliaries).length).toBeLessThanOrEqual(3);
      const snapshot = freezeSnapshot({
        ...base,
        points: { ...base.points, ...recipe.auxiliaries },
        planes: { ...base.planes, ...recipe.planes },
      });
      const identity = factShape(target as ClaimPattern);
      const found = search({
        snapshot,
        rules: focusRules(snapshot, recipe.demands, registry, recipe.ruleIds, { finiteOnly: true }),
        authority: FIGURE_AUTHORITY,
        context: PILOT_PROOF_CONTEXT,
        limits: { proposals: 50000, combinations: 50000, applications: 512, facts: 512, depth: 40, auxiliaries: 3 },
        goal: (claim) => factShape(claim) === identity,
      });
      expect(found.status, found.status === 'not-found' ? found.reason : undefined).toBe('proved');
      expect(found.stats.proposals).toBeLessThanOrEqual(50000);
      expect(found.stats.combinations).toBeLessThanOrEqual(50000);
      if (found.status !== 'proved') return;
      expect(replay(snapshot, found.candidate, found.store, registry, {}, FIGURE_AUTHORITY, { context: PILOT_PROOF_CONTEXT }).ok).toBe(
        true,
      );
    },
  );
});
