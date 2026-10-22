/** Algebraic certificates retain their original metric and definition sources. */
import { radEq, type Rad } from '../../math/rad';
import { immutable, stableKey } from '../claim/identity';
import type { LineRef, ProofSnapshot, Tetra } from '../claim/types';
import { checkGramCombination, solveGramLinear, type GramRow } from './gramLinear';
import { prepareTetraGram, type TetraGramPreparation } from './tetraAffine';

export interface TetraGramCertificate {
  readonly kind: 'tetra-division-length';
  readonly revision: 1;
  readonly snapshot: string;
  readonly basis: Tetra;
  readonly segment: LineRef;
  readonly definitions: readonly [string, string];
  /** Coefficients are dimensionless; every metric equation and the answer have scale power two. */
  readonly scalePower: 2;
  readonly target: GramRow;
  readonly metrics: readonly { readonly source: string; readonly multiplier: Rad }[];
  readonly value: Rad;
}
export type TetraGramResult =
  | Exclude<TetraGramPreparation, { status: 'ready' }>
  | { readonly status: 'underdetermined' | 'unsupported-arithmetic' }
  | { readonly status: 'invalid-input'; readonly reason: 'equations' }
  | { readonly status: 'certified'; readonly certificate: TetraGramCertificate };

export function certifyTetraDivisionLength(snapshot: ProofSnapshot, segment: LineRef, sources?: readonly string[]): TetraGramResult {
  const prepared = prepareTetraGram(snapshot, segment, sources);
  if (prepared.status !== 'ready') return prepared;
  const { source } = prepared,
    solved = solveGramLinear(source.equations, source.target);
  if (solved.status === 'invalid-input') return { status: 'invalid-input', reason: 'equations' };
  if (solved.status !== 'certified') return solved;
  return immutable({
    status: 'certified',
    certificate: {
      kind: 'tetra-division-length',
      revision: 1,
      snapshot: snapshot.id,
      basis: source.basis,
      segment: source.segment,
      definitions: [source.divisions[0].source, source.divisions[1].source],
      scalePower: 2,
      target: source.target,
      metrics: source.equations.map(({ source }, at) => ({ source, multiplier: solved.combination.multipliers[at] })),
      value: solved.combination.value,
    },
  });
}

/** Reconstruct source rows independently; no generated coordinates or elimination state is trusted. */
export function checkTetraGramCertificate(snapshot: ProofSnapshot, certificate: TetraGramCertificate): boolean {
  if (
    certificate.kind !== 'tetra-division-length' ||
    certificate.revision !== 1 ||
    certificate.scalePower !== 2 ||
    certificate.snapshot !== snapshot.id ||
    certificate.metrics.length > 6 ||
    certificate.definitions.length !== 2
  )
    return false;
  const prepared = prepareTetraGram(snapshot, certificate.segment, [
    ...certificate.definitions,
    ...certificate.metrics.map(({ source }) => source),
  ]);
  if (prepared.status !== 'ready') return false;
  const { source } = prepared;
  return (
    stableKey(source.basis) === stableKey(certificate.basis) &&
    stableKey(source.segment) === stableKey(certificate.segment) &&
    stableKey(source.divisions.map(({ source }) => source)) === stableKey(certificate.definitions) &&
    stableKey(source.equations.map(({ source }) => source)) === stableKey(certificate.metrics.map(({ source }) => source)) &&
    certificate.target.length === 6 &&
    source.target.every((value, at) => radEq(value, certificate.target[at])) &&
    checkGramCombination(source.equations, source.target, {
      multipliers: certificate.metrics.map(({ multiplier }) => multiplier),
      value: certificate.value,
    })
  );
}
