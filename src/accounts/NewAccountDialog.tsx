import { useId, useState, type FormEvent } from 'react'
import { parseAmount } from '../lib/money'
import { today } from '../lib/months'
import { createAccount } from '../storage/records'

/** Name and today's balance. The balance becomes money „Zu verteilen“. */
export function NewAccountDialog({ onClose, onCreated }: { onClose: () => void; onCreated?: (id: string) => void }) {
  const [name, setName] = useState('')
  const [balance, setBalance] = useState('')
  const [error, setError] = useState<string | null>(null)
  const ids = { name: useId(), balance: useId() }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!name.trim()) return setError('Bitte einen Namen eingeben.')
    const cents = balance.trim() === '' ? 0 : parseAmount(balance)
    if (cents === null) return setError('Der Kontostand ist keine Zahl, z. B. 1.234,56 oder -50.')
    const id = await createAccount(name, cents, today())
    onCreated?.(id)
    onClose()
  }

  return (
    <div
      className="dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <form className="dialog" role="dialog" aria-modal="true" aria-label="Konto hinzufügen" onSubmit={(e) => void submit(e)} noValidate>
        <h2>Konto hinzufügen</h2>
        <label className="field" htmlFor={ids.name}>
          <span>Name</span>
          <input id={ids.name} type="text" autoFocus value={name} placeholder="z. B. Girokonto" onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="field" htmlFor={ids.balance}>
          <span>Kontostand heute</span>
          <input id={ids.balance} inputMode="decimal" value={balance} placeholder="0,00" onChange={(e) => setBalance(e.target.value)} />
        </label>
        <p className="muted small">Bei einer Kreditkarte mit offenem Betrag ein Minus davor schreiben.</p>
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
            Anlegen
          </button>
        </div>
      </form>
    </div>
  )
}
