import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { auxiliaryId, semanticPlaneId } from '../claim/identity';
import type { ClaimPattern, PointRecord } from '../claim/types';
import type { RuleDemand } from '../planning/demandTypes';
import { prepareSectionSource } from './prepare';
import { validateSectionRecipeInventory } from './recipeAdmission';
import type { SectionPlanRecipe } from './types';

function fixture() {
  const input = assembleSolveInput({
    scene: templateScene('box', { a: '3', b: '4', c: '12' }),
    taskKind: 'section',
    slots: { plane: ['A', 'C', 'A1'] },
  });
  const admitted = prepareSectionSource(input, 'section');
  if (admitted.status !== 'ready') throw Error('Current source-only test admission failed');
  const definition = { kind: 'midpoint', a: 'A', b: 'B' } as const;
  const point = auxiliaryId(definition);
  const auxiliary: PointRecord & { origin: 'auxiliary' } = { origin: 'auxiliary', definition };
  const record = { triple: ['A', point, 'C'] as const },
    plane = semanticPlaneId(record);
  const recipe: SectionPlanRecipe = {
    id: 'declared-reference-inventory',
    question: admitted.question,
    cycle: ['A', 'C', 'C1', 'A1'],
    goalCorners: [],
    auxiliaries: { [point]: auxiliary },
    planes: { [plane]: record },
    ruleIds: ['definition.box', 'incidence.definition', 'incidence.line-in-plane'],
    traceEvents: [],
    demands: [{ binding: { kind: 'definition.box', source: 'figure' }, facts: [] }],
  };
  return { admitted, recipe, point, plane };
}

describe('declared section recipe object inventory', () => {
  it('accepts declared auxiliary and plane references without requiring a numerical or theorem conclusion', () => {
    const { admitted, recipe, point, plane } = fixture();
    const demands: readonly RuleDemand[] = [
      {
        binding: { kind: 'incidence.definition', point, carrier: { kind: 'line', line: ['A', 'B'] } },
        facts: [
          { kind: 'in-plane', point, plane },
          { kind: 'length-sq', segment: ['A', point] },
          { kind: 'angle', target: { kind: 'planes', first: admitted.question.plane, second: plane } },
        ],
      },
    ];
    expect(() => validateSectionRecipeInventory(admitted, { ...recipe, demands })).not.toThrow();
  });

  it('rejects absent planes in bindings, single-plane, two-plane and nested angle demand patterns', () => {
    const { admitted, recipe } = fixture(),
      known = admitted.question.plane;
    expect(() =>
      validateSectionRecipeInventory(admitted, {
        ...recipe,
        demands: [
          {
            binding: { kind: 'incidence.line-in-plane', line: ['A', 'C'], plane: 'MISSING' },
            facts: [],
          },
        ],
      }),
    ).toThrow('Unknown plane definition');
    const foreign: readonly ClaimPattern[] = [
      { kind: 'in-plane', point: 'A', plane: 'MISSING' },
      { kind: 'direction-in-plane', line: ['A', 'C'], plane: 'MISSING' },
      { kind: 'planes-parallel', first: 'MISSING', second: known },
      { kind: 'planes-parallel', first: known, second: 'MISSING' },
      { kind: 'parallel-plane-directions', first: known, second: 'MISSING' },
      { kind: 'angle', target: { kind: 'line-plane', line: ['A', 'C'], plane: 'MISSING' } },
      { kind: 'angle', target: { kind: 'planes', first: 'MISSING', second: known } },
      { kind: 'angle', target: { kind: 'planes', first: known, second: 'MISSING' } },
    ];
    for (const fact of foreign)
      expect(() => validateSectionRecipeInventory(admitted, { ...recipe, demands: [{ ...recipe.demands[0], facts: [fact] }] })).toThrow(
        'Unknown plane definition',
      );
  });

  it('does not treat undefined plane or auxiliary entries as declared objects', () => {
    const { admitted, recipe } = fixture();
    const planeRecipe = {
      ...recipe,
      planes: { ...recipe.planes, MISSING: undefined! },
      demands: [
        {
          ...recipe.demands[0],
          facts: [{ kind: 'in-plane' as const, point: 'A', plane: 'MISSING' }],
        },
      ],
    };
    expect(() => validateSectionRecipeInventory(admitted, planeRecipe)).toThrow('Unknown plane definition');
    const pointRecipe = {
      ...recipe,
      auxiliaries: { ...recipe.auxiliaries, MISSING: undefined! },
      demands: [
        {
          ...recipe.demands[0],
          facts: [{ kind: 'length-sq' as const, segment: ['A', 'MISSING'] as const }],
        },
      ],
    };
    expect(() => validateSectionRecipeInventory(admitted, pointRecipe)).toThrow('unknown point');
  });

  it('rejects unknown point identifiers in bindings and value-free patterns', () => {
    const { admitted, recipe } = fixture();
    for (const point of ['MISSING', '__proto__']) {
      expect(() =>
        validateSectionRecipeInventory(admitted, {
          ...recipe,
          demands: [
            {
              binding: { kind: 'incidence.definition', point, carrier: { kind: 'line', line: ['A', 'B'] } },
              facts: [],
            },
          ],
        }),
      ).toThrow('unknown point');
      expect(() =>
        validateSectionRecipeInventory(admitted, {
          ...recipe,
          demands: [
            {
              ...recipe.demands[0],
              facts: [{ kind: 'length-sq', segment: ['A', point] }],
            },
          ],
        }),
      ).toThrow('unknown point');
    }
  });
});
