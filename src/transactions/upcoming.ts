import { READY, SPLIT, type Account, type Category, type Schedule, type Transaction } from '../model/types'
import { nextDate } from '../schedules/dates'

/** Something that will come: a transaction dated after today, or the next date of a repeating one. */
export interface Upcoming {
  key: string
  date: string
  accountId: string
  amount: number
  transaction?: Transaction
  schedule?: Schedule
}

/** The day after `date` (YYYY-MM-DD). */
export function dayAfter(date: string): string {
  const next = new Date(`${date}T12:00:00Z`)
  next.setUTCDate(next.getUTCDate() + 1)
  return next.toISOString().slice(0, 10)
}

/**
 * What is still to come, latest first (like the ledger below it, so the soonest sits right above
 * today): transactions dated after `now`, and the next date of each repeating transaction after
 * `now` (the app enters it itself on that day). With `accountId` only that account's, a transfer
 * from the other side included.
 */
export function upcomingOf(transactions: Transaction[], schedules: Schedule[], now: string, accountId?: string): Upcoming[] {
  const items: Upcoming[] = transactions
    .filter((t) => t.date > now && (!accountId || t.accountId === accountId))
    .map((t) => ({ key: t.id, date: t.date, accountId: t.accountId, amount: t.amount, transaction: t }))
  const tomorrow = dayAfter(now)
  for (const schedule of schedules) {
    if (schedule.deleted) continue
    const date = nextDate(schedule, tomorrow)
    if (!date) continue
    const t = schedule.template
    // Already entered by hand or by an earlier run (e.g. a date that was moved): shown as a transaction.
    if (transactions.some((x) => x.id === `${schedule.id}:${date}`)) continue
    if (!accountId || t.accountId === accountId) items.push({ key: `s:${schedule.id}`, date, accountId: t.accountId, amount: t.amount, schedule })
    if (t.transferAccountId && accountId && t.transferAccountId === accountId)
      items.push({ key: `s:${schedule.id}:gegen`, date, accountId: t.transferAccountId, amount: -t.amount, schedule })
  }
  return items.sort((a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : a.key < b.key ? -1 : 1))
}

/** Title and second line of a repeating transaction, as the upcoming list shows it. */
export function describeSchedule(
  item: Upcoming,
  data: { accounts: Account[]; categories: Category[] },
  withAccount: boolean,
): { title: string; sub: string } {
  const t = item.schedule!.template
  const account = withAccount ? (data.accounts.find((a) => a.id === item.accountId)?.name ?? '') : ''
  if (t.transferAccountId) {
    const otherId = item.accountId === t.accountId ? t.transferAccountId : t.accountId
    const other = data.accounts.find((a) => a.id === otherId)?.name ?? 'anderes Konto'
    return { title: item.amount < 0 ? `Umbuchung nach ${other}` : `Umbuchung von ${other}`, sub: [account, t.memo].filter(Boolean).join(' · ') }
  }
  const category =
    t.categoryId === SPLIT
      ? `${t.splits?.length ?? 0} Kategorien`
      : t.categoryId === READY
        ? 'Zu verteilen'
        : (data.categories.find((c) => c.id === t.categoryId)?.name ?? 'Ohne Kategorie')
  return { title: t.payee || category, sub: [t.payee ? category : '', account, t.memo].filter(Boolean).join(' · ') }
}
