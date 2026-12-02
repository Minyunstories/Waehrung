import { useId, useState, type FormEvent } from 'react'
import type { BudgetSnapshot } from '../app/useBudget'
import { formatPlain, parseAmount } from '../lib/money'
import { formatDate, today } from '../lib/months'
import { SPLIT, type Rhythm, type Schedule } from '../model/types'
import { RHYTHM_LABEL } from '../schedules/labels'
import { endSchedule, generateDue, saveSchedule } from '../schedules/schedules'
import { CategorySelect } from '../transactions/CategorySelect'

/** Changes apply to dates still to come; transactions already entered stay as they are. */
export function ScheduleDialog({ data, schedule, onClose }: { data: BudgetSnapshot; schedule: Schedule; onClose: () => void }) {
  const t = schedule.template
  const sign = t.amount < 0 ? -1 : 1
  const [amount, setAmount] = useState(formatPlain(Math.abs(t.amount)))
  const [payee, setPayee] = useState(t.payee)
  const [categoryId, setCategoryId] = useState(t.categoryId ?? '')
  const [account, setAccount] = useState(t.accountId)
  const [every, setEvery] = useState<Rhythm>(schedule.every)
  const [until, setUntil] = useState(schedule.until ?? '')
  const [confirmEnd, setConfirmEnd] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ids = { amount: useId(), payee: useId(), category: useId(), account: useId(), every: useId(), until: useId() }
  const transfer = !!t.transferAccountId
  const split = t.categoryId === SPLIT

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const cents = parseAmount(amount)
    if (cents === null || cents === 0) return setError('Bitte einen Betrag eingeben.')
    if (split && Math.abs(cents) !== Math.abs(t.amount)) return setError('Der Betrag einer aufgeteilten Wiederholung lässt sich hier nicht ändern.')
    if (!transfer && !split && !categoryId) return setError('Bitte eine Kategorie wählen.')
    if (until && until < schedule.start) return setError('„Bis“ liegt vor dem ersten Datum.')
    const next: Schedule = {
      ...schedule,
      every,
      template: { ...t, amount: sign * Math.abs(cents), payee: transfer ? '' : payee.trim(), accountId: account, categoryId: transfer ? null : split ? SPLIT : categoryId },
    }
    if (until) next.until = until
    else delete next.until
    // A new rhythm or a later end only counts from today on; past dates are not filled in.
    if (every !== schedule.every || (until || '') !== (schedule.until ?? '')) next.from = today()
    await saveSchedule(next)
    await generateDue(today())
    onClose()
  }

  return (
    <div
      className="dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <form className="dialog sheet" role="dialog" aria-modal="true" aria-label="Wiederholung bearbeiten" onSubmit={(e) => void submit(e)} noValidate>
        <h2>Wiederholung bearbeiten</h2>
        <p className="muted small">Seit {formatDate(schedule.start)}. Änderungen gelten für künftige Termine.</p>
        <label className="field" htmlFor={ids.amount}>
          <span>{sign < 0 ? 'Betrag (Ausgabe)' : 'Betrag (Einnahme)'}</span>
          <input id={ids.amount} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} disabled={split} />
        </label>
        {!transfer && (
          <label className="field" htmlFor={ids.payee}>
            <span>Empfänger</span>
            <input id={ids.payee} type="text" value={payee} onChange={(e) => setPayee(e.target.value)} />
          </label>
        )}
        {!transfer && !split && (
          <label className="field" htmlFor={ids.category}>
            <span>Kategorie</span>
            <CategorySelect id={ids.category} data={data} value={categoryId} withReady readyLabel={sign > 0 ? 'Zu verteilen (Einnahme)' : 'Zu verteilen'} placeholder="Kategorie wählen" onChange={setCategoryId} />
          </label>
        )}
        {split && <p className="small">Aufgeteilt auf {t.splits?.length ?? 0} Kategorien.</p>}
        <label className="field" htmlFor={ids.account}>
          <span>{transfer ? 'Von Konto' : 'Konto'}</span>
          <select id={ids.account} value={account} onChange={(e) => setAccount(e.target.value)}>
            {data.accounts
              .filter((a) => a.id !== t.transferAccountId)
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
          </select>
        </label>
        <div className="field-row">
          <label className="field" htmlFor={ids.every}>
            <span>Rhythmus</span>
            <select id={ids.every} value={every} onChange={(e) => setEvery(e.target.value as Rhythm)}>
              {(Object.keys(RHYTHM_LABEL) as Rhythm[]).map((r) => (
                <option key={r} value={r}>
                  {RHYTHM_LABEL[r]}
                </option>
              ))}
            </select>
          </label>
          <label className="field" htmlFor={ids.until}>
            <span>Bis (optional)</span>
            <input id={ids.until} type="date" value={until} onChange={(e) => setUntil(e.target.value)} />
          </label>
        </div>
        {error && (
          <p className="status-error" role="alert">
            {error}
          </p>
        )}
        <div className="sheet-actions">
          <button type="submit" className="primary">
            Speichern
          </button>
          {confirmEnd ? (
            <button type="button" className="danger" onClick={() => void endSchedule(schedule).then(onClose)}>
              Wirklich beenden
            </button>
          ) : (
            <button type="button" className="ghost danger" onClick={() => setConfirmEnd(true)}>
              Beenden
            </button>
          )}
        </div>
        <button type="button" className="ghost" onClick={onClose}>
          Abbrechen
        </button>
      </form>
    </div>
  )
}
