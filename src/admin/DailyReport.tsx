import { useEffect, useRef, useState, type RefObject } from 'react';
import { shiftDay, VISITOR_RETENTION_DAYS } from '../analytics/calendar';
import type { AnalyticsDays, DayRange, ProjectReport, UsageEvent } from '../analytics/contract';
import { tr } from '../i18n/messages';
import {
  ACTION,
  GROUP_LABEL,
  available,
  count,
  downloadCsv,
  dailySummaries,
  date,
  dayValue,
  fullDate,
  periodLabel,
  shortDate,
  visitors,
  weekday,
  type DailySummary,
  type Measure,
  type Metric,
} from './report';

interface Props {
  report: ProjectReport;
  days: AnalyticsDays;
  range: DayRange;
  today: string;
  chooseDay: (day: string) => void;
}

function Overview({ report, range, days, latest }: Pick<Props, 'report' | 'range' | 'days'> & { latest: DailySummary }) {
  const metrics = report.actions.filter(({ event }) => ACTION[event].group === 'main');
  const since = (start: string | null) =>
    start && start > range.from && start <= range.to ? <small>{tr('с {{0}}', [fullDate.format(date(start))])}</small> : null;
  return (
    <dl className="analytics-overview" aria-label={tr('Итоги за период')}>
      <div>
        <dt>
          {tr('Уникальные браузеры')}
          {since(report.visitorsFrom)}
        </dt>
        <dd>{count(visitors(report, days, range.to))}</dd>
        {days > 1 && <dd>{tr('Сегодня {{0}}', [count(latest.visitors)])}</dd>}
      </div>
      {metrics.map(({ event, count: total, countsFrom }) => (
        <div key={event}>
          <dt>
            {ACTION[event].label}
            {since(countsFrom)}
          </dt>
          <dd>{count(available(countsFrom, range.to) ? total : null)}</dd>
          {days > 1 && <dd>{tr('Сегодня {{0}}', [count(dayValue(latest, event, 'count'))])}</dd>}
        </div>
      ))}
    </dl>
  );
}

function Trend({ rows, report, measure }: { rows: DailySummary[]; report: ProjectReport; measure: Measure }) {
  const [metric, setMetric] = useState<Metric>('visitors');
  const [position, setPosition] = useState(0);
  const shown = rows[Math.min(rows.length - 1, position)];
  const values = rows.map((row) => dayValue(row, metric, measure));
  const max = Math.max(0, ...values.map((value) => value ?? 0));
  const peak = rows[values.indexOf(max)];
  const reading = dayValue(shown, metric, measure);
  const label = metric === 'visitors' ? tr('Уникальные браузеры') : ACTION[metric].label;
  const events = metric !== 'visitors' && measure === 'count';
  const description = events ? tr('События по дням') : tr('Браузеры по дням');
  return (
    <section className="analytics-trend analytics-panel" aria-labelledby="analytics-trend-title">
      <div className="analytics-section-head">
        <h3 id="analytics-trend-title">{tr('Динамика')}</h3>
        <select
          aria-label={tr('Показатель на графике')}
          value={metric}
          onChange={(event) => {
            setMetric(event.currentTarget.value as Metric);
            setPosition(0);
          }}
        >
          <option value="visitors">{tr('Уникальные браузеры')}</option>
          {report.actions.map(({ event }) => (
            <option key={event} value={event}>
              {ACTION[event].label}
            </option>
          ))}
        </select>
      </div>
      <div className="analytics-trend__readout">
        <span>
          {fullDate.format(date(shown.day))} · {events ? tr('События') : tr('Браузеры')}
        </span>
        <strong>{count(reading)}</strong>
      </div>
      <div className="analytics-chart" data-days={rows.length}>
        <div className="analytics-chart__columns" aria-hidden="true">
          {rows.map((row, index) => {
            const value = values[index];
            return (
              <div key={row.day} data-unavailable={value === null} data-selected={shown === row}>
                <span style={{ height: `${value && max ? (100 * value) / max : 0}%` }} />
              </div>
            );
          })}
        </div>
        <input
          type="range"
          min={0}
          max={rows.length - 1}
          value={rows.length - 1 - Math.min(rows.length - 1, position)}
          aria-label={`${description} · ${label}`}
          aria-valuetext={`${fullDate.format(date(shown.day))} · ${reading === null ? tr('Нет данных за день') : count(reading)}`}
          onChange={(event) => setPosition(rows.length - 1 - event.currentTarget.valueAsNumber)}
          onPointerMove={(event) => {
            if (event.pointerType !== 'mouse' || event.buttons) return;
            const bounds = event.currentTarget.getBoundingClientRect();
            const index = Math.floor(((bounds.right - event.clientX) / bounds.width) * rows.length);
            setPosition(Math.min(rows.length - 1, Math.max(0, index)));
          }}
        />
      </div>
      <div className="analytics-chart__scale">
        <span>{shortDate.format(date(rows.at(-1)!.day))}</span>
        <span>{shortDate.format(date(rows[0].day))}</span>
      </div>
      <p className="analytics-trend__peak">
        {max > 0
          ? tr('Максимум {{0}} · {{1}}', [count(max), shortDate.format(date(peak.day))])
          : !peak
            ? tr('Нет данных за период')
            : events
              ? tr('За этот период событий пока нет.')
              : tr('За этот период данных о браузерах пока нет.')}
        {values.includes(null) && <span>{tr('Дни без данных заштрихованы.')}</span>}
      </p>
      <div className="analytics-windows">
        <h4>{tr('Уникальные браузеры')}</h4>
        <dl>
          {report.visitorWindows.map(({ days }) => (
            <div key={days} data-current={days === rows.length}>
              <dt>{periodLabel(days)}</dt>
              <dd>{count(visitors(report, days, rows[0].day))}</dd>
            </div>
          ))}
        </dl>
        {report.returningVisitors !== null && (
          <p>{tr('Активны хотя бы в два разных дня за период — {{0}}.', [count(report.returningVisitors)])}</p>
        )}
        {report.visitorsFrom && report.visitorsFrom > shiftDay(rows[0].day, 1 - VISITOR_RETENTION_DAYS) && (
          <p>{tr('Браузеры учитываются с {{0}}.', [fullDate.format(date(report.visitorsFrom))])}</p>
        )}
      </div>
    </section>
  );
}

/** Keep the date fixed and make further columns discoverable even with a hidden scrollbar. */
function ColumnControls({ container }: { container: RefObject<HTMLDivElement | null> }) {
  const [edges, setEdges] = useState({ left: false, right: false });
  useEffect(() => {
    const scroller = container.current!;
    const update = () => {
      const left = scroller.scrollLeft > 1;
      const right = scroller.scrollWidth - scroller.clientWidth - scroller.scrollLeft > 1;
      setEdges((old) => (old.left === left && old.right === right ? old : { left, right }));
    };
    const observer = new ResizeObserver(update);
    observer.observe(scroller);
    observer.observe(scroller.querySelector('table')!);
    scroller.addEventListener('scroll', update, { passive: true });
    return () => {
      observer.disconnect();
      scroller.removeEventListener('scroll', update);
    };
  }, [container]);
  if (!edges.left && !edges.right) return null;
  const move = (direction: number) => {
    const scroller = container.current!;
    const fixed = scroller.querySelector('th')!.clientWidth;
    scroller.scrollBy({ left: direction * (scroller.clientWidth - fixed) });
  };
  return (
    <div className="analytics-columns">
      <button
        type="button"
        className="btn"
        aria-controls="analytics-days"
        aria-label={tr('Предыдущие столбцы')}
        disabled={!edges.left}
        onClick={() => move(-1)}
      >
        ‹
      </button>
      <button
        type="button"
        className="btn"
        aria-controls="analytics-days"
        aria-label={tr('Следующие столбцы')}
        disabled={!edges.right}
        onClick={() => move(1)}
      >
        ›
      </button>
    </div>
  );
}

function DailyTable({
  rows,
  report,
  today,
  range,
  chooseDay,
  measure,
  setMeasure,
}: Pick<Props, 'report' | 'range' | 'today' | 'chooseDay'> & {
  rows: DailySummary[];
  measure: Measure;
  setMeasure: (measure: Measure) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [group, setGroup] = useState<keyof typeof GROUP_LABEL>('main');
  const scroller = useRef<HTMLDivElement>(null);
  const groups = [...new Set(report.actions.map(({ event }) => ACTION[event].group))];
  const columns: UsageEvent[] = report.actions.map(({ event }) => event).filter((event) => ACTION[event].group === group);
  const yesterday = shiftDay(today, -1);
  return (
    <section className="analytics-daily analytics-panel" aria-labelledby="analytics-daily-title">
      <div className="analytics-section-head">
        <h3 id="analytics-daily-title">{tr('Ежедневные итоги')}</h3>
        <ColumnControls container={scroller} />
        <div className="analytics-daily__filters">
          {groups.length > 1 && (
            <select
              aria-label={tr('Группа действий')}
              value={group}
              onChange={(event) => {
                setGroup(event.currentTarget.value as typeof group);
                scroller.current?.scrollTo({ left: 0 });
              }}
            >
              {groups.map((item) => (
                <option key={item} value={item}>
                  {GROUP_LABEL[item]}
                </option>
              ))}
            </select>
          )}
          <div className="analytics-switch" role="group" aria-label={tr('Что считать по действиям')}>
            <button type="button" aria-pressed={measure === 'count'} onClick={() => setMeasure('count')}>
              {tr('События')}
            </button>
            <button type="button" aria-pressed={measure === 'browsers'} onClick={() => setMeasure('browsers')}>
              {tr('Браузеры')}
            </button>
          </div>
        </div>
      </div>
      <div
        className="analytics-table-wrap analytics-daily__scroll"
        ref={scroller}
        tabIndex={0}
        role="region"
        aria-labelledby="analytics-daily-title"
      >
        <table id="analytics-days">
          <caption className="sr-only">
            {tr('Ежедневные итоги')} · {GROUP_LABEL[group]} · {measure === 'count' ? tr('События') : tr('Браузеры')}
          </caption>
          <thead>
            <tr>
              <th scope="col">{tr('Дата')} · UTC</th>
              <th scope="col">{tr('Все браузеры')}</th>
              {columns.map((event) => (
                <th key={event} scope="col" aria-label={ACTION[event].label}>
                  {ACTION[event].column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(expanded ? rows : rows.slice(0, 7)).map((row) => (
              <tr key={row.day} data-today={row.day === today}>
                <th scope="row">
                  <button
                    type="button"
                    aria-label={tr('Открыть отчёт за {{0}}', [fullDate.format(date(row.day))])}
                    onClick={() => chooseDay(row.day)}
                  >
                    <time dateTime={row.day}>{shortDate.format(date(row.day))}</time>
                    <span>{row.day === today ? tr('Сегодня') : row.day === yesterday ? tr('Вчера') : weekday.format(date(row.day))}</span>
                    <span aria-hidden="true">›</span>
                  </button>
                </th>
                <td>{count(row.visitors)}</td>
                {columns.map((event) => (
                  <td key={event}>{count(dayValue(row, event, measure))}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="analytics-daily__footer">
        {rows.length > 7 ? (
          <button
            type="button"
            className="btn btn--ghost"
            aria-controls="analytics-days"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? tr('Свернуть до 7 дней') : tr('Показать все {{0}} дней', [rows.length])}
          </button>
        ) : (
          <span>{tr('Нажмите на дату, чтобы открыть день.')}</span>
        )}
        <button type="button" className="btn btn--ghost" onClick={() => downloadCsv(report, range)}>
          {tr('Скачать CSV')}
        </button>
      </div>
    </section>
  );
}

export function DailyReport(props: Props) {
  const { report, range, days } = props;
  const [measure, setMeasure] = useState<Measure>('count');
  const rows = dailySummaries(report, range);
  return (
    <>
      <Overview report={report} range={range} days={days} latest={rows[0]} />
      {days > 1 && (
        <div className="analytics-grid">
          <DailyTable {...props} rows={rows} measure={measure} setMeasure={setMeasure} />
          <Trend report={report} rows={rows} measure={measure} />
        </div>
      )}
    </>
  );
}
