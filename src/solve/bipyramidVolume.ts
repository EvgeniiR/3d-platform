import { tr } from '../i18n/messages';
import { exactValue, radToTex, valueInContextTex } from '../math/format';
import { radFromInt, radMul, radMulRat, type Rad } from '../math/rad';
import { rat } from '../math/rational';
import { SchoolProof } from './schoolProof';
import type { Cue, SolutionStep } from './types';

/** The shared final calculation once a proof has established two equal pyramids. */
export function equalPyramidsVolume(
  proof: SchoolProof,
  baseName: string,
  area: Rad,
  height: Rad,
  cues: Cue[],
): { value: Rad; step: SolutionStep } {
  const value = radMulRat(radMul(radMul(radFromInt(2), area), height), rat(1n, 3n));
  const step = proof.step(
    tr('Объём октаэдра'),
    [
      `V=2\\cdot\\dfrac13\\,S_{${baseName}}\\cdot h`,
      `V=2\\cdot\\dfrac13\\cdot ${valueInContextTex(exactValue(area), 'factor')}\\cdot ${valueInContextTex(exactValue(height), 'factor')}=${radToTex(value)}`,
    ],
    tr('Объём октаэдра — сумма объёмов двух равных пирамид; объём пирамиды равен трети произведения площади основания на высоту.'),
    cues,
  );
  return { value, step };
}
