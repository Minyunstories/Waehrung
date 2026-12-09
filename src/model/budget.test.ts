import { expect, test } from 'vitest'
import { computeMonth } from './budget'
import { READY, SPLIT, type Assignment, type Category, type Transaction } from './types'

const T = '2026-12-01T00:00:00.000Z'
const food: Category = { id: 'food', groupId: 'g', name: 'Lebensmittel', order: 0, updatedAt: T }
const rent: Category = { id: 'rent', groupId: 'g', name: 'Miete', order: 1, updatedAt: T }

let n = 0
function tx(date: string, amount: number, categoryId: string | null, extra: Partial<Transaction> = {}): Transaction {
  return { id: `t${n++}`, accountId: 'a', date, amount, payee: '', categoryId, memo: '', cleared: 'open', updatedAt: T, ...extra }
}
function assign(month: string, categoryId: string, amount: number, extra: Partial<Assignment> = {}): Assignment {
  return { id: `${month}:${categoryId}`, month, categoryId, amount, updatedAt: T, ...extra }
}

test('available = assigned + activity, carried into the next month', () => {
  const data = {
    categories: [food, rent],
    assignments: [assign('2026-11', 'food', 10000)],
    transactions: [tx('2026-11-01', 50000, READY), tx('2026-11-05', -3000, 'food')],
  }
  const nov = computeMonth(data, '2026-11')
  expect(nov.rows.get('food')).toEqual({ assigned: 10000, activity: -3000, available: 7000 })
  expect(nov.readyToAssign).toBe(40000)
  const dec = computeMonth(data, '2026-12')
  expect(dec.rows.get('food')).toEqual({ assigned: 0, activity: 0, available: 7000 })
  expect(dec.rows.get('rent')).toEqual({ assigned: 0, activity: 0, available: 0 })
})

test('an overspent category carries its minus into the next month', () => {
  const data = { categories: [food], assignments: [assign('2026-11', 'food', 1000)], transactions: [tx('2026-11-03', -3000, 'food')] }
  expect(computeMonth(data, '2026-11').rows.get('food')!.available).toBe(-2000)
  expect(computeMonth(data, '2027-01').rows.get('food')!.available).toBe(-2000)
})

test('„Zu verteilen“ counts income up to the month and every assignment, also future ones', () => {
  const data = {
    categories: [food],
    assignments: [assign('2026-11', 'food', 1000), assign('2027-02', 'food', 500)],
    transactions: [tx('2026-11-01', 10000, READY), tx('2026-12-01', 2000, READY)],
  }
  expect(computeMonth(data, '2026-11').readyToAssign).toBe(10000 - 1500)
  expect(computeMonth(data, '2026-12').readyToAssign).toBe(12000 - 1500)
})

test('transfers and deleted records change nothing', () => {
  const data = {
    categories: [food],
    assignments: [assign('2026-12', 'food', 1000, { deleted: true })],
    transactions: [tx('2026-12-01', -5000, null), tx('2026-12-01', 5000, null), tx('2026-12-02', -700, 'food', { deleted: true })],
  }
  const dec = computeMonth(data, '2026-12')
  expect(dec.rows.get('food')).toEqual({ assigned: 0, activity: 0, available: 0 })
  expect(dec.readyToAssign).toBe(0)
})

test('spending in a later month does not affect earlier months', () => {
  const data = { categories: [food], assignments: [assign('2026-11', 'food', 1000)], transactions: [tx('2026-12-10', -400, 'food')] }
  expect(computeMonth(data, '2026-11').rows.get('food')!.available).toBe(1000)
  expect(computeMonth(data, '2026-12').rows.get('food')).toEqual({ assigned: 0, activity: -400, available: 600 })
})

test('a split transaction counts in each of its categories', () => {
  const data = {
    categories: [food, rent],
    assignments: [],
    transactions: [
      tx('2026-12-02', -5000, SPLIT, { splits: [{ categoryId: 'food', amount: -3000 }, { categoryId: 'rent', amount: -2000 }] }),
      tx('2026-12-03', 10000, SPLIT, { splits: [{ categoryId: READY, amount: 9000 }, { categoryId: 'food', amount: 1000 }] }),
    ],
  }
  const dec = computeMonth(data, '2026-12')
  expect(dec.rows.get('food')!.activity).toBe(-2000)
  expect(dec.rows.get('rent')!.activity).toBe(-2000)
  expect(dec.readyToAssign).toBe(9000)
  expect(dec.rows.has(SPLIT)).toBe(false)
})

test('with asOf, transactions dated later do not count yet (income and spending)', () => {
  const data = {
    categories: [food],
    assignments: [],
    transactions: [tx('2026-12-01', 50000, READY), tx('2026-12-09', -1000, 'food'), tx('2026-12-20', -3000, 'food'), tx('2026-12-24', 9000, READY)],
  }
  const dec = computeMonth({ ...data, asOf: '2026-12-09' }, '2026-12')
  expect(dec.rows.get('food')).toEqual({ assigned: 0, activity: -1000, available: -1000 })
  expect(dec.readyToAssign).toBe(50000)
  expect(computeMonth({ ...data, asOf: '2026-12-24' }, '2026-12').rows.get('food')?.activity).toBe(-4000)
})
