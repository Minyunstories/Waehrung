import { useEffect, useRef, useState } from 'react'
import { formatAmount, formatPlain, parseAmountExpression } from '../lib/money'
import { assign } from '../storage/records'

interface Props {
  month: string
  categoryId: string
  name: string
  value: number
}

/** The amount given to a category this month; typed straight into the row. „+25“ or „-10“ changes it. */
export function AssignInput({ month, categoryId, name, value }: Props) {
  const [text, setText] = useState<string | null>(null)
  const [invalid, setInvalid] = useState(false)
  /** The text as it was when the field got the focus: untouched means nothing to save. */
  const initial = useRef('')
  useEffect(() => setInvalid(false), [value])

  const commit = async () => {
    if (text === null) return
    if (text === initial.current) {
      setText(null)
      return
    }
    const trimmed = text.trim()
    const cents = trimmed === '' ? 0 : parseAmountExpression(trimmed, value)
    if (cents === null) {
      setInvalid(true)
      setText(null)
      return
    }
    setText(null)
    if (cents !== value) await assign(month, categoryId, cents)
  }

  return (
    <input
      className={`assign-input${invalid ? ' invalid' : ''}`}
      inputMode="decimal"
      aria-label={`Zugewiesen für ${name}`}
      value={text ?? (value === 0 ? '' : formatAmount(value))}
      placeholder="0,00 €"
      onFocus={(e) => {
        initial.current = value === 0 ? '' : formatPlain(value)
        // Select right away (not a frame later), so the first typed key replaces the old amount.
        e.currentTarget.value = initial.current
        e.currentTarget.select()
        setText(initial.current)
      }}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => void commit()}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') {
          setText(null)
          e.currentTarget.blur()
        }
      }}
    />
  )
}
