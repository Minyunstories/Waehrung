import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import type { BudgetSnapshot } from '../app/useBudget'
import { TransactionForm } from './TransactionForm'

/**
 * The phone's start page: only the form, no balances or budget numbers on the screen,
 * so it can be used in a shop without others seeing the budget.
 */
export function QuickEntryPage({ data }: { data: BudgetSnapshot }) {
  const [round, setRound] = useState(0)
  const [saved, setSaved] = useState<string | null>(null)

  useEffect(() => {
    if (!saved) return
    const timer = setTimeout(() => setSaved(null), 4000)
    return () => clearTimeout(timer)
  }, [saved])

  if (data.accounts.length === 0) {
    return (
      <div className="page entry-page">
        <p className="muted empty">
          Noch kein Konto. <Link to="/konten">Konto anlegen</Link>
        </p>
      </div>
    )
  }

  return (
    <div className="page entry-page">
      <header className="page-head">
        <h1>Eintragen</h1>
      </header>
      {saved && (
        <p className="entry-saved" role="status">
          ✓ Gespeichert: {saved}
        </p>
      )}
      <TransactionForm key={round} data={data} inline onSaved={setSaved} onClose={() => {
          setRound((n) => n + 1)
          window.scrollTo(0, 0)
        }} />
    </div>
  )
}
