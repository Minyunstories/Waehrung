import { unzipSync, zipSync, type Zippable } from 'fflate'
import type { Base } from '../model/types'
import { putMany, readEverything } from '../storage/db'
import { classifyPath, filesToRecords, RECORD_STORES, recordsToFiles, type AllRecords } from './files'

const pad = (value: number) => String(value).padStart(2, '0')

/** Budget-Sicherung-2026-12-02-1405.zip, by the local time (so two of one day can be told apart). */
export function backupName(date: Date): string {
  return `Budget-Sicherung-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}.zip`
}

/** The same files the sync writes, as one zip. The access token is never part of it. */
export async function buildBackup(): Promise<Uint8Array> {
  const encoder = new TextEncoder()
  const zippable: Zippable = {}
  for (const [path, text] of recordsToFiles(await readEverything())) zippable[path] = encoder.encode(text)
  return zipSync(zippable)
}

export async function downloadBackup(now = new Date()): Promise<void> {
  const zip = await buildBackup()
  const url = URL.createObjectURL(new Blob([zip as Uint8Array<ArrayBuffer>], { type: 'application/zip' }))
  const link = document.createElement('a')
  link.href = url
  link.download = backupName(now)
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** The records of a backup, or null when the file is not a complete, readable backup of this app. */
export function readBackup(zip: Uint8Array): AllRecords | null {
  const files = new Map<string, string>()
  try {
    const decoder = new TextDecoder('utf-8', { fatal: true })
    for (const [path, bytes] of Object.entries(unzipSync(zip))) if (classifyPath(path)) files.set(path, decoder.decode(bytes))
  } catch {
    return null
  }
  const { unreadable, ...records } = filesToRecords(files)
  if (unreadable.length > 0 || (records.accounts.length === 0 && records.categories.length === 0)) return null
  return records
}

/**
 * Makes the backup the current state. Its records count as changed now, so they also win on the
 * other devices; what is here but not in the backup is deleted.
 */
export async function restoreBackup(backup: AllRecords): Promise<void> {
  const here = await readEverything()
  const changes: Partial<Record<keyof AllRecords, Base[]>> = {}
  for (const store of RECORD_STORES) {
    const kept = new Set(backup[store].map((r) => r.id))
    const extra = (here[store] as Base[]).filter((r) => !r.deleted && !kept.has(r.id))
    // An assignment is set to 0, not deleted: assigning again reuses the same record.
    changes[store] = [...backup[store], ...extra.map((r) => (store === 'assignments' ? { ...r, amount: 0 } : { ...r, deleted: true as const }))]
  }
  await putMany(changes as Partial<AllRecords>)
}
