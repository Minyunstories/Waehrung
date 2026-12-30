/** Every stored record. Deleting keeps a tombstone (deleted: true) so other devices learn of it. */
export interface Base {
  id: string
  /** ISO time of the last change; the newer one wins when two devices disagree. */
  updatedAt: string
  deleted?: true
}

export interface Account extends Base {
  name: string
  order: number
  closed?: boolean
  /** YYYY-MM-DD of the last reconciliation with the bank. */
  reconciledAt?: string
}

export interface CategoryGroup extends Base {
  name: string
  order: number
  /** Show the categories by when their goal is due next, not by order. */
  sortByDue?: boolean
}

/**
 * A savings goal of a category. monthly: assign `amount` every month. by-date: have `amount`
 * available by the end of `month` (YYYY-MM). yearly: have `amount` available every year in
 * `dueMonth` (1–12), starting again after it. balance: have `amount` available, no date.
 */
export interface Goal {
  kind: 'monthly' | 'by-date' | 'yearly' | 'balance'
  /** Cents, more than 0. */
  amount: number
  /** by-date: YYYY-MM */
  month?: string
  /** yearly: the month of the year it is due, 1–12. */
  dueMonth?: number
}

export interface Category extends Base {
  groupId: string
  name: string
  order: number
  hidden?: boolean
  goal?: Goal
}

/** Money given to a category in one month. id = `${month}:${categoryId}` */
export interface Assignment extends Base {
  month: string
  categoryId: string
  amount: number
}

export interface Split {
  /** A category id or READY. */
  categoryId: string
  amount: number
  memo?: string
}

export type Cleared = 'open' | 'cleared' | 'reconciled'

export interface Transaction extends Base {
  accountId: string
  /** YYYY-MM-DD */
  date: string
  /** Cents; money going out is negative. */
  amount: number
  payee: string
  /** READY for income that waits to be assigned; null for transfers between accounts. */
  categoryId: string | null
  memo: string
  cleared: Cleared
  /** With categoryId SPLIT: the parts, adding up to amount. */
  splits?: Split[]
  /** Both halves of a transfer share this id. */
  transferId?: string
  transferAccountId?: string
  /** Deleted by a „Neustart“, not by hand: its payee is still suggested. */
  archived?: true
}

export type Rhythm = 'week' | 'month' | 'quarter' | 'year'

/** A transaction that repeats. Due dates are entered by the app itself (src/schedules). */
export interface Schedule extends Base {
  /** First date, YYYY-MM-DD; also gives the day of the month. */
  start: string
  every: Rhythm
  /** Last possible date. */
  until?: string
  /** No dates before this one (set when the rhythm or end changes, so past dates are not filled in). */
  from?: string
  template: Pick<Transaction, 'accountId' | 'amount' | 'payee' | 'categoryId' | 'memo' | 'splits' | 'transferAccountId'>
}

/** The category id of income: money that is waiting for a job („Zu verteilen“). */
export const READY = 'ready'

/** The category id of a transaction split into parts (see Transaction.splits). */
export const SPLIT = 'split'

/** The amounts per category of one transaction (none for a transfer). */
export function partsOf(t: Pick<Transaction, 'categoryId' | 'amount' | 'splits'>): { categoryId: string; amount: number }[] {
  if (t.categoryId === null) return []
  if (t.categoryId === SPLIT) return t.splits ?? []
  return [{ categoryId: t.categoryId, amount: t.amount }]
}

export function assignmentId(month: string, categoryId: string): string {
  return `${month}:${categoryId}`
}

export function live<T extends Base>(records: T[]): T[] {
  return records.filter((record) => !record.deleted)
}
