import { useId, useState, type FormEvent } from 'react'
import { formatAmount, parseAmount } from '../lib/money'
import { assignEach, fillGoals } from '../storage/records'

interface Props {
  month: string
  selected: string[]
  /** What the goals of the selection still need this month, already capped by „Zu verteilen“. */
  fillable: number
  onClear: () => void
  onDone: (message: string) => void
}

/** Shown while categories are ticked: fill their goals, or give each the same amount. */
export function SelectionBar({ month, selected, fillable, onClear, onDone }: Props) {
  const [amount, setAmount] = useState('')
  const [error, setError] = useState<string | null>(null)
  const amountId = useId()
  const count = selected.length

  const fill = async () => {
    const cents = await fillGoals(month, new Set(selected))
    onDone(cents > 0 ? `${formatAmount(cents)} auf Ziele verteilt` : 'Nichts mehr zu verteilen')
  }

  const each = async (event: FormEvent) => {
    event.preventDefault()
    const cents = parseAmount(amount)
    if (cents === null || cents === 0) return setError('Betrag?')
    await assignEach(month, selected, cents)
    setAmount('')
    setError(null)
    onDone(`Je ${formatAmount(cents)} zugewiesen, zusammen ${formatAmount(cents * count)}`)
  }

  return (
    <div className="selection-bar" role="region" aria-label="Auswahl">
      <div className="selection-head">
        <strong>{count === 1 ? '1 Kategorie' : `${count} Kategorien`}</strong>
        <button type="button" className="ghost selection-clear" onClick={onClear}>
          Auswahl aufheben
        </button>
      </div>
      <div className="selection-actions">
        {fillable > 0 && (
          <button type="button" className="primary" onClick={() => void fill()}>
            Ziele auffüllen ({formatAmount(fillable)})
          </button>
        )}
        <form className="selection-each" onSubmit={(e) => void each(e)} noValidate>
          <label htmlFor={amountId} className="visually-hidden">
            Betrag für jede ausgewählte Kategorie
          </label>
          <input
            id={amountId}
            inputMode="decimal"
            placeholder="Je … €"
            value={amount}
            aria-invalid={error ? true : undefined}
            onChange={(e) => {
              setAmount(e.target.value)
              setError(null)
            }}
          />
          <button type="submit">Je dazu</button>
        </form>
      </div>
      {error && (
        <p className="status-error" role="alert">
          Bitte einen Betrag eingeben.
        </p>
      )}
    </div>
  )
}
