import { addMonths } from '../lib/months'
import type { Schedule, Transaction } from '../model/types'
import { announceChange, listAll, mergeIncoming, putRecords } from '../storage/db'
import { newId } from '../storage/records'

/**
 * Entered transactions carry this time: every real change or deletion is newer, and two devices
 * that enter the same date with the same template write exactly the same record. (If one device
 * enters a date before it has the other device's newer template, the two records tie and the
 * larger text wins; the amount can then be the old one. Rare, and visible in the list.)
 */
export const GENERATED_AT = '1970-01-01T00:00:00.000Z'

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

export async function createSchedule(schedule: Omit<Schedule, 'id' | 'updatedAt'> & { id?: string }): Promise<string> {
  const id = schedule.id ?? newId()
  await putRecords('schedules', [{ ...schedule, id, updatedAt: '' }])
  return id
}

export async function saveSchedule(schedule: Schedule): Promise<void> {
  await putRecords('schedules', [schedule])
}

export async function endSchedule(schedule: Schedule): Promise<void> {
  await putRecords('schedules', [{ ...schedule, deleted: true }])
}

function entries(schedule: Schedule, date: string): Transaction[] {
  const id = `${schedule.id}:${date}`
  const t = schedule.template
  const base: Transaction = {
    id,
    accountId: t.accountId,
    date,
    amount: t.amount,
    payee: t.payee,
    categoryId: t.categoryId,
    memo: t.memo,
    cleared: 'open',
    updatedAt: GENERATED_AT,
  }
  if (t.splits) base.splits = t.splits
  if (!t.transferAccountId) return [base]
  return [
    { ...base, payee: '', categoryId: null, transferId: id, transferAccountId: t.transferAccountId },
    { ...base, id: `${id}:gegen`, accountId: t.transferAccountId, amount: -t.amount, payee: '', categoryId: null, transferId: id, transferAccountId: t.accountId },
  ]
}

/**
 * Enters every due date of every schedule that is not here yet. A date whose transaction was
 * deleted is not entered again (its tombstone is there). Returns how many were entered.
 */
export async function generateDue(today: string): Promise<number> {
  const schedules = (await listAll('schedules')).filter((s) => !s.deleted)
  if (schedules.length === 0) return 0
  const known = new Set((await listAll('transactions')).map((t) => t.id))
  const fresh: Transaction[] = []
  for (const schedule of schedules) {
    for (const date of occurrences(schedule, today)) {
      if (!known.has(`${schedule.id}:${date}`)) fresh.push(...entries(schedule, date))
    }
  }
  if (fresh.length === 0) return 0
  await mergeIncoming({ transactions: fresh })
  announceChange()
  return fresh.filter((t) => !t.id.endsWith(':gegen')).length
}
