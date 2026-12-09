import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import type { BudgetSnapshot } from '../app/useBudget'
import { formatAmount } from '../lib/money'
import { today } from '../lib/months'
import { NewAccountDialog } from './NewAccountDialog'
import { balancesOf } from './balances'
import './accounts.css'

export function AccountsPage({ data }: { data: BudgetSnapshot }) {
  const [adding, setAdding] = useState(false)
  const now = today()
  const balances = useMemo(() => balancesOf(data, now), [data, now])
  const open = data.accounts.filter((a) => !a.closed)
  const closed = data.accounts.filter((a) => a.closed)
  const total = open.reduce((sum, a) => sum + (balances.get(a.id)?.total ?? 0), 0)

  return (
    <div className="page accounts-page">
      <header className="page-head">
        <h1>Konten</h1>
        <button onClick={() => setAdding(true)}>Konto hinzufügen</button>
      </header>
      <ul className="account-list">
        {open.map((account) => (
          <li key={account.id}>
            <Link to={`/konten/${account.id}`} className="account-link">
              <span>{account.name}</span>
              <span className={(balances.get(account.id)?.total ?? 0) < 0 ? 'negative' : ''}>{formatAmount(balances.get(account.id)?.total ?? 0)}</span>
            </Link>
          </li>
        ))}
        <li className="account-total">
          <span>Gesamt</span>
          <span className={total < 0 ? 'negative' : ''}>{formatAmount(total)}</span>
        </li>
      </ul>
      {closed.length > 0 && (
        <>
          <h2 className="section-title">Geschlossen</h2>
          <ul className="account-list closed">
            {closed.map((account) => (
              <li key={account.id}>
                <Link to={`/konten/${account.id}`} className="account-link">
                  <span>{account.name}</span>
                  <span>{formatAmount(balances.get(account.id)?.total ?? 0)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
      {adding && <NewAccountDialog onClose={() => setAdding(false)} />}
    </div>
  )
}
