import type { CategoryMonth } from './budget'
import type { Goal } from './types'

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

/** How a category stands against its goal in `month`, given that month's budget row. */
export function goalStatus(goal: Goal, row: CategoryMonth, month: string): GoalStatus {
  if (goal.kind === 'monthly') {
    const need = Math.max(0, goal.amount - row.assigned)
    return { need, progress: clamp(row.assigned / goal.amount), done: need === 0 }
  }
  const progress = clamp(row.available / goal.amount)
  if (goal.kind === 'balance') return { need: 0, progress, done: row.available >= goal.amount }
  const left = monthsBetween(month, goal.month ?? month)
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
  return g.kind === 'by-date' && typeof g.month === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(g.month)
}
