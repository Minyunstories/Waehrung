import type { Schedule, Transaction } from '../model/types'
import { announceChange, listAll, mergeIncoming, putRecords } from '../storage/db'
import { newId } from '../storage/records'

import { occurrences } from './dates'

export { nextDate, occurrences } from './dates'

/**
 * Entered transactions carry this time: every real change or deletion is newer, and two devices
 * that enter the same date with the same template write exactly the same record. (If one device
 * enters a date before it has the other device's newer template, the two records tie and the
 * larger text wins; the amount can then be the old one. Rare, and visible in the list.)
 */
export const GENERATED_AT = '1970-01-01T00:00:00.000Z'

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
