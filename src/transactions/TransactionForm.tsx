import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import type { BudgetSnapshot } from '../app/useBudget'
import { formatPlain, parseAmount } from '../lib/money'
import { today } from '../lib/months'
import { READY, type Transaction } from '../model/types'
import { deleteTransaction, payeeSuggestions, saveTransaction, type PayeeSuggestion } from '../storage/records'
import { CategorySelect } from './CategorySelect'
import './transactions.css'

type Kind = 'expense' | 'income' | 'transfer'

const LAST_ACCOUNT = 'mb.lastAccount'

function rememberedAccount(): string | null {
  try {
    return localStorage.getItem(LAST_ACCOUNT)
  } catch {
    return null
  }
}

interface Props {
  data: BudgetSnapshot
  /** An existing transaction to edit. */
  initial?: Transaction
  /** Preselected account for a new transaction. */
  accountId?: string
  onClose: () => void
}

/** Adding or changing a transaction. Built for speed: amount first, the rest is mostly prefilled. */
export function TransactionForm({ data, initial: given, accountId, onClose }: Props) {
  // A transfer is always edited from the side the money leaves, so its direction stays.
  const initial =
    given?.transferId && given.amount > 0 ? (data.transactions.find((t) => t.transferId === given.transferId && t.id !== given.id) ?? given) : given
  const accounts = data.accounts.filter((a) => !a.closed || a.id === initial?.accountId)
  const firstAccount =
    initial?.accountId ?? accountId ?? accounts.find((a) => a.id === rememberedAccount())?.id ?? accounts[0]?.id ?? ''
  // The sign decides: money coming in is income, whatever its category (refunds included).
  const [kind, setKind] = useState<Kind>(() => (initial?.transferId ? 'transfer' : initial && initial.amount > 0 ? 'income' : 'expense'))
  const [amount, setAmount] = useState(initial ? formatPlain(Math.abs(initial.amount)) : '')
  const [payee, setPayee] = useState(initial?.payee ?? '')
  const [categoryId, setCategoryId] = useState<string>(initial?.categoryId ?? '')
  const [account, setAccount] = useState(firstAccount)
  const [target, setTarget] = useState(initial?.transferAccountId ?? accounts.find((a) => a.id !== firstAccount)?.id ?? '')
  const [date, setDate] = useState(initial?.date ?? today())
  const [memo, setMemo] = useState(initial?.memo ?? '')
  const [cleared, setCleared] = useState(initial ? initial.cleared !== 'open' : false)
  const [error, setError] = useState<string | null>(null)
  const [suggestions, setSuggestions] = useState<PayeeSuggestion[]>([])
  const [confirmDelete, setConfirmDelete] = useState(false)
  const categoryTouched = useRef(!!initial)
  const amountRef = useRef<HTMLInputElement>(null)
  const ids = { amount: useId(), payee: useId(), category: useId(), account: useId(), target: useId(), date: useId(), memo: useId() }

  useEffect(() => {
    amountRef.current?.focus({ preventScroll: true })
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  useEffect(() => {
    if (kind === 'transfer') return setSuggestions([])
    let alive = true
    void payeeSuggestions(payee).then((found) => {
      if (alive) setSuggestions(found.filter((s) => s.payee !== payee))
    })
    return () => {
      alive = false
    }
  }, [payee, kind])

  const choosePayee = (suggestion: PayeeSuggestion) => {
    setPayee(suggestion.payee)
    if (!categoryTouched.current && suggestion.categoryId && suggestion.categoryId !== READY) setCategoryId(suggestion.categoryId)
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const cents = parseAmount(amount)
    if (cents === null || cents === 0) return setError('Bitte einen Betrag eingeben, z. B. 12,50.')
    if (!account) return setError('Bitte zuerst ein Konto anlegen.')
    if (kind === 'transfer' && (!target || target === account)) return setError('Bitte ein anderes Zielkonto wählen.')
    if (kind === 'expense' && !categoryId) return setError('Bitte eine Kategorie wählen.')
    const signed = kind === 'income' ? Math.abs(cents) : -Math.abs(cents)
    const reconciled = initial?.cleared === 'reconciled'
    await saveTransaction({
      ...(initial ?? {}),
      id: initial?.id,
      accountId: account,
      date,
      amount: signed,
      payee: kind === 'transfer' ? '' : payee.trim(),
      categoryId: kind === 'transfer' ? null : kind === 'income' ? categoryId || READY : categoryId,
      memo: memo.trim(),
      cleared: cleared ? (reconciled ? 'reconciled' : 'cleared') : 'open',
      transferAccountId: kind === 'transfer' ? target : undefined,
    })
    try {
      localStorage.setItem(LAST_ACCOUNT, account)
    } catch {
      // Only a convenience.
    }
    onClose()
  }

  const heading = initial ? 'Buchung bearbeiten' : 'Neue Buchung'

  return (
    <div
      className="dialog-backdrop sheet-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <form className="dialog sheet tx-form" role="dialog" aria-modal="true" aria-label={heading} onSubmit={(e) => void submit(e)} noValidate>
        <div className="sheet-head">
          <h2>{heading}</h2>
          <button type="button" className="ghost" onClick={onClose}>
            Abbrechen
          </button>
        </div>

        <div className="segmented" role="radiogroup" aria-label="Art">
          {(
            [
              ['expense', 'Ausgabe'],
              ['income', 'Einnahme'],
              ['transfer', 'Umbuchung'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={kind === value}
              className={kind === value ? 'active' : ''}
              onClick={() => {
                setKind(value)
                if (value === 'income' && !categoryTouched.current) setCategoryId(READY)
                if (value === 'expense' && categoryId === READY) setCategoryId('')
              }}
            >
              {label}
            </button>
          ))}
        </div>

        <label className="field amount-field" htmlFor={ids.amount}>
          <span>Betrag</span>
          <div className={`amount-input ${kind}`}>
            <span aria-hidden="true">{kind === 'income' ? '+' : kind === 'expense' ? '−' : ''}</span>
            <input
              id={ids.amount}
              ref={amountRef}
              aria-label="Betrag"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0,00"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value)
                setError(null)
              }}
            />
            <span aria-hidden="true">€</span>
          </div>
        </label>

        {kind === 'transfer' ? (
          <div className="field-row">
            <label className="field" htmlFor={ids.account}>
              <span>Von Konto</span>
              <select id={ids.account} value={account} onChange={(e) => setAccount(e.target.value)}>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field" htmlFor={ids.target}>
              <span>Nach Konto</span>
              <select id={ids.target} value={target} onChange={(e) => setTarget(e.target.value)}>
                {accounts
                  .filter((a) => a.id !== account)
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
              </select>
            </label>
          </div>
        ) : (
          <>
            <label className="field" htmlFor={ids.payee}>
              <span>{kind === 'income' ? 'Von' : 'Empfänger'}</span>
              <input id={ids.payee} type="text" autoComplete="off" value={payee} onChange={(e) => setPayee(e.target.value)} placeholder={kind === 'income' ? 'z. B. Gehalt' : 'z. B. Supermarkt'} />
            </label>
            {suggestions.length > 0 && (
              <div className="chips" aria-label="Frühere Empfänger">
                {suggestions.map((s) => (
                  <button type="button" key={s.payee} className="chip" onClick={() => choosePayee(s)}>
                    {s.payee}
                  </button>
                ))}
              </div>
            )}
            <label className="field" htmlFor={ids.category}>
              <span>Kategorie</span>
              <CategorySelect
                id={ids.category}
                data={data}
                value={categoryId}
                withReady
                placeholder="Kategorie wählen"
                onChange={(value) => {
                  categoryTouched.current = true
                  setCategoryId(value)
                }}
              />
            </label>
            <label className="field" htmlFor={ids.account}>
              <span>Konto</span>
              <select id={ids.account} value={account} onChange={(e) => setAccount(e.target.value)}>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}

        <div className="field-row">
          <label className="field" htmlFor={ids.date}>
            <span>Datum</span>
            <input id={ids.date} type="date" value={date} required onChange={(e) => e.target.value && setDate(e.target.value)} />
          </label>
          <label className="check-field">
            <input type="checkbox" checked={cleared} onChange={(e) => setCleared(e.target.checked)} />
            <span>Schon auf dem Konto</span>
          </label>
        </div>

        <label className="field" htmlFor={ids.memo}>
          <span>Notiz</span>
          <input id={ids.memo} type="text" value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="optional" />
        </label>

        {initial?.cleared === 'reconciled' && <p className="muted small">Diese Buchung ist schon abgeglichen. Änderungen verschieben den abgeglichenen Saldo.</p>}
        {error && (
          <p className="status-error" role="alert">
            {error}
          </p>
        )}

        <div className="sheet-actions">
          {initial &&
            (confirmDelete ? (
              <button
                type="button"
                className="danger"
                onClick={() => {
                  void deleteTransaction(initial.id).then(onClose)
                }}
              >
                Wirklich löschen
              </button>
            ) : (
              <button type="button" className="ghost danger" onClick={() => setConfirmDelete(true)}>
                Löschen
              </button>
            ))}
          <button type="submit" className="primary">
            Speichern
          </button>
        </div>
      </form>
    </div>
  )
}
