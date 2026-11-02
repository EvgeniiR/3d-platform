/** Request a native face shape through its original definition or authenticated source. */
import { factKey } from '../claim/identity';
import type { Claim, Cycle } from '../claim/types';
import type { ConstructionProgram } from './constructionProgram';

/** The retained shape of a native face, requested from the theorem or source that states it. */
export function nativeFaceShape(s: Pick<ConstructionProgram, 'base' | 'add'>, face: Cycle): Claim | null {
  const figure = s.base.figure;
  if (figure?.kind === 'box' || figure?.kind === 'regular-prism') {
    s.add({ kind: 'definition.native-rectangle', cycle: face as readonly [string, string, string, string] });
    return { kind: 'shape', cycle: face, property: 'rectangle' };
  }
  const key = factKey({ kind: 'square', cycle: face as readonly [string, string, string, string] });
  const source = Object.entries(s.base.sources).find(([, record]) => factKey(record.claim) === key);
  if (!source) return null;
  s.add({ kind: 'source.admit', source: source[0] });
  return { kind: 'square', cycle: face as readonly [string, string, string, string] };
}
