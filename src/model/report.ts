import { addMonths, monthOf } from '../lib/months'
import { partsOf, READY, type Category, type Transaction } from './types'

export interface SpendingReport {
  /** Oldest first: what went out each month (cents, positive). */
  months: { month: string; total: number }[]
  /** Categories with spending in the range, largest first. */
  categories: { id: string; name: string; total: number }[]
  total: number
}

/**
 * Spending of the `count` months up to and including `last`, per month and per category. Spending is
 * what left a category (money back counts against it, never below 0 per category and month);
 * income and transfers are left out. With `only`, the categories are counted for that month alone.
 */
export function spendingReport(
  data: { categories: Category[]; transactions: Transaction[] },
  last: string,
  count: number,
  only?: string,
): SpendingReport {
  const first = addMonths(last, -(count - 1))
  const net = new Map<string, Map<string, number>>()
  for (const t of data.transactions) {
    if (t.deleted) continue
    const month = monthOf(t.date)
    if (month < first || month > last) continue
    for (const part of partsOf(t)) {
      if (part.categoryId === READY) continue
      let row = net.get(month)
      if (!row) net.set(month, (row = new Map()))
      row.set(part.categoryId, (row.get(part.categoryId) ?? 0) + part.amount)
    }
  }
  const spent = (month: string) => [...(net.get(month) ?? new Map<string, number>())].map(([id, amount]) => [id, Math.max(0, -amount)] as const)
  const months = Array.from({ length: count }, (_, i) => addMonths(first, i)).map((month) => ({
    month,
    total: spent(month).reduce((sum, [, amount]) => sum + amount, 0),
  }))
  const names = new Map(data.categories.map((c) => [c.id, c.deleted ? `${c.name} (gelöscht)` : c.name]))
  const perCategory = new Map<string, number>()
  for (const { month } of months) {
    if (only && month !== only) continue
    for (const [id, amount] of spent(month)) perCategory.set(id, (perCategory.get(id) ?? 0) + amount)
  }
  const categories = [...perCategory]
    .filter(([, total]) => total > 0)
    .map(([id, total]) => ({ id, name: names.get(id) ?? 'Gelöschte Kategorie', total }))
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'de'))
  return { months, categories, total: categories.reduce((sum, c) => sum + c.total, 0) }
}
