import type { CategoryMonth } from './budget'
import type { Category, Goal } from './types'

export interface GoalStatus {
  /** Cents still to assign this month to stay on track. */
  need: number
  /** 0..1 */
  progress: number
  done: boolean
}

const clamp = (x: number) => Math.min(1, Math.max(0, x))

/** Months from `from` to `to`, both counted; 0 when `to` lies before `from`. */
function monthsBetween(from: string, to: string): number {
  const [fy, fm] = from.split('-').map(Number)
  const [ty, tm] = to.split('-').map(Number)
  return Math.max(0, (ty - fy) * 12 + (tm - fm) + 1)
}

/** The month (YYYY-MM) a goal is due next, seen from `month`; null without a date. */
export function nextDue(goal: Goal, month: string): string | null {
  if (goal.kind === 'by-date') return goal.month ?? null
  if (goal.kind !== 'yearly' || !goal.dueMonth) return null
  const [year, m] = month.split('-').map(Number)
  const dueYear = goal.dueMonth >= m ? year : year + 1
  return `${dueYear}-${String(goal.dueMonth).padStart(2, '0')}`
}

/**
 * The categories of one group in table order. With `byDue`, what is due next comes first (seen from
 * `month`; past dates and goals without a date after them), ties and the rest by order and name.
 */
export function sortCategories(categories: Category[], byDue: boolean, month: string): Category[] {
  const byOrder = (a: Category, b: Category) => a.order - b.order || a.name.localeCompare(b.name, 'de')
  if (!byDue) return [...categories].sort(byOrder)
  const key = (c: Category) => {
    const due = c.goal ? nextDue(c.goal, month) : null
    return due && due >= month ? due : '9999-99'
  }
  return [...categories].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : byOrder(a, b)))
}

/** How a category stands against its goal in `month`, given that month's budget row. */
export function goalStatus(goal: Goal, row: CategoryMonth, month: string): GoalStatus {
  if (goal.kind === 'monthly') {
    const need = Math.max(0, goal.amount - row.assigned)
    return { need, progress: clamp(row.assigned / goal.amount), done: need === 0 }
  }
  const progress = clamp(row.available / goal.amount)
  if (goal.kind === 'balance') return { need: 0, progress, done: row.available >= goal.amount }
  const left = monthsBetween(month, nextDue(goal, month) ?? month)
  if (left === 0) return { need: 0, progress, done: row.available >= goal.amount }
  // What came over from last month: this month's assignment and spending left out, so the target
  // neither moves while she types nor asks again for money she saved up and then spent as planned.
  const start = row.available - row.assigned - row.activity
  const rate = Math.max(0, Math.ceil((goal.amount - start) / left))
  const need = Math.max(0, rate - row.assigned)
  return { need, progress, done: need === 0 }
}

export function isValidGoal(value: unknown): value is Goal {
  const g = value as Partial<Goal> | null
  if (!g || typeof g !== 'object' || !Number.isSafeInteger(g.amount) || (g.amount as number) <= 0) return false
  if (g.kind === 'monthly' || g.kind === 'balance') return true
  if (g.kind === 'yearly') return Number.isInteger(g.dueMonth) && (g.dueMonth as number) >= 1 && (g.dueMonth as number) <= 12
  return g.kind === 'by-date' && typeof g.month === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(g.month)
}
