import { zipSync, type Zippable } from 'fflate'
import { readEverything } from '../storage/db'
import { recordsToFiles } from './files'

const pad = (value: number) => String(value).padStart(2, '0')

/** Budget-Sicherung-2026-12-02.zip, by the local date. */
export function backupName(date: Date): string {
  return `Budget-Sicherung-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.zip`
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
