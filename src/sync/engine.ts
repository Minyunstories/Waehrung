import { loadBase, mergeIncoming, readEverything, saveBase, SYNCED_EVENT } from '../storage/db'
import { repairTransfers } from '../storage/records'
import { classifyPath, filesToRecords, MARKER_PATH, recordsToFiles } from './files'
import { GitHubError, type RemoteApi } from './github'
import { gitBlobSha } from './hash'
import { planSync, type ShaMap } from './plan'

export interface SyncResult {
  /** Files uploaded to or removed from the repository. */
  pushed: number
  /** Records on this device that changed because of the repository. */
  pulled: number
}

const MAX_ATTEMPTS = 3
const COMMIT_MESSAGE = 'Budget: Synchronisation'
const MARKER_CONTENT = '{\n  "format": 1\n}\n'
const INLINE_FILE_LIMIT = 200_000
const INLINE_TOTAL_LIMIT = 2_000_000

async function hashAll(files: Map<string, string>): Promise<ShaMap> {
  return new Map(await Promise.all([...files].map(async ([path, text]) => [path, await gitBlobSha(text)] as const)))
}

async function once(api: RemoteApi): Promise<SyncResult> {
  const head = await api.getHead()
  const tree = head ? await api.getTree(head.tree) : new Map<string, string>()
  const remote: ShaMap = new Map([...tree].filter(([path]) => classifyPath(path)))
  // Without the marker the repository is new or was emptied by hand: start over, which only adds.
  const initialised = tree.has(MARKER_PATH)
  let base = (initialised && (await loadBase(api.id))) || new Map<string, string>()

  const local = await hashAll(recordsToFiles(await readEverything()))
  const plan = planSync(base, local, remote)

  // 1. Bring the repository's records here. Every record is merged on its own (newer wins),
  //    so it does not matter what changed on this device in the meantime.
  const fetch = [...plan.pull, ...plan.conflicts]
  const skipped = new Set<string>()
  let pulled = 0
  if (fetch.length > 0 || plan.deleteLocal.length > 0) {
    const texts = new Map<string, string>()
    for (const path of fetch) texts.set(path, new TextDecoder().decode(await api.getBlob(remote.get(path)!)))
    const incoming = filesToRecords(texts)
    for (const path of incoming.unreadable) skipped.add(path)
    pulled = await mergeIncoming(incoming)
    if (pulled > 0) pulled += await repairTransfers()
    const progress = new Map(base)
    for (const path of fetch) if (!skipped.has(path)) progress.set(path, remote.get(path)!)
    // A file removed there only means its records live elsewhere now; records die by tombstone.
    for (const path of plan.deleteLocal) progress.delete(path)
    await saveBase(api.id, progress)
    base = progress
    if (pulled > 0) window.dispatchEvent(new Event(SYNCED_EVENT))
  }

  // 2. Send what differs, as one commit.
  const current = recordsToFiles(await readEverything())
  const currentSha = await hashAll(current)
  const known = new Set(tree.values())
  const write = new Map<string, string>()
  const inline = new Map<string, string>()
  let inlineBytes = 0
  for (const [path, sha] of currentSha) {
    if (remote.get(path) === sha || skipped.has(path)) continue
    const text = current.get(path)!
    if (known.has(sha)) write.set(path, sha)
    else if (text.length <= INLINE_FILE_LIMIT && inlineBytes + text.length <= INLINE_TOTAL_LIMIT) {
      inline.set(path, text)
      inlineBytes += text.length
    } else write.set(path, await api.createBlob(text))
  }
  // A file is removed only when this device has taken over exactly what is in it.
  const remove = [...remote.keys()].filter((path) => !currentSha.has(path) && !skipped.has(path) && base.get(path) === remote.get(path))
  const pushed = write.size + inline.size + remove.length
  if (!initialised) inline.set(MARKER_PATH, MARKER_CONTENT)
  if (write.size + inline.size + remove.length > 0) {
    await api.commit({ parent: head?.commit ?? null, baseTree: head?.tree ?? null, write, inline, remove, message: COMMIT_MESSAGE })
  }

  // 3. Remember what both sides now agree on.
  const agreed = new Map(currentSha)
  for (const path of skipped) {
    const before = base.get(path)
    if (before === undefined) agreed.delete(path)
    else agreed.set(path, before)
  }
  await saveBase(api.id, agreed)
  return { pushed, pulled }
}

/**
 * One synchronisation with the repository. Safe to repeat: a run that fails anywhere leaves
 * local data intact, and the next run picks up where things stand.
 */
export async function runSync(api: RemoteApi): Promise<SyncResult> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await once(api)
    } catch (error) {
      // Another device pushed in the meantime: look again.
      if (!(error instanceof GitHubError) || error.kind !== 'conflict' || attempt >= MAX_ATTEMPTS) throw error
    }
  }
}
