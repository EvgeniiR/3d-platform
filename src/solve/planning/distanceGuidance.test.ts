import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { parseExact } from '../../math/parse';
import { observeSolve } from '../observation';
import { observeCompetitions, type CompetitionPool } from '../claim/competition';
import { withCompetitionScope } from '../claim/competitionScope';
import { projectSchoolProof } from '../exploration/schoolProofProjection';
import { choiceContentKey } from '../exploration/schoolProofDistinguish';
import { replay } from '../claim/replay';
import { proofSemanticSignature } from '../claim/proofQuality';
import { solvePointLine } from '../pointLine/solve';
import { POINT_LINE_RULES } from '../pointLine/registry';
import { solvePointPlane } from '../pointPlane/solve';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { solveSkew } from '../skew/solve';
import { SKEW_RULES } from '../skew/registry';

const scene = () => templateScene('cube', { a: '4' });
const cases = [
  {
    name: 'point-line BD with auxiliary',
    squared: '8',
    solve: () =>
      solvePointLine(
        { ...assembleSolveInput({ scene: scene(), slots: { point: ['A'], line: ['B', 'D'] } }), method: 'synthetic' },
        { rules: POINT_LINE_RULES },
      ),
  },
  {
    name: 'point-plane native normal',
    squared: '16',
    solve: () =>
      solvePointPlane(
        { ...assembleSolveInput({ scene: scene(), slots: { point: ['C1'], plane: ['A', 'B', 'C'] } }), method: 'synthetic' },
        { rules: POINT_PLANE_RULES },
      ),
  },
  {
    name: 'skew native perpendicular',
    squared: '16',
    solve: () =>
      solveSkew(
        { ...assembleSolveInput({ scene: scene(), slots: { l1: ['A', 'B'], l2: ['C', 'C1'] } }), method: 'synthetic' },
        { rules: SKEW_RULES },
      ),
  },
];

it.each(cases)('preserves checked quality and admissible source when technique guidance is disabled: $name', ({ name, squared, solve }) => {
  const runs = [true, false].map((guidance) => {
    const pools: CompetitionPool[] = [];
    const started = performance.now();
    const observed = observeSolve(() =>
      observeCompetitions(
        (pool) => pools.push(pool),
        () => withCompetitionScope({ id: `guidance:${guidance}`, guidance }, () => solve()),
      ),
    );
    const result = observed.value;
    expect(observed.observation.proofEvents['first-checked-goal'].status).toBe('measured');
    expect(observed.observation.proofEvents['first-finalized-proof'].status).toBe('measured');
    const elapsed = performance.now() - started;
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') throw Error(result.status);
    expect(result.squared).toEqual(parseExact(squared));
    expect(result.derivation.gaps).toEqual([]);
    const candidates = pools.flatMap((pool) => pool.candidates);
    expect(candidates.length).toBeGreaterThan(0);
    const winner = candidates.find(
      ({ candidate }) => candidate.root.app === result.selection?.winner.app && candidate.root.output === result.selection?.winner.output,
    );
    expect(winner).toBeDefined();
    if (!winner) throw Error('Missing retained selected proof');
    const owner = pools.find((pool) => pool.candidates.includes(winner))!;
    expect(
      replay(winner.plan.snapshot, winner.candidate, winner.store, owner.registry, winner.limits, owner.authority, {
        context: owner.context,
        goalPolicy: winner.plan.goalPolicy,
      }).ok,
    ).toBe(true);
    const roots = new Set(candidates.map(({ proof }) => proofSemanticSignature(proof)));
    const assemblies = new Set<string>();
    for (const pool of pools)
      for (const entry of pool.candidates) {
        const projection = projectSchoolProof({ proof: entry.proof, snapshot: entry.plan.snapshot, rules: pool.registry, maxMacros: 128 });
        if (projection.status === 'projected') assemblies.add(JSON.stringify([...new Set(projection.macros.map(choiceContentKey))].sort()));
      }
    expect(assemblies.size).toBeGreaterThan(0);
    return {
      result,
      observation: observed.observation,
      elapsed,
      roots: roots.size,
      assemblies: assemblies.size,
      plans: candidates.map(({ plan }) => plan.id),
    };
  });
  const [guided, unguided] = runs;
  expect(unguided.result.candidates?.available).toEqual(guided.result.candidates?.available);
  expect(unguided.result.selection?.objective).toEqual(guided.result.selection?.objective);
  expect(unguided.result.selection?.measurement?.ranking).toEqual(guided.result.selection?.measurement?.ranking);
  expect(unguided.result.selection?.score).toEqual(guided.result.selection?.score);
  if (process.env.SOLVER_SEARCH_DIAGNOSTICS)
    console.log(
      JSON.stringify({
        name,
        runs: runs.map(({ result, observation, elapsed, roots, assemblies, plans }, at) => ({
          guidance: at === 0,
          elapsed,
          proofEvents: observation.proofEvents,
          roots,
          assemblies,
          plans,
          score: result.selection?.score,
          objective: result.selection?.objective,
          search: result.search,
          stats: result.stats,
        })),
      }),
    );
});
