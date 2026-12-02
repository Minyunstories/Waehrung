import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import { mergeRecord, RECORD_STORES, stableJson, type AllRecords, type StoreName } from '../sync/files'
import type { Base } from '../model/types'

/** Fired after something was saved on this device (starts a sync). */
export const CHANGED_EVENT = 'mb:changed'
/** Fired after a sync brought changes from another device. */
export const SYNCED_EVENT = 'mb:synced'

type RecordOf<S extends StoreName> = AllRecords[S][number]

interface BudgetDB extends DBSchema {
  accounts: { key: string; value: AllRecords['accounts'][number] }
  groups: { key: string; value: AllRecords['groups'][number] }
  categories: { key: string; value: AllRecords['categories'][number] }
  assignments: { key: string; value: AllRecords['assignments'][number] }
  transactions: { key: string; value: AllRecords['transactions'][number] }
  schedules: { key: string; value: AllRecords['schedules'][number] }
  syncState: { key: string; value: { repository: string; base: [string, string][] } }
}

/** Fired when the database cannot be upgraded because another window holds it. */
export const BLOCKED_EVENT = 'mb:blocked'

let connection: Promise<IDBPDatabase<BudgetDB>> | null = null

export function db(): Promise<IDBPDatabase<BudgetDB>> {
  connection ??= openDB<BudgetDB>('minyunbudget', 2, {
    upgrade(database, oldVersion) {
      if (oldVersion < 1) {
        for (const store of ['accounts', 'groups', 'categories', 'assignments', 'transactions'] as const) database.createObjectStore(store, { keyPath: 'id' })
        database.createObjectStore('syncState', { keyPath: 'repository' })
      }
      // Version 2: repeating transactions.
      if (oldVersion < 2) database.createObjectStore('schedules', { keyPath: 'id' })
    },
    // An older version of the app is still open in another window and holds the database.
    blocked() {
      window.dispatchEvent(new Event(BLOCKED_EVENT))
    },
    // A newer version wants to upgrade: let go and reload, so this window gets the new version too.
    blocking() {
      void connection?.then((database) => database.close())
      connection = null
      window.location.reload()
    },
  })
  return connection
}

function withoutTime(record: Base): string {
  return stableJson({ ...record, updatedAt: '' })
}

let lastStamp = ''
/**
 * A time that is always later than the record's previous one. Within this session stamps also
 * never repeat, unless the last one lies far in the future (a device with a wrong clock).
 */
function stamp(previous: string | undefined): string {
  const now = new Date().toISOString()
  const soon = new Date(Date.now() + 1000).toISOString()
  let floor = previous ?? ''
  if (lastStamp > floor && lastStamp < soon) floor = lastStamp
  const next = now > floor ? now : new Date(Date.parse(floor) + 1).toISOString()
  lastStamp = next
  return next
}

export function announceChange(): void {
  window.dispatchEvent(new Event(CHANGED_EVENT))
}

/**
 * Saves records changed on this device. Records that did not really change are not written.
 * Returns how many were written.
 */
export async function putRecords<S extends StoreName>(store: S, records: RecordOf<S>[], options: { silent?: boolean } = {}): Promise<number> {
  const database = await db()
  const tx = database.transaction(store, 'readwrite')
  let written = 0
  for (const record of records) {
    const before = (await tx.store.get(record.id)) as Base | undefined
    if (before && withoutTime(before) === withoutTime(record)) continue
    await tx.store.put({ ...record, updatedAt: stamp(before?.updatedAt) } as never)
    written++
  }
  await tx.done
  if (written > 0 && !options.silent) announceChange()
  return written
}

/** Several stores in one go (e.g. both halves of a transfer and an assignment). */
export async function putMany(changes: Partial<AllRecords>): Promise<number> {
  let written = 0
  for (const store of RECORD_STORES) {
    const records = changes[store]
    if (records && records.length > 0) written += await putRecords(store, records as never, { silent: true })
  }
  if (written > 0) announceChange()
  return written
}

/** Records from another device: each is kept only where it is newer than what is here. */
export async function mergeIncoming(incoming: Partial<AllRecords>): Promise<number> {
  const database = await db()
  const tx = database.transaction(RECORD_STORES, 'readwrite')
  let changed = 0
  for (const store of RECORD_STORES) {
    const target = tx.objectStore(store)
    for (const record of (incoming[store] ?? []) as Base[]) {
      const mine = (await target.get(record.id)) as Base | undefined
      const winner = mergeRecord(mine, record)
      if (winner !== mine && (!mine || stableJson(mine) !== stableJson(winner))) {
        await target.put(winner as never)
        changed++
      }
    }
  }
  await tx.done
  return changed
}

export async function getRecord<S extends StoreName>(store: S, id: string): Promise<RecordOf<S> | undefined> {
  return (await db()).get(store, id) as Promise<RecordOf<S> | undefined>
}

/** All records, deleted ones included. */
export async function listAll<S extends StoreName>(store: S): Promise<RecordOf<S>[]> {
  return (await db()).getAll(store) as Promise<RecordOf<S>[]>
}

export async function listLive<S extends StoreName>(store: S): Promise<RecordOf<S>[]> {
  return (await listAll(store)).filter((record) => !(record as Base).deleted)
}

export async function readEverything(): Promise<AllRecords> {
  const database = await db()
  const tx = database.transaction(RECORD_STORES, 'readonly')
  const lists = await Promise.all(RECORD_STORES.map((s) => tx.objectStore(s).getAll()))
  return Object.fromEntries(RECORD_STORES.map((store, index) => [store, lists[index]])) as unknown as AllRecords
}

export async function loadBase(repository: string): Promise<Map<string, string> | undefined> {
  const state = await (await db()).get('syncState', repository)
  return state ? new Map(state.base) : undefined
}

export async function saveBase(repository: string, base: Map<string, string>): Promise<void> {
  await (await db()).put('syncState', { repository, base: [...base] })
}

/** Tests only. */
export async function clearAll(): Promise<void> {
  const database = await db()
  for (const store of [...RECORD_STORES, 'syncState'] as const) await database.clear(store)
}

/** What was synced with one repository says nothing about another. */
export async function clearBases(): Promise<void> {
  await (await db()).clear('syncState')
}
