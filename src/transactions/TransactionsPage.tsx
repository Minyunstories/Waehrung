import { useMemo, useState } from 'react'
import { useTransactionForm } from '../app/TransactionFormContext'
import type { BudgetSnapshot } from '../app/useBudget'
import { SchedulesSection } from '../settings/SchedulesSection'
import { describeTransaction, newestFirst, TransactionList } from './TransactionList'
import '../settings/settings.css'
import './transactions.css'

const PAGE = 100

/** All transactions of all accounts, newest first, with search; below them the repeating ones. */
export function TransactionsPage({ data }: { data: BudgetSnapshot }) {
  const openForm = useTransactionForm()
  const [query, setQuery] = useState('')
  const [accountId, setAccountId] = useState('')
  const [shown, setShown] = useState(PAGE)

  const matching = useMemo(() => {
    const names = new Map(data.categories.map((c) => [c.id, c.name]))
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
    return data.transactions
      .filter((t) => !accountId || t.accountId === accountId)
      .filter((t) => {
        if (words.length === 0) return true
        const { title, sub } = describeTransaction(t, data, true)
        // Split parts count too: their categories and notes are not in the summary line.
        const parts = (t.splits ?? []).map((part) => `${names.get(part.categoryId) ?? ''} ${part.memo ?? ''}`).join(' ')
        const text = `${title} ${sub} ${t.memo} ${parts}`.toLowerCase()
        return words.every((w) => text.includes(w))
      })
      .sort(newestFirst)
  }, [data, query, accountId])

  return (
    <div className="page transactions-page">
      <header className="page-head">
        <h1>Buchungen</h1>
      </header>
      <div className="tx-filters">
        <input type="search" aria-label="Buchungen durchsuchen" placeholder="Suchen: Empfänger, Kategorie, Notiz" value={query} onChange={(e) => setQuery(e.target.value)} />
        {data.accounts.length > 1 && (
          <select aria-label="Konto" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            <option value="">Alle Konten</option>
            {data.accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        )}
      </div>
      {matching.length === 0 ? (
        <p className="muted empty">{data.transactions.length === 0 ? 'Noch keine Buchungen.' : 'Nichts gefunden.'}</p>
      ) : (
        <TransactionList data={data} transactions={matching.slice(0, shown)} withAccount={!accountId} />
      )}
      {matching.length > shown && (
        <button className="ghost more-tx" onClick={() => setShown(shown + PAGE)}>
          Ältere anzeigen ({matching.length - shown})
        </button>
      )}

      <SchedulesSection data={data} onAdd={data.accounts.length > 0 ? () => openForm({ repeat: true }) : undefined} />
    </div>
  )
}
