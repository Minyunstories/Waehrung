import type { BudgetSnapshot } from '../app/useBudget'
import { READY } from '../model/types'

interface Props {
  id?: string
  data: BudgetSnapshot
  value: string
  onChange: (value: string) => void
  /** Offers „Zu verteilen“ (income, moving money back). */
  withReady?: boolean
  readyLabel?: string
  placeholder?: string
  /** Leaves out one category (the one money is moved from). */
  exclude?: string
  ariaLabel?: string
}

export function CategorySelect({ id, data, value, onChange, withReady, readyLabel = 'Zu verteilen (Einnahme)', placeholder, exclude, ariaLabel }: Props) {
  return (
    <select id={id} aria-label={ariaLabel} value={value} onChange={(e) => onChange(e.target.value)}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {withReady && exclude !== READY && <option value={READY}>{readyLabel}</option>}
      {data.groups.map((group) => {
        const children = data.categories.filter((c) => c.groupId === group.id && c.id !== exclude && (!c.hidden || c.id === value))
        if (children.length === 0) return null
        return (
          <optgroup key={group.id} label={group.name}>
            {children.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </optgroup>
        )
      })}
    </select>
  )
}
