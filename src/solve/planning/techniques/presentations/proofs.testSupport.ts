/** Real original-rule dihedral witnesses selected by mathematical roles for presentation tests. */
import { templateScene } from '../../../../test/scenes';
import { assembleSolveInput } from '../../../../tasks/taskSolveInput';
import { ANGLE_RULES } from '../../../angles/registry';
import { solveOrdinaryFixture } from '../../../claim/ordinaryFixture.testSupport';
import { replayOrdinaryAcyclicProgram } from '../../../claim/replay';
import { FIGURE_AUTHORITY } from '../../../rules/figureSources';
import { angleMethodPolicy } from '../../../angles/methodPolicy';
import { prepareAngle } from '../../../angles/prepare';
import type { ReplayedProof } from '../../../claim/types';

const PYRAMID = { n: '4', a: '6', h: '4' };

function proofOf(
  shape: string,
  params: Record<string, string>,
  kind: 'angle-planes' | 'dihedral-edge',
  slots: Record<string, string[]>,
  requiredMidpoints = 0,
): ReplayedProof {
  const input = {
    ...assembleSolveInput({ scene: templateScene(shape, params), taskKind: kind, slots }),
    method: 'synthetic' as const,
    chapter: 'perpendicularity' as const,
  };
  const task = prepareAngle(kind, input);
  if (task.status !== 'ready') throw new Error(`${shape} ${kind}: ${task.status}`);
  const goalPolicy = {
    id: 'checked-dihedral-presentation-witness',
    accept: (snapshot: Parameters<typeof angleMethodPolicy>[0], proof: ReplayedProof) =>
      angleMethodPolicy(snapshot, task.question, 'geometry').accept(snapshot, proof) &&
      proof.applications.some(({ rule }) => rule === 'perpendicular.three') &&
      proof.applications.filter(({ rule }) => rule === 'construction.midpoint').length >= requiredMidpoints,
  };
  const outcome = solveOrdinaryFixture({
    snapshot: task.incremental!.source,
    context: task.context,
    rules: ANGLE_RULES,
    authority: FIGURE_AUTHORITY,
    root: { kind: 'angle', target: task.question.target },
    goal: (claim) => claim.kind === 'angle',
    goalPolicy,
  });
  if (outcome.status !== 'proved')
    throw new Error(
      `${shape} ${kind} midpoint obligations ${requiredMidpoints}: ${outcome.status}:` +
        JSON.stringify('stats' in outcome ? outcome.stats : {}),
    );
  const checked = replayOrdinaryAcyclicProgram(
    outcome.snapshot,
    outcome.candidate,
    outcome.store,
    ANGLE_RULES,
    undefined,
    FIGURE_AUTHORITY,
    { context: task.context, goalPolicy },
  );
  if (!checked.ok) throw Error(checked.error);

  return checked.proof;
}

/** The dihedral at a base side of a square pyramid, read in the section through the midpoints of that side and a diagonal. */
export function midpointSectionProof(edge: readonly [string, string], first: string, second: string): ReplayedProof {
  return proofOf('pyramid', PYRAMID, 'dihedral-edge', { edge: [...edge], p1: [first], p2: [second] }, 2);
}

/** The angle between a lateral face of a regular pyramid and its base, read at the foot of the height. */
export function pyramidFootProof(n: number, side: readonly [string, string]): ReplayedProof {
  const base = 'ABCDEF'.slice(0, n).split('');
  return proofOf('pyramid', { ...PYRAMID, n: String(n) }, 'angle-planes', { plane1: ['S', ...side], plane2: base.slice(0, 3) });
}

/** The rule of each application of each stage. */
export const stageRules = (proof: ReplayedProof, stages: readonly (readonly string[])[]): string[][] =>
  stages.map((stage) => stage.map((id) => proof.applications.find((app) => app.id === id)!.rule));
