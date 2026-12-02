import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import type { BudgetSnapshot } from '../app/useBudget'
import { formatAmount, formatPlain, parseAmount } from '../lib/money'
import { monthLabel } from '../lib/months'
import type { MonthSummary } from '../model/budget'
import { READY } from '../model/types'
import { moveMoney } from '../storage/records'
import { CategorySelect } from '../transactions/CategorySelect'

/** Empty from/to: the person picks it in the dialog. */
export interface MoveRequest {
  month: string
  from: string
  to: string
  amount?: number
}

interface Props {
  request: MoveRequest
  data: BudgetSnapshot
  summary: MonthSummary
  onClose: () => void
}

export function MoveMoneyDialog({ request, data, summary, onClose }: Props) {
  const [from, setFrom] = useState(request.from)
  const [to, setTo] = useState(request.to)
  const availableOf = (id: string) => (id === READY ? summary.readyToAssign : (summary.rows.get(id)?.available ?? 0))
  const suggested = request.amount ?? (request.from ? Math.max(0, availableOf(request.from)) : 0)
  const [amount, setAmount] = useState(suggested > 0 ? formatPlain(suggested) : '')
  const [error, setError] = useState<string | null>(null)
  const amountRef = useRef<HTMLInputElement>(null)
  const ids = { amount: useId(), from: useId(), to: useId() }
  const nameOf = (id: string) => (id === READY ? '„Zu verteilen“' : `„${data.categories.find((c) => c.id === id)?.name ?? '?'}“`)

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
    if (cents === null || cents <= 0) return setError('Bitte einen Betrag eingeben.')
    if (!from || !to) return setError('Bitte beide Seiten wählen.')
    if (from === to) return setError('Von und Nach sind gleich.')
    await moveMoney(request.month, from, to, cents)
    onClose()
  }

  const fixedFrom = request.from !== ''
  const fixedTo = request.to !== ''
  const heading = fixedTo && !fixedFrom ? `Geld für ${nameOf(request.to)}` : 'Geld verschieben'

  return (
    <div
      className="dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <form className="dialog move-dialog" role="dialog" aria-modal="true" aria-label={heading} onSubmit={(e) => void submit(e)} noValidate>
        <h2>{heading}</h2>
        <p className="muted small">{monthLabel(request.month)}</p>
        <label className="field" htmlFor={ids.amount}>
          <span>Betrag</span>
          <input id={ids.amount} ref={amountRef} inputMode="decimal" value={amount} placeholder="0,00" onChange={(e) => setAmount(e.target.value)} />
        </label>
        {fixedFrom ? (
          <p className="move-side">
            Von {nameOf(from)} <span className="muted">({formatAmount(availableOf(from))} verfügbar)</span>
          </p>
        ) : (
          <label className="field" htmlFor={ids.from}>
            <span>Von</span>
            <CategorySelect id={ids.from} data={data} value={from} onChange={setFrom} withReady readyLabel={`Zu verteilen (${formatAmount(summary.readyToAssign)})`} placeholder="Woher?" exclude={to} />
          </label>
        )}
        {fixedTo ? (
          <p className="move-side">Nach {nameOf(to)}</p>
        ) : (
          <label className="field" htmlFor={ids.to}>
            <span>Nach</span>
            <CategorySelect id={ids.to} data={data} value={to} onChange={setTo} withReady readyLabel="Zurück nach „Zu verteilen“" placeholder="Wohin?" exclude={from} />
          </label>
        )}
        {error && (
          <p className="status-error" role="alert">
            {error}
          </p>
        )}
        <div className="dialog-actions">
          <button type="button" className="ghost" onClick={onClose}>
            Abbrechen
          </button>
          <button type="submit" className="primary">
            Verschieben
          </button>
        </div>
      </form>
    </div>
  )
}
