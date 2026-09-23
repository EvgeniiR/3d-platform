import { type ReactNode, useEffect, useMemo, useState } from 'react';

import { useAuth } from '../auth/useAuth';
import { reportSignedOut } from '../auth/authService';
import { CLOUD_API_BASE } from '../cloud/config';
import { markOperatorBrowser } from '../app/telemetry';
import { groupPlaces, type Place } from './geography';

const EVENTS = ['application-opened', 'scene-edited', 'solution-prepared', 'share-created'] as const;
type EventCode = (typeof EVENTS)[number];

const EVENT_LABEL: Record<EventCode, string> = {
  'application-opened': 'Открытия приложения',
  'scene-edited': 'Изменения чертежа',
  'solution-prepared': 'Подготовка решения',
  'share-created': 'Создание ссылок',
};

const PERIODS = [7, 30, 90] as const;
const WINDOW_LABEL: Readonly<Record<number, string>> = { 7: 'Неделя', 30: 'Месяц', 90: '3 месяца' };

interface ReportRow { day: string; event: EventCode; count: string }
interface VisitorWindow { days: number; visitors: number }
interface DailyVisitors { day: string; visitors: number }
type ComparedMetric = 'visitors' | EventCode;
interface ComparedValue { metric: ComparedMetric; current: number; previous: number | null }
interface DayRange { from: string; to: string }
interface Comparison { current: DayRange; previous: DayRange; values: ComparedValue[] }
interface Report {
  days: number;
  rows: ReportRow[];
  visitorWindows: VisitorWindow[];
  dailyVisitors: DailyVisitors[];
  places: Place[];
  comparison: Comparison;
}

type PageState =
  | { kind: 'loading'; previous: Report | null }
  | { kind: 'ready'; report: Report }
  | { kind: 'forbidden' }
  | { kind: 'error' };

function isEvent(value: unknown): value is EventCode {
  return typeof value === 'string' && (EVENTS as readonly string[]).includes(value);
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function parseList<T>(value: unknown, item: (raw: Record<string, unknown>) => T | null): T[] | null {
  if (!Array.isArray(value)) return null;
  const parsed: T[] = [];
  for (const raw of value) {
    const entry = isRecord(raw) ? item(raw) : null;
    if (entry === null) return null;
    parsed.push(entry);
  }
  return parsed;
}

function parseRange(value: unknown): DayRange | null {
  return isRecord(value) && typeof value.from === 'string' && typeof value.to === 'string' ? { from: value.from, to: value.to } : null;
}

function parseComparison(value: unknown): Comparison | null {
  if (!isRecord(value)) return null;
  const current = parseRange(value.current);
  const previous = parseRange(value.previous);
  const values = parseList<ComparedValue>(value.values, (row) => (
    (row.metric === 'visitors' || isEvent(row.metric)) && isCount(row.current) && (row.previous === null || isCount(row.previous))
      ? { metric: row.metric, current: row.current, previous: row.previous } : null));
  return current && previous && values ? { current, previous, values } : null;
}

function parseReport(value: unknown): Report | null {
  if (!isRecord(value) || !isCount(value.days)) return null;
  const rows = parseList<ReportRow>(value.rows, (row) => (
    typeof row.day === 'string' && isEvent(row.event) && typeof row.count === 'string' && /^\d+$/.test(row.count)
      ? { day: row.day, event: row.event, count: row.count } : null));
  const visitorWindows = parseList<VisitorWindow>(value.visitorWindows, (row) => (
    isCount(row.days) && isCount(row.visitors) ? { days: row.days, visitors: row.visitors } : null));
  const dailyVisitors = parseList<DailyVisitors>(value.dailyVisitors, (row) => (
    typeof row.day === 'string' && isCount(row.visitors) ? { day: row.day, visitors: row.visitors } : null));
  const places = parseList<Place>(value.places, (row) => (
    (row.country === null || (typeof row.country === 'string' && /^[A-Z]{2}$/.test(row.country)))
    && (row.region === null || typeof row.region === 'string') && isCount(row.visitors)
      ? { country: row.country, region: row.region, visitors: row.visitors } : null));
  const comparison = parseComparison(value.comparison);
  if (!rows || !visitorWindows || !dailyVisitors || !places || !comparison) return null;
  return { days: value.days, rows, visitorWindows, dailyVisitors, places, comparison };
}

function dateLabel(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? day : new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(date);
}

function total(value: readonly ReportRow[], event: EventCode): number {
  return value.filter((row) => row.event === event).reduce((sum, row) => sum + Number(row.count), 0);
}

function count(value: number): string {
  return value.toLocaleString('ru-RU');
}

function share(part: number, whole: number): string {
  if (whole === 0) return '—';
  const ratio = part / whole;
  return ratio > 0 && ratio < 0.01 ? '<1\u00a0%' : new Intl.NumberFormat('ru-RU', { style: 'percent', maximumFractionDigits: 0 }).format(ratio);
}

function dayPhrase(days: number): string {
  return `за ${days} дней`;
}

function rangeLabel(range: DayRange): string {
  return `${dateLabel(range.from)} – ${dateLabel(range.to)}`;
}

const signed = new Intl.NumberFormat('ru-RU', { signDisplay: 'exceptZero' });
const signedPercent = new Intl.NumberFormat('ru-RU', { style: 'percent', signDisplay: 'exceptZero', maximumFractionDigits: 0 });

function change(value: ComparedValue): string {
  if (value.previous === null) return 'нет данных';
  const difference = value.current - value.previous;
  if (difference === 0) return 'без изменений';
  if (value.previous === 0) return signed.format(difference);
  return `${signed.format(difference)} (${signedPercent.format(difference / value.previous)})`;
}

function VisitorsSection({ report }: { report: Report }): ReactNode {
  return <section aria-labelledby="analytics-visitors">
    <h2 id="analytics-visitors" className="analytics-page__section-title">Уникальные браузеры</h2>
    <div className="analytics-cards">
      {report.visitorWindows.map((item) => <section className="analytics-card analytics-card--visitors" key={item.days}>
        <h3>{WINDOW_LABEL[item.days] ?? `${item.days} дней`}</h3>
        <strong>{count(item.visitors)}</strong>
        <span>{dayPhrase(item.days)}, включая сегодня</span>
      </section>)}
    </div>
  </section>;
}

function ComparisonTable({ report }: { report: Report }): ReactNode {
  const { comparison, days } = report;
  const visitorsCompared = comparison.values.some((value) => value.metric === 'visitors');
  return <div className="analytics-table-wrap analytics-table-wrap--compare">
    <table>
      <caption>Сравнение с предыдущим периодом</caption>
      <thead><tr>
        <th scope="col">Показатель</th>
        <th scope="col">Последние {days} дней<br />{rangeLabel(comparison.current)}</th>
        <th scope="col">{days} дней до них<br />{rangeLabel(comparison.previous)}</th>
        <th scope="col">Изменение</th>
      </tr></thead>
      <tbody>{comparison.values.map((value) => <tr key={value.metric}>
        <th scope="row">{value.metric === 'visitors' ? 'Браузеры' : EVENT_LABEL[value.metric]}</th>
        <td>{count(value.current)}</td>
        <td>{value.previous === null ? '—' : count(value.previous)}</td>
        <td>{change(value)}</td>
      </tr>)}</tbody>
    </table>
    <p className="analytics-table-wrap__note">
      Сравниваются только полные сутки по UTC: сегодняшние ещё не закончились и не входят ни в один
      из периодов. «Нет данных» — предыдущий период начался раньше, чем статистика стала собираться
      в нынешнем виде.{visitorsCompared ? null : ' Браузеры за 90 дней не сравниваются: их отметки хранятся только 90 дней.'}
    </p>
  </div>;
}

function PlacesTable({ report }: { report: Report }): ReactNode {
  const groups = useMemo(() => groupPlaces(report.places), [report.places]);
  const visitors = groups.reduce((sum, group) => sum + group.visitors, 0);
  if (groups.length === 0) return null;
  return <div className="analytics-table-wrap analytics-table-wrap--places">
    <table>
      <caption>География браузеров {dayPhrase(report.days)}</caption>
      <thead><tr><th scope="col">Страна и регион</th><th scope="col">Браузеры</th><th scope="col">Доля</th></tr></thead>
      <tbody>{groups.flatMap((group) => [
        <tr key={`country-${group.country ?? 'unknown'}`} className="analytics-places__country">
          <th scope="row">{group.label}</th><td>{count(group.visitors)}</td><td>{share(group.visitors, visitors)}</td>
        </tr>,
        ...(group.regions.some((region) => region.label !== null) ? group.regions.map((region) => (
          <tr key={`region-${group.country ?? 'unknown'}-${region.label ?? 'unknown'}`} className="analytics-places__region">
            <th scope="row">{region.label ?? 'Регион не определён'}</th><td>{count(region.visitors)}</td><td>{share(region.visitors, visitors)}</td>
          </tr>
        )) : []),
      ])}</tbody>
    </table>
    <p className="analytics-table-wrap__note">
      Каждый браузер учтён один раз — по последнему месту, где его видели за период. Место
      определяется по IP-адресу, поэтому через VPN видна страна VPN-сервера. Данные о местоположении —{' '}
      <a href="https://db-ip.com" target="_blank" rel="noreferrer">IP Geolocation by DB-IP</a>, CC BY 4.0.
    </p>
  </div>;
}

export function AnalyticsPage(): ReactNode {
  const auth = useAuth();
  const [days, setDays] = useState(30);
  const [state, setState] = useState<PageState>({ kind: 'loading', previous: null });

  useEffect(() => {
    if (auth.status === 'signed-out' || auth.status === 'unavailable' || state.kind === 'forbidden') {
      location.replace(`${location.pathname}${location.search}`);
    }
  }, [auth.status, state.kind]);

  useEffect(() => {
    if (auth.status !== 'signed-in') return;
    let active = true;
    // The previous report stays on screen while another period loads, instead of a blank page.
    setState((current) => ({ kind: 'loading', previous: current.kind === 'ready' ? current.report : current.kind === 'loading' ? current.previous : null }));
    void fetch(`${CLOUD_API_BASE}/admin/telemetry?days=${days}`, {
      credentials: 'same-origin', headers: { accept: 'application/json' }, cache: 'no-store',
    }).then(async (response) => {
      if (!active) return;
      if (response.status === 401) { reportSignedOut(); setState({ kind: 'forbidden' }); return; }
      if (response.status === 404 || response.status === 403) { setState({ kind: 'forbidden' }); return; }
      const report = response.ok ? parseReport(await response.json().catch(() => null)) : null;
      // Only the operator ever receives a report, so this browser is theirs to leave uncounted.
      if (report) markOperatorBrowser();
      setState(report ? { kind: 'ready', report } : { kind: 'error' });
    }).catch(() => { if (active) setState({ kind: 'error' }); });
    return () => { active = false; };
  }, [auth.status, days]);

  const report = state.kind === 'ready' ? state.report : state.kind === 'loading' ? state.previous : null;

  const grouped = useMemo(() => {
    if (report === null) return [];
    const empty = (): Record<EventCode, number> => ({ 'application-opened': 0, 'scene-edited': 0, 'solution-prepared': 0, 'share-created': 0 });
    const byDay = new Map<string, { values: Record<EventCode, number>; visitors: number }>();
    for (const row of report.rows) {
      const entry = byDay.get(row.day) ?? { values: empty(), visitors: 0 };
      entry.values[row.event] += Number(row.count);
      byDay.set(row.day, entry);
    }
    for (const row of report.dailyVisitors) {
      const entry = byDay.get(row.day) ?? { values: empty(), visitors: 0 };
      entry.visitors = row.visitors;
      byDay.set(row.day, entry);
    }
    return [...byDay]
      .sort(([left], [right]) => right.localeCompare(left))
      .map(([day, entry]) => ({ day, ...entry, total: EVENTS.reduce((sum, event) => sum + entry.values[event], 0) }));
  }, [report]);

  if (auth.status !== 'signed-in' || state.kind === 'forbidden' || (state.kind === 'loading' && report === null)) {
    return <main className="analytics-page" aria-busy="true" />;
  }

  return <main className="analytics-page" aria-busy={state.kind === 'loading'}>
    <header className="analytics-page__header">
      <div>
        <p className="analytics-page__eyebrow">Служебная статистика</p>
        <h1>Использование площадки</h1>
        <p>В отчёте нет IP-адресов и аккаунтов. Считаются браузеры, а не люди: у каждого есть случайная отметка, которую сервер хранит только в виде хэша. Учитель, открывший площадку дома и на интерактивной доске, — это два браузера; ученики, открывшие ссылку, тоже учитываются. Роботы не учитываются, этот браузер — тоже, с тех пор как в нём открыта статистика. Страна и регион определяются по IP-адресу в момент посещения; сам адрес не сохраняется. Сутки считаются по UTC.</p>
      </div>
      <a className="btn" href={location.pathname}>К площадке</a>
    </header>
    {state.kind === 'error' ? <p className="analytics-page__notice" role="alert">Не удалось получить статистику. Попробуйте обновить страницу.</p> : null}
    {report ? <VisitorsSection report={report} /> : null}
    <section aria-labelledby="analytics-period">
      <div className="analytics-page__period">
        <h2 id="analytics-period">Период</h2>
        {PERIODS.map((value) => <button type="button" key={value} className="btn" aria-pressed={days === value} onClick={() => setDays(value)}>{value} дней</button>)}
      </div>
      {report ? <>
        <div className="analytics-cards">{EVENTS.map((event) => <section className="analytics-card" key={event}>
          <h3>{EVENT_LABEL[event]}</h3><strong>{count(total(report.rows, event))}</strong><span>{dayPhrase(report.days)}</span>
        </section>)}</div>
        <ComparisonTable report={report} />
        {grouped.length === 0 ? <p className="analytics-page__notice">За этот период событий пока нет.</p> : <>
          <div className="analytics-table-wrap">
            <table>
              <caption>Ежедневные итоги</caption>
              <thead><tr><th scope="col">Дата</th><th scope="col">Браузеры</th>{EVENTS.map((event) => <th scope="col" key={event}>{EVENT_LABEL[event]}</th>)}<th scope="col">Всего событий</th></tr></thead>
              <tbody>{grouped.map((row) => <tr key={row.day}>
                <th scope="row">{dateLabel(row.day)}</th>
                <td className="analytics-table__visitors">{count(row.visitors)}</td>
                {EVENTS.map((event) => <td key={event}>{count(row.values[event])}</td>)}
                <td>{count(row.total)}</td>
              </tr>)}</tbody>
            </table>
          </div>
          <PlacesTable report={report} />
        </>}
      </> : null}
    </section>
  </main>;
}
