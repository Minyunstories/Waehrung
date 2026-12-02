import { expect, test } from 'vitest'
import { spendingReport } from './report'
import { READY, SPLIT, type Transaction } from './types'

const tx = (date: string, amount: number, categoryId: string | null, extra: Partial<Transaction> = {}): Transaction => ({
  id: `${date}${amount}${categoryId}`, updatedAt: '', accountId: 'a', date, amount, payee: '', categoryId, memo: '', cleared: 'open', ...extra,
})
const categories = [
  { id: 'food', updatedAt: '', groupId: 'g', name: 'Essen', order: 0 },
  { id: 'fun', updatedAt: '', groupId: 'g', name: 'Spaß', order: 1 },
]

test('spending per month and per category, refunds counted against it, income and transfers left out', () => {
  const transactions = [
    tx('2026-10-03', -3000, 'food'),
    tx('2026-11-03', -5000, 'food'),
    tx('2026-11-09', 1000, 'food'),
    tx('2026-11-10', 2000, 'fun'),
    tx('2026-12-01', 250000, READY),
    tx('2026-12-02', -10000, null),
    tx('2026-12-05', -4000, SPLIT, { splits: [{ categoryId: 'food', amount: -1000 }, { categoryId: 'fun', amount: -3000 }] }),
    tx('2026-12-06', -999, 'food', { deleted: true }),
    tx('2026-08-01', -7000, 'food'),
  ]
  const report = spendingReport({ categories, transactions }, '2026-12', 3)
  expect(report.months).toEqual([
    { month: '2026-10', total: 3000 },
    { month: '2026-11', total: 4000 },
    { month: '2026-12', total: 4000 },
  ])
  expect(report.categories).toEqual([
    { id: 'food', name: 'Essen', total: 8000 },
    { id: 'fun', name: 'Spaß', total: 3000 },
  ])
  expect(report.total).toBe(11000)
  expect(spendingReport({ categories, transactions }, '2026-12', 3, '2026-11').categories).toEqual([{ id: 'food', name: 'Essen', total: 4000 }])
})
