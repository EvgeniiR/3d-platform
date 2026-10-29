import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { auxiliaryId } from '../claim/identity';
import { proofContext } from '../claim/policy';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { PERPENDICULAR_RULES } from '../perpendicular/registry';
import { withTechniques } from './techniques/registry';
import { defineGoalTechnique, type TechniqueProposal, type TechniqueRole } from './techniques/types';
import { prepareGoalPlans } from './goalPlan';
import type { PointDefinition } from '../claim/types';
it('reports a rejected constructor depth without losing an admitted sibling world', () => {
  const scene = templateScene('cube', { a: '2' }),
    source = createFigureSnapshot(scene, [], {}, {})!;
  const definitions: PointDefinition[] = [];
  let end = 'B';
  for (let at = 0; at < 3; at++) {
    const definition = { kind: 'midpoint' as const, a: 'A', b: end };
    definitions.push(definition);
    end = auxiliaryId(definition);
  }
  const root = { kind: 'orthogonal-directions' as const, first: ['A', 'B'] as const, second: ['B', 'C'] as const };
  const technique = defineGoalTechnique<TechniqueRole>({
    language: 'goal-graph',
    id: 'test.constructor-depth',
    goals: ['perpendicular'],
    argument: 'geometry',
    *roles() {
      yield { key: 'deep', constructions: 3 };
      yield { key: 'valid', constructions: 1 };
    },
    propose(_goal, role) {
      const auxiliaries: TechniqueProposal['auxiliaries'] = Object.fromEntries(
        definitions
          .slice(0, role.key === 'deep' ? 3 : 1)
          .map((definition) => [auxiliaryId(definition), { origin: 'auxiliary' as const, definition }]),
      );
      return { root, auxiliaries, planes: {}, rows: [] };
    },
  });
  const context = proofContext({ method: 'synthetic', chapter: 'perpendicularity', allowBeyondSyllabus: false });
  const result = withTechniques([technique], () =>
    prepareGoalPlans(
      { kind: 'perpendicular', goal: root },
      source,
      context,
      PERPENDICULAR_RULES,
      (proposal) => createFigureSnapshot(scene, [], proposal.planes, proposal.auxiliaries),
      {
        publisher: {
          id: 'ordinary-perpendicular',
          goalPolicy: 'perpendicular-method',
          presentation: 'perpendicular',
          requiredChapters: [],
        },
        constructors: { auxiliaries: 3, depth: 1, enumeration: 64 },
        expansionDepth: 6,
      },
      'perpendicular',
    ),
  );
  expect(result.plans).toHaveLength(1);
  expect(result.plans[0].plan.id).toContain('#valid');
  expect(FIGURE_AUTHORITY.validate(result.plans[0].snapshot)).toBe(true);
  expect(result.generation).toContainEqual(
    expect.objectContaining({ id: 'technique-constructor-admission', capHit: true, reasons: { depth: 1 } }),
  );
  expect(result.generation.find((stage) => stage.id === 'technique-constructor-admission')!.examined).toBeGreaterThan(0);
});
