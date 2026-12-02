import { useEffect, useMemo, useState } from 'react'
import type { BudgetSnapshot } from '../app/useBudget'
import { formatAmount } from '../lib/money'
import { addMonths, monthLabel, thisMonth } from '../lib/months'
import { computeMonth } from '../model/budget'
import { goalStatus, type GoalStatus } from '../model/goals'
import { READY, type Category } from '../model/types'
import { fillGoals } from '../storage/records'
import { Icon } from '../ui/Icon'
import { AssignInput } from './AssignInput'
import { GoalDialog } from './GoalDialog'
import { MoveMoneyDialog, type MoveRequest } from './MoveMoneyDialog'
import './budget.css'

const MONTH_KEY = 'mb.month'

function storedMonth(): string {
  try {
    const value = sessionStorage.getItem(MONTH_KEY)
    if (value && /^\d{4}-\d{2}$/.test(value)) return value
  } catch {
    // Not available: start with this month.
  }
  return thisMonth()
}

function goalText(category: Category, status: GoalStatus, available: number): string {
  const goal = category.goal!
  if (status.need > 0) return `noch ${formatAmount(status.need)} diesen Monat`
  if (goal.kind === 'balance' && !status.done) return `${formatAmount(Math.max(0, available))} von ${formatAmount(goal.amount)}`
  if (goal.kind === 'by-date' && !status.done) return `${formatAmount(Math.max(0, available))} von ${formatAmount(goal.amount)} bis ${monthLabel(goal.month!)}`
  return 'Ziel erreicht'
}

function tone(cents: number): string {
  return cents < 0 ? 'negative' : cents > 0 ? 'positive' : 'zero'
}

export function BudgetPage({ data }: { data: BudgetSnapshot }) {
  const [month, setMonthState] = useState(storedMonth)
  const [move, setMove] = useState<MoveRequest | null>(null)
  const [goalFor, setGoalFor] = useState<string | null>(null)
  const [filled, setFilled] = useState<{ month: string; cents: number } | null>(null)
  const summary = useMemo(() => computeMonth(data, month), [data, month])
  const goals = useMemo(() => {
    const result = new Map<string, GoalStatus>()
    for (const c of data.categories) {
      if (c.goal && !c.hidden) result.set(c.id, goalStatus(c.goal, summary.rows.get(c.id) ?? { assigned: 0, activity: 0, available: 0 }, month))
    }
    return result
  }, [data, summary, month])
  const setMonth = (next: string) => {
    setMonthState(next)
    try {
      sessionStorage.setItem(MONTH_KEY, next)
    } catch {
      // Only a convenience.
    }
  }
  const ready = summary.readyToAssign
  const empty = { assigned: 0, activity: 0, available: 0 }
  const groupIds = new Set(data.groups.map((g) => g.id))
  const totalNeed = data.categories.reduce((sum, c) => sum + (groupIds.has(c.groupId) ? (goals.get(c.id)?.need ?? 0) : 0), 0)
  const fillable = Math.min(totalNeed, Math.max(0, ready))
  // The note belongs to the fill just done; once something is missing again it is old news.
  useEffect(() => {
    if (fillable > 0) setFilled(null)
  }, [fillable])
  const goalCategory = goalFor ? data.categories.find((c) => c.id === goalFor) : undefined
  const fill = async () => {
    setFilled({ month, cents: await fillGoals(month) })
  }

  return (
    <div className="page budget-page">
      <header className="month-bar">
        <button className="ghost icon-button" aria-label="Voriger Monat" onClick={() => setMonth(addMonths(month, -1))}>
          <Icon name="prev" />
        </button>
        <h1>
          {month === thisMonth() ? (
            monthLabel(month)
          ) : (
            <button className="ghost month-reset" onClick={() => setMonth(thisMonth())} title="Zum aktuellen Monat">
              {monthLabel(month)}
            </button>
          )}
        </h1>
        <button className="ghost icon-button" aria-label="Nächster Monat" onClick={() => setMonth(addMonths(month, 1))}>
          <Icon name="next" />
        </button>
      </header>

      <button className={`ready ready-${tone(ready)}`} onClick={() => setMove({ from: READY, to: '', month })}>
        <span className="ready-amount">{formatAmount(ready)}</span>
        <span className="ready-label">{ready < 0 ? 'Zu viel verteilt' : ready === 0 ? 'Alles verteilt' : 'Zu verteilen'}</span>
      </button>

      {fillable > 0 && (
        <button className="fill-goals" onClick={() => void fill()}>
          Ziele auffüllen ({formatAmount(fillable)})
        </button>
      )}
      {filled && filled.month === month && fillable === 0 && (
        <p className="fill-done" role="status">
          {filled.cents > 0 ? `${formatAmount(filled.cents)} auf Ziele verteilt` : 'Nichts mehr zu verteilen'}
        </p>
      )}

      {data.categories.length === 0 ? (
        <p className="muted empty">Noch keine Kategorien. Lege sie unter Einstellungen an.</p>
      ) : (
        <div className="budget-table" role="table" aria-label={`Budget ${monthLabel(month)}`}>
          <div className="budget-row budget-headings" role="row">
            <span role="columnheader">Kategorie</span>
            <span role="columnheader">Zugewiesen</span>
            <span role="columnheader" className="activity">
              Ausgegeben
            </span>
            <span role="columnheader">Verfügbar</span>
          </div>
          {data.groups.map((group) => {
            const children = data.categories.filter((c) => c.groupId === group.id && !c.hidden)
            if (children.length === 0) return null
            const total = children.reduce((sum, c) => sum + (summary.rows.get(c.id) ?? empty).available, 0)
            return (
              <div key={group.id} role="rowgroup" className="budget-group">
                <div className="budget-row group-row" role="row">
                  <span role="rowheader">{group.name}</span>
                  <span />
                  <span className="activity" />
                  <span className="group-total">{formatAmount(total)}</span>
                </div>
                {children.map((category) => {
                  const row = summary.rows.get(category.id) ?? empty
                  const status = goals.get(category.id)
                  return (
                    <div key={category.id} className="budget-row" role="row">
                      <span role="rowheader" className="category-cell">
                        <button
                          className="category-name"
                          onClick={() => setGoalFor(category.id)}
                          aria-label={`${category.name}, Ziel ${category.goal ? 'ändern' : 'setzen'}`}
                          aria-describedby={status ? `goal-${category.id}` : undefined}
                        >
                          {category.name}
                        </button>
                      </span>
                      <span role="cell">
                        <AssignInput month={month} categoryId={category.id} name={category.name} value={row.assigned} />
                      </span>
                      <span role="cell" className="activity">
                        {formatAmount(row.activity)}
                      </span>
                      <span role="cell">
                        <button
                          className={`pill pill-${tone(row.available)}`}
                          aria-label={`Verfügbar in ${category.name}: ${formatAmount(row.available)}`}
                          onClick={() => setMove(row.available < 0 ? { from: '', to: category.id, month, amount: -row.available } : { from: category.id, to: '', month })}
                        >
                          {formatAmount(row.available)}
                        </button>
                      </span>
                      {status && (
                        <span aria-hidden="true" className={`goal-line${status.need > 0 ? ' goal-need' : status.done ? ' goal-done' : ''}`}>
                          <span className="goal-bar" aria-hidden="true">
                            <span style={{ width: `${Math.round(status.progress * 100)}%` }} />
                          </span>
                          <span className="goal-text" id={`goal-${category.id}`}>{goalText(category, status, row.available)}</span>
                        </span>
                      )}
                    </div>
                  )
                })}
              </div>
            )
          })}
        </div>
      )}
      {goalCategory && <GoalDialog category={goalCategory} month={month} onClose={() => setGoalFor(null)} />}
      {move && <MoveMoneyDialog request={move} data={data} summary={summary} onClose={() => setMove(null)} />}
    </div>
  )
}
