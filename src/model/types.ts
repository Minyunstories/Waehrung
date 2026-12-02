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
}

export interface CategoryGroup extends Base {
  name: string
  order: number
}

export interface Category extends Base {
  groupId: string
  name: string
  order: number
  hidden?: boolean
}

/** Money given to a category in one month. id = `${month}:${categoryId}` */
export interface Assignment extends Base {
  month: string
  categoryId: string
  amount: number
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
  /** Both halves of a transfer share this id. */
  transferId?: string
  transferAccountId?: string
}

/** The category id of income: money that is waiting for a job („Zu verteilen“). */
export const READY = 'ready'

export function assignmentId(month: string, categoryId: string): string {
  return `${month}:${categoryId}`
}

export function live<T extends Base>(records: T[]): T[] {
  return records.filter((record) => !record.deleted)
}
