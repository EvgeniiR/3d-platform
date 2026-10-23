/** Attempt accounting and cancellation only. No budget object authenticates mathematics or a publication. */
import { NativeSectionPublicationError } from './nativeSectionRuleObligations';

export const NATIVE_SECTION_PUBLICATION_LIMITS = Object.freeze({
  applications: 8192,
  ruleChecks: 8192,
  activeOutputs: 32768,
  orderedRoles: 32768,
  displayFragments: 4096,
  physicalRows: 16384,
  artifactBytes: 4 * 1024 * 1024,
} as const);
type NativeSectionPublicationCounter = keyof typeof NATIVE_SECTION_PUBLICATION_LIMITS;
export type NativeSectionPublicationLimits = Readonly<Record<NativeSectionPublicationCounter, number>>;
export type NativeSectionPublicationStats = Readonly<Record<NativeSectionPublicationCounter, number>>;
export interface NativeSectionPublicationOptions {
  /** Receives each committed debit before later callbacks; snapshots grant no publication authority. */
  readonly observe?: (stats: NativeSectionPublicationStats) => void;
  /** Parent cancellation/accounting hook; it supplies no mathematical or publication authority. */
  readonly checkpoint?: () => boolean;
  /** Only tighter remaining capacities are accepted. Counters include unsuccessful attempts. */
  readonly limits?: Partial<NativeSectionPublicationLimits>;
}
export interface NativeSectionPublicationMeter {
  checkpoint(): void;
  add(counter: NativeSectionPublicationCounter, amount: number): void;
  /** UTF-8 bytes of the shared stable data encoding, including exact numeric cue payloads. */
  artifact(encoded: string): void;
  stats(): NativeSectionPublicationStats;
}

export function createNativeSectionPublicationMeter(options: NativeSectionPublicationOptions = {}): NativeSectionPublicationMeter {
  const limits = { ...NATIVE_SECTION_PUBLICATION_LIMITS, ...options.limits };
  if (options.observe !== undefined && typeof options.observe !== 'function')
    throw new NativeSectionPublicationError('unsupported-schema', 'publication accounting observer must be a callback');
  const counts = Object.fromEntries(Object.keys(NATIVE_SECTION_PUBLICATION_LIMITS).map((key) => [key, 0])) as Record<
    NativeSectionPublicationCounter,
    number
  >;
  for (const [key, value] of Object.entries(limits))
    if (
      !Object.hasOwn(NATIVE_SECTION_PUBLICATION_LIMITS, key) ||
      !Number.isSafeInteger(value) ||
      value < 0 ||
      value > NATIVE_SECTION_PUBLICATION_LIMITS[key as NativeSectionPublicationCounter]
    )
      throw new NativeSectionPublicationError('unsupported-schema', 'publication limits may only tighten the fixed capacities');
  const checkpoint = () => {
    if (options.checkpoint && !options.checkpoint())
      throw new NativeSectionPublicationError('incomplete', 'the parent publication checkpoint stopped this attempt');
  };
  const add = (counter: NativeSectionPublicationCounter, amount: number) => {
    checkpoint();
    if (!Number.isSafeInteger(amount) || amount < 0 || !Number.isSafeInteger(counts[counter] + amount))
      throw new NativeSectionPublicationError('invalid', 'invalid publication accounting');
    if (counts[counter] + amount > limits[counter])
      throw new NativeSectionPublicationError('incomplete', 'the publication ' + counter + ' capacity is exhausted');
    counts[counter] += amount;
    options.observe?.(Object.freeze({ ...counts }));
  };
  return {
    checkpoint,
    add,
    artifact(encoded) {
      add('artifactBytes', new TextEncoder().encode(encoded).byteLength);
    },
    stats: () => Object.freeze({ ...counts }),
  };
}
