/** Source dimensions and exact expectations come from independent textbook identities. */
import { radToPlain } from '../../math/format';
import { parseExact } from '../../math/parse';
import { radSqrt } from '../../math/rad';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';

export function inverseVolumeFixture(n: 3 | 4 | 6, a = '6', h = '4', mode: 'apothem' | 'lateral-edge' = 'apothem', renamed = false) {
  const inradius = n === 3 ? '1/12' : n === 4 ? '1/4' : '3/4',
    circumradius = n === 3 ? '1/3' : n === 4 ? '1/2' : '1',
    value = (factor: string) => radToPlain(radSqrt(parseExact(`(${h})^2+(${a})^2*(${factor})`))!),
    scene = templateScene('pyramid', { n: String(n), a, heightMode: mode, apothem: value(inradius), lateralEdge: value(circumradius) });
  scene.template!.params.h = 'invalid inactive height';
  if (renamed) scene.points.forEach((point, at) => (point.name = `X${at + 1}`));
  const coefficient = n === 3 ? '1/48' : n === 4 ? '1/9' : '3/4',
    expectedSquared = parseExact(`(${a})^4*(${h})^2*(${coefficient})`),
    input = { ...assembleSolveInput({ scene, taskKind: 'solid-volume', slots: {} }), method: 'synthetic' as const };
  return { scene, input, expectedSquared };
}
