import { useEffect, useMemo, useState, type DragEvent } from 'react'
import { Link } from 'react-router-dom'
import type { BudgetSnapshot } from '../app/useBudget'
import '../reports/report.css'
import { formatAmount } from '../lib/money'
import { addMonths, MONTH_NAMES, monthLabel, thisMonth, today } from '../lib/months'
import { computeMonth } from '../model/budget'
import { categoryStatus, nextDue, sortCategories, type GoalStatus } from '../model/goals'
import { dueInMonth, nextBills } from '../schedules/dates'
import { READY, type Category } from '../model/types'
import { coverOverspent, fillGoals, placeCategory, placeGroup } from '../storage/records'
import { Icon } from '../ui/Icon'
import { AssignInput } from './AssignInput'
import { SelectionBar } from './SelectionBar'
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

function goalText(category: Category, status: GoalStatus, available: number, month: string): string {
  if (status.bill) {
    const day = `${status.bill.first.slice(8, 10)}.${status.bill.first.slice(5, 7)}.`
    const due = `${formatAmount(status.bill.amount)} fällig ${status.bill.times > 1 ? 'ab' : 'am'} ${day}`
    return status.need > 0 ? `${due} · noch ${formatAmount(status.need)} diesen Monat` : `${due} · gedeckt`
  }
  const goal = category.goal!
  if (goal.kind === 'yearly') {
    const due = `${formatAmount(goal.amount)} im ${MONTH_NAMES[goal.dueMonth! - 1]}`
    if (status.need > 0) return `${due} · noch ${formatAmount(status.need)} diesen Monat`
    return nextDue(goal, month) === month ? `${due} · jetzt fällig` : `${due} · im Plan`
  }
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
  // Reordering with the mouse (PC): what is being dragged and where it would land.
  const [drag, setDrag] = useState<{ kind: 'category' | 'group'; id: string } | null>(null)
  const [dropAt, setDropAt] = useState<string | null>(null)
  const dragProps = (kind: 'category' | 'group', id: string, name: string) => ({
    draggable: true,
    className: 'drag-handle',
    title: `„${name}“ verschieben`,
    // Mouse only; keyboard and screen readers reorder in the settings.
    'aria-hidden': true,
    onDragStart: (event: DragEvent) => {
      event.dataTransfer.effectAllowed = 'move'
      event.dataTransfer.setData('text/plain', id)
      setDrag({ kind, id })
    },
    onDragEnd: () => {
      setDrag(null)
      setDropAt(null)
    },
  })
  /** Drop target props: a category row (before it), or a group header (category: first in group; group: before it). */
  const dropProps = (key: string, accepts: 'category' | 'group' | 'both', drop: () => Promise<void>) => ({
    onDragOver: (event: DragEvent) => {
      if (!drag || (accepts !== 'both' && accepts !== drag.kind)) return
      event.preventDefault()
      if (dropAt !== key) setDropAt(key)
    },
    onDrop: (event: DragEvent) => {
      if (!drag) return
      event.preventDefault()
      setDrag(null)
      setDropAt(null)
      void drop()
    },
  })
  const [filled, setFilled] = useState<{ month: string; text: string; fill: boolean } | null>(null)
  // Ticked categories (several at once: fill their goals or give each the same amount).
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
  const toggle = (ids: string[], on: boolean) =>
    setPicked((before) => {
      const next = new Set(before)
      for (const id of ids) {
        if (on) next.add(id)
        else next.delete(id)
      }
      return next
    })
  const now = today()
  const summary = useMemo(() => computeMonth({ ...data, asOf: now }, month), [data, month, now])
  const goals = useMemo(() => {
    const result = new Map<string, GoalStatus>()
    const bills = dueInMonth(data.schedules, month)
    for (const c of data.categories) {
      if (c.hidden) continue
      const status = categoryStatus(c.goal, bills.get(c.id), summary.rows.get(c.id) ?? { assigned: 0, activity: 0, available: 0 }, month)
      if (status) result.set(c.id, status)
    }
    return result
  }, [data, summary, month])
  const upcoming = useMemo(() => nextBills(data.schedules, month), [data.schedules, month])
  const setMonth = (next: string) => {
    setMonthState(next)
    setPicked(new Set())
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
    if (fillable > 0) setFilled((note) => (note?.fill ? null : note))
  }, [fillable])
  const pickedList = data.categories.filter((c) => picked.has(c.id) && !c.hidden).map((c) => c.id)
  const pickedFillable = Math.min(
    pickedList.reduce((sum, id) => sum + (goals.get(id)?.need ?? 0), 0),
    Math.max(0, ready),
  )
  // Categories in the minus this month (visible, in a group): they get a note above the table.
  const overspent = data.categories.filter((c) => !c.hidden && groupIds.has(c.groupId) && (summary.rows.get(c.id)?.available ?? 0) < 0)
  const overspentTotal = overspent.reduce((sum, c) => sum + summary.rows.get(c.id)!.available, 0)
  const cover = async () => {
    const cents = await coverOverspent(month)
    setFilled({ month, fill: false, text: cents > 0 ? `${formatAmount(cents)} aus „Zu verteilen“ ausgeglichen` : 'Nichts mehr zu verteilen' })
  }
  const goalCategory = goalFor ? data.categories.find((c) => c.id === goalFor) : undefined
  const fill = async () => {
    const cents = await fillGoals(month)
    setFilled({ month, fill: true, text: cents > 0 ? `${formatAmount(cents)} auf Ziele verteilt` : 'Nichts mehr zu verteilen' })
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

      {overspent.length > 0 && (
        <div className="overspent">
          <p>
            <strong>{overspent.length === 1 ? `„${overspent[0].name}“ ist im Minus` : `${overspent.length} Kategorien im Minus`}</strong> ({formatAmount(overspentTotal)}).{' '}
            <span className="muted">Tippe auf den roten Betrag, um Geld aus einer anderen Kategorie zu holen.</span>
          </p>
          {ready > 0 && (
            <button type="button" className="ghost" onClick={() => void cover()}>
              Aus „Zu verteilen“ decken ({formatAmount(Math.min(ready, -overspentTotal))})
            </button>
          )}
        </div>
      )}
      {fillable > 0 && (
        <button className="fill-goals" onClick={() => void fill()}>
          Ziele auffüllen ({formatAmount(fillable)})
        </button>
      )}
      {filled && filled.month === month && (!filled.fill || fillable === 0) && (
        <p className="fill-done" role="status">
          {filled.text}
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
            const children = sortCategories(
              data.categories.filter((c) => c.groupId === group.id && !c.hidden),
              !!group.sortByDue,
              month,
              upcoming,
            )
            if (children.length === 0) return null
            const total = children.reduce((sum, c) => sum + (summary.rows.get(c.id) ?? empty).available, 0)
            return (
              <div key={group.id} role="rowgroup" className={`budget-group${drag?.kind === 'group' && dropAt === `g:${group.id}` ? ' drop-before' : ''}`}>
                <div
                  className={`budget-row group-row${drag?.kind === 'category' && dropAt === `g:${group.id}` ? ' drop-into' : ''}`}
                  role="row"
                  {...dropProps(`g:${group.id}`, 'both', () =>
                    drag?.kind === 'group' ? placeGroup(drag.id, group.id) : placeCategory(drag!.id, group.id, children[0]?.id ?? null),
                  )}
                >
                  <span role="rowheader" className="group-name">
                    <span {...dragProps('group', group.id, group.name)}>
                      <Icon name="grip" size={16} />
                    </span>
                    <input
                      type="checkbox"
                      className="row-check"
                      aria-label={`Alle in „${group.name}“ auswählen`}
                      checked={children.every((c) => picked.has(c.id))}
                      ref={(box) => {
                        if (box) box.indeterminate = children.some((c) => picked.has(c.id)) && !children.every((c) => picked.has(c.id))
                      }}
                      onChange={(e) => toggle(children.map((c) => c.id), e.target.checked)}
                    />
                    {group.name}
                  </span>
                  <span />
                  <span className="activity" />
                  <span className="group-total">{formatAmount(total)}</span>
                </div>
                {children.map((category) => {
                  const row = summary.rows.get(category.id) ?? empty
                  const status = goals.get(category.id)
                  return (
                    <div
                      key={category.id}
                      className={`budget-row${drag?.kind === 'category' && dropAt === category.id ? ' drop-before' : ''}${drag?.id === category.id ? ' dragging' : ''}`}
                      role="row"
                      {...dropProps(category.id, 'category', () => placeCategory(drag!.id, group.id, category.id))}
                    >
                      <span role="rowheader" className="category-cell">
                        {group.sortByDue ? (
                          <span className="drag-handle drag-off" aria-hidden="true" />
                        ) : (
                          <span {...dragProps('category', category.id, category.name)}>
                            <Icon name="grip" size={16} />
                          </span>
                        )}
                        <input
                          type="checkbox"
                          className="row-check"
                          aria-label={`${category.name} auswählen`}
                          checked={picked.has(category.id)}
                          onChange={(e) => toggle([category.id], e.target.checked)}
                        />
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
                          <span className="goal-text" id={`goal-${category.id}`}>{goalText(category, status, row.available, month)}</span>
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
      {data.transactions.length > 0 && (
        <Link className="report-link" to="/bericht">
          Ausgaben im Überblick
        </Link>
      )}
      {pickedList.length > 0 && (
        <SelectionBar
          month={month}
          selected={pickedList}
          fillable={pickedFillable}
          onClear={() => setPicked(new Set())}
          onDone={(text) => setFilled({ month, text, fill: false })}
        />
      )}
      {goalCategory && <GoalDialog category={goalCategory} month={month} onClose={() => setGoalFor(null)} />}
      {move && <MoveMoneyDialog request={move} data={data} summary={summary} onClose={() => setMove(null)} />}
    </div>
  )
}
