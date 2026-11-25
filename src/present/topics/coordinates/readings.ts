import type { Vec } from '../../../geometry/vec';
import { appLocale } from '../../../i18n/locale';
import { reading } from '../../stage/diagram';
import { ALTITUDE } from './model';

const RADICALS: readonly (readonly [number, string])[] = [
  [Math.sqrt(3), '√3'],
  [ALTITUDE, '2√3'],
  [2 * ALTITUDE, '4√3'],
  [Math.sqrt(3) / 2, '√3/2'],
  [2 * Math.sqrt(5), '2√5'],
];

/** Canonical constructions retain their radicals. Measurements at hand-selected positions carry rounding. */
export function valueOf(x: number): string {
  const known = RADICALS.find(([n]) => Math.abs(Math.abs(x) - n) < 1e-12);
  if (known) return (x < 0 ? '−' : '') + known[1];
  return reading(x, 2).replace(/-/g, '−');
}

export function triple(vector: Vec): string {
  const entries = vector.map(valueOf);
  const rounded = entries.some((entry) => entry.startsWith('≈'));
  return (rounded ? '≈ ' : '') + '(' + entries.map((entry) => entry.replace(/^≈\s*/, '')).join(appLocale() === 'en' ? ', ' : '; ') + ')';
}

export const bearingLabel = (angle: number): string => reading(angle, 1) + '°';

export function namedLength(name: string, magnitude: number): string {
  const value = valueOf(magnitude);
  return name + (value.startsWith('≈') ? ' ' : ' = ') + value;
}
