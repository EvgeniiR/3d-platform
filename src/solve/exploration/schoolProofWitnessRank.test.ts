import { expect, it } from 'vitest';
import { improvesWitnessRank, searchStateOf } from './schoolProofSearch';
import type { SchoolProofSearchJob, SchoolProofWitnessRank } from './schoolProofSearchTypes';
import { selectImprovedWitness } from './schoolProofWitnessSelection';

const rank = (cost: number, signature = 'same-mathematics', objective = 'teaching-work-v5'): SchoolProofWitnessRank => ({
  objective,
  cost,
  signature,
});

it('counts only strict mathematical-work improvement within one objective regime', () => {
  const incumbents = new Map([['teaching-work-v5', rank(120)]]);
  expect(improvesWitnessRank(rank(119), incumbents)).toBe(true);
  expect(improvesWitnessRank(rank(120), incumbents)).toBe(false);
  expect(improvesWitnessRank(rank(121), incumbents)).toBe(false);
  // A different operand order or isomorphic wiring can improve a stable tie-break without improving the method.
  expect(improvesWitnessRank(rank(120, 'a'), incumbents)).toBe(false);
  expect(improvesWitnessRank(rank(1, 'a', 'base'), incumbents)).toBe(false);
  expect(improvesWitnessRank(rank(NaN), incumbents)).toBe(false);
  expect(improvesWitnessRank(undefined, incumbents)).toBe(false);
});

it('starts from the best compatible retained witness separately for each objective regime', () => {
  const job: SchoolProofSearchJob = {
    primary: 'competition',
    root: 'root',
    performed: [],
    required: [],
    known: [],
    offered: [],
    retention: { witnesses: 2, macros: 2, bytes: 100 },
    incumbents: [rank(130), rank(120), rank(1, 'base-proof', 'base')],
  };
  const first = searchStateOf(job),
    reversed = searchStateOf({ ...job, incumbents: [...job.incumbents!].reverse() });
  expect([...first.incumbents]).toEqual(expect.arrayContaining([...reversed.incumbents]));
  expect(first.incumbents.get('teaching-work-v5')?.cost).toBe(120);
  expect(improvesWitnessRank(rank(125), first.incumbents)).toBe(false);
  expect(improvesWitnessRank(rank(119), first.incumbents)).toBe(true);
});

it('resolves only a strictly better compatible witness in the first actual objective regime without reordering choices', () => {
  const old = rank(10),
    tied = rank(10, 'a'),
    foreign = rank(1, 'foreign', 'base'),
    improved = rank(9);
  const candidates = [old, tied, foreign, improved];
  expect(selectImprovedWitness(candidates, (item) => item)).toBe(improved);
  expect(candidates).toEqual([old, tied, foreign, improved]);
  expect(selectImprovedWitness([old, tied, foreign], (item) => item)).toBe(old);
  expect(selectImprovedWitness([old, improved], () => undefined)).toBe(old);
  expect(selectImprovedWitness([], () => undefined)).toBeUndefined();
});
