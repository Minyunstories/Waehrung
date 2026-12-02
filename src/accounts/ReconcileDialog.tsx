import { useId, useState, type FormEvent } from 'react'
import { formatAmount, formatPlain, parseAmount } from '../lib/money'
import { today } from '../lib/months'
import { confirmReconciled, reconcile } from '../storage/records'

interface Props {
  accountId: string
  cleared: number
  openCount: number
  onClose: () => void
}

/** Compares the confirmed balance with the bank. A difference becomes one transaction „Abgleich“. */
export function ReconcileDialog({ accountId, cleared, openCount, onClose }: Props) {
  const [step, setStep] = useState<'ask' | 'enter'>('ask')
  const [actual, setActual] = useState(formatPlain(cleared))
  const [error, setError] = useState<string | null>(null)
  const id = useId()
  const cents = parseAmount(actual)
  const difference = cents === null ? null : cents - cleared

  const finish = async (value: number) => {
    await reconcile(accountId, value, today())
    onClose()
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (cents === null) return setError('Bitte den Kontostand laut Bank eingeben.')
    await finish(cents)
  }

  return (
    <div
      className="dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      {step === 'ask' ? (
        <div className="dialog" role="dialog" aria-modal="true" aria-label="Konto abgleichen">
          <h2>Konto abgleichen</h2>
          <p>
            Bestätigter Kontostand: <strong>{formatAmount(cleared)}</strong>
          </p>
          <p className="muted small">
            Zeigt deine Bank genau diesen Betrag?
            {openCount > 0 && ` ${openCount === 1 ? 'Eine offene Buchung zählt' : `${openCount} offene Buchungen zählen`} noch nicht mit. Bestätige vorher, was die Bank schon gebucht hat (Haken in der Liste).`}
          </p>
          <div className="dialog-actions wrap">
            <button className="ghost" onClick={onClose}>
              Abbrechen
            </button>
            <button onClick={() => setStep('enter')}>Nein</button>
            <button className="primary" onClick={() => void confirmReconciled(accountId).then(onClose)}>
              Ja, stimmt
            </button>
          </div>
        </div>
      ) : (
        <form className="dialog" role="dialog" aria-modal="true" aria-label="Konto abgleichen" onSubmit={(e) => void submit(e)} noValidate>
          <h2>Konto abgleichen</h2>
          <label className="field" htmlFor={id}>
            <span>Kontostand laut Bank</span>
            <input id={id} inputMode="decimal" autoFocus value={actual} onChange={(e) => setActual(e.target.value)} />
          </label>
          {difference !== null && difference !== 0 && (
            <p className="small">
              Differenz: <strong>{formatAmount(difference)}</strong>. Sie wird als Buchung „Abgleich“ eingetragen und ändert „Zu verteilen“.
            </p>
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
              Abgleichen
            </button>
          </div>
        </form>
      )}
    </div>
  )
}
