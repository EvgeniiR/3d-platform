import { angleBetweenDiagonals } from './schoolRoutes';
import { type Argument, type RouteSpec } from './schoolChoose';
import { lineAngle } from './schoolAngle';
import { planned } from './schoolKinds';
import { solution } from './schoolText';
import { getTaskSpec, type Pt } from './types';

/** The angle between two lines: the general argument and the one for the diagonals of a parallelogram of the figure compete by length. */

interface Lines {
  l1: Pt[];
  l2: Pt[];
}

const general: RouteSpec<Lines> = { id: 'angle-lines.general', build: (q, proof) => lineAngle(proof, q.l1, q.l2) };
const diagonals: RouteSpec<Lines> = {
  id: 'angle-lines.diagonals',
  build: (q, proof) =>
    q.l1.length === 2 && q.l2.length === 2 ? angleBetweenDiagonals(proof, [q.l1[0], q.l1[1]], [q.l2[0], q.l2[1]]) : null,
};

export const angleLinesSolver = planned<Lines, Argument>({
  kinds: ['angle-lines'],
  question: (_kind, input) => ({ l1: input.slots.l1, l2: input.slots.l2 }),
  cases: [{ id: 'general', when: () => true, plan: { cheapest: [general, diagonals] } }],
  conclude: (kind, _q, result) => solution(getTaskSpec(kind).title, result.steps, result.answer, result.cues),
});
