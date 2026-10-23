import { describe, expect, it } from 'vitest';
import {
  admitOwnedAreaInferenceArchive,
  admitOwnedAreaInferenceSource,
  ownedAreaInferenceSourceView,
  APPROVED_OWNED_AREA_OBSERVATION,
  OWNED_AREA_ARCHIVE_LIMITS,
  ownedAreaInferenceArchiveView,
  type OwnedAreaInferenceArchiveAdmission,
} from './ownedAreaInferenceArchive';
import type { DeclaredSectionRecordsRequest } from './sectionInferenceArchive';

const unusedRequest = {} as Pick<DeclaredSectionRecordsRequest, 'input' | 'recipe'>;

describe('literal owned-area archive boundary without an original artifact admission', () => {
  it('keeps source-only origin receipts separate and preserves the literal byte guard', () => {
    for (const profile of ['owned-area-selected-source-v1', 'owned-area-inference-archive-v1'])
      expect(ownedAreaInferenceSourceView({ profile } as never)).toMatchObject({
        status: 'unsupported',
        reason: 'Unknown owned-area selected source',
      });
    expect(ownedAreaInferenceArchiveView({ profile: 'owned-area-selected-source-v1' } as never).status).toBe('unsupported');
    const rejected = admitOwnedAreaInferenceSource(new Uint8Array(APPROVED_OWNED_AREA_OBSERVATION.bytes), unusedRequest);
    expect(rejected).toMatchObject({ status: 'unsupported', stage: 'encoded', reason: 'Unapproved owned-area artifact digest' });
    expect(rejected.stats.records).toBeUndefined();
    expect(rejected.stats.arena).toBeUndefined();
  });
  it('rejects copied and foreign receipt profiles without granting a checked view', () => {
    for (const profile of ['owned-area-inference-archive-v1', 'observed-section-archive-admission-v1']) {
      const result = ownedAreaInferenceArchiveView({ profile } as OwnedAreaInferenceArchiveAdmission);
      expect(result).toMatchObject({ status: 'unsupported', reason: 'Unknown owned-area archive admission' });
      expect(result.stats.records).toBeUndefined();
      expect(result.stats.validations).toEqual([]);
      expect(result.stats.arena).toBeUndefined();
    }
  });

  it('rejects invalid byte views and lengths before reading caller request fields', () => {
    let reads = 0;
    const request = Object.defineProperty({}, 'input', {
      get() {
        reads++;
        throw Error('Request getter must not run');
      },
    });
    for (const bytes of [undefined, {}, new Uint8Array(0), new Uint8Array(1)]) {
      const result = admitOwnedAreaInferenceArchive(bytes as Uint8Array, request as never);
      expect(result).toMatchObject({ status: 'unsupported', stage: 'encoded' });
      expect(result.stats.records).toBeUndefined();
      expect(result.stats.wrapper.guardCalls).toBe(0);
    }
    expect(reads).toBe(0);
  });

  it('rejects same-length counterfeit bytes before decode or mathematical admission', () => {
    const result = admitOwnedAreaInferenceArchive(new Uint8Array(APPROVED_OWNED_AREA_OBSERVATION.bytes), unusedRequest);
    expect(result).toMatchObject({ status: 'unsupported', stage: 'encoded', reason: 'Unapproved owned-area artifact digest' });
    expect(result.stats.wrapper.encodedBytes).toBe(APPROVED_OWNED_AREA_OBSERVATION.bytes);
    expect(result.stats.wrapper.bytes).toBe(APPROVED_OWNED_AREA_OBSERVATION.bytes);
    expect(result.stats.wrapper.fields).toBe(0);
    expect(result.stats.records).toBeUndefined();
    expect(result.stats.validations).toEqual([]);
  });

  it('honors encoded and copy reservations before decode and preserves typed prefix counters', () => {
    const encoded = admitOwnedAreaInferenceArchive(new Uint8Array(1), unusedRequest, { encodedBytes: 0 });
    expect(encoded).toMatchObject({ status: 'inconclusive', stage: 'encoded', reason: 'encodedBytes' });
    expect(encoded.stats.wrapper.encodedBytes).toBe(0);
    const copied = admitOwnedAreaInferenceArchive(new Uint8Array(APPROVED_OWNED_AREA_OBSERVATION.bytes), unusedRequest, { bytes: 0 });
    expect(copied).toMatchObject({ status: 'inconclusive', stage: 'encoded', reason: 'bytes' });
    expect(copied.stats.wrapper.encodedBytes).toBe(APPROVED_OWNED_AREA_OBSERVATION.bytes);
    expect(copied.stats.wrapper.bytes).toBe(0);
    expect(copied.stats.records).toBeUndefined();
  });

  it('allows tightening only and refuses executable or inherited configuration', () => {
    let reads = 0;
    const getter = Object.defineProperty({}, 'work', {
      enumerable: true,
      get() {
        reads++;
        return 0;
      },
    });
    for (const key of Object.keys(OWNED_AREA_ARCHIVE_LIMITS))
      for (const value of [
        -1,
        0.5,
        NaN,
        Infinity,
        Number.MAX_SAFE_INTEGER + 1,
        OWNED_AREA_ARCHIVE_LIMITS[key as keyof typeof OWNED_AREA_ARCHIVE_LIMITS] + 1,
      ])
        expect(admitOwnedAreaInferenceArchive(new Uint8Array(0), unusedRequest, { [key]: value }).status).toBe('unsupported');
    for (const limits of [{ unknown: 0 }, Object.create({ work: 0 }), getter, { [Symbol('work')]: 0 }])
      expect(admitOwnedAreaInferenceArchive(new Uint8Array(0), unusedRequest, limits as never)).toMatchObject({
        status: 'unsupported',
        stage: 'configuration',
      });
    expect(reads).toBe(0);
  });
});
