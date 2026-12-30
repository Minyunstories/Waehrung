import { READY, type Account, type Schedule, type Transaction } from '../model/types'
import { generateDue } from '../schedules/schedules'
import { dayAfter } from '../transactions/upcoming'
import { listLive, putMany } from './db'
import { newId } from './records'

/**
 * „Neustart“, like YNAB's Fresh Start: accounts, categories, goals, repeating transactions and
 * transactions dated after `date` stay. Everything booked up to `date` and all assigned money goes,
 * and each account starts with the balance given (cents; an account left out starts at 0).
 */
export async function restartBudget(balances: ReadonlyMap<string, number>, date: string): Promise<void> {
  // Enter what is due first: its tombstones keep a device that syncs later from entering it again.
  await generateDue(date)
  const [accounts, assignments, transactions, schedules] = await Promise.all([
    listLive('accounts'),
    listLive('assignments'),
    listLive('transactions'),
    listLive('schedules'),
  ])
  const tomorrow = dayAfter(date)

  const changed: Transaction[] = transactions.map((t) =>
    t.date <= date ? { ...t, deleted: true, archived: true } : { ...t, cleared: 'open' },
  )
  for (const account of accounts) {
    const amount = balances.get(account.id) ?? 0
    if (amount === 0) continue
    changed.push({ id: newId(), accountId: account.id, date, amount, payee: 'Anfangssaldo', categoryId: READY, memo: '', cleared: 'cleared', updatedAt: '' })
  }

  await putMany({
    accounts: accounts.map((account): Account => {
      const next = { ...account }
      delete next.reconciledAt
      return next
    }),
    // Set to 0, not deleted: assigning again reuses the same record.
    assignments: assignments.map((a) => ({ ...a, amount: 0 })),
    transactions: changed,
    // What was due up to today is already part of the balances, so it must not count as still needed.
    schedules: schedules.map((s): Schedule => (s.from && s.from > tomorrow ? s : { ...s, from: tomorrow })),
  })
}
