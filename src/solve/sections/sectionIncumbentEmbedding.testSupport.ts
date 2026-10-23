/** Fixed native-box proof spine; every output is recomputed on a NEW 3 x 4 x 5 source, never an original capture replay. */
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { createInferenceWorkspace } from '../claim/inferenceWorkspace';
import { freezeConstructorCatalogue } from '../planning/constructorCatalogue';
import { createSupportInterner, supportInterningStats } from '../claim/inferenceSupportInterner';
import { createFiniteSupportArenaCompiler } from '../claim/finiteSupportArena';
import { freezeSnapshot, factKey, immutable } from '../claim/identity';
import type { RuleBinding } from '../claim/types';
import type { InferenceSupportRef } from '../claim/inferenceExtraction';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { SECTION_RULES } from './registry';
import { prepareSectionSource } from './prepare';
import { sectionAreaValue } from './goalValue';
import { createSectionRootValueProfile } from './sectionRootValueProfile';
import type { SectionPlanRecipe } from './types';

const specifications = [
  { binding: { kind: 'source.admit', source: 'figure.edge.["B","C"]' }, premises: [] },
  { binding: { kind: 'definition.box', source: 'figure' }, premises: [] },
  { binding: { kind: 'source.admit', source: 'figure.edge.["A","B"]' }, premises: [] },
  {
    binding: { kind: 'metric.pythagoras', at: 'B', a: 'A', b: 'C' },
    premises: [
      [1, 39],
      [2, 0],
      [0, 0],
    ],
  },
  { binding: { kind: 'source.admit', source: 'figure.edge.["C","C1"]' }, premises: [] },
  { binding: { kind: 'section.parallelogram', cycle: ['A', 'A1', 'C1', 'C'] }, premises: [[1, 26]] },
  { binding: { kind: 'section.plane-definition', plane: 'plane:["A","A1","C"]' }, premises: [] },
  {
    binding: { kind: 'incidence.line-in-plane', line: ['A', 'A1'], plane: 'plane:["A","A1","C"]' },
    premises: [
      [6, 0],
      [6, 2],
    ],
  },
  { binding: { kind: 'section.direction-contained', line: ['A', 'A1'], plane: 'plane:["A","A1","C"]' }, premises: [[7, 0]] },
  {
    binding: { kind: 'section.parallel-membership', point: 'C1', through: 'C', direction: ['A', 'A1'], plane: 'plane:["A","A1","C"]' },
    premises: [
      [6, 1],
      [1, 27],
      [8, 0],
    ],
  },
  { binding: { kind: 'incidence.definition', point: 'A', carrier: { kind: 'plane', plane: 'plane:["A","B","C"]' } }, premises: [] },
  { binding: { kind: 'incidence.definition', point: 'C', carrier: { kind: 'plane', plane: 'plane:["A","B","C"]' } }, premises: [] },
  { binding: { kind: 'position.native-outside', point: 'C1', plane: 'plane:["A","B","C"]', face: ['A', 'B', 'C', 'D'] }, premises: [] },
  {
    binding: { kind: 'incidence.noncollinear-plane', triangle: ['A', 'C', 'C1'], plane: 'plane:["A","B","C"]' },
    premises: [
      [10, 0],
      [11, 0],
      [12, 0],
    ],
  },
  {
    binding: {
      kind: 'section.boundary',
      plane: 'plane:["A","A1","C"]',
      cycle: ['A', 'C', 'C1', 'A1'],
      placements: [
        { point: 'A', edge: ['A', 'B'] },
        { point: 'A1', edge: ['A1', 'B1'] },
        { point: 'C', edge: ['C', 'D'] },
        { point: 'C1', edge: ['C1', 'D1'] },
      ],
      faces: [
        ['A', 'B', 'C', 'D'],
        ['B', 'C', 'C1', 'B1'],
        ['A1', 'B1', 'C1', 'D1'],
        ['A', 'B', 'B1', 'A1'],
      ],
    },
    premises: [
      [6, 0],
      [6, 1],
      [9, 0],
      [6, 2],
      [13, 0],
    ],
  },
  {
    binding: { kind: 'incidence.line-in-plane', line: ['A', 'C'], plane: 'plane:["A","B","C"]' },
    premises: [
      [10, 0],
      [11, 0],
    ],
  },
  {
    binding: { kind: 'perpendicular.plane-direction', normal: ['A', 'A1'], line: ['A', 'C'], plane: 'plane:["A","B","C"]' },
    premises: [
      [1, 61],
      [15, 0],
    ],
  },
  {
    binding: { kind: 'section.shape', cycle: ['A', 'A1', 'C1', 'C'], property: 'rectangle' },
    premises: [
      [14, 1],
      [5, 1],
      [16, 0],
    ],
  },
  {
    binding: { kind: 'section.area-rectangle', cycle: ['A', 'C', 'C1', 'A1'] },
    premises: [
      [17, 0],
      [3, 0],
      [4, 0],
    ],
  },
  {
    binding: { kind: 'section.area-goal', plane: 'plane:["A","A1","C"]', cycle: ['A', 'C', 'C1', 'A1'] },
    premises: [
      [14, 0],
      [18, 0],
    ],
  },
] as unknown as readonly { binding: RuleBinding; premises: readonly (readonly [number, number])[] }[];
const planes = {
  'plane:["A","A1","C"]': { triple: ['A', 'C', 'A1'] },
  'plane:["A","B","C"]': { triple: ['A', 'B', 'C'] },
  'plane:["A1","B1","C1"]': { triple: ['A1', 'B1', 'C1'] },
  'plane:["A","B","B1"]': { triple: ['A', 'B', 'B1'] },
  'plane:["B","C","C1"]': { triple: ['B', 'C', 'C1'] },
  'plane:["C","D","D1"]': { triple: ['C', 'D', 'D1'] },
  'plane:["A","A1","D"]': { triple: ['D', 'A', 'A1'] },
  'plane:["B","B1","C"]': { triple: ['B', 'C', 'B1'] },
  'plane:["A","A1","B"]': { triple: ['A', 'B', 'A1'] },
  'plane:["C","C1","D"]': { triple: ['C', 'D', 'C1'] },
} as const;

export function newNativeBoxIncumbentFixture(options: { readonly checkedRecords?: boolean } = {}) {
  const input = assembleSolveInput({
    scene: templateScene('box', { a: '3', b: '4', c: '5' }),
    taskKind: 'section',
    slots: { plane: ['A', 'C', 'A1'] },
  });
  const admitted = prepareSectionSource(input, 'section');
  if (admitted.status !== 'ready') throw Error(admitted.reason);
  const { id: _id, ...base } = admitted.base;
  const constructors = options.checkedRecords ? freezeConstructorCatalogue(admitted.base, {}, []) : undefined;
  if (constructors && !constructors.ok) throw Error('Native fixture constructor catalogue refused');
  const snapshot = freezeSnapshot({ ...base, planes, ...(constructors?.ok ? { constructors: constructors.catalogue } : {}) });
  const workspace = createInferenceWorkspace(snapshot, admitted.context, SECTION_RULES, SECTION_AUTHORITY);
  const interner = createSupportInterner(workspace.namespace, supportInterningStats());
  const supports: InferenceSupportRef[] = [];
  for (const { binding, premises } of specifications) {
    const refs = premises.map(([node, output]) => ({ node: supports[node].node, output }));
    const result = workspace.intern(
      binding,
      refs.map((ref) => ref.node.edge.outputs[ref.output]),
    );
    if (!result) throw Error(`Manual fixture check failed: ${binding.kind}`);
    supports.push({ node: interner.intern(result.edge, refs), output: 0 });
  }
  const selected = workspace.materialize(supports.at(-1)!);
  const cycle = ['A', 'C', 'C1', 'A1'];
  const recipe: SectionPlanRecipe = immutable({
    id: 'new-native-box-3-4-5',
    question: admitted.question,
    cycle,
    auxiliaries: {},
    goalCorners: [],
    planes,
    ruleIds: [...new Set(specifications.map((spec) => spec.binding.kind))],
    demands: specifications.map(({ binding }) => ({ binding, facts: [] })),
    traceEvents: [],
  });
  const compiler = createFiniteSupportArenaCompiler({
    workspace,
    authority: SECTION_AUTHORITY,
    goal: (claim) => sectionAreaValue(recipe, claim) !== null,
    depth: 16,
    coverage: { archive: 'captured-complete', discovery: 'unknown', generation: 'unknown' },
    discoveryRuleIds: [],
    stop: { reason: 'manual-twenty-check-fixture', pendingRules: 0, caps: [] },
  });
  let compiled = compiler.advance(1000);
  while (compiled.status === 'running') compiled = compiler.advance(1000);
  if (compiled.status !== 'compiled') throw Error(compiled.status);
  const root = workspace.facts.find((claim) => sectionAreaValue(recipe, claim) !== null)!;
  if (factKey(root) !== selected.candidate.root.fact) throw Error('Manual root mismatch');
  const result = createSectionRootValueProfile({ arena: compiled.arena, input, planId: recipe.id, cycle });
  if (result.status !== 'certified') throw Error(result.reason);
  return { ...selected, input, snapshot, workspace, recipe, profile: result.profile, checks: specifications.length };
}
