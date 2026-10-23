/** Fresh tiny current-input tasks shared by source and native-domain tests; no saved theorem data. */
import type { MeasureScale } from '../../math/dimension';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { freezeSnapshot, immutable } from '../claim/identity';
import { freezeConstructorCatalogue } from '../planning/constructorCatalogue';
import { canonicalFaces } from '../solveInputFaces';
import { nativeSectionCorners } from './nativeSectionStrategies';
import { extendNativeSectionAreaRecipes } from './nativeSectionAreaStrategies';
import { prepareSectionSource, type PreparedSectionTask } from './prepare';

export function nativeBoxProgramSourceTask(
  dimensions: readonly [string, string, string] = ['3', '4', '5'],
  renamed = false,
  options: { readonly scale?: MeasureScale | null; readonly plane?: readonly [string, string, string] } = {},
): PreparedSectionTask {
  let scene = templateScene('box', { a: dimensions[0], b: dimensions[1], c: dimensions[2] });
  if (renamed) scene = { ...scene, points: scene.points.map((point, index) => ({ ...point, name: `V${index + 1}` })) };
  const input = canonicalFaces({
    ...assembleSolveInput({ scene, taskKind: 'section', slots: { target: ['figure'], plane: [...(options.plane ?? ['A', 'C', 'A1'])] } }),
    method: 'synthetic' as const,
    scale: options.scale === undefined ? { kind: 'plain' as const } : options.scale,
  });
  const admitted = prepareSectionSource(input, 'section');
  if (admitted.status !== 'ready') throw Error(admitted.reason);
  const corner = nativeSectionCorners({ base: admitted.base, context: admitted.context, question: admitted.question })[0];
  if (!corner) throw Error('Tiny native corner recipe unavailable');
  const original = extendNativeSectionAreaRecipes(admitted.base, admitted.context, corner)[0];
  if (!original) throw Error('Tiny native area recipe unavailable');
  const recipe = original;
  const constructors = freezeConstructorCatalogue(admitted.base, recipe.auxiliaries, recipe.goalCorners);
  if (!constructors.ok) throw Error('Tiny empty constructor catalogue refused');
  const { id: _id, ...base } = admitted.base;
  const snapshot = freezeSnapshot({ ...base, planes: { ...recipe.planes, ...base.planes }, constructors: constructors.catalogue });
  return immutable({
    status: 'ready',
    input,
    question: admitted.question,
    context: admitted.context,
    capability: admitted.capability,
    plans: [{ recipe, snapshot, limits: { auxiliaries: 0, goalCorners: 0 } }],
  });
}
