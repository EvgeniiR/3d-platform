import { type ReactNode, useState } from 'react';
import type { AnalyticsDays, BrowsersByLanguage, DayRange, ProjectReport } from '../analytics/contract';
import { tr } from '../i18n/messages';
import { groupPlaces } from './geography';
import {
  ACTION,
  available,
  change,
  count,
  date,
  downloadCsv,
  fullDate,
  GROUP_LABEL,
  participation,
  percent,
  rangeLabel,
  visitors,
} from './report';

const LANGUAGE_LABEL = { ru: tr('Русский'), en: tr('Английский') };

function Since({ start, range }: { start: string | null; range: DayRange }) {
  if (!start || start < range.from || start > range.to) return null;
  return <small>{tr('с {{0}}', [fullDate.format(date(start))])}</small>;
}

interface ReportProps {
  report: ProjectReport;
  range: DayRange;
  days: AnalyticsDays;
}

function ActionsTable({ report, range, days }: ReportProps) {
  const total = visitors(report, days, range.to);
  const groups = [...new Set(report.actions.map(({ event }) => ACTION[event].group))];
  return (
    <div className="analytics-table-wrap">
      <table aria-label={tr('Действия за выбранный период')}>
        <thead>
          <tr>
            <th scope="col">{tr('Действие')}</th>
            <th scope="col">{tr('События')}</th>
            <th scope="col" aria-label={tr('Уникальные браузеры')}>
              {tr('Браузеры')}
            </th>
            <th scope="col" aria-label={tr('Доля браузеров')}>
              {tr('Доля')}
            </th>
          </tr>
        </thead>
        {groups.map((group) => {
          const actions = report.actions.filter(({ event }) => ACTION[event].group === group);
          const start = actions[0].countsFrom;
          const sharedStart = group !== 'main' && actions.every((action) => action.countsFrom === start && action.browsersFrom === start);
          return (
            <tbody key={group}>
              {group !== 'main' && (
                <tr className="analytics-group">
                  <th scope="rowgroup" colSpan={4}>
                    {GROUP_LABEL[group]}
                    {sharedStart && <Since start={start} range={range} />}
                  </th>
                </tr>
              )}
              {actions.map((action) => {
                const share = participation(action, total, range);
                return (
                  <tr key={action.event}>
                    <th scope="row">
                      {ACTION[action.event].label}
                      {!sharedStart && action.countsFrom === action.browsersFrom && <Since start={action.countsFrom} range={range} />}
                    </th>
                    <td>
                      {count(available(action.countsFrom, range.to) ? action.count : null)}
                      {action.countsFrom !== action.browsersFrom && <Since start={action.countsFrom} range={range} />}
                    </td>
                    <td>
                      {count(action.browsers)}
                      {action.countsFrom !== action.browsersFrom && <Since start={action.browsersFrom} range={range} />}
                    </td>
                    <td>
                      <div className="analytics-share">
                        {share === null ? (
                          '—'
                        ) : (
                          <>
                            <span aria-hidden="true">
                              <span style={{ width: `${100 * share}%` }} />
                            </span>
                            {percent.format(share)}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          );
        })}
      </table>
    </div>
  );
}

function ActionsPanel(props: ReportProps) {
  const { report, range, days } = props;
  const [compare, setCompare] = useState(false);
  return (
    <section className="analytics-panel analytics-actions">
      <div className="analytics-section-head">
        <h3>
          {compare ? tr('Сравнение с предыдущим периодом') : days === 1 ? tr('Ежедневные итоги') : tr('Действия за выбранный период')}
        </h3>
        <div className="analytics-actions__controls">
          {days === 1 && !compare && (
            <button type="button" className="btn btn--ghost" onClick={() => downloadCsv(report, range)}>
              {tr('Скачать CSV')}
            </button>
          )}
          <button type="button" className="btn" onClick={() => setCompare(!compare)}>
            {compare ? tr('К действиям') : tr('Сравнить периоды')}
          </button>
        </div>
      </div>
      {compare ? <ComparisonTable report={report} /> : <ActionsTable {...props} />}
    </section>
  );
}

function ComparisonTable({ report }: { report: ProjectReport }) {
  const { comparison } = report;
  return (
    <div className="analytics-table-wrap">
      <table className="analytics-comparison" aria-label={tr('Сравнение с предыдущим периодом')}>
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
                <th scope="row">{value.metric === 'visitors' ? tr('Уникальные браузеры') : ACTION[value.metric].label}</th>
                <td>{count(from !== null && from < comparison.current.from ? value.current : null)}</td>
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
          <> {tr('Для сравнения браузеров не хватает данных за предыдущий период.')}</>
        )}
      </p>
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

function Methodology() {
  return (
    <details>
      <summary>{tr('Как читать отчёт')}</summary>
      <div className="analytics-explanation">
        <p>
          {tr(
            'Посещение и первая правка учитываются один раз на открытую страницу за сутки UTC. Каждый успешный разбор и каждая созданная ссылка дают отдельное событие.',
          )}
        </p>
        <p>
          {tr(
            'В общую аудиторию входят браузеры с любым учтённым действием. Для каждого действия браузер считается один раз за период. При запрете локального хранилища учитывается только событие.',
          )}
        </p>
        <p>{tr('Тире и штриховка означают, что данных нет. Ноль означает, что за это время событие не зафиксировано.')}</p>
        <p>
          {tr(
            'Доля показывает, какая часть браузеров за выбранный период выполнила действие. Доля скрыта, если учёт действия начался позже начала периода.',
          )}
        </p>
        <p>
          {tr(
            'Браузеры считаются отдельно для каждого проекта по случайной отметке. Отметка меняется при очистке данных сайта или смене браузера. Аккаунты в статистике не используются.',
          )}
        </p>
        <p>{tr('Число браузеров за период нельзя получить сложением дней. Один браузер может появляться в нескольких строках.')}</p>
      </div>
    </details>
  );
}

export function ReportDetails(props: ReportProps) {
  const { report, days } = props;
  const { historical, languages } = report;
  const hasHistory = historical && (historical.edits > 0 || historical.solutions > 0 || historical.shares > 0);
  return (
    <div className="analytics-grid">
      <ActionsPanel key={days === 1 ? 'day' : 'period'} {...props} />
      <div className="analytics-sections">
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
        {hasHistory && (
          <details>
            <summary>{tr('Исторические счётчики')}</summary>
            <dl className="analytics-history">
              <div>
                <dt>{tr('Страницы с изменениями рабочей задачи')}</dt>
                <dd>{count(historical.edits)}</dd>
              </div>
              <div>
                <dt>{ACTION['solution-prepared'].label}</dt>
                <dd>{count(historical.solutions)}</dd>
              </div>
              <div>
                <dt>{ACTION['share-created'].label}</dt>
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
        <Methodology />
      </div>
    </div>
  );
}
