import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { application, candidate, ref } from '../claim/core.testSupport';
import { factKey } from '../claim/identity';
import { replay } from '../claim/replay';
import type { ClaimPattern, RuleBinding } from '../claim/types';
import { createFigureSnapshot, FIGURE_AUTHORITY } from './figureSources';
import { definitionBox } from './definitionBoxPrism';
import { sectionParallelogram } from './sectionShapes';

it('opens the structural equality before scalar alternatives and retains original source authority', () => {
  const snapshot = createFigureSnapshot(templateScene('cube', { a: '4' }), [], {}, {})!;
  const goal: ClaimPattern = { kind: 'shape', cycle: ['A', 'B', 'C1', 'D1'], property: 'parallelogram' };
  const proposals = [
    ...sectionParallelogram.backward!({ snapshot, goal, points: Object.keys(snapshot.points), facts: [], spend: () => true }),
  ];
  expect(proposals[0].premises).toEqual([{ kind: 'equal-directed-segments', first: ['A', 'B'], second: ['D1', 'C1'] }]);
  expect(proposals.some((row) => row.premises[0].kind === 'directed-scale')).toBe(true);
  expect(
    proposals.some((row) => row.premises.map((claim) => claim.kind).join(',') === 'convex-polygon,parallel-directions,parallel-directions'),
  ).toBe(true);
  const sourceBinding: RuleBinding = { kind: 'definition.box', source: 'figure', planes: [] };
  const source = application(snapshot, sourceBinding, [], definitionBox.check(snapshot, sourceBinding, [])!.outputs);
  const equality = proposals[0].premises[0];
  if (equality.kind !== 'equal-directed-segments') throw Error('Expected the structural directed equality');
  const slot = source.outputs.findIndex((claim) => factKey(claim) === factKey(equality));
  expect(slot).toBeGreaterThanOrEqual(0);
  expect(sectionParallelogram.check(snapshot, proposals[0].binding, [])).toBeNull();
  const checked = sectionParallelogram.check(snapshot, proposals[0].binding, [source.outputs[slot]]);
  if (!checked) throw Error('Expected the original directed-side criterion');
  const root = application(snapshot, proposals[0].binding, [ref(source, slot)], checked.outputs);
  const original = candidate([source, root]);
  const graph = {
    ...original,
    candidate: {
      ...original.candidate,
      root: ref(
        root,
        root.outputs.findIndex((claim) => claim.kind === 'shape'),
      ),
    },
  };
  const rules = [definitionBox, sectionParallelogram];
  const options = { context: { method: 'synthetic', chapter: 'planimetry', allowBeyondSyllabus: false } } as const;
  expect(replay(snapshot, graph.candidate, graph.store, rules, undefined, FIGURE_AUTHORITY, options).ok).toBe(true);
  expect(replay(snapshot, graph.candidate, { [root.id]: root }, rules, undefined, FIGURE_AUTHORITY, options).ok).toBe(false);
  expect(replay(snapshot, graph.candidate, graph.store, [sectionParallelogram], undefined, FIGURE_AUTHORITY, options).ok).toBe(false);
});

it('does not propose a false directed equality for a reordered crossing cycle', () => {
  const snapshot = createFigureSnapshot(templateScene('cube', { a: '4' }), [], {}, {})!;
  const goal: ClaimPattern = { kind: 'shape', cycle: ['A', 'B', 'D1', 'C1'], property: 'parallelogram' };
  const rows = [...sectionParallelogram.backward!({ snapshot, goal, points: Object.keys(snapshot.points), facts: [], spend: () => true })];
  expect(rows.some((row) => row.premises[0].kind === 'equal-directed-segments')).toBe(false);
});
