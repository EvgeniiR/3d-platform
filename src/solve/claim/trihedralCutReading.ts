import { freshPointName } from '../helpers';
import type { Triple } from './types';

/** The three ray intersections are local to the area theorem and use the lesson's display reservations. */
export function trihedralClipNames(reserved: readonly string[]): Triple {
  const known = reserved.map((name) => ({ name }));
  const pick = (preferred: string) => {
    const name = freshPointName(known, [preferred]);
    known.push({ name });
    return name;
  };
  return [pick('X'), pick('Y'), pick('Z')];
}
