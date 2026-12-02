import { addMonths } from '../lib/months'
import type { Bill } from '../model/goals'
import { partsOf, READY, type Schedule } from '../model/types'

/** Date math of repeating transactions (no storage, so the budget math can use it). */

const MONTHS = { month: 1, quarter: 3, year: 12 } as const

function daysIn(month: string): number {
  const [year, index] = month.split('-').map(Number)
  return new Date(Date.UTC(year, index, 0)).getUTCDate()
}

/** The n-th date of a schedule (n = 0 is the start). */
function nth(schedule: Pick<Schedule, 'start' | 'every'>, n: number): string {
  if (schedule.every === 'week') {
    const date = new Date(`${schedule.start}T12:00:00Z`)
    date.setUTCDate(date.getUTCDate() + 7 * n)
    return date.toISOString().slice(0, 10)
  }
  const month = addMonths(schedule.start.slice(0, 7), n * MONTHS[schedule.every])
  const day = Math.min(Number(schedule.start.slice(8, 10)), daysIn(month))
  return `${month}-${String(day).padStart(2, '0')}`
}

/** All dates up to and including `upTo` (and the schedule's end). */
export function occurrences(schedule: Pick<Schedule, 'start' | 'every' | 'until' | 'from'>, upTo: string): string[] {
  const dates: string[] = []
  for (let n = 0; ; n++) {
    const date = nth(schedule, n)
    if (date > upTo || (schedule.until && date > schedule.until)) return dates
    if (!schedule.from || date >= schedule.from) dates.push(date)
  }
}

/** The first date on or after `from`, or null when the schedule has ended. */
export function nextDate(schedule: Pick<Schedule, 'start' | 'every' | 'until' | 'from'>, after: string): string | null {
  const from = schedule.from && schedule.from > after ? schedule.from : after
  for (let n = 0; ; n++) {
    const date = nth(schedule, n)
    if (schedule.until && date > schedule.until) return null
    if (date >= from) return date
  }
}


/**
 * What the repeating expenses fall due in `month` (YYYY-MM), per category: cents (positive), the
 * first date and how many payments. Income, transfers and money back are left out.
 */
export function dueInMonth(schedules: Schedule[], month: string): Map<string, Bill> {
  const result = new Map<string, Bill>()
  for (const schedule of schedules) {
    if (schedule.deleted) continue
    const dates = occurrences(schedule, `${month}-31`).filter((date) => date.startsWith(month))
    if (dates.length === 0) continue
    for (const part of partsOf(schedule.template)) {
      if (part.amount >= 0 || part.categoryId === READY) continue
      const entry = result.get(part.categoryId) ?? { amount: 0, first: dates[0], times: 0 }
      entry.times += dates.length
      entry.amount += -part.amount * dates.length
      if (dates[0] < entry.first) entry.first = dates[0]
      result.set(part.categoryId, entry)
    }
  }
  return result
}

/** The next date of a repeating expense from the start of `month` on, per category (the earliest one). */
export function nextBills(schedules: Schedule[], month: string): Map<string, string> {
  const result = new Map<string, string>()
  for (const schedule of schedules) {
    if (schedule.deleted) continue
    const parts = partsOf(schedule.template).filter((part) => part.amount < 0 && part.categoryId !== READY)
    if (parts.length === 0) continue
    const date = nextDate(schedule, `${month}-01`)
    if (!date) continue
    for (const part of parts) {
      const known = result.get(part.categoryId)
      if (!known || date < known) result.set(part.categoryId, date)
    }
  }
  return result
}
