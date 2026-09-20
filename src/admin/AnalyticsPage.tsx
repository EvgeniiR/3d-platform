import { type ReactNode, useEffect, useMemo, useState } from 'react';

import { useAuth } from '../auth/useAuth';
import { reportSignedOut } from '../auth/authService';
import { CLOUD_API_BASE } from '../cloud/config';

const EVENTS = ['application-opened', 'scene-edited', 'solution-prepared', 'share-created'] as const;
type EventCode = (typeof EVENTS)[number];

const EVENT_LABEL: Record<EventCode, string> = {
  'application-opened': 'Открытия приложения',
  'scene-edited': 'Изменения чертежа',
  'solution-prepared': 'Подготовка решения',
  'share-created': 'Создание ссылок',
};

interface ReportRow { day: string; event: EventCode; count: string }
interface Report { days: number; rows: ReportRow[]; activeBrowsers: number }

type PageState =
  | { kind: 'loading' }
  | { kind: 'ready'; report: Report }
  | { kind: 'forbidden' }
  | { kind: 'error' };

function isEvent(value: unknown): value is EventCode {
  return typeof value === 'string' && (EVENTS as readonly string[]).includes(value);
}

function parseReport(value: unknown): Report | null {
  if (typeof value !== 'object' || value === null) return null;
  const raw = value as { days?: unknown; rows?: unknown; activeBrowsers?: unknown };
  if (typeof raw.days !== 'number' || !Number.isInteger(raw.days) || typeof raw.activeBrowsers !== 'number'
    || !Number.isInteger(raw.activeBrowsers) || raw.activeBrowsers < 0 || !Array.isArray(raw.rows)) return null;
  const rows: ReportRow[] = [];
  for (const item of raw.rows) {
    if (typeof item !== 'object' || item === null) return null;
    const row = item as { day?: unknown; event?: unknown; count?: unknown };
    if (typeof row.day !== 'string' || !isEvent(row.event) || typeof row.count !== 'string' || !/^\d+$/.test(row.count)) return null;
    rows.push({ day: row.day, event: row.event, count: row.count });
  }
  return { days: raw.days, rows, activeBrowsers: raw.activeBrowsers };
}

function dateLabel(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? day : new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short' }).format(date);
}

function total(value: readonly ReportRow[], event: EventCode): number {
  return value.filter((row) => row.event === event).reduce((sum, row) => sum + Number(row.count), 0);
}

export function AnalyticsPage(): ReactNode {
  const auth = useAuth();
  const [days, setDays] = useState(30);
  const [state, setState] = useState<PageState>({ kind: 'loading' });

  useEffect(() => {
    if (auth.status === 'signed-out' || auth.status === 'unavailable' || state.kind === 'forbidden') {
      location.replace(`${location.pathname}${location.search}`);
    }
  }, [auth.status, state.kind]);

  useEffect(() => {
    if (auth.status !== 'signed-in') return;
    let active = true;
    setState({ kind: 'loading' });
    void fetch(`${CLOUD_API_BASE}/admin/telemetry?days=${days}`, {
      credentials: 'same-origin', headers: { accept: 'application/json' }, cache: 'no-store',
    }).then(async (response) => {
      if (!active) return;
      if (response.status === 401) { reportSignedOut(); setState({ kind: 'forbidden' }); return; }
      if (response.status === 404 || response.status === 403) { setState({ kind: 'forbidden' }); return; }
      const report = response.ok ? parseReport(await response.json().catch(() => null)) : null;
      setState(report ? { kind: 'ready', report } : { kind: 'error' });
    }).catch(() => { if (active) setState({ kind: 'error' }); });
    return () => { active = false; };
  }, [auth.status, days]);

  const grouped = useMemo(() => {
    if (state.kind !== 'ready') return [];
    const byDay = new Map<string, Record<EventCode, number>>();
    for (const row of state.report.rows) {
      const values = byDay.get(row.day) ?? { 'application-opened': 0, 'scene-edited': 0, 'solution-prepared': 0, 'share-created': 0 };
      values[row.event] += Number(row.count);
      byDay.set(row.day, values);
    }
    return [...byDay].reverse().map(([day, values]) => ({ day, values, total: EVENTS.reduce((sum, event) => sum + values[event], 0) }));
  }, [state]);

  if (auth.status !== 'signed-in' || state.kind === 'loading' || state.kind === 'forbidden') {
    return <main className="analytics-page" aria-busy="true" />;
  }

  return <main className="analytics-page">
    <header className="analytics-page__header">
      <div><p className="analytics-page__eyebrow">Служебная статистика</p><h1>Использование площадки</h1><p>В отчёте нет IP-адресов и аккаунтов. Активные браузеры считаются по случайному идентификатору, который сервер хранит только в виде хэша.</p></div>
      <a className="btn" href={location.pathname}>К площадке</a>
    </header>
    <section aria-labelledby="analytics-period"><div className="analytics-page__period"><h2 id="analytics-period">Период</h2>{[7, 30, 90].map((value) => <button type="button" key={value} className="btn" aria-pressed={days === value} onClick={() => setDays(value)}>{value} дней</button>)}</div>
      {state.kind === 'error' ? <p className="analytics-page__notice" role="alert">Не удалось получить статистику. Попробуйте обновить страницу.</p> : null}
      {state.kind === 'ready' ? <><div className="analytics-cards"><section className="analytics-card analytics-card--active"><h2>Уникальные браузеры</h2><strong>{state.report.activeBrowsers.toLocaleString('ru-RU')}</strong><span>хотя бы одно содержательное действие</span></section>{EVENTS.map((event) => <section className="analytics-card" key={event}><h2>{EVENT_LABEL[event]}</h2><strong>{total(state.report.rows, event).toLocaleString('ru-RU')}</strong><span>за {state.report.days} дней</span></section>)}</div>
        {grouped.length === 0 ? <p className="analytics-page__notice">За этот период событий пока нет.</p> : <div className="analytics-table-wrap"><table><caption>Ежедневные итоги</caption><thead><tr><th scope="col">Дата</th>{EVENTS.map((event) => <th scope="col" key={event}>{EVENT_LABEL[event]}</th>)}<th scope="col">Всего</th></tr></thead><tbody>{grouped.map((row) => <tr key={row.day}><th scope="row">{dateLabel(row.day)}</th>{EVENTS.map((event) => <td key={event}>{row.values[event].toLocaleString('ru-RU')}</td>)}<td>{row.total.toLocaleString('ru-RU')}</td></tr>)}</tbody></table></div>}</> : null}
    </section>
  </main>;
}
