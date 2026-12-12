-- Keep the action vocabulary closed. No lesson identifiers or content travel with these counts.
alter table telemetry_daily
  drop constraint telemetry_daily_event_check,
  add constraint telemetry_daily_event_check check (
    event in ('application-opened', 'scene-edited', 'solution-prepared', 'share-created')
    or (project = 'stereometry' and event in (
      'builtin-task-opened', 'published-task-opened', 'share-opened',
      'lesson-saved', 'teacher-solution-opened', 'variants-opened',
      'guide-started', 'guide-completed', 'guide-workspace-opened',
      'legacy-scene-edited', 'legacy-solution-prepared', 'legacy-share-created'
    ))
    or (project = 'motion' and event = 'playback-started')
  );
