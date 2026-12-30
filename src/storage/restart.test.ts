import { beforeEach, expect, test } from 'vitest'
import { computeMonth } from '../model/budget'
import { READY } from '../model/types'
import { dueInMonth } from '../schedules/dates'
import { createSchedule, generateDue } from '../schedules/schedules'
import { clearAll, getRecord, listAll, listLive, putRecords } from './db'
import { accountBalances, addCategory, addGroup, assign, confirmReconciled, createAccount, deleteTransaction, payeeSuggestions, saveTransaction, setGoal } from './records'
import { restartBudget } from './restart'

const DAY = '2026-12-30'

beforeEach(async () => {
  await clearAll()
})

async function setUp() {
  const group = await addGroup('Alltag')
  const food = await addCategory(group, 'Lebensmittel')
  await setGoal(food, { kind: 'monthly', amount: 30000 })
  const giro = await createAccount('Giro', 100000, '2026-10-01')
  const cash = await createAccount('Bargeld', 5000, '2026-10-01')
  await assign('2026-11', food, 20000)
  await assign('2027-01', food, 10000)
  const book = (date: string, payee: string, amount = -1000) =>
    saveTransaction({ accountId: giro, date, amount, payee, categoryId: food, memo: '', cleared: 'cleared' })
  return { food, giro, cash, book }
}

const month = async (m: string, asOf: string) =>
  computeMonth({ categories: await listAll('categories'), assignments: await listAll('assignments'), transactions: await listAll('transactions'), asOf }, m)

test('starts with the given balances and an empty budget; categories and goals stay', async () => {
  const { food, giro, cash, book } = await setUp()
  await book('2026-11-05', 'Rewe')
  await book(DAY, 'Heute')
  await confirmReconciled(giro, DAY)
  await restartBudget(new Map([[giro, 123456], [cash, 0]]), DAY)

  expect(await listLive('transactions')).toMatchObject([{ accountId: giro, amount: 123456, payee: 'Anfangssaldo', categoryId: READY, date: DAY, cleared: 'cleared' }])
  expect(await listLive('accounts')).toHaveLength(2)
  expect((await getRecord('accounts', giro))!.reconciledAt).toBeUndefined()
  expect((await getRecord('categories', food))!.goal).toEqual({ kind: 'monthly', amount: 30000 })
  const now = await month('2026-12', DAY)
  expect(now.readyToAssign).toBe(123456)
  expect(now.rows.get(food)).toEqual({ assigned: 0, activity: 0, available: 0 })
  // Assigning works again, also in a month that had an amount before.
  await assign('2026-11', food, 500)
  expect((await month('2026-12', DAY)).rows.get(food)!.available).toBe(500)
})

test('future transactions stay (both halves of a transfer) and count from their day', async () => {
  const { food, giro, cash, book } = await setUp()
  await book('2027-01-05', 'Zahnarzt', -7000)
  await saveTransaction({ accountId: giro, transferAccountId: cash, date: '2027-01-06', amount: -2000, payee: '', categoryId: null, memo: '', cleared: 'open' })
  await restartBudget(new Map([[giro, 10000]]), DAY)
  const future = (await listLive('transactions')).filter((t) => t.date > DAY)
  expect(future).toHaveLength(3)
  expect(future.every((t) => t.cleared === 'open')).toBe(true)
  expect((await accountBalances()).get(giro)).toEqual({ cleared: 10000, total: 1000 })
  expect((await month('2027-01', '2027-01-10')).rows.get(food)!.activity).toBe(-7000)
})

test('repeating transactions go on after today; nothing past is entered again or still needed', async () => {
  const { food, giro } = await setUp()
  await createSchedule({ id: 's', start: '2026-10-15', every: 'month', template: { accountId: giro, amount: -5000, payee: 'Abo', categoryId: food, memo: '' } })
  await createSchedule({ id: 'today', start: DAY, every: 'month', template: { accountId: giro, amount: -900, payee: 'Heute', categoryId: food, memo: '' } })
  await restartBudget(new Map([[giro, 10000]]), DAY)
  expect(await generateDue(DAY)).toBe(0)
  const schedules = await listLive('schedules')
  expect(dueInMonth(schedules, '2026-12').size).toBe(0)
  expect(dueInMonth(schedules, '2027-01').get(food)!.amount).toBe(5900)
  // Another device that does not know the changed schedule yet meets the tombstones.
  await putRecords('schedules', schedules.map(({ from: _from, ...s }) => s))
  expect(await generateDue(DAY)).toBe(0)
  expect(await generateDue('2027-01-15')).toBe(1)
})

test('earlier payees are still suggested, those deleted by hand are not', async () => {
  const { food, giro, book } = await setUp()
  await book('2026-11-05', 'Rewe')
  await deleteTransaction(await book('2026-11-06', 'Rwee'))
  await restartBudget(new Map([[giro, 10000]]), DAY)
  expect(await payeeSuggestions('')).toEqual([{ payee: 'Rewe', categoryId: food }])
  await putRecords('categories', [{ ...(await getRecord('categories', food))!, deleted: true }])
  expect(await payeeSuggestions('')).toEqual([{ payee: 'Rewe', categoryId: null }])
})
