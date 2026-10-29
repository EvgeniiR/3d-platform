import { expect, it } from 'vitest';
import { templateScene } from '../../../test/scenes';
import { parseExact } from '../../../math/parse';
import { auxiliaryId } from '../../claim/identity';
import { createFigureSnapshot } from '../../rules/figureSources';
import { enumerateTechniqueProposals, proposeTechniques, techniqueProposalWorlds } from './proposals';
import { defineGoalTechnique, type TechniqueRole } from './types';

it('resumes every structural role and construction world beyond quick scheduling cuts', () => {
  const source = createFigureSnapshot(templateScene('cube', { a: '4' }), ['A', 'B', 'C'], {}, {});
  if (!source) throw Error('Missing admitted source');
  const visited: number[] = [];
  const technique = defineGoalTechnique<TechniqueRole & { readonly at: number }>({
    language: 'goal-graph',
    id: 'enumeration-control',
    goals: ['distance-point-line'],
    argument: 'geometry',
    *roles() {
      for (let at = 0; at < 12; at++) {
        visited.push(at);
        yield { key: String(at), constructions: 1, at };
      }
    },
    propose(_goal, role) {
      const definition = { kind: 'division' as const, a: 'A', b: 'B', t: parseExact(`${role.at + 1}/13`) };
      const point = auxiliaryId(definition);
      return {
        root: { kind: 'length-sq', segment: ['A', point] },
        auxiliaries: { [point]: { origin: 'auxiliary', definition } },
        planes: {},
        rows: [],
      };
    },
  });
  const goal = { kind: 'distance-point-line' as const, point: 'A', line: ['B', 'C'] as const };
  const context = { method: 'synthetic' as const, chapter: 'perpendicularity' as const, allowBeyondSyllabus: false as const };
  const quick = proposeTechniques(goal, source, context, undefined, undefined, [technique]);
  expect(quick.stage.capHit).toBe(true);
  expect(quick.proposals).toHaveLength(8);
  expect(techniqueProposalWorlds(quick.proposals).worlds).toHaveLength(2);
  visited.length = 0;
  const cursor = enumerateTechniqueProposals(goal, source, context, [technique]);
  const proposals: (typeof quick.proposals)[number][] = [];
  let turns = 0;
  for (const event of cursor) {
    turns++;
    if (event.kind === 'plan') proposals.push(event.plan);
  }
  expect(visited).toEqual(Array.from({ length: 12 }, (_, at) => at));
  expect(turns).toBeGreaterThan(12);
  expect(proposals).toHaveLength(12);
  const all = techniqueProposalWorlds(proposals, undefined, undefined, true);
  expect(all.worlds).toHaveLength(12);
  expect(all.stage.capHit).toBe(false);
});

it('pauses a row-heavy atomic role with its pending declaration instead of emitting a truncated world', () => {
  const source = createFigureSnapshot(templateScene('cube', { a: '4' }), ['A', 'B', 'C'], {}, {});
  if (!source) throw Error('Missing admitted source');
  const technique = defineGoalTechnique({
    language: 'goal-graph',
    id: 'row-heavy-control',
    goals: ['distance-point-line'],
    argument: 'geometry',
    *roles() {
      yield { key: 'one', constructions: 0 };
    },
    propose(_goal, _role, _index, work) {
      const root = { kind: 'length-sq' as const, segment: ['A', 'B'] as const };
      const rows: import('./types').TechniqueProposal['rows'][number][] = [];
      for (let at = 0; at < 5000; at++) {
        const row = {
          target: root,
          obligation: { binding: { kind: 'source.admit' as const, source: String(at) }, premises: [], conditions: [] },
        };
        if (work.retain && !work.retain(row)) break;
        rows.push(row);
      }
      return { root, auxiliaries: {}, planes: {}, rows };
    },
  });
  const events = [
    ...enumerateTechniqueProposals(
      { kind: 'distance-point-line', point: 'A', line: ['B', 'C'] },
      source,
      { method: 'synthetic', chapter: 'perpendicularity', allowBeyondSyllabus: false },
      [technique],
    ),
  ];
  expect(events.some((event) => event.kind === 'resource-pause' && event.reason === 'technique-role-rows')).toBe(true);
  expect(events.some((event) => event.kind === 'plan')).toBe(false);
});
