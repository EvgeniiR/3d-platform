/** The three usage events the workspace reports (`telemetry.ts` sends each at most once a day). */

import { useEffect, useRef } from 'react';
import { reportTelemetry } from './telemetry';

export function useUsageTelemetry({
  practice,
  hydrated,
  revision,
  solved,
}: {
  practice: boolean;
  hydrated: boolean;
  revision: number;
  solved: boolean;
}): void {
  const reportedRevision = useRef<number | null>(null);
  useEffect(() => {
    if (practice) return;
    // A board kept open for days, shown and turned but not edited, is still used each day.
    // The reporter sends once per day, so the extra calls cost a date comparison.
    const opened = () => {
      if (document.visibilityState === 'visible') reportTelemetry('application-opened');
    };
    opened();
    document.addEventListener('visibilitychange', opened);
    document.addEventListener('pointerdown', opened, { capture: true, passive: true });
    document.addEventListener('keydown', opened, { capture: true, passive: true });
    return () => {
      document.removeEventListener('visibilitychange', opened);
      document.removeEventListener('pointerdown', opened, { capture: true });
      document.removeEventListener('keydown', opened, { capture: true });
    };
  }, [practice]);
  useEffect(() => {
    if (!hydrated || practice) return;
    if (reportedRevision.current === null) {
      reportedRevision.current = revision;
      return;
    }
    if (reportedRevision.current !== revision) reportTelemetry('scene-edited');
    reportedRevision.current = revision;
  }, [hydrated, practice, revision]);
  useEffect(() => {
    if (!practice && solved) reportTelemetry('solution-prepared');
  }, [practice, solved]);
}
