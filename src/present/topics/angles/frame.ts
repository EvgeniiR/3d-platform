import type { DiagramAuthor } from '../../stage/diagram';
import { bookFrame } from './book';
import { cubeFrame } from './cube';
import { inclinationFrame } from './inclination';
import { pyramidFrame } from './pyramid';

const scenes: readonly DiagramAuthor[] = [bookFrame, cubeFrame, inclinationFrame, pyramidFrame];

export const anglesFrame: DiagramAuthor = (state, step, branch) => scenes[state.scene](state, step, branch);
