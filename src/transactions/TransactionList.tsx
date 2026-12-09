import { useMemo, useState } from 'react'
import { useTransactionForm } from '../app/TransactionFormContext'
import type { BudgetSnapshot } from '../app/useBudget'
import { formatAmount } from '../lib/money'
import { formatDate, today } from '../lib/months'
import { READY, SPLIT, type Schedule, type Transaction } from '../model/types'
import { RHYTHM_LABEL } from '../schedules/labels'
import { ScheduleDialog } from '../settings/ScheduleDialog'
import { setCleared } from '../storage/records'
import { Icon } from '../ui/Icon'
import { describeSchedule, upcomingOf } from './upcoming'
import '../accounts/accounts.css'

/** Newest first; ties by last change. */
export function newestFirst(a: Transaction, b: Transaction): number {
  return a.date !== b.date ? (a.date < b.date ? 1 : -1) : a.updatedAt < b.updatedAt ? 1 : -1
}

/** Title and second line of a transaction, as lists show it. */
export function describeTransaction(t: Transaction, data: BudgetSnapshot, withAccount = false): { title: string; sub: string } {
  const account = withAccount ? (data.accounts.find((a) => a.id === t.accountId)?.name ?? '') : ''
  if (t.transferAccountId) {
    const other = data.accounts.find((a) => a.id === t.transferAccountId)?.name ?? 'anderes Konto'
    return { title: t.amount < 0 ? `Umbuchung nach ${other}` : `Umbuchung von ${other}`, sub: [account, t.memo].filter(Boolean).join(' · ') }
  }
  const category =
    t.categoryId === SPLIT
      ? `${t.splits?.length ?? 0} Kategorien`
      : t.categoryId === READY
        ? 'Zu verteilen'
        : (data.categories.find((c) => c.id === t.categoryId)?.name ?? 'Ohne Kategorie')
  return { title: t.payee || category, sub: [t.payee ? category : '', account, t.memo].filter(Boolean).join(' · ') }
}

/** Transactions grouped by day; a tap edits, the round mark confirms. */
export function TransactionList({ data, transactions, withAccount = false }: { data: BudgetSnapshot; transactions: Transaction[]; withAccount?: boolean }) {
  const openForm = useTransactionForm()
  return (
    <ul className="tx-list">
      {transactions.map((t, index) => {
        const { title, sub } = describeTransaction(t, data, withAccount)
        const showDate = index === 0 || transactions[index - 1].date !== t.date
        return (
          <li key={t.id}>
            {showDate && <div className="tx-date">{formatDay(t.date)}</div>}
            <div className="tx-row">
              <button className="tx-main ghost" onClick={() => openForm({ transaction: t })}>
                <span className="tx-title">{title}</span>
                {sub && <span className="tx-sub">{sub}</span>}
              </button>
              <span className={`tx-amount ${t.amount < 0 ? 'out' : 'in'}`}>{formatAmount(t.amount)}</span>
              <ClearedMark t={t} />
            </div>
          </li>
        )
      })}
    </ul>
  )
}

function ClearedMark({ t }: { t: Transaction }) {
  if (t.cleared === 'reconciled') {
    return (
      <span className="cleared-mark reconciled" title="Abgeglichen" aria-label="Abgeglichen">
        <Icon name="lock" size={16} />
      </span>
    )
  }
  return (
    <button
      className={`cleared-mark ghost ${t.cleared}`}
      aria-label={t.cleared === 'cleared' ? 'Bestätigt, antippen für offen' : 'Offen, antippen zum Bestätigen'}
      aria-pressed={t.cleared === 'cleared'}
      onClick={() => void setCleared(t.id, t.cleared === 'cleared' ? 'open' : 'cleared')}
    >
      <Icon name="check" size={16} />
    </button>
  )
}

const WEEKDAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa']

/** „Mi, 09.12.2026“ */
export function formatDay(date: string): string {
  return `${WEEKDAYS[new Date(`${date}T12:00:00Z`).getUTCDay()]}, ${formatDate(date)}`
}

interface LedgerProps {
  data: BudgetSnapshot
  /** The transactions to show, newest first; those dated after today go to „In Zukunft“. */
  transactions: Transaction[]
  withAccount?: boolean
  /** Only this account's repeating transactions; without it all of them. */
  accountId?: string
  /** Leave out the repeating transactions (e.g. while searching). */
  withoutSchedules?: boolean
  /** Show at most this many of the current ones. */
  limit?: number
  empty?: string
}

/**
 * Like YNAB: what is still to come sits above the ledger (dated transactions and the next date of
 * each repeating one) and slides down into it on its day.
 */
export function Ledger({ data, transactions, withAccount = false, accountId, withoutSchedules, limit, empty = 'Noch keine Buchungen.' }: LedgerProps) {
  const now = today()
  const [futureOpen, setFutureOpen] = useState(true)
  const [editing, setEditing] = useState<Schedule | null>(null)
  const openForm = useTransactionForm()
  const upcoming = useMemo(
    () => upcomingOf(transactions, withoutSchedules ? [] : data.schedules, now, accountId),
    [transactions, data.schedules, now, accountId, withoutSchedules],
  )
  const current = useMemo(() => transactions.filter((t) => t.date <= now), [transactions, now])

  return (
    <>
      {upcoming.length > 0 && (
        <section className="ledger-part upcoming" aria-label="In Zukunft">
          <button className="ledger-head ghost" aria-expanded={futureOpen} onClick={() => setFutureOpen(!futureOpen)}>
            <Icon name={futureOpen ? 'down' : 'next'} size={16} />
            <span>In Zukunft</span>
            <span className="ledger-count">{upcoming.length}</span>
          </button>
          {futureOpen && (
            <ul className="tx-list">
              {upcoming.map((item, index) => {
                const { title, sub } = item.transaction ? describeTransaction(item.transaction, data, withAccount) : describeSchedule(item, data, withAccount)
                const showDate = index === 0 || upcoming[index - 1].date !== item.date
                return (
                  <li key={item.key}>
                    {showDate && <div className="tx-date">{formatDay(item.date)}</div>}
                    <div className="tx-row">
                      <button
                        className="tx-main ghost"
                        onClick={() => (item.transaction ? openForm({ transaction: item.transaction }) : setEditing(item.schedule!))}
                      >
                        <span className="tx-title">{title}</span>
                        <span className="tx-sub">{[item.schedule ? RHYTHM_LABEL[item.schedule.every] : '', sub].filter(Boolean).join(' · ')}</span>
                      </button>
                      <span className={`tx-amount ${item.amount < 0 ? 'out' : 'in'}`}>{formatAmount(item.amount)}</span>
                      {item.transaction ? (
                        <ClearedMark t={item.transaction} />
                      ) : (
                        <span className="cleared-mark repeat-mark" title="Wiederkehrend, wird am Tag selbst eingetragen" aria-label="Wiederkehrend">
                          <Icon name="sync" size={16} />
                        </span>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      )}
      <section className="ledger-part" aria-label="Aktuell">
        {upcoming.length > 0 && (
          <div className="ledger-head">
            <span>Aktuell</span>
          </div>
        )}
        {current.length === 0 ? (
          <p className="muted empty">{empty}</p>
        ) : (
          <TransactionList data={data} transactions={limit === undefined ? current : current.slice(0, limit)} withAccount={withAccount} />
        )}
      </section>
      {editing && <ScheduleDialog data={data} schedule={editing} onClose={() => setEditing(null)} />}
    </>
  )
}
