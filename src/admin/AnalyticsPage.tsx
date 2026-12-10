import { type ReactNode, useEffect, useState } from 'react';

import {
  ANALYTICS_PERIODS,
  ANALYTICS_PROJECTS,
  type AnalyticsDays,
  type AnalyticsProject,
  type AnalyticsReport,
  type BrowsersByLanguage,
  type ComparedValue,
  type DayRange,
  type ProjectReport,
  type UsageEvent,
} from '../analytics/contract';
import { markOperatorBrowser } from '../app/telemetry';
import { authAvailable, reportSignedOut } from '../auth/authService';
import { CLOUD_API_BASE } from '../cloud/config';
import { appLocale } from '../i18n/locale';
import { tr } from '../i18n/messages';
import { groupPlaces } from './geography';
import './analytics.css';

const PROJECT_LABEL: Record<AnalyticsProject, string> = {
  stereometry: tr('Стереометрия'),
  motion: tr('Движение и работа'),
};

const EVENT_LABEL: Record<UsageEvent, string> = {
  'application-opened': tr('Посещения приложения'),
  'scene-edited': tr('Страницы с правками'),
  'solution-prepared': tr('Подготовка разборов'),
  'share-created': tr('Создание ссылок'),
  'guide-started': tr('Начало практического знакомства'),
  'guide-completed': tr('Первый шаг разбора в знакомстве'),
  'guide-workspace-opened': tr('Переход из знакомства в рабочую область'),
  'playback-started': tr('Запуск анимации'),
};

const LANGUAGE_LABEL = { ru: tr('Русский'), en: tr('Английский') };

const locale = appLocale();
const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
const dayFormat = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' });
const numberFormat = new Intl.NumberFormat(locale);
const signed = new Intl.NumberFormat(locale, { signDisplay: 'exceptZero' });
const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 });
const signedPercent = new Intl.NumberFormat(locale, { style: 'percent', signDisplay: 'exceptZero', maximumFractionDigits: 0 });

function date(day: string): Date {
  return new Date(`${day}T00:00:00Z`);
}

function rangeLabel(range: DayRange): string {
  return dateFormat.formatRange(date(range.from), date(range.to));
}

function count(value: number | null | undefined): string {
  return value == null ? '—' : numberFormat.format(value);
}

function change(value: ComparedValue<unknown>): string {
  if (value.previous === null) return '—';
  const difference = value.current - value.previous;
  return difference !== 0 && value.previous !== 0
    ? `${signed.format(difference)} (${signedPercent.format(difference / value.previous)})`
    : signed.format(difference);
}

function available(from: string | null, day: string): boolean {
  return from !== null && from <= day;
}

function ProjectPicker({
  report,
  project,
  select,
}: {
  report: AnalyticsReport;
  project: AnalyticsProject;
  select: (project: AnalyticsProject) => void;
}) {
  return (
    <div className="analytics-projects" role="group" aria-label={tr('Проекты')}>
      {report.projects.map((entry) => (
        <button
          type="button"
          className="analytics-project"
          data-project={entry.project}
          key={entry.project}
          aria-pressed={project === entry.project}
          aria-controls="analytics-project-detail"
          onClick={() => select(entry.project)}
        >
          <span className="analytics-project__title">{PROJECT_LABEL[entry.project]}</span>
          <strong>
            {count(
              available(entry.visitorsFrom, report.range.to)
                ? entry.visitorWindows.find((item) => item.days === report.days)?.visitors
                : null,
            )}
          </strong>
          <span>{tr('Уникальные браузеры')}</span>
        </button>
      ))}
    </div>
  );
}

function ActionsTable({ report, range }: { report: ProjectReport; range: DayRange }) {
  const start = report.actions[0]?.browsersFrom ?? null;
  const commonStart = start !== null && report.actions.every((action) => action.browsersFrom === start) ? start : null;
  return (
    <div className="analytics-table-wrap">
      <table>
        <caption>{tr('Действия за выбранный период')}</caption>
        <thead>
          <tr>
            <th scope="col">{tr('Действие')}</th>
            <th scope="col">{tr('События')}</th>
            <th scope="col">{tr('Уникальные браузеры')}</th>
          </tr>
        </thead>
        <tbody>
          {report.actions.map((action) => (
            <tr key={action.event}>
              <th scope="row">{EVENT_LABEL[action.event]}</th>
              <td>{count(available(action.countsFrom, range.to) ? action.count : null)}</td>
              <td>
                {count(action.browsers)}
                {commonStart === null && action.browsersFrom !== null && action.browsersFrom > range.from && (
                  <small>{tr('с {{0}}', [dateFormat.format(date(action.browsersFrom))])}</small>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="analytics-note">
        {commonStart !== null && commonStart > range.from && (
          <> {tr('Учёт браузеров по действиям начался {{0}}.', [dateFormat.format(date(commonStart))])} </>
        )}
        {tr(
          'Для каждого действия браузер учитывается один раз за период. При запрете локального хранилища учитывается только событие. Тире означает, что данных нет.',
        )}
      </p>
    </div>
  );
}

function AudienceTrend({ report, range, days }: { report: ProjectReport; range: DayRange; days: AnalyticsDays }) {
  const visitorsByDay = new Map(report.dailyVisitors.map((row) => [row.day, row.visitors]));
  const max = Math.max(1, ...visitorsByDay.values());
  const day = date(range.from);
  const bars = Array.from({ length: days }, () => {
    const key = day.toISOString().slice(0, 10);
    day.setUTCDate(day.getUTCDate() + 1);
    return { key, visitors: visitorsByDay.get(key) ?? 0 };
  });
  return (
    <section className="analytics-trend" aria-labelledby="analytics-trend-title">
      <h3 id="analytics-trend-title">{tr('Браузеры по дням')}</h3>
      <div className="analytics-trend__bars" aria-hidden="true">
        {bars.map(({ key, visitors }) => (
          <div
            className="analytics-trend__column"
            key={key}
            data-unavailable={!available(report.visitorsFrom, key)}
            title={`${dayFormat.format(date(key))} · ${available(report.visitorsFrom, key) ? count(visitors) : '—'}`}
          >
            <span style={{ height: `${(100 * visitors) / max}%` }} />
          </div>
        ))}
      </div>
      <div className="analytics-trend__labels">
        <span>{dayFormat.format(date(range.from))}</span>
        <span>{dayFormat.format(date(range.to))}</span>
      </div>
      <dl className="analytics-trend__windows">
        {report.visitorWindows.map((window) => (
          <div key={window.days}>
            <dt>{tr('{{0}} дней', [window.days])}</dt>
            <dd>{count(window.visitors)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function ComparisonTable({ report }: { report: ProjectReport }) {
  const { comparison } = report;
  return (
    <div className="analytics-table-wrap">
      <table>
        <thead>
          <tr>
            <th scope="col">{tr('Показатель')}</th>
            <th scope="col">{rangeLabel(comparison.current)}</th>
            <th scope="col">{rangeLabel(comparison.previous)}</th>
            <th scope="col">{tr('Изменение')}</th>
          </tr>
        </thead>
        <tbody>
          {comparison.values.map((value) => {
            const from =
              value.metric === 'visitors'
                ? report.visitorsFrom
                : (report.actions.find((action) => action.event === value.metric)?.countsFrom ?? null);
            return (
              <tr key={value.metric}>
                <th scope="row">{value.metric === 'visitors' ? tr('Уникальные браузеры') : EVENT_LABEL[value.metric]}</th>
                <td>{count(available(from, comparison.current.to) ? value.current : null)}</td>
                <td>{count(value.previous)}</td>
                <td>{change(value)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="analytics-note">
        {tr('Сравниваются полные сутки по UTC. Изменение показывается, если данные собирались весь предыдущий период.')}
        {!comparison.values.some(({ metric }) => metric === 'visitors') && (
          <> {tr('Отметок браузеров хватает для сравнения за 7 и 30 дней.')}</>
        )}
      </p>
    </div>
  );
}

function DailyTable({ report }: { report: ProjectReport }) {
  const byDay = new Map<string, { visitors: number; events: Map<UsageEvent, number> }>();
  for (const row of report.dailyVisitors) byDay.set(row.day, { visitors: row.visitors, events: new Map() });
  for (const row of report.rows) {
    const entry = byDay.get(row.day) ?? { visitors: 0, events: new Map() };
    entry.events.set(row.event, Number(row.count));
    byDay.set(row.day, entry);
  }
  if (byDay.size === 0) return <p className="analytics-note">{tr('За этот период событий пока нет.')}</p>;
  return (
    <div className="analytics-table-wrap" tabIndex={0} role="region" aria-label={tr('Ежедневные итоги')}>
      <table>
        <thead>
          <tr>
            <th scope="col">{tr('Дата')}</th>
            <th scope="col">{tr('Браузеры')}</th>
            {report.actions.map(({ event }) => (
              <th scope="col" key={event}>
                {EVENT_LABEL[event]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {[...byDay]
            .sort(([left], [right]) => right.localeCompare(left))
            .map(([day, entry]) => (
              <tr key={day}>
                <th scope="row">{dayFormat.format(date(day))}</th>
                <td>{count(available(report.visitorsFrom, day) ? entry.visitors : null)}</td>
                {report.actions.map(({ event, countsFrom }) => (
                  <td key={event}>{count(available(countsFrom, day) ? (entry.events.get(event) ?? 0) : null)}</td>
                ))}
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  );
}

function PlacesTable({ report }: { report: ProjectReport }): ReactNode {
  const groups = groupPlaces(report.places);
  const visitors = groups.reduce((sum, group) => sum + group.visitors, 0);
  if (visitors === 0) return <p className="analytics-note">{tr('За этот период данных о браузерах пока нет.')}</p>;
  return (
    <div className="analytics-table-wrap">
      <table>
        <thead>
          <tr>
            <th scope="col">{tr('Страна и регион')}</th>
            <th scope="col">{tr('Браузеры')}</th>
            <th scope="col">{tr('Доля')}</th>
          </tr>
        </thead>
        <tbody>
          {groups.flatMap((group) => [
            <tr key={group.country ?? 'unknown'}>
              <th scope="row">{group.label}</th>
              <td>{count(group.visitors)}</td>
              <td>{percent.format(group.visitors / visitors)}</td>
            </tr>,
            ...(group.regions.some(({ label }) => label !== null)
              ? group.regions.map((region) => (
                  <tr key={`${group.country}-${region.label ?? 'unknown'}`} className="analytics-places__region">
                    <th scope="row">{region.label ?? tr('Регион не определён')}</th>
                    <td>{count(region.visitors)}</td>
                    <td>{percent.format(region.visitors / visitors)}</td>
                  </tr>
                ))
              : []),
          ])}
        </tbody>
      </table>
      <p className="analytics-note">
        {tr('Каждый браузер отнесён к последнему известному месту за выбранный период.')}{' '}
        <a href="https://db-ip.com" target="_blank" rel="noreferrer">
          IP Geolocation by DB-IP
        </a>
        , CC BY 4.0.
      </p>
    </div>
  );
}

function OpeningLanguagesTable({ rows }: { rows: readonly BrowsersByLanguage[] }) {
  if (rows.length === 0) return <p className="analytics-note">{tr('За этот период нет данных о языке при открытии.')}</p>;
  const browsers = rows.reduce((total, row) => total + row.browsers, 0);
  return (
    <div className="analytics-table-wrap">
      <table>
        <caption>{tr('Язык при открытии')}</caption>
        <thead>
          <tr>
            <th scope="col">{tr('Язык интерфейса')}</th>
            <th scope="col">{tr('Уникальные браузеры')}</th>
            <th scope="col">{tr('Доля')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ locale, browsers: total }) => (
            <tr key={locale ?? 'unrecorded'}>
              <th scope="row">{locale === null ? tr('Язык не записан') : LANGUAGE_LABEL[locale]}</th>
              <td>{count(total)}</td>
              <td>{percent.format(total / browsers)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="analytics-note">
        {tr('Каждый браузер учитывается один раз по последнему записанному языку открытия за выбранный период.')}
      </p>
    </div>
  );
}

function ProjectDetails({ report, range, days }: { report: ProjectReport; range: DayRange; days: AnalyticsDays }) {
  const { historical, languages } = report;
  return (
    <section
      id="analytics-project-detail"
      className="analytics-detail"
      data-project={report.project}
      aria-labelledby="analytics-project-title"
    >
      <h2 id="analytics-project-title" className="sr-only">
        {PROJECT_LABEL[report.project]}
      </h2>
      {report.visitorsFrom === null ? (
        <p className="analytics-notice">{tr('Сбор данных по этому проекту ещё не начался.')}</p>
      ) : (
        <div className="analytics-detail__overview">
          <ActionsTable report={report} range={range} />
          <AudienceTrend report={report} range={range} days={days} />
        </div>
      )}
      <details>
        <summary>{tr('Сравнение с предыдущим периодом')}</summary>
        <ComparisonTable report={report} />
      </details>
      <details>
        <summary>{tr('Ежедневные итоги')}</summary>
        <DailyTable report={report} />
      </details>
      {languages && (
        <details>
          <summary>{tr('Язык интерфейса')}</summary>
          <OpeningLanguagesTable rows={languages.openings} />
          <dl className="analytics-history">
            <div>
              <dt>{tr('Браузеры, сменившие язык вручную')}</dt>
              <dd>{count(languages.changedBrowsers)}</dd>
            </div>
          </dl>
        </details>
      )}
      <details>
        <summary>{tr('География браузеров')}</summary>
        <PlacesTable report={report} />
      </details>
      {historical && (historical.edits > 0 || historical.solutions > 0 || historical.shares > 0) && (
        <details>
          <summary>{tr('Исторические счётчики')}</summary>
          <dl className="analytics-history">
            <div>
              <dt>{tr('Страницы с изменениями рабочей задачи')}</dt>
              <dd>{count(historical.edits)}</dd>
            </div>
            <div>
              <dt>{EVENT_LABEL['solution-prepared']}</dt>
              <dd>{count(historical.solutions)}</dd>
            </div>
            <div>
              <dt>{EVENT_LABEL['share-created']}</dt>
              <dd>{count(historical.shares)}</dd>
            </div>
          </dl>
          <p className="analytics-note">
            {tr(
              'Прежняя версия считала каждое из этих событий один раз на открытую страницу за сутки. Счётчик правок учитывал и изменения сохранённых настроек задачи.',
            )}
          </p>
        </details>
      )}
    </section>
  );
}

type ReportState = { kind: 'loading' | 'ready' | 'error'; report?: AnalyticsReport } | { kind: 'forbidden' };

function returnToWorkspace(): void {
  location.replace(`${location.pathname}${location.search}`);
}

function Dashboard() {
  const [days, setDays] = useState<AnalyticsDays>(30);
  const [project, setProject] = useState<AnalyticsProject>('stereometry');
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState<ReportState>({ kind: 'loading' });
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setState((current) => ({ kind: 'loading', report: 'report' in current ? current.report : undefined }));
    async function load() {
      const response = await fetch(`${CLOUD_API_BASE}/admin/telemetry/projects?days=${days}`, {
        credentials: 'same-origin',
        headers: { accept: 'application/json' },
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
      if (report.days !== days || !ANALYTICS_PROJECTS.every((id) => report.projects.some((item) => item.project === id))) {
        throw new Error('Invalid analytics report');
      }
      markOperatorBrowser();
      setState({ kind: 'ready', report });
    }
    void load().catch(() => {
      if (!signal.aborted) setState((current) => ({ kind: 'error', report: 'report' in current ? current.report : undefined }));
    });
    return () => controller.abort();
  }, [days, retry]);

  if (state.kind === 'forbidden') return <main className="analytics-page" aria-busy="true" />;
  const report = state.report;
  const selected = report?.projects.find((item) => item.project === project);
  return (
    <main className="analytics-page" aria-busy={state.kind === 'loading'}>
      <header className="analytics-header">
        <h1>{tr('Аналитика платформы')}</h1>
        <a className="btn" href={`${location.pathname}${location.search}`}>
          {tr('К стереометрии')}
        </a>
      </header>
      <div className="analytics-toolbar">
        <div className="analytics-periods" role="group" aria-label={tr('Период')}>
          {ANALYTICS_PERIODS.map((period) => (
            <button type="button" key={period} className="btn" aria-pressed={days === period} onClick={() => setDays(period)}>
              {tr('{{0}} дней', [period])}
            </button>
          ))}
        </div>
        {report && <span className="analytics-calendar">{rangeLabel(report.range)} · UTC</span>}
      </div>
      {state.kind === 'error' && (
        <div className="analytics-notice" role="alert">
          {tr('Не удалось получить статистику.')}{' '}
          <button type="button" className="btn" onClick={() => setRetry((value) => value + 1)}>
            {tr('Повторить')}
          </button>
        </div>
      )}
      {state.kind === 'loading' && !report && (
        <p className="analytics-notice" role="status">
          {tr('Загрузка статистики…')}
        </p>
      )}
      {report && selected && (
        <>
          <ProjectPicker report={report} project={project} select={setProject} />
          <ProjectDetails key={selected.project} report={selected} range={report.range} days={report.days} />
          <p className="analytics-footer">
            {tr(
              'Браузеры считаются отдельно для каждого проекта по случайной отметке. Отметка меняется при очистке данных сайта или смене браузера. Аккаунты в статистике не используются.',
            )}
          </p>
        </>
      )}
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
