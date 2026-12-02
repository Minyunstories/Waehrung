import { monthOf } from '../lib/months'
import type { Account, Assignment, Base, Category, CategoryGroup, Transaction } from '../model/types'

export interface AllRecords {
  accounts: Account[]
  groups: CategoryGroup[]
  categories: Category[]
  assignments: Assignment[]
  transactions: Transaction[]
}

export type StoreName = keyof AllRecords
export const RECORD_STORES: StoreName[] = ['accounts', 'groups', 'categories', 'assignments', 'transactions']

export const MARKER_PATH = 'budget/.minyunbudget.json'

const FIXED: Record<string, StoreName> = {
  'budget/accounts.json': 'accounts',
  'budget/groups.json': 'groups',
  'budget/categories.json': 'categories',
}

function storeOf(path: string): StoreName | null {
  if (FIXED[path]) return FIXED[path]
  const match = /^budget\/(months|transactions)\/\d{4}-\d{2}\.json$/.exec(path)
  if (!match) return null
  return match[1] === 'months' ? 'assignments' : 'transactions'
}

/** Files the app manages. Everything else in the repository is left alone. */
export function classifyPath(path: string): boolean {
  return storeOf(path) !== null
}

/** JSON with sorted keys: the same record always gives the same text. */
export function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).filter(([, v]) => v !== undefined)
    entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableJson(v)}`).join(',')}}`
  }
  return JSON.stringify(value)
}

/** The newer record wins. On equal time the larger text wins, so every device decides alike. */
export function mergeRecord<T extends Base>(mine: T | undefined, theirs: T): T
export function mergeRecord<T extends Base>(mine: T, theirs: T | undefined): T
export function mergeRecord<T extends Base>(mine: T | undefined, theirs: T | undefined): T {
  if (!mine) return theirs!
  if (!theirs) return mine
  if (mine.updatedAt !== theirs.updatedAt) return mine.updatedAt > theirs.updatedAt ? mine : theirs
  return stableJson(mine) >= stableJson(theirs) ? mine : theirs
}

function byId(a: Base, b: Base): number {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

function listFile(records: Base[]): string {
  if (records.length === 0) return '[]\n'
  return `[\n${records.map((r) => `  ${stableJson(r)}`).join(',\n')}\n]\n`
}

function addTo<T>(groups: Map<string, T[]>, key: string, record: T) {
  const list = groups.get(key)
  if (list) list.push(record)
  else groups.set(key, [record])
}

export function recordsToFiles(all: AllRecords): Map<string, string> {
  const files = new Map<string, string>()
  for (const [path, store] of Object.entries(FIXED)) {
    const records = [...all[store]].sort(byId)
    if (records.length > 0) files.set(path, listFile(records))
  }
  const months = new Map<string, Assignment[]>()
  for (const a of all.assignments) addTo(months, a.month, a)
  for (const [month, records] of months) files.set(`budget/months/${month}.json`, listFile(records.sort(byId)))

  const transactions = new Map<string, Transaction[]>()
  for (const t of all.transactions) addTo(transactions, monthOf(t.date), t)
  for (const [month, records] of transactions) {
    records.sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : byId(a, b)))
    files.set(`budget/transactions/${month}.json`, listFile(records))
  }
  return files
}

function isRecord(value: unknown): value is Base {
  const r = value as Base | null
  return !!r && typeof r === 'object' && typeof r.id === 'string' && r.id !== '' && typeof r.updatedAt === 'string'
}

function isValid(store: StoreName, r: Base): boolean {
  const x = r as unknown as Record<string, unknown>
  switch (store) {
    case 'assignments':
      return typeof x.month === 'string' && typeof x.categoryId === 'string' && Number.isSafeInteger(x.amount)
    case 'transactions':
      return typeof x.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x.date) && Number.isSafeInteger(x.amount) && typeof x.accountId === 'string'
    default:
      return true
  }
}

export function filesToRecords(files: Map<string, string>): AllRecords & { unreadable: string[] } {
  const result: AllRecords & { unreadable: string[] } = { accounts: [], groups: [], categories: [], assignments: [], transactions: [], unreadable: [] }
  for (const [path, text] of files) {
    const store = storeOf(path)
    if (!store) continue
    let parsed: unknown
    try {
      parsed = JSON.parse(text)
    } catch {
      result.unreadable.push(path)
      continue
    }
    if (!Array.isArray(parsed)) {
      result.unreadable.push(path)
      continue
    }
    for (const item of parsed) {
      if (isRecord(item) && isValid(store, item)) (result[store] as Base[]).push(item)
    }
  }
  return result
}
