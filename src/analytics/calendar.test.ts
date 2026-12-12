import { describe, expect, it } from 'vitest';
import { isReportDay, shiftDay, VISITOR_RETENTION_DAYS } from './calendar';

describe('the report calendar', () => {
  it('keeps exactly 90 UTC dates across year boundaries, leap days and clock changes', () => {
    for (const today of ['2024-03-31', '2024-11-03', '2025-01-01', '2025-03-31', '2026-12-31']) {
      for (let age = -2; age <= VISITOR_RETENTION_DAYS + 2; age++) {
        const day = new Date(Date.parse(today) - age * 86_400_000).toISOString().slice(0, 10);
        expect(shiftDay(today, -age)).toBe(day);
        expect(isReportDay(day, today)).toBe(age >= 0 && age < 90);
      }
    }
  });

  it('rejects normalised, ambiguous and repeated query values', () => {
    for (const candidate of [null, 1, ['2025-03-01'], '', '2025-02-29', '2025-02-30', '2025-03-32', '2025-3-1', '2025-03-01T00:00:00Z']) {
      expect(isReportDay(candidate, '2025-03-31')).toBe(false);
    }
  });
});
