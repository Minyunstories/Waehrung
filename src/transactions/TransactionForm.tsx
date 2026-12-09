import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import type { BudgetSnapshot } from '../app/useBudget'
import { formatAmount, formatPlain, parseAmount } from '../lib/money'
import { today } from '../lib/months'
import { READY, SPLIT, type Rhythm, type Split, type Transaction } from '../model/types'
import { createSchedule, generateDue } from '../schedules/schedules'
import { RHYTHM_LABEL } from '../schedules/labels'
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
  /** New transaction that repeats: „Wiederholen“ starts at monthly. */
  repeat?: boolean
  onClose: () => void
  /** Shown as a page of its own (phone start page) instead of a dialog. */
  inline?: boolean
  /** Called after saving, with a short description of what was saved, its date and account. */
  onSaved?: (summary: string, saved: { date: string; accountId: string }) => void
  /** Date of a new transaction (default today). */
  date?: string
  /** Inline, but with all fields open (the side bar on a wide screen). */
  showAll?: boolean
}

/** Adding or changing a transaction. Built for speed: amount first, the rest is mostly prefilled. */
export function TransactionForm({ data, initial: given, accountId, repeat: repeating, onClose, inline, onSaved, date: startDate, showAll }: Props) {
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
  const [categoryId, setCategoryId] = useState<string>(initial?.categoryId === SPLIT ? '' : (initial?.categoryId ?? ''))
  /** Null: one category. Otherwise the parts, amounts as typed (without sign). */
  const [parts, setParts] = useState<{ categoryId: string; amount: string }[] | null>(() =>
    initial?.categoryId === SPLIT && initial.splits ? initial.splits.map((p) => ({ categoryId: p.categoryId, amount: formatPlain(Math.abs(p.amount)) })) : null,
  )
  const [account, setAccount] = useState(firstAccount)
  const [target, setTarget] = useState(initial?.transferAccountId ?? accounts.find((a) => a.id !== firstAccount)?.id ?? '')
  const [date, setDate] = useState(initial?.date ?? startDate ?? today())
  const [memo, setMemo] = useState(initial?.memo ?? '')
  const [cleared, setCleared] = useState(initial ? initial.cleared !== 'open' : false)
  const [error, setError] = useState<string | null>(null)
  const [repeat, setRepeat] = useState<Rhythm | ''>(repeating && !given ? 'month' : '')
  /** On the entry page the rarely needed fields wait behind a button. */
  const [more, setMore] = useState(!!showAll)
  const [until, setUntil] = useState('')
  const [suggestions, setSuggestions] = useState<PayeeSuggestion[]>([])
  const [confirmDelete, setConfirmDelete] = useState(false)
  const categoryTouched = useRef(!!initial)
  const amountRef = useRef<HTMLInputElement>(null)
  const ids = { repeat: useId(), until: useId(), amount: useId(), payee: useId(), category: useId(), account: useId(), target: useId(), date: useId(), memo: useId() }

  useEffect(() => {
    amountRef.current?.focus({ preventScroll: true })
  }, [])

  useEffect(() => {
    if (inline) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose, inline])

  useEffect(() => {
    if (kind === 'transfer') return setSuggestions([])
    let alive = true
    void payeeSuggestions(payee, 50).then((found) => {
      if (!alive) return
      setSuggestions(found.filter((s) => s.payee !== payee).slice(0, 6))
      // A payee typed out in full gets the category it had last time, as long as none was picked by hand.
      const known = found.find((s) => s.payee.toLocaleLowerCase('de') === payee.trim().toLocaleLowerCase('de'))
      if (known && kind === 'expense' && !categoryTouched.current && known.categoryId && known.categoryId !== READY) setCategoryId(known.categoryId)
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
    const sign = kind === 'income' ? 1 : -1
    const signed = sign * Math.abs(cents)
    let splits: Split[] | undefined
    if (kind !== 'transfer' && parts) {
      splits = []
      for (const part of parts) {
        const value = parseAmount(part.amount)
        if (!part.categoryId || value === null || value <= 0) return setError('Bitte in jeder Zeile eine Kategorie und einen Betrag angeben.')
        splits.push({ categoryId: part.categoryId, amount: sign * value })
      }
      if (splits.reduce((sum, p) => sum + p.amount, 0) !== signed) return setError('Die Teile ergeben noch nicht den ganzen Betrag.')
    } else if (kind === 'expense' && !categoryId) return setError('Bitte eine Kategorie wählen.')
    const reconciled = initial?.cleared === 'reconciled'
    const categoryValue = kind === 'transfer' ? null : splits ? SPLIT : kind === 'income' ? categoryId || READY : categoryId
    if (repeat) {
      if (until && until < date) return setError('„Bis“ liegt vor dem ersten Datum.')
      // The first date is entered by the schedule itself, so both devices agree on it.
      await createSchedule({
        start: date,
        every: repeat,
        ...(until ? { until } : {}),
        template: {
          accountId: account,
          amount: signed,
          payee: kind === 'transfer' ? '' : payee.trim(),
          categoryId: categoryValue,
          memo: memo.trim(),
          ...(splits ? { splits } : {}),
          ...(kind === 'transfer' ? { transferAccountId: target } : {}),
        },
      })
      await generateDue(today())
    } else {
      await saveTransaction({
        ...(initial ?? {}),
        id: initial?.id,
        accountId: account,
        date,
        amount: signed,
        payee: kind === 'transfer' ? '' : payee.trim(),
        categoryId: categoryValue,
        splits,
        memo: memo.trim(),
        cleared: cleared ? (reconciled ? 'reconciled' : 'cleared') : 'open',
        transferAccountId: kind === 'transfer' ? target : undefined,
      })
    }
    try {
      localStorage.setItem(LAST_ACCOUNT, account)
    } catch {
      // Only a convenience.
    }
    const who = kind === 'transfer' ? `Umbuchung nach ${accounts.find((a) => a.id === target)?.name ?? ''}`.trim() : payee.trim()
    onSaved?.(`${formatAmount(signed)}${who ? ` · ${who}` : ''}${repeat ? ` · ${RHYTHM_LABEL[repeat]}` : ''}`, { date, accountId: account })
    onClose()
  }

  const heading = initial ? 'Buchung bearbeiten' : 'Neue Buchung'

  const form = (
      <form
        className={inline ? 'entry-form tx-form' : 'dialog sheet tx-form'}
        role={inline ? 'form' : 'dialog'}
        aria-modal={inline ? undefined : true}
        aria-label={inline ? 'Eintragen' : heading}
        onSubmit={(e) => void submit(e)}
        noValidate
      >
        {!inline && (
          <div className="sheet-head">
            <h2>{heading}</h2>
            <button type="button" className="ghost" onClick={onClose}>
              Abbrechen
            </button>
          </div>
        )}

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
            {parts ? (
              <SplitRows data={data} parts={parts} total={parseAmount(amount)} onChange={setParts} />
            ) : (
              <div className="field">
                <div className="field-label-row">
                  <label htmlFor={ids.category}>Kategorie</label>
                  <button
                    type="button"
                    className="ghost link-button"
                    onClick={() => {
                      const total = parseAmount(amount)
                      setParts([
                        { categoryId, amount: total ? formatPlain(Math.abs(total)) : '' },
                        { categoryId: '', amount: '' },
                      ])
                    }}
                  >
                    Aufteilen
                  </button>
                </div>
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
              </div>
            )}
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

        {inline && !more ? (
          <button type="button" className="ghost link-button more-button" onClick={() => setMore(true)}>
            Datum, Wiederholen, Notiz …
          </button>
        ) : (
          <>
        <div className="field-row">
          <label className="field" htmlFor={ids.date}>
            <span>Datum</span>
            <input id={ids.date} type="date" value={date} required onChange={(e) => e.target.value && setDate(e.target.value)} />
          </label>
          {!repeat && (
            <label className="check-field">
              <input type="checkbox" checked={cleared} onChange={(e) => setCleared(e.target.checked)} />
              <span>Schon auf dem Konto</span>
            </label>
          )}
        </div>

        {!initial && (
          <div className="field-row">
            <label className="field" htmlFor={ids.repeat}>
              <span>Wiederholen</span>
              <select id={ids.repeat} value={repeat} onChange={(e) => setRepeat(e.target.value as Rhythm | '')}>
                <option value="">Nicht wiederholen</option>
                {(Object.keys(RHYTHM_LABEL) as Rhythm[]).map((r) => (
                  <option key={r} value={r}>
                    {RHYTHM_LABEL[r]}
                  </option>
                ))}
              </select>
            </label>
            {repeat && (
              <label className="field" htmlFor={ids.until}>
                <span>Bis (optional)</span>
                <input id={ids.until} type="date" value={until} onChange={(e) => setUntil(e.target.value)} />
              </label>
            )}
          </div>
        )}

        <label className="field" htmlFor={ids.memo}>
          <span>Notiz</span>
          <input id={ids.memo} type="text" value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="optional" />
        </label>
          </>
        )}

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
  )
  if (inline) return form
  return (
    <div
      className="dialog-backdrop sheet-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      {form}
    </div>
  )
}

interface SplitProps {
  data: BudgetSnapshot
  parts: { categoryId: string; amount: string }[]
  /** The whole amount as typed, null while it is not a number. */
  total: number | null
  onChange: (parts: { categoryId: string; amount: string }[] | null) => void
}

/** One row per category; shows what is left to give a category. */
function SplitRows({ data, parts, total, onChange }: SplitProps) {
  const used = parts.reduce((sum, p) => sum + Math.abs(parseAmount(p.amount) ?? 0), 0)
  const left = total === null ? null : Math.abs(total) - used
  const update = (index: number, change: Partial<{ categoryId: string; amount: string }>) =>
    onChange(parts.map((p, i) => (i === index ? { ...p, ...change } : p)))

  return (
    <fieldset className="split-rows">
      <legend>Aufgeteilt</legend>
      {parts.map((part, index) => (
        <div className="split-row" key={index}>
          <CategorySelect
            data={data}
            value={part.categoryId}
            withReady
            placeholder="Kategorie"
            ariaLabel={`Kategorie Teil ${index + 1}`}
            onChange={(value) => update(index, { categoryId: value })}
          />
          <input
            inputMode="decimal"
            aria-label={`Betrag Teil ${index + 1}`}
            placeholder="0,00"
            value={part.amount}
            onChange={(e) => update(index, { amount: e.target.value })}
          />
          <button
            type="button"
            className="ghost icon-button"
            aria-label={`Teil ${index + 1} entfernen`}
            onClick={() => {
              const next = parts.filter((_, i) => i !== index)
              onChange(next.length === 0 ? null : next)
            }}
          >
            ×
          </button>
        </div>
      ))}
      <div className="split-foot">
        <button
          type="button"
          className="ghost link-button"
          onClick={() => onChange([...parts, { categoryId: '', amount: left && left > 0 ? formatPlain(left) : '' }])}
        >
          + Weitere Kategorie
        </button>
        {left !== null && (
          <span className={left === 0 ? 'split-done' : 'split-left'} role="status">
            {left === 0 ? 'Alles verteilt' : left > 0 ? `Noch ${formatAmount(left)}` : `${formatAmount(-left)} zu viel`}
          </span>
        )}
      </div>
    </fieldset>
  )
}
