import { SYMBOL_SCALE } from '../../math/dimension';
import { addPoint } from '../../model/sceneObjects';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import type { SolveInput } from '../types';

/** The authored ratio is measured from the apex; reversing its definition preserves the same point. */
export function heightShareInput(
  options: {
    readonly numerator?: number;
    readonly denominator?: number;
    readonly height?: string;
    readonly side?: string;
    readonly reverse?: boolean;
    readonly renamed?: boolean;
    readonly symbolic?: boolean;
    readonly plane?: readonly string[];
    readonly heightMode?: 'height' | 'apothem' | 'lateral-edge';
  } = {},
): SolveInput {
  const { numerator = 1, denominator = 3, height = '4', side = '6', reverse = false, renamed = false, heightMode = 'height' } = options;
  let scene = templateScene('pyramid', { n: '4', a: side, h: height, heightMode, apothem: '5', lateralEdge: 'sqrt(34)' });
  const roles = new Map(scene.points.map((point, index) => [point.id, renamed ? `native-${index}` : point.id]));
  if (renamed)
    scene.points.forEach((point, index) => {
      point.id = roles.get(point.id)!;
      point.name = ['P', 'Q', 'R', 'T', 'U'][index];
    });
  const native = (id: string) => roles.get(id)!;
  const name = renamed ? 'Z' : 'M';
  scene = addPoint(scene, {
    name,
    role: 'aux',
    def: {
      kind: 'ratio',
      a: native(reverse ? 'B' : 'S'),
      b: native(reverse ? 'S' : 'B'),
      m: String(reverse ? denominator - numerator : numerator),
      n: String(reverse ? numerator : denominator - numerator),
    },
  }).scene;
  return {
    ...assembleSolveInput({
      scene,
      ...(options.symbolic ? { scale: SYMBOL_SCALE } : {}),
      taskKind: 'distance-point-plane',
      slots: { point: [name], plane: (options.plane ?? ['A', 'B', 'C']).map(native) },
    }),
    method: 'synthetic',
    chapter: 'perpendicularity',
  };
}
