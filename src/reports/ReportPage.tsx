import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import type { BudgetSnapshot } from '../app/useBudget'
import { formatAmount } from '../lib/money'
import { MONTH_NAMES, monthLabel, thisMonth } from '../lib/months'
import { spendingReport } from '../model/report'
import '../transactions/transactions.css'
import './report.css'

const RANGES = [3, 6, 12] as const

const shortMonth = (month: string) => MONTH_NAMES[Number(month.slice(5)) - 1].slice(0, 3)

/** Where the money went: spending per month and per category over the last months. */
export function ReportPage({ data }: { data: BudgetSnapshot }) {
  const [count, setCount] = useState<(typeof RANGES)[number]>(6)
  const [picked, setPicked] = useState<string | null>(null)
  const last = thisMonth()
  const report = useMemo(() => spendingReport(data, last, count, picked ?? undefined), [data, last, count, picked])
  const highest = Math.max(1, ...report.months.map((m) => m.total))
  const sum = report.months.reduce((total, m) => total + m.total, 0)
  // The average counts only the months since the first booking, so a fresh start is not watered down.
  const firstBooked = data.transactions.reduce((first, t) => (!t.deleted && t.date.slice(0, 7) < first ? t.date.slice(0, 7) : first), last)
  const counted = Math.max(1, report.months.filter((m) => m.month >= firstBooked).length)
  const top = report.categories[0]?.total ?? 1

  return (
    <div className="page report-page">
      <header className="page-head">
        <h1>Ausgaben</h1>
      </header>

      <div className="segmented report-range" role="radiogroup" aria-label="Zeitraum">
        {RANGES.map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={count === n}
            className={count === n ? 'active' : ''}
            onClick={() => {
              setCount(n)
              setPicked(null)
            }}
          >
            {n} Monate
          </button>
        ))}
      </div>

      <p className="report-hero">
        <span className="report-hero-amount">{formatAmount(Math.round(sum / counted))}</span>
        <span className="muted">im Schnitt pro Monat · zusammen {formatAmount(sum)}</span>
      </p>

      <div className="spend-bars" role="group" aria-label="Ausgaben pro Monat; tippen zeigt die Kategorien dieses Monats">
        {report.months.map(({ month, total }) => {
          const on = picked === month
          return (
            <button
              key={month}
              type="button"
              className={`spend-bar${on ? ' on' : ''}${picked && !on ? ' faded' : ''}`}
              aria-pressed={on}
              aria-label={`${monthLabel(month)}: ${formatAmount(total)}`}
              onClick={() => setPicked(on ? null : month)}
            >
              <span className="spend-bar-tip" aria-hidden="true">
                {formatAmount(total)}
              </span>
              <span className="spend-bar-track" aria-hidden="true">
                <span className="spend-bar-fill" style={{ height: `${total > 0 ? Math.max(2, (total / highest) * 100) : 0}%` }} />
              </span>
              <span className="spend-bar-label" aria-hidden="true">
                {shortMonth(month)}
              </span>
            </button>
          )
        })}
      </div>

      <div className="section-head">
        <h2>{picked ? monthLabel(picked) : 'Nach Kategorie'}</h2>
        {picked && (
          <button type="button" className="ghost" onClick={() => setPicked(null)}>
            Alle {count} Monate
          </button>
        )}
      </div>
      {report.categories.length === 0 ? (
        <p className="muted empty">Keine Ausgaben in diesem Zeitraum.</p>
      ) : (
        <table className="report-table">
          <thead className="visually-hidden">
            <tr>
              <th scope="col">Kategorie</th>
              <th scope="col">Ausgegeben</th>
              <th scope="col">Anteil</th>
            </tr>
          </thead>
          <tbody>
            {report.categories.map((c) => (
              <tr key={c.id}>
                <th scope="row">
                  <span className="report-name">{c.name}</span>
                  <span className="report-bar" aria-hidden="true">
                    <span style={{ width: `${Math.max(1, (c.total / top) * 100)}%` }} />
                  </span>
                </th>
                <td className="report-amount">{formatAmount(c.total)}</td>
                <td className="report-share muted">{Math.round((c.total / report.total) * 100)} %</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="report-back">
        <Link to="/budget">Zurück zum Budget</Link>
      </p>
    </div>
  )
}
