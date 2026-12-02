import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { formatPlain, parseAmount } from '../lib/money'
import { addMonths, MONTH_NAMES, monthLabel } from '../lib/months'
import type { Category, Goal } from '../model/types'
import { setGoal } from '../storage/records'
import '../transactions/transactions.css'

const KINDS: [Goal['kind'], string][] = [
  ['monthly', 'Monatlich'],
  ['yearly', 'Jährlich'],
  ['by-date', 'Bis Monat'],
  ['balance', 'Ohne Datum'],
]

const HINT: Record<Goal['kind'], string> = {
  monthly: 'Jeden Monat so viel zuweisen.',
  yearly: 'So viel wird jedes Jahr im gewählten Monat fällig. Die App verteilt es auf die Monate davor und fängt danach von vorn an.',
  'by-date': 'So viel soll bis Ende des Monats da sein. Die App verteilt den Rest auf die Monate bis dahin.',
  balance: 'So viel soll irgendwann da sein, ohne festen Termin.',
}

interface Props {
  category: Category
  /** The month shown in the budget; by-date goals start from here. */
  month: string
  onClose: () => void
}

export function GoalDialog({ category, month, onClose }: Props) {
  const goal = category.goal
  const [kind, setKind] = useState<Goal['kind']>(goal?.kind ?? 'monthly')
  const [amount, setAmount] = useState(goal ? formatPlain(goal.amount) : '')
  // The list starts at the shown month; an older target month stays selectable.
  const first = goal?.month && goal.month < month ? goal.month : month
  const months = Array.from({ length: 61 }, (_, i) => addMonths(first, i))
  if (goal?.month && !months.includes(goal.month)) months.push(goal.month)
  const [target, setTarget] = useState(goal?.month ?? addMonths(month, 3))
  const [dueMonth, setDueMonth] = useState(goal?.dueMonth ?? Number(month.slice(5)))
  const [error, setError] = useState<string | null>(null)
  const amountRef = useRef<HTMLInputElement>(null)
  const ids = { amount: useId(), month: useId(), due: useId() }

  useEffect(() => {
    amountRef.current?.focus({ preventScroll: true })
    amountRef.current?.select()
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const cents = parseAmount(amount)
    if (cents === null || cents <= 0) return setError('Bitte einen Betrag über 0 eingeben.')
    await setGoal(
      category.id,
      kind === 'by-date' ? { kind, amount: cents, month: target } : kind === 'yearly' ? { kind, amount: cents, dueMonth } : { kind, amount: cents },
    )
    onClose()
  }

  const remove = async () => {
    await setGoal(category.id, null)
    onClose()
  }

  const heading = `Ziel für „${category.name}“`
  return (
    <div
      className="dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <form className="dialog goal-dialog" role="dialog" aria-modal="true" aria-label={heading} onSubmit={(e) => void submit(e)} noValidate>
        <h2>{heading}</h2>
        <div className="segmented" role="radiogroup" aria-label="Art des Ziels">
          {KINDS.map(([value, label]) => (
            <button key={value} type="button" role="radio" aria-checked={kind === value} className={kind === value ? 'active' : ''} onClick={() => setKind(value)}>
              {label}
            </button>
          ))}
        </div>
        <p className="muted small">{HINT[kind]}</p>
        <label className="field" htmlFor={ids.amount}>
          <span>{kind === 'monthly' ? 'Betrag pro Monat' : kind === 'yearly' ? 'Betrag pro Jahr' : 'Zielbetrag'}</span>
          <input id={ids.amount} ref={amountRef} inputMode="decimal" value={amount} placeholder="0,00" onChange={(e) => setAmount(e.target.value)} />
        </label>
        {kind === 'yearly' && (
          <label className="field" htmlFor={ids.due}>
            <span>Fällig im</span>
            <select id={ids.due} value={dueMonth} onChange={(e) => setDueMonth(Number(e.target.value))}>
              {MONTH_NAMES.map((name, i) => (
                <option key={name} value={i + 1}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        )}
        {kind === 'by-date' && (
          <label className="field" htmlFor={ids.month}>
            <span>Bis Ende</span>
            <select id={ids.month} value={target} onChange={(e) => setTarget(e.target.value)}>
              {months.map((m) => (
                <option key={m} value={m}>
                  {monthLabel(m)}
                </option>
              ))}
            </select>
          </label>
        )}
        {error && (
          <p className="status-error" role="alert">
            {error}
          </p>
        )}
        <div className="dialog-actions wrap">
          {goal && (
            <button type="button" className="ghost danger goal-remove" onClick={() => void remove()}>
              Ziel löschen
            </button>
          )}
          <button type="button" className="ghost" onClick={onClose}>
            Abbrechen
          </button>
          <button type="submit" className="primary">
            Speichern
          </button>
        </div>
      </form>
    </div>
  )
}
