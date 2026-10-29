/** Real original-rule dihedral witnesses selected by mathematical roles for presentation tests. */
import { templateScene } from '../../../../test/scenes';
import { assembleSolveInput } from '../../../../tasks/taskSolveInput';
import { ANGLE_RULES } from '../../../angles/registry';
import { withCompetitionScope } from '../../../claim/competitionScope';
import { prepareAngle } from '../../../angles/prepare';
import { solvePreparedAngle } from '../../../angles/solve';
import type { ReplayedProof } from '../../../claim/types';

const PYRAMID = { n: '4', a: '6', h: '4' };

function proofOf(
  shape: string,
  params: Record<string, string>,
  kind: 'angle-planes' | 'dihedral-edge',
  slots: Record<string, string[]>,
  recipe: string,
): ReplayedProof {
  const input = {
    ...assembleSolveInput({ scene: templateScene(shape, params), taskKind: kind, slots }),
    method: 'synthetic' as const,
    chapter: 'perpendicularity' as const,
  };
  const task = prepareAngle(kind, input);
  if (task.status !== 'ready') throw new Error(`${shape} ${kind}: ${task.status}`);
  const outcome = withCompetitionScope(
    {
      id: `presentation-witness:${recipe}`,
      accept: (_owner, _snapshot, proof) =>
        proof.applications.some(({ rule }) => rule === 'perpendicular.three') &&
        (recipe !== 'dihedral.native-pyramid-midline' ||
          proof.applications.filter(({ rule }) => rule === 'construction.midpoint').length >= 2),
    },
    () => solvePreparedAngle(task, { rules: ANGLE_RULES }),
  );
  if (outcome.status !== 'proved') throw new Error(`${recipe}: ${outcome.status}`);
  return outcome.proof;
}

/** The dihedral at a base side of a square pyramid, read in the section through the midpoints of that side and a diagonal. */
export function midpointSectionProof(edge: readonly [string, string], first: string, second: string): ReplayedProof {
  return proofOf('pyramid', PYRAMID, 'dihedral-edge', { edge: [...edge], p1: [first], p2: [second] }, 'dihedral.native-pyramid-midline');
}

/** The angle between a lateral face of a regular pyramid and its base, read at the foot of the height. */
export function pyramidFootProof(n: number, side: readonly [string, string]): ReplayedProof {
  const base = 'ABCDEF'.slice(0, n).split('');
  return proofOf(
    'pyramid',
    { ...PYRAMID, n: String(n) },
    'angle-planes',
    { plane1: ['S', ...side], plane2: base.slice(0, 3) },
    'dihedral.foot-perpendicular',
  );
}

/** The rule of each application of each stage. */
export const stageRules = (proof: ReplayedProof, stages: readonly (readonly string[])[]): string[][] =>
  stages.map((stage) => stage.map((id) => proof.applications.find((app) => app.id === id)!.rule));
