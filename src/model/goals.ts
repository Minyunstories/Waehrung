import type { CategoryMonth } from './budget'
import type { Category, Goal } from './types'

/** Repeating expenses due in one month for one category: cents (positive), first date, number of payments. */
export interface Bill {
  amount: number
  first: string
  times: number
}

export interface GoalStatus {
  /** Cents still to assign this month to stay on track. */
  need: number
  /** 0..1 */
  progress: number
  done: boolean
  /** Set when repeating expenses due this month ask for more than the goal: their total and first date. */
  bill?: Bill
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
 * `month`): a dated goal counts at the end of its month, a repeating expense on its next date
 * (`nextBills`: category id → YYYY-MM-DD). Past dates and the undated come after, ties and the rest
 * by order and name.
 */
export function sortCategories(categories: Category[], byDue: boolean, month: string, nextBills?: ReadonlyMap<string, string>): Category[] {
  const byOrder = (a: Category, b: Category) => a.order - b.order || a.name.localeCompare(b.name, 'de')
  if (!byDue) return [...categories].sort(byOrder)
  const key = (c: Category) => {
    const due = c.goal ? nextDue(c.goal, month) : null
    const fromGoal = due && due >= month ? `${due}-31` : '9999-99-99'
    const bill = nextBills?.get(c.id)
    return bill && bill < fromGoal ? bill : fromGoal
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

/**
 * What a category needs in `month`: its goal, and the repeating expenses due that month (`bill`).
 * A bill counts like a goal due this month: what came over from last month plus this month's
 * assignment should cover it. The larger need wins; null when there is neither goal nor bill.
 */
export function categoryStatus(
  goal: Goal | undefined,
  bill: Bill | undefined,
  row: CategoryMonth,
  month: string,
): GoalStatus | null {
  const fromGoal = goal ? goalStatus(goal, row, month) : null
  if (!bill || bill.amount <= 0) return fromGoal
  const covered = row.available - row.activity
  const need = Math.max(0, bill.amount - covered)
  if (fromGoal && fromGoal.need >= need) return fromGoal
  return { need, progress: clamp(covered / bill.amount), done: need === 0, bill }
}

export function isValidGoal(value: unknown): value is Goal {
  const g = value as Partial<Goal> | null
  if (!g || typeof g !== 'object' || !Number.isSafeInteger(g.amount) || (g.amount as number) <= 0) return false
  if (g.kind === 'monthly' || g.kind === 'balance') return true
  if (g.kind === 'yearly') return Number.isInteger(g.dueMonth) && (g.dueMonth as number) >= 1 && (g.dueMonth as number) <= 12
  return g.kind === 'by-date' && typeof g.month === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(g.month)
}
