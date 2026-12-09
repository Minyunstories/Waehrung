import { useState } from 'react'
import type { BudgetSnapshot } from '../app/useBudget'
import { formatDate, today } from '../lib/months'
import { TransactionForm } from './TransactionForm'

/**
 * On a wide screen: the entry form always at the right, for entering several bookings in one go.
 * After saving it starts again with the same date and account (the account is remembered by the form);
 * on an account's page it starts with that account.
 */
export function SideEntry({ data, accountId }: { data: BudgetSnapshot; accountId?: string }) {
  const [round, setRound] = useState(0)
  const [date, setDate] = useState(today)
  const [saved, setSaved] = useState<string[]>([])

  return (
    <aside className="side-entry" aria-label="Schnell eintragen">
      <h2>Eintragen</h2>
      <TransactionForm
        key={`${round}:${accountId ?? ''}`}
        data={data}
        accountId={accountId}
        inline
        showAll
        date={date}
        onSaved={(summary, entry) => {
          setDate(entry.date)
          setSaved((list) => [`${formatDate(entry.date).slice(0, 6)} · ${summary}`, ...list].slice(0, 8))
        }}
        onClose={() => setRound((n) => n + 1)}
      />
      {saved.length > 0 && (
        <section className="side-saved" aria-label="Eben eingetragen">
          <h3>Eben eingetragen</h3>
          <ul>
            {saved.map((line, index) => (
              <li key={saved.length - index}>✓ {line}</li>
            ))}
          </ul>
        </section>
      )}
    </aside>
  )
}
