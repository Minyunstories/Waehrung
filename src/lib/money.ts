/**
 * Money is always handled as whole cents. Input accepts the German way of writing
 * (1.234,56) and a plain point as decimal mark (12.50); "1.234" counts as thousands.
 */
export function parseAmount(input: string): number | null {
  let text = input.replace(/[\s€]/g, '').replace(/[−–]/g, '-')
  let sign = 1
  if (text.startsWith('-')) {
    sign = -1
    text = text.slice(1)
  } else if (text.startsWith('+')) {
    text = text.slice(1)
  }
  if (text === '') return null
  let whole: string
  let fraction = ''
  const grouped = /^[1-9]\d{0,2}(\.\d{3})+$/
  if (text.includes(',')) {
    const match = /^([1-9]\d{0,2}(?:\.\d{3})+|\d*),(\d{0,2})$/.exec(text)
    if (!match) return null
    whole = match[1].replace(/\./g, '')
    fraction = match[2]
  } else if (grouped.test(text)) {
    whole = text.replace(/\./g, '')
  } else {
    const match = /^(\d*)(?:\.(\d{1,2}))?$/.exec(text)
    if (!match) return null
    whole = match[1]
    fraction = match[2] ?? ''
  }
  if (whole === '' && fraction === '') return null
  const cents = Number(whole || '0') * 100 + Number(fraction.padEnd(2, '0'))
  if (!Number.isSafeInteger(cents)) return null
  return sign * cents || 0
}

function digits(cents: number, grouping: boolean): string {
  const abs = Math.abs(cents)
  const euros = Math.floor(abs / 100)
  const rest = String(abs % 100).padStart(2, '0')
  const whole = grouping ? String(euros).replace(/\B(?=(\d{3})+(?!\d))/g, '.') : String(euros)
  return `${whole},${rest}`
}

/** 1.234,56 € and −12,00 € (with a real minus sign). */
export function formatAmount(cents: number): string {
  return `${cents < 0 ? '−' : ''}${digits(cents, true)} €`
}

/** For input fields: no thousands separator, no currency. */
export function formatPlain(cents: number): string {
  return `${cents < 0 ? '-' : ''}${digits(cents, false)}`
}

/**
 * An amount or a little sum, as typed into the budget: „75“, „50+25“, „80-12,50“.
 * Starting with + or − changes the current amount (base) instead of replacing it:
 * „+25“ on 50,00 € gives 75,00 €. To set a negative amount outright, write „0-25“.
 */
export function parseAmountExpression(input: string, base: number): number | null {
  const text = input.replace(/[\s€]/g, '').replace(/[−–]/g, '-')
  if (text === '') return null
  const terms = text.match(/[+-]?[^+-]+/g)
  if (!terms || terms.join('') !== text) return null
  let total = /^[+-]/.test(text) ? base : 0
  for (const term of terms) {
    const cents = parseAmount(term)
    if (cents === null) return null
    total += cents
  }
  return Number.isSafeInteger(total) ? total || 0 : null
}
