import { addMonths, monthOf } from '../lib/months'
import { partsOf, READY, type Assignment, type Category, type Transaction } from './types'

export interface CategoryMonth {
  assigned: number
  /** Sum of this month's transactions in the category (spending is negative). */
  activity: number
  /** Carried over from last month + assigned + activity. A minus is carried on. */
  available: number
}

export interface MonthSummary {
  readyToAssign: number
  rows: Map<string, CategoryMonth>
}

export interface BudgetData {
  categories: Category[]
  assignments: Assignment[]
  transactions: Transaction[]
  /** Today (YYYY-MM-DD): transactions dated later do not count yet; they are still to come, like in YNAB. */
  asOf?: string
}

/** The budget of one month. Deleted records are ignored. */
export function computeMonth(data: BudgetData, month: string): MonthSummary {
  const assigned = new Map<string, Map<string, number>>()
  const activity = new Map<string, Map<string, number>>()
  const add = (table: Map<string, Map<string, number>>, m: string, category: string, amount: number) => {
    let row = table.get(m)
    if (!row) table.set(m, (row = new Map()))
    row.set(category, (row.get(category) ?? 0) + amount)
  }

  let first = month
  let totalAssigned = 0
  for (const a of data.assignments) {
    if (a.deleted || a.amount === 0) continue
    totalAssigned += a.amount
    add(assigned, a.month, a.categoryId, a.amount)
    if (a.month < first) first = a.month
  }
  let income = 0
  for (const t of data.transactions) {
    if (t.deleted || (data.asOf && t.date > data.asOf)) continue
    const m = monthOf(t.date)
    for (const part of partsOf(t)) {
      if (part.categoryId === READY) {
        if (m <= month) income += part.amount
        continue
      }
      add(activity, m, part.categoryId, part.amount)
      if (m < first) first = m
    }
  }

  const rows = new Map<string, CategoryMonth>()
  const live = data.categories.filter((c) => !c.deleted)
  const known = new Set(live.map((c) => c.id))
  // Categories that only appear in assignments/transactions still count (e.g. deleted later on another device).
  for (const table of [assigned, activity]) for (const row of table.values()) for (const id of row.keys()) known.add(id)

  for (const id of known) {
    let available = 0
    let row: CategoryMonth = { assigned: 0, activity: 0, available: 0 }
    for (let m = first; m <= month; m = addMonths(m, 1)) {
      const a = assigned.get(m)?.get(id) ?? 0
      const s = activity.get(m)?.get(id) ?? 0
      available += a + s
      row = { assigned: a, activity: s, available }
    }
    rows.set(id, row)
  }
  return { readyToAssign: income - totalAssigned, rows }
}
