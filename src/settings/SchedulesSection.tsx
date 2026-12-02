import { useState } from 'react'
import type { BudgetSnapshot } from '../app/useBudget'
import { formatAmount } from '../lib/money'
import { formatDate, today } from '../lib/months'
import { READY, SPLIT, type Schedule } from '../model/types'
import { nextDate } from '../schedules/schedules'
import { RHYTHM_LABEL } from '../schedules/labels'
import { ScheduleDialog } from './ScheduleDialog'

/** The repeating transactions (rent, subscriptions, salary), soonest first; `onAdd` shows a button for a new one. */
export function SchedulesSection({ data, onAdd }: { data: BudgetSnapshot; onAdd?: () => void }) {
  const [editing, setEditing] = useState<Schedule | null>(null)
  const now = today()
  const rows = data.schedules
    .map((schedule) => ({ schedule, next: nextDate(schedule, now) }))
    .sort((a, b) => (a.next ?? '9999').localeCompare(b.next ?? '9999'))

  const titleOf = (s: Schedule) => {
    const t = s.template
    if (t.transferAccountId) return `Umbuchung nach ${data.accounts.find((a) => a.id === t.transferAccountId)?.name ?? '?'}`
    if (t.payee) return t.payee
    if (t.categoryId === SPLIT) return 'Aufgeteilt'
    if (t.categoryId === READY) return 'Einnahme'
    return data.categories.find((c) => c.id === t.categoryId)?.name ?? 'Ohne Kategorie'
  }

  return (
    <section className="settings-section" aria-labelledby="schedules-heading">
      <div className="section-head">
        <h2 id="schedules-heading">Wiederkehrend</h2>
        {onAdd && (
          <button className="ghost add-link" onClick={onAdd}>
            + Wiederkehrend
          </button>
        )}
      </div>
      {rows.length === 0 ? (
        <p className="muted small">Noch keine. Lege hier Miete, Abos oder Gehalt an; die App trägt sie am Fälligkeitstag selbst ein.</p>
      ) : (
        <ul className="schedule-list">
          {rows.map(({ schedule, next }) => (
            <li key={schedule.id}>
              <button className="ghost schedule-row" onClick={() => setEditing(schedule)}>
                <span className="schedule-main">
                  <span>{titleOf(schedule)}</span>
                  <span className="muted small">
                    {RHYTHM_LABEL[schedule.every]} · {next ? `nächste am ${formatDate(next)}` : 'beendet'}
                  </span>
                </span>
                <span className={schedule.template.amount < 0 ? '' : 'positive-amount'}>{formatAmount(schedule.template.amount)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {editing && <ScheduleDialog data={data} schedule={editing} onClose={() => setEditing(null)} />}
    </section>
  )
}
