/** Independent acceptance questions fixed before incremental scheduling is tuned. */
import { parseExact } from '../../math/parse';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';

export const incrementalGeometryFixtures = [
  {
    id: 'pyramid-lateral-symmetry',
    // Normals to SAB and SBD give cos² = h² / (2(h² + a² / 4)).
    cosineSquared: parseExact('8/25'),
    input() {
      const scene = templateScene('pyramid', { n: '4', a: '6', h: '4', origin: 'center' });
      return {
        ...assembleSolveInput({ scene, slots: { plane1: ['S', 'A', 'B'], plane2: ['S', 'B', 'D'] } }),
        method: 'synthetic' as const,
      };
    },
  },
  {
    id: 'cube-crossed-diagonal-planes',
    // For A = (0,0,0), the two plane normals are (0,1,-1) and (1,0,-1).
    // Their squared scalar product divided by the squared norms is 1/4.
    cosineSquared: parseExact('1/4'),
    input() {
      const scene = templateScene('cube', { a: '6' });
      return {
        ...assembleSolveInput({ scene, slots: { plane1: ['A', 'B', 'C1'], plane2: ['A', 'B1', 'D'] } }),
        method: 'synthetic' as const,
      };
    },
  },
] as const;
