import { useId, useState, type FormEvent } from 'react'
import type { BudgetSnapshot } from '../app/useBudget'
import { partsOf, type Category } from '../model/types'
import { deleteCategory } from '../storage/records'
import { CategorySelect } from '../transactions/CategorySelect'

interface Props {
  category: Category
  data: BudgetSnapshot
  onClose: () => void
}

/** Asks before deleting a category; with bookings it asks where they (and the money) go. */
export function DeleteCategoryDialog({ category, data, onClose }: Props) {
  const bookings =
    data.transactions.filter((t) => partsOf(t).some((p) => p.categoryId === category.id)).length +
    data.schedules.filter((s) => partsOf(s.template).some((p) => p.categoryId === category.id)).length
  const [target, setTarget] = useState('')
  const [error, setError] = useState<string | null>(null)
  const selectId = useId()
  const heading = `„${category.name}“ löschen?`

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (bookings > 0 && !target) return setError('Bitte wähle, wohin die Buchungen kommen.')
    if (!(await deleteCategory(category.id, target || undefined))) return setError('Das hat nicht geklappt. Wähle eine andere Kategorie.')
    onClose()
  }

  return (
    <div
      className="dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <form className="dialog" role="dialog" aria-modal="true" aria-label={heading} onSubmit={(e) => void submit(e)} noValidate>
        <h2>{heading}</h2>
        {bookings > 0 ? (
          <>
            <p className="muted">
              {bookings === 1 ? 'Eine Buchung gehört' : `${bookings} Buchungen gehören`} zu dieser Kategorie. Sie wandern mitsamt dem zugewiesenen Geld in:
            </p>
            <label className="field" htmlFor={selectId}>
              <span>Neue Kategorie</span>
              <CategorySelect id={selectId} data={data} value={target} onChange={setTarget} placeholder="Kategorie wählen" exclude={category.id} />
            </label>
          </>
        ) : (
          <p className="muted">Das zugewiesene Geld geht zurück nach „Zu verteilen“.</p>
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
          <button type="submit" className="danger">
            Löschen
          </button>
        </div>
      </form>
    </div>
  )
}
