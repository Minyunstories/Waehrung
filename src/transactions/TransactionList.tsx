import { useTransactionForm } from '../app/TransactionFormContext'
import type { BudgetSnapshot } from '../app/useBudget'
import { formatAmount } from '../lib/money'
import { formatDate } from '../lib/months'
import { READY, SPLIT, type Transaction } from '../model/types'
import { setCleared } from '../storage/records'
import { Icon } from '../ui/Icon'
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
            {showDate && <div className="tx-date">{formatDate(t.date)}</div>}
            <div className="tx-row">
              <button className="tx-main ghost" onClick={() => openForm({ transaction: t })}>
                <span className="tx-title">{title}</span>
                {sub && <span className="tx-sub">{sub}</span>}
              </button>
              <span className={`tx-amount ${t.amount < 0 ? 'out' : 'in'}`}>{formatAmount(t.amount)}</span>
              {t.cleared === 'reconciled' ? (
                <span className="cleared-mark reconciled" title="Abgeglichen" aria-label="Abgeglichen">
                  <Icon name="lock" size={16} />
                </span>
              ) : (
                <button
                  className={`cleared-mark ghost ${t.cleared}`}
                  aria-label={t.cleared === 'cleared' ? 'Bestätigt, antippen für offen' : 'Offen, antippen zum Bestätigen'}
                  aria-pressed={t.cleared === 'cleared'}
                  onClick={() => void setCleared(t.id, t.cleared === 'cleared' ? 'open' : 'cleared')}
                >
                  <Icon name="check" size={16} />
                </button>
              )}
            </div>
          </li>
        )
      })}
    </ul>
  )
}
