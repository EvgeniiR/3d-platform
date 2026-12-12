import { shiftDay } from '../analytics/calendar';
import { PROJECT_EVENTS } from '../analytics/contract';
import type {
  ActionTotal,
  AnalyticsDays,
  AnalyticsProject,
  ComparedValue,
  DailyEvent,
  DayRange,
  ProjectReport,
  UsageEvent,
} from '../analytics/contract';
import { appLocale } from '../i18n/locale';
import { tr } from '../i18n/messages';

export const PROJECT_LABEL: Record<AnalyticsProject, string> = {
  stereometry: tr('Стереометрия'),
  motion: tr('Движение и работа'),
};

export const GROUP_LABEL = {
  main: tr('Основные действия'),
  lessons: tr('Задачи и уроки'),
  guide: tr('Практическое знакомство'),
};
type Group = keyof typeof GROUP_LABEL;
export type Metric = 'visitors' | UsageEvent;
export type Measure = 'count' | 'browsers';

/** The API rolls out before the client. An open dashboard may receive a new action it cannot label yet. */
export function supportedProject(report: ProjectReport): ProjectReport {
  const supported = new Set<UsageEvent>(PROJECT_EVENTS[report.project]);
  return {
    ...report,
    actions: report.actions.filter(({ event }) => supported.has(event)),
    rows: report.rows.filter(({ event }) => supported.has(event)),
    comparison: {
      ...report.comparison,
      values: report.comparison.values.filter(({ metric }) => metric === 'visitors' || supported.has(metric)),
    },
  };
}

export const ACTION: Record<UsageEvent, { label: string; column: string; group: Group }> = {
  'application-opened': { label: tr('Посещения приложения'), column: tr('Посещения'), group: 'main' },
  'scene-edited': { label: tr('Страницы с правками'), column: tr('С правками'), group: 'main' },
  'solution-prepared': { label: tr('Подготовка разборов'), column: tr('Разборы'), group: 'main' },
  'share-created': { label: tr('Создание ссылок'), column: tr('Ссылки'), group: 'main' },
  'playback-started': { label: tr('Запуск анимации'), column: tr('Запуски'), group: 'main' },
  'builtin-task-opened': { label: tr('Открытие готовых задач'), column: tr('Готовые задачи'), group: 'lessons' },
  'published-task-opened': { label: tr('Открытие задач учителей'), column: tr('Задачи учителей'), group: 'lessons' },
  'share-opened': { label: tr('Открытие задач по ссылке'), column: tr('По ссылке'), group: 'lessons' },
  'lesson-saved': { label: tr('Сохранение задач вручную'), column: tr('Сохранения'), group: 'lessons' },
  'teacher-solution-opened': { label: tr('Показ своего решения'), column: tr('Свои решения'), group: 'lessons' },
  'variants-opened': { label: tr('Открытие «Вариантов задачи»'), column: tr('Варианты'), group: 'lessons' },
  'guide-started': { label: tr('Начало практического знакомства'), column: tr('Начало'), group: 'guide' },
  'guide-completed': { label: tr('Первый шаг разбора в знакомстве'), column: tr('Первый шаг'), group: 'guide' },
  'guide-workspace-opened': { label: tr('Переход из знакомства в рабочую область'), column: tr('К работе'), group: 'guide' },
};

const locale = appLocale();
export const fullDate = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
export const shortDate = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' });
export const weekday = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' });
export const time = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC' });
const numberFormat = new Intl.NumberFormat(locale);
const signed = new Intl.NumberFormat(locale, { signDisplay: 'exceptZero' });
export const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 });
const signedPercent = new Intl.NumberFormat(locale, { style: 'percent', signDisplay: 'exceptZero', maximumFractionDigits: 1 });

export function periodLabel(days: AnalyticsDays): string {
  return days === 1 ? tr('1 день') : tr('{{0}} дней', [days]);
}

export function date(day: string): Date {
  return new Date(`${day}T00:00:00Z`);
}

export function rangeLabel(range: DayRange): string {
  return fullDate.formatRange(date(range.from), date(range.to));
}

export function count(value: number | null | undefined): string {
  return value == null ? '—' : numberFormat.format(value);
}

export function change(value: ComparedValue<unknown>): string {
  if (value.previous === null) return '—';
  const difference = value.current - value.previous;
  return difference !== 0 && value.previous !== 0
    ? `${signed.format(difference)} (${signedPercent.format(difference / value.previous)})`
    : signed.format(difference);
}

export function available(from: string | null, day: string): boolean {
  return from !== null && from <= day;
}

export function visitors(report: ProjectReport, days: AnalyticsDays, to: string): number | null {
  if (!available(report.visitorsFrom, to)) return null;
  return report.visitorWindows.find((item) => item.days === days)?.visitors ?? null;
}

/** A partial action history cannot describe participation across the whole audience window. */
export function participation(action: ActionTotal, total: number | null, range: DayRange): number | null {
  if (!total || action.browsers === null || !available(action.browsersFrom, range.from)) return null;
  return action.browsers / total;
}

export interface DailySummary {
  readonly day: string;
  readonly visitors: number | null;
  readonly actions: ReadonlyMap<UsageEvent, Record<Measure, number | null>>;
}

/** Fill gaps only after the metric started. The chart, table and CSV share this calendar. */
export function dailySummaries(report: ProjectReport, range: DayRange): DailySummary[] {
  const audience = new Map(report.dailyVisitors.map((row) => [row.day, row.visitors]));
  const rows = new Map<string, Map<UsageEvent, DailyEvent>>();
  for (const row of report.rows) {
    const events = rows.get(row.day) ?? new Map<UsageEvent, DailyEvent>();
    events.set(row.event, row);
    rows.set(row.day, events);
  }
  const result: DailySummary[] = [];
  for (let day = range.to; day >= range.from; day = shiftDay(day, -1)) {
    const events = rows.get(day);
    const actions = new Map<UsageEvent, Record<Measure, number | null>>();
    for (const { event, countsFrom, browsersFrom } of report.actions) {
      const row = events?.get(event);
      actions.set(event, {
        count: available(countsFrom, day) ? Number(row?.count ?? 0) : null,
        browsers: available(browsersFrom, day) ? (row ? row.browsers : 0) : null,
      });
    }
    result.push({ day, visitors: available(report.visitorsFrom, day) ? (audience.get(day) ?? 0) : null, actions });
  }
  return result;
}

export function dayValue(day: DailySummary, metric: Metric, measure: Measure): number | null {
  return metric === 'visitors' ? day.visitors : (day.actions.get(metric)?.[measure] ?? null);
}

/** Only product labels, ISO days and raw numbers. A missing observation stays empty. */
export function dailyCsv(days: readonly DailySummary[], report: ProjectReport): string {
  const header = [`${tr('Дата')} (UTC)`, tr('Уникальные браузеры')];
  const fields = [tr('События'), tr('Уникальные браузеры')];
  for (const { event } of report.actions) {
    for (const field of fields) header.push(`${ACTION[event].label} (${field})`);
  }
  const lines = [header.map((label) => `"${label.replaceAll('"', '""')}"`).join(',')];
  for (const day of days) {
    const values = report.actions.flatMap(({ event }) => [dayValue(day, event, 'count'), dayValue(day, event, 'browsers')]);
    lines.push([day.day, day.visitors, ...values].join(','));
  }
  return '\ufeff' + lines.join('\r\n') + '\r\n';
}

export function downloadCsv(report: ProjectReport, range: DayRange) {
  const csv = dailyCsv(dailySummaries(report, range), report);
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${report.project}-${range.from}${range.from === range.to ? '' : '-' + range.to}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}
