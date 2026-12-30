import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import type { BudgetSnapshot } from '../app/useBudget'
import { parseAmount } from '../lib/money'
import { today } from '../lib/months'
import { restartBudget } from '../storage/restart'
import { downloadBackup } from '../sync/backup'
import { useSync } from '../sync/SyncProvider'

/** Asks for today's balance of every open account, saves the old state as a ZIP and starts over. */
export function RestartDialog({ data, onClose }: { data: BudgetSnapshot; onClose: () => void }) {
  const accounts = data.accounts.filter((a) => !a.closed)
  const [values, setValues] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const sync = useSync()
  const navigate = useNavigate()

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    const balances = new Map<string, number>()
    for (const account of accounts) {
      const text = (values[account.id] ?? '').trim()
      if (!text) return setError(`Bitte den Kontostand von „${account.name}“ eingeben (0, wenn nichts drauf ist).`)
      const cents = parseAmount(text)
      if (cents === null) return setError(`Der Kontostand von „${account.name}“ ist keine Zahl, z. B. 1.234,56 oder -50.`)
      balances.set(account.id, cents)
    }
    setBusy(true)
    setError(null)
    try {
      await downloadBackup()
    } catch {
      setBusy(false)
      return setError('Die Sicherung konnte nicht erstellt werden. Es wurde nichts geändert.')
    }
    try {
      await restartBudget(balances, today())
    } catch {
      setBusy(false)
      return setError('Der Neustart ist nicht ganz durchgelaufen. Bitte versuche es noch einmal.')
    }
    onClose()
    navigate('/budget')
    window.scrollTo(0, 0)
  }

  const close = () => {
    if (!busy) onClose()
  }

  return (
    <div
      className="dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close()
      }}
    >
      <form className="dialog restart-dialog" role="dialog" aria-modal="true" aria-label="Neu starten" onSubmit={(e) => void submit(e)} noValidate>
        <h2>Neu starten</h2>
        <p className="muted">
          Alle Buchungen bis heute und alles zugewiesene Geld werden gelöscht, auf allen Geräten. Der bisherige Stand wird vorher als ZIP-Datei heruntergeladen und lässt sich unter „Sicherung“ wieder einlesen.
        </p>
        {sync?.settings && <p className="muted small">Hast du auf einem anderen Gerät etwas eingetragen? Dann synchronisiere dort zuerst.</p>}
        {accounts.map((account, index) => (
          <label className="field" key={account.id}>
            <span>{account.name}: Kontostand heute</span>
            <input
              inputMode="decimal"
              autoFocus={index === 0}
              value={values[account.id] ?? ''}
              placeholder="z. B. 1.234,56"
              onChange={(e) => setValues({ ...values, [account.id]: e.target.value })}
            />
          </label>
        ))}
        {error && (
          <p className="status-error" role="alert">
            {error}
          </p>
        )}
        <div className="dialog-actions">
          <button type="button" className="ghost" onClick={close} disabled={busy}>
            Abbrechen
          </button>
          <button type="submit" className="danger" disabled={busy}>
            Neu starten
          </button>
        </div>
      </form>
    </div>
  )
}
