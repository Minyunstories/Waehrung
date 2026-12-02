/** Months are written "YYYY-MM", days "YYYY-MM-DD" (local calendar, no time zone). */

export const MONTH_NAMES = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember']

export function addMonths(month: string, count: number): string {
  const [year, index] = month.split('-').map(Number)
  const total = year * 12 + (index - 1) + count
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`
}

export function monthOf(date: string): string {
  return date.slice(0, 7)
}

export function monthLabel(month: string): string {
  const [year, index] = month.split('-').map(Number)
  return `${MONTH_NAMES[index - 1]} ${year}`
}

export function formatDate(date: string): string {
  const [year, month, day] = date.split('-')
  return `${day}.${month}.${year}`
}

export function today(now = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

export function thisMonth(): string {
  return monthOf(today())
}
