import type { AppLocale } from '../i18n/locale';

export const ANALYTICS_PROJECTS = ['stereometry', 'motion'] as const;
export type AnalyticsProject = (typeof ANALYTICS_PROJECTS)[number];

const commonEvents = ['application-opened', 'scene-edited', 'solution-prepared', 'share-created'] as const;

/** These actions share a client rollout, independent of the earlier introduction counters. */
export const LESSON_EVENTS = [
  'builtin-task-opened',
  'published-task-opened',
  'share-opened',
  'lesson-saved',
  'teacher-solution-opened',
  'variants-opened',
] as const;

export const PROJECT_EVENTS = {
  stereometry: [...commonEvents, ...LESSON_EVENTS, 'guide-started', 'guide-completed', 'guide-workspace-opened'],
  motion: [...commonEvents, 'playback-started'],
} as const;

export type UsageEvent = (typeof PROJECT_EVENTS)[AnalyticsProject][number];

export const LANGUAGE_CHANGE_EVENT = 'interface-language-changed';

export const ANALYTICS_PERIODS = [1, 7, 30, 90] as const;
export type AnalyticsDays = (typeof ANALYTICS_PERIODS)[number];

export interface DayRange {
  readonly from: string;
  readonly to: string;
}

export interface DailyEvent {
  readonly day: string;
  readonly event: UsageEvent;
  readonly count: string;
  readonly browsers: number | null;
}

export interface ActionTotal {
  readonly event: UsageEvent;
  readonly count: number;
  readonly browsers: number | null;
  readonly countsFrom: string | null;
  readonly browsersFrom: string | null;
}

export interface VisitorWindow {
  readonly days: AnalyticsDays;
  readonly visitors: number;
}

export interface DailyVisitors {
  readonly day: string;
  readonly visitors: number;
}

export interface VisitorPlace {
  readonly country: string | null;
  readonly region: string | null;
  readonly visitors: number;
}

export interface BrowsersByLanguage {
  readonly locale: AppLocale | null;
  readonly browsers: number;
}

export interface LanguageAnalytics {
  readonly openings: readonly BrowsersByLanguage[];
  readonly changedBrowsers: number;
}

export interface ComparedValue<Metric> {
  readonly metric: Metric;
  readonly current: number;
  readonly previous: number | null;
}

interface PeriodComparison<Metric> {
  readonly current: DayRange;
  readonly previous: DayRange;
  readonly values: readonly ComparedValue<Metric>[];
}

export interface ProjectReport {
  readonly project: AnalyticsProject;
  readonly visitorsFrom: string | null;
  readonly visitorWindows: readonly VisitorWindow[];
  /** Browsers seen on at least two different days in this selection. */
  readonly returningVisitors: number | null;
  readonly dailyVisitors: readonly DailyVisitors[];
  readonly places: readonly VisitorPlace[];
  readonly actions: readonly ActionTotal[];
  readonly languages?: LanguageAnalytics;
  readonly rows: readonly DailyEvent[];
  readonly comparison: PeriodComparison<'visitors' | UsageEvent>;
  readonly historical: Readonly<{ edits: number; solutions: number; shares: number }> | null;
}

export interface AnalyticsReport {
  readonly days: AnalyticsDays;
  readonly range: DayRange;
  readonly generatedAt: string;
  readonly projects: readonly ProjectReport[];
}
