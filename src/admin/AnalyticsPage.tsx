import { type ReactNode, useEffect, useRef, useState } from 'react';

import { isReportDay, shiftDay, VISITOR_RETENTION_DAYS } from '../analytics/calendar';
import {
  ANALYTICS_PERIODS,
  ANALYTICS_PROJECTS,
  type AnalyticsDays,
  type AnalyticsProject,
  type AnalyticsReport,
  type ProjectReport,
} from '../analytics/contract';
import { markOperatorBrowser } from '../app/telemetry';
import { authAvailable, reportSignedOut } from '../auth/sessionEvents';
import { CLOUD_API_BASE } from '../cloud/config';
import { appLocale } from '../i18n/locale';
import { tr } from '../i18n/messages';
import { DailyReport } from './DailyReport';
import { ReportDetails } from './ReportDetails';
import { available, count, date, fullDate, periodLabel, PROJECT_LABEL, rangeLabel, supportedProject, time, visitors } from './report';
import './analytics.css';

type Selection = { days: AnalyticsDays; date?: string };
type ReportState = { kind: 'loading' | 'ready' | 'error'; report?: AnalyticsReport } | { kind: 'forbidden' };

function returnToWorkspace(): void {
  location.replace(`${location.pathname}${location.search}`);
}

function hasCoverage(project: ProjectReport, to: string): boolean {
  return (
    project.rows.length > 0 || available(project.visitorsFrom, to) || project.actions.some((action) => available(action.countsFrom, to))
  );
}

function matches(report: AnalyticsReport, { days, date }: Selection): boolean {
  if (!Number.isFinite(Date.parse(report.generatedAt))) return false;
  const today = report.generatedAt.slice(0, 10);
  const end = date ?? today;
  return (
    report.days === days &&
    isReportDay(end, today) &&
    report.range.to === end &&
    report.range.from === shiftDay(end, 1 - days) &&
    ANALYTICS_PROJECTS.every((id) => report.projects.some((item) => item.project === id))
  );
}

function useReport({ days, date }: Selection) {
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState<ReportState>({ kind: 'loading' });
  const refresh = () => setRetry((value) => value + 1);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setState((current) => ({ kind: 'loading', report: 'report' in current ? current.report : undefined }));
    async function load() {
      const query = new URLSearchParams({ days: String(days) });
      if (date) query.set('date', date);
      const response = await fetch(`${CLOUD_API_BASE}/admin/telemetry/projects?${query}`, {
        credentials: 'same-origin',
        headers: { accept: 'application/json', 'accept-language': appLocale() },
        cache: 'no-store',
        signal,
      });
      if (signal.aborted) return;
      if ([401, 403, 404].includes(response.status)) {
        setState({ kind: 'forbidden' });
        if (response.status === 401) reportSignedOut();
        returnToWorkspace();
        return;
      }
      if (!response.ok) throw new Error(`Analytics returned ${response.status}`);
      const report: AnalyticsReport = await response.json();
      if (signal.aborted) return;
      if (!matches(report, { days, date })) throw new Error('Invalid analytics report');
      const projects = report.projects.map(supportedProject);
      markOperatorBrowser();
      setState({ kind: 'ready', report: { ...report, projects } });
    }
    void load().catch(() => {
      if (!signal.aborted) setState((current) => ({ kind: 'error', report: 'report' in current ? current.report : undefined }));
    });
    return () => controller.abort();
  }, [days, date, retry]);
  return { state, refresh };
}

function ProjectPicker({
  report,
  project,
  select,
}: {
  report?: AnalyticsReport;
  project: AnalyticsProject;
  select: (project: AnalyticsProject) => void;
}) {
  return (
    <div className="analytics-projects" role="group" aria-label={tr('Проекты')}>
      {ANALYTICS_PROJECTS.map((id) => {
        const entry = report?.projects.find((item) => item.project === id);
        return (
          <button
            type="button"
            data-project={id}
            key={id}
            aria-pressed={project === id}
            aria-controls="analytics-project-detail"
            onClick={() => select(id)}
          >
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
              {id === 'stereometry' ? (
                <path d="M12 2 21 7 21 17 12 22 3 17 3 7Z M3 7 12 12 21 7 M12 12V22" />
              ) : (
                <path d="M2 17h4l4-10 4 10 4-10h4" />
              )}
            </svg>
            <span>{PROJECT_LABEL[id]}</span>
            <strong title={tr('Уникальные браузеры')}>
              <span className="sr-only">{tr('Уникальные браузеры')} </span>
              {count(entry && report ? visitors(entry, report.days, report.range.to) : null)}
            </strong>
          </button>
        );
      })}
    </div>
  );
}

function DayPicker({ day, today, choose }: { day: string; today: string; choose: (day: string) => void }) {
  const first = shiftDay(today, 1 - VISITOR_RETENTION_DAYS);
  const input = useRef<HTMLInputElement>(null);
  const [nativeField, setNativeField] = useState(() => typeof HTMLInputElement.prototype.showPicker !== 'function');
  const label = fullDate.format(date(day));
  return (
    <div className="analytics-date" role="group" aria-label={tr('Дата отчёта по UTC')}>
      <button
        type="button"
        className="btn"
        aria-label={tr('Предыдущий день')}
        disabled={day === first}
        onClick={() => choose(shiftDay(day, -1))}
      >
        ‹
      </button>
      <div className="analytics-date__field">
        <input
          ref={input}
          type="date"
          min={first}
          max={today}
          value={day}
          aria-label={tr('Дата отчёта по UTC')}
          tabIndex={nativeField ? 0 : -1}
          aria-hidden={!nativeField}
          onChange={(event) => {
            if (isReportDay(event.currentTarget.value, today)) choose(event.currentTarget.value);
          }}
        />
        {!nativeField && (
          <button
            type="button"
            className="btn"
            aria-label={`${tr('Дата отчёта по UTC')} · ${label}`}
            onClick={() => {
              // The browser's numeric date format can disagree with the interface language.
              try {
                input.current!.showPicker();
              } catch {
                setNativeField(true);
              }
            }}
          >
            <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true">
              <rect x="3" y="5" width="18" height="16" rx="2" />
              <path d="M7 3v4m10-4v4M3 10h18" />
            </svg>
            <time dateTime={day}>{label}</time>
          </button>
        )}
      </div>
      <button
        type="button"
        className="btn"
        aria-label={tr('Следующий день')}
        disabled={day === today}
        onClick={() => choose(shiftDay(day, 1))}
      >
        ›
      </button>
      {day !== today && (
        <button type="button" className="btn" onClick={() => choose(today)}>
          {tr('Сегодня')}
        </button>
      )}
    </div>
  );
}

function Dashboard() {
  useEffect(() => {
    const original = document.title;
    document.title = tr('Аналитика платформы');
    return () => {
      document.title = original;
    };
  }, []);
  const [selection, setSelection] = useState<Selection>({ days: 30 });
  const [project, setProject] = useState<AnalyticsProject>('stereometry');
  const { state, refresh } = useReport(selection);
  const heading = useRef<HTMLHeadingElement>(null);
  if (state.kind === 'forbidden') return <main className="analytics-page" aria-busy="true" />;
  // A refresh can keep the last snapshot. A different date must never label that snapshot.
  const report = state.report && matches(state.report, selection) ? state.report : undefined;
  const selected = state.report?.projects.find((item) => item.project === project);
  const today = state.report?.generatedAt.slice(0, 10);
  const choose = (day: string) => setSelection({ days: 1, date: day === today ? undefined : day });
  const loading = state.kind === 'loading';
  return (
    <main className="analytics-page" data-project={project} aria-busy={loading}>
      <header className="analytics-header">
        <h1 ref={heading} tabIndex={-1}>
          {tr('Аналитика платформы')}
        </h1>
        <div className="analytics-header__actions">
          <button type="button" className="btn" disabled={loading} onClick={refresh}>
            <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M20 11a8 8 0 1 0-2 6M20 4v7h-7" />
            </svg>
            {tr('Обновить')}
          </button>
          <a className="btn btn--ghost" href={`${location.pathname}${location.search}`}>
            {tr('К стереометрии')} <span aria-hidden="true">→</span>
          </a>
        </div>
      </header>
      <div className="analytics-toolbar">
        <ProjectPicker report={report} project={project} select={setProject} />
        <div className="analytics-switch analytics-periods" role="group" aria-label={tr('Период')}>
          {ANALYTICS_PERIODS.map((period) => (
            <button type="button" key={period} aria-pressed={selection.days === period} onClick={() => setSelection({ days: period })}>
              {periodLabel(period)}
            </button>
          ))}
        </div>
      </div>
      {today && (
        <div className="analytics-calendar">
          {selection.days === 1 && <DayPicker day={selection.date ?? today} today={today} choose={choose} />}
          {report && (
            <span aria-live="polite">
              {report.days > 1 && <>{rangeLabel(report.range)} · </>}
              {report.range.to === today
                ? tr('Сегодня до {{0}} UTC', [time.format(new Date(report.generatedAt))])
                : tr('Полные сутки по UTC')}
            </span>
          )}
        </div>
      )}
      {state.kind === 'error' && (
        <div className="analytics-notice" role="alert">
          {tr('Не удалось получить статистику.')}{' '}
          <button type="button" className="btn" onClick={refresh}>
            {tr('Повторить')}
          </button>
        </div>
      )}
      {loading && !report && (
        <p className="analytics-notice" role="status">
          {tr('Загрузка статистики…')}
        </p>
      )}
      <section
        id="analytics-project-detail"
        hidden={!report}
        className="analytics-detail"
        key={project}
        aria-labelledby="analytics-project-title"
      >
        <h2 id="analytics-project-title" className="sr-only">
          {PROJECT_LABEL[project]}
        </h2>
        {state.report &&
          selected &&
          today &&
          (!hasCoverage(selected, state.report.range.to) ? (
            <p className="analytics-notice">
              {selected.visitorsFrom === null ? tr('Сбор данных по этому проекту ещё не начался.') : tr('Нет данных за период')}
            </p>
          ) : (
            <>
              <DailyReport
                report={selected}
                range={state.report.range}
                days={state.report.days}
                today={today}
                chooseDay={(day) => {
                  choose(day);
                  heading.current?.focus({ preventScroll: true });
                  window.scrollTo(0, 0);
                }}
              />
              <ReportDetails report={selected} range={state.report.range} days={state.report.days} />
            </>
          ))}
      </section>
    </main>
  );
}

export function AnalyticsPage(): ReactNode {
  useEffect(() => {
    if (!authAvailable) returnToWorkspace();
  }, []);
  // The shared session may have started in Motion since Stereometry last checked it.
  return authAvailable ? <Dashboard /> : <main className="analytics-page" aria-busy="true" />;
}
