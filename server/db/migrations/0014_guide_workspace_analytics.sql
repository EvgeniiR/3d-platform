alter table telemetry_daily
  drop constraint telemetry_daily_event_check,
  add constraint telemetry_daily_event_check check (
    event in ('application-opened', 'scene-edited', 'solution-prepared', 'share-created')
    or (project = 'stereometry' and event in (
      'guide-started', 'guide-completed', 'guide-workspace-opened',
      'legacy-scene-edited', 'legacy-solution-prepared', 'legacy-share-created'
    ))
    or (project = 'motion' and event = 'playback-started')
  );
