import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useTransactionForm } from '../app/TransactionFormContext'
import type { BudgetSnapshot } from '../app/useBudget'
import { formatAmount } from '../lib/money'
import { formatDate } from '../lib/months'
import { READY, SPLIT, type Transaction } from '../model/types'
import { saveAccount, setCleared } from '../storage/records'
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
        .sort((a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : a.updatedAt < b.updatedAt ? 1 : -1)),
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

  const describe = (t: Transaction) => {
    if (t.transferAccountId) {
      const other = data.accounts.find((a) => a.id === t.transferAccountId)?.name ?? 'anderes Konto'
      return { title: t.amount < 0 ? `Umbuchung nach ${other}` : `Umbuchung von ${other}`, sub: t.memo }
    }
    const category = t.categoryId === SPLIT ? `${t.splits?.length ?? 0} Kategorien` : t.categoryId === READY ? 'Zu verteilen' : (data.categories.find((c) => c.id === t.categoryId)?.name ?? 'Ohne Kategorie')
    return { title: t.payee || category, sub: [t.payee ? category : '', t.memo].filter(Boolean).join(' · ') }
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
        <ul className="tx-list">
          {transactions.map((t, index) => {
            const { title, sub } = describe(t)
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
