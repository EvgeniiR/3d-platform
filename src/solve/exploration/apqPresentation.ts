/** APQ value/goal presentation belongs to its admitted provider, not the session state machine. */
import type { AppLocale } from '../../i18n/locale';
import { dimensionalEquationTex, PLAIN_SCALE } from '../../math/dimension';
import { displayName, radToTex, rootValue } from '../../math/format';
import { canonicalLine } from '../claim/identity';
import type { Claim, Triple } from '../claim/types';
import type { SolveInput } from '../types';
import type { ApqQuantity } from './apqProjection';

export const apqGoalOfClaim = (claim: Claim): ApqQuantity | undefined =>
  claim.kind === 'length-sq'
    ? { kind: 'segment-length', segment: canonicalLine(claim.segment) }
    : claim.kind === 'triangle-area-sq'
      ? { kind: 'triangle-area', triangle: [...claim.triangle].sort() as unknown as Triple }
      : undefined;

export function apqFactText(claim: Claim, input: SolveInput, locale: AppLocale): string {
  const name = (id: string) => displayName(input.scene!.points.find((p) => p.id === id)!.name);
  const line = (ids: readonly string[]) => ids.map(name).join('');
  const scale = input.scale ?? PLAIN_SCALE;
  if (claim.kind === 'length-sq') return dimensionalEquationTex(line(claim.segment) + '=' + rootValue(claim.value).tex, 1, scale);
  if (claim.kind === 'triangle-area-sq')
    return dimensionalEquationTex('S_{' + line(claim.triangle) + '}=' + rootValue(claim.value).tex, 2, scale);
  if (claim.kind === 'division')
    return '\\frac{' + line([claim.a, claim.point]) + '}{' + line([claim.a, claim.b]) + '}=' + radToTex(claim.t);
  if (claim.kind === 'regular-tetrahedron')
    return '\\text{' + (locale === 'ru' ? 'Правильный тетраэдр' : 'Regular tetrahedron') + '}\\;' + line(claim.vertices);
  return '';
}
