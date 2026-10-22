import { describe, expect, it } from 'vitest';
import { certifyOriginalSectionDrawingBound, originalSectionDrawingBoundView } from './originalSectionDrawingBound';
import type { OriginalSectionDrawingBound } from './originalSectionDrawingBound';
import type { ObservedSectionArchiveAdmission } from './sectionInferenceArchive';
import type { SectionRootValueProfile } from '../sections/sectionRootValueProfile';

const profile = { profile: 'section-area-root-value-v1' } as SectionRootValueProfile;
const admission = { profile: 'observed-section-archive-admission-v1' } as ObservedSectionArchiveAdmission;
describe('original-section drawing capability ownership', () => {
  it('rejects forged receipts and profiles rather than minting from source labels', () => {
    expect(certifyOriginalSectionDrawingBound({ profile, admission }).status).toBe('unsupported');
    expect(() =>
      originalSectionDrawingBoundView({ profile: 'original-section-drawing-bound-v1' } as OriginalSectionDrawingBound),
    ).toThrow();
  });
  it('does not call request or cap getters and fails closed on malformed envelopes', () => {
    let calls = 0;
    expect(
      certifyOriginalSectionDrawingBound({
        get profile() {
          calls++;
          return profile;
        },
        admission,
      }).status,
    ).toBe('unsupported');
    expect(
      certifyOriginalSectionDrawingBound(
        { profile, admission },
        {
          get work() {
            calls++;
            return 1;
          },
        },
      ).status,
    ).toBe('unsupported');
    expect(calls).toBe(0);
    expect(certifyOriginalSectionDrawingBound({ profile, admission }, { work: 100_001 }).status).toBe('unsupported');
    expect(certifyOriginalSectionDrawingBound({ profile, admission }, { work: 0 }).status).toBe('inconclusive');
    expect(certifyOriginalSectionDrawingBound({ profile, admission }, { bytes: 0 }).status).toBe('inconclusive');
  });
});
