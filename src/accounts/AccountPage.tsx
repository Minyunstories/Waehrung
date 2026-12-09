import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useTransactionForm } from '../app/TransactionFormContext'
import type { BudgetSnapshot } from '../app/useBudget'
import { formatAmount } from '../lib/money'
import { formatDate, today } from '../lib/months'
import { confirmReconciled, saveAccount } from '../storage/records'
import { Ledger, newestFirst } from '../transactions/TransactionList'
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
  const now = today()
  const balance = useMemo(() => balancesOf(data, now).get(id ?? ''), [data, id, now])
  const [justReconciled, setJustReconciled] = useState<number | null>(null)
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
          <span className="muted small">Kontostand heute</span>
          <strong className={balance.total < 0 ? 'negative' : ''}>{formatAmount(balance.total)}</strong>
        </div>
        <div>
          <span className="muted small">Davon bestätigt</span>
          <span>{formatAmount(balance.cleared)}</span>
        </div>
        <div className="account-reconcile">
          <button
            className="reconcile-button"
            title="Die Bank zeigt genau den bestätigten Betrag: alles Bestätigte wird abgeglichen."
            onClick={() => {
              const amount = balance.cleared
              void confirmReconciled(account.id, now).then(() => setJustReconciled(amount))
            }}
          >
            <Icon name="check" size={18} />
            Mit Konto abgeglichen
          </button>
          <button className="ghost small" onClick={() => setReconciling(true)}>
            Bank zeigt anderen Betrag
          </button>
          <span className="muted small reconcile-note" role="status">
            {justReconciled !== null
              ? `✓ Abgeglichen mit ${formatAmount(justReconciled)}`
              : account.reconciledAt
                ? `Zuletzt abgeglichen am ${formatDate(account.reconciledAt)}`
                : 'Noch nie abgeglichen'}
          </span>
        </div>
        <div className="account-actions">
          <button className="primary" onClick={() => openForm({ accountId: account.id })}>
            + Buchung
          </button>
        </div>
      </section>

      <Ledger data={data} transactions={transactions} accountId={account.id} />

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
