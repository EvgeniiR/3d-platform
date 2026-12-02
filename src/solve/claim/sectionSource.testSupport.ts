/** Authored cuboid edge points shared by source/provenance and renderer regressions. */
import { templateScene } from '../../test/scenes';
import { addPoint } from '../../model/sceneObjects';
import { assembleSolveInput } from '../../tasks/taskSolveInput';

export function centralSectionInput(dimensions = ['3', '4', '12'], options: { reverse?: boolean; names?: readonly string[] } = {}) {
  const [a, b, c] = dimensions;
  let scene = templateScene('box', { a, b, c });
  const names = options.names ?? ['M', 'N', 'K'];
  const edges = [
    ['A', 'B'],
    ['B', 'C'],
    ['C', 'C1'],
  ];
  for (const [at, edge] of edges.entries())
    scene = addPoint(scene, {
      name: names[at],
      role: 'aux',
      def: {
        kind: 'on-line',
        a: edge[options.reverse ? 1 : 0],
        b: edge[options.reverse ? 0 : 1],
        t: '1/2',
      },
    }).scene;
  return { ...assembleSolveInput({ scene, taskKind: 'section', slots: { plane: [...names] } }), chapter: 'polyhedra' as const };
}
