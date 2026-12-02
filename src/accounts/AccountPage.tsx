import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useTransactionForm } from '../app/TransactionFormContext'
import type { BudgetSnapshot } from '../app/useBudget'
import { formatAmount } from '../lib/money'
import { saveAccount } from '../storage/records'
import { newestFirst, TransactionList } from '../transactions/TransactionList'
import { PromptDialog } from '../ui/Dialogs'
import { Icon } from '../ui/Icon'
import { balancesOf } from './balances'
import { ReconcileDialog } from './ReconcileDialog'
import './accounts.css'

export function AccountPage({ data }: { data: BudgetSnapshot }) {
  const { id } = useParams()
  const openForm = useTransactionForm()
  const [reconciling, setReconciling] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const account = data.accounts.find((a) => a.id === id)
  const balance = useMemo(() => balancesOf(data).get(id ?? ''), [data, id])
  const transactions = useMemo(
    () =>
      data.transactions
        .filter((t) => t.accountId === id)
        .sort(newestFirst),
    [data, id],
  )

  if (!data.loaded) return null
  if (!account || !balance) {
    return (
      <div className="page">
        <p className="muted">Dieses Konto gibt es nicht (mehr).</p>
        <Link to="/konten">Zu den Konten</Link>
      </div>
    )
  }

  return (
    <div className="page account-page">
      <header className="page-head">
        <Link to="/konten" className="back-link" aria-label="Zurück zu den Konten">
          <Icon name="back" />
        </Link>
        <h1>{account.name}</h1>
        <button className="ghost" onClick={() => setRenaming(true)}>
          Umbenennen
        </button>
      </header>
      <section className="account-summary">
        <div>
          <span className="muted small">Kontostand</span>
          <strong className={balance.total < 0 ? 'negative' : ''}>{formatAmount(balance.total)}</strong>
        </div>
        <div>
          <span className="muted small">Davon bestätigt</span>
          <span>{formatAmount(balance.cleared)}</span>
        </div>
        <div className="account-actions">
          <button onClick={() => setReconciling(true)}>Abgleichen</button>
          <button className="primary" onClick={() => openForm({ accountId: account.id })}>
            + Buchung
          </button>
        </div>
      </section>

      {transactions.length === 0 ? (
        <p className="muted empty">Noch keine Buchungen.</p>
      ) : (
        <TransactionList data={data} transactions={transactions} />
      )}

      <p className="account-close">
        <button className="ghost small" onClick={() => void saveAccount({ ...account, closed: account.closed ? undefined : true })}>
          {account.closed ? 'Konto wieder öffnen' : 'Konto schließen'}
        </button>
      </p>

      {reconciling && <ReconcileDialog accountId={account.id} cleared={balance.cleared} openCount={transactions.filter((t) => t.cleared === 'open').length} onClose={() => setReconciling(false)} />}
      {renaming && (
        <PromptDialog
          heading="Konto umbenennen"
          label="Name"
          initialValue={account.name}
          confirmLabel="Speichern"
          onCancel={() => setRenaming(false)}
          onConfirm={(name) => {
            setRenaming(false)
            if (name.trim()) void saveAccount({ ...account, name: name.trim() })
          }}
        />
      )}
    </div>
  )
}
