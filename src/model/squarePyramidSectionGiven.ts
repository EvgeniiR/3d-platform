/** The cut through the centre of a square base perpendicular to a lateral edge. */
import { tr } from '../i18n/messages';
import { RAD_ONE, radCmp, radMul, radMulRat, radSquare, radSub, radAdd, type Rad } from '../math/rad';
import { rat } from '../math/rational';
import { divideOrRefuse, radSqrtInt, requirePositive, sqrtPositive } from './templateGeometry';
import type { NativeName } from './templateParams';

export const SECTION_AREA_MODE = 'perpendicular-section-area';
export const SECTION_AREA_KEY = 'perpendicularSectionArea';

export function squarePyramidSectionLabel(name: NativeName): string {
  return tr('Площадь сечения через центр основания перпендикулярно ребру {{0}}', [name('S') + name('C')]);
}

const halfBaseArea = (side: Rad): Rad => radMulRat(radSquare(side), rat(1n, 2n));
const halfDiagonal = (side: Rad): Rad => radMulRat(radMul(side, radSqrtInt(2)), rat(1n, 2n));

export function sectionAreaRatio(side: Rad, area: Rad): Rad {
  return divideOrRefuse(area, halfBaseArea(side), tr('Отношение площадей'));
}

/**
 * Write R for half a base diagonal and d for the altitude from the base centre
 * to the lateral edge. The other diagonal lies in the cutting plane, so
 * T = Rd. In the right triangle through the apex, centre and base vertex,
 * u = d/R = h/√(R²+h²). For h > 0 this is strictly increasing onto (0, 1);
 * its unique positive inverse is h = Ru/√(1−u²).
 */
export function heightFromSquarePyramidSection(side: Rad, input: Rad, label: string): Rad {
  const area = requirePositive(input, label);
  if (radCmp(area, halfBaseArea(side)) >= 0) {
    throw new Error(tr('Площадь этого сечения должна быть меньше половины площади основания.'));
  }
  const u = sectionAreaRatio(side, area);
  const height = tr('Высота');
  const denominator = sqrtPositive(radSub(RAD_ONE, radSquare(u)), height);
  return radMul(halfDiagonal(side), divideOrRefuse(u, denominator, height));
}

/** Seed the alternative input from the current figure when the area is representable. */
export function squarePyramidSectionArea(side: Rad, height: Rad, label: string): Rad {
  const slope = divideOrRefuse(height, halfDiagonal(side), tr('Наклон к основанию'));
  const hypotenuse = sqrtPositive(radAdd(RAD_ONE, radSquare(slope)), label);
  return radMul(halfBaseArea(side), divideOrRefuse(slope, hypotenuse, label));
}
