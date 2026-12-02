import { beforeEach, expect, test } from 'vitest'
import { clearAll, getRecord, listLive, putRecords, readEverything } from '../storage/db'
import { createAccount, saveTransaction, type TransactionDraft } from '../storage/records'
import { runSync } from './engine'
import { createFakeGitHub } from './fakeGitHub'
import { MARKER_PATH, recordsToFiles, type AllRecords } from './files'

/**
 * Two devices share one fake-indexeddb. A device is simulated by swapping its whole database
 * content in and out around each step.
 */
const devices = new Map<string, { records: AllRecords; base: unknown }>()
let current: string | null = null

async function on(name: string) {
  if (current) devices.set(current, { records: await readEverything(), base: await baseOf() })
  await clearAll()
  const saved = devices.get(name)
  if (saved) {
    const { mergeIncoming, db } = await import('../storage/db')
    await mergeIncoming(saved.records)
    if (saved.base) await (await db()).put('syncState', saved.base as never)
  }
  current = name
}
async function baseOf() {
  const { db } = await import('../storage/db')
  return (await (await db()).getAll('syncState'))[0]
}

beforeEach(async () => {
  devices.clear()
  current = null
  await clearAll()
})

const expense = (accountId: string, amount: number, payee: string): TransactionDraft => ({
  accountId, date: '2026-12-02', amount, payee, categoryId: 'food', memo: '', cleared: 'open',
})

test('an empty repository is set up and receives everything', async () => {
  const repo = createFakeGitHub()
  await on('A')
  await createAccount('Giro', 1000, '2026-12-01')
  const result = await runSync(repo)
  expect(result.pushed).toBeGreaterThan(0)
  const files = await repo.files()
  expect([...files.keys()].sort()).toEqual(['budget/accounts.json', 'budget/transactions/2026-12.json'])
  expect((await repo.getTree((await repo.getHead())!.tree)).has(MARKER_PATH)).toBe(true)
  // Nothing changed: a second run commits nothing.
  const commits = repo.commits
  await runSync(repo)
  expect(repo.commits).toBe(commits)
})

test('another device receives the data, and changes on both sides survive', async () => {
  const repo = createFakeGitHub()
  await on('A')
  const giro = await createAccount('Giro', 0, '2026-12-01')
  await runSync(repo)

  await on('B')
  await runSync(repo)
  expect((await listLive('accounts')).map((a) => a.name)).toEqual(['Giro'])

  await saveTransaction(expense(giro, -100, 'Bäcker B'))
  await on('A')
  await saveTransaction(expense(giro, -200, 'Bäcker A'))
  await runSync(repo)
  await on('B')
  await runSync(repo)
  await on('A')
  await runSync(repo)

  for (const device of ['A', 'B']) {
    await on(device)
    expect((await listLive('transactions')).map((t) => t.payee).sort()).toEqual(['Bäcker A', 'Bäcker B'])
  }
  expect(recordsToFiles(devices.get('A')!.records)).toEqual(await repo.files())
})

test('the same record changed on both devices: the later change wins everywhere', async () => {
  const repo = createFakeGitHub()
  await on('A')
  const giro = await createAccount('Giro', 0, '2026-12-01')
  await runSync(repo)
  await on('B')
  await runSync(repo)
  const account = (await getRecord('accounts', giro))!
  await putRecords('accounts', [{ ...account, name: 'Von B (früher)' }])
  await on('A')
  await new Promise((resolve) => setTimeout(resolve, 5))
  await putRecords('accounts', [{ ...(await getRecord('accounts', giro))!, name: 'Von A (später)' }])
  await on('B')
  await runSync(repo)
  await on('A')
  await runSync(repo)
  await on('B')
  await runSync(repo)
  for (const device of ['A', 'B']) {
    await on(device)
    expect((await getRecord('accounts', giro))!.name).toBe('Von A (später)')
  }
})

test('a transaction moved to another month exists once on both devices', async () => {
  const repo = createFakeGitHub()
  await on('A')
  const giro = await createAccount('Giro', 0, '2026-12-01')
  const id = await saveTransaction(expense(giro, -100, 'Bäcker'))
  await runSync(repo)
  await on('B')
  await runSync(repo)
  await saveTransaction({ ...(await getRecord('transactions', id))!, date: '2027-01-03' })
  await runSync(repo)
  expect([...(await repo.files()).keys()].sort()).toEqual(['budget/accounts.json', 'budget/transactions/2027-01.json'])
  await on('A')
  await runSync(repo)
  const all = await listLive('transactions')
  expect(all).toHaveLength(1)
  expect(all[0].date).toBe('2027-01-03')
})

test('a change made while the run is fetching is kept and sent next time', async () => {
  const repo = createFakeGitHub()
  await on('A')
  const giro = await createAccount('Giro', 0, '2026-12-01')
  await runSync(repo)
  await on('B')
  await runSync(repo)
  await saveTransaction(expense(giro, -100, 'Von B'))
  await runSync(repo)
  await on('A')
  const original = repo.getBlob.bind(repo)
  let typed = false
  repo.getBlob = async (sha) => {
    if (!typed) {
      typed = true
      await saveTransaction(expense(giro, -300, 'Während des Laufs'))
    }
    return original(sha)
  }
  await runSync(repo)
  repo.getBlob = original
  await runSync(repo)
  expect((await listLive('transactions')).map((t) => t.payee).sort()).toEqual(['Von B', 'Während des Laufs'])
  expect((await repo.files()).get('budget/transactions/2026-12.json')).toContain('Während des Laufs')
})

test('another device pushing in between makes the run look again', async () => {
  const repo = createFakeGitHub()
  await on('A')
  await createAccount('Giro', 0, '2026-12-01')
  await runSync(repo)
  const realCommit = repo.commit.bind(repo)
  let first = true
  repo.commit = async (input) => {
    if (first) {
      first = false
      // Someone else commits first.
      const head = (await repo.getHead())!
      await realCommit({ parent: head.commit, baseTree: head.tree, write: new Map(), inline: new Map([['notes.txt', 'x']]), remove: [], message: 'other' })
    }
    return realCommit(input)
  }
  await createAccount('Bargeld', 0, '2026-12-01')
  await runSync(repo)
  expect((await repo.files()).get('budget/accounts.json')).toContain('Bargeld')
})

test('unreadable files in the repository are left alone', async () => {
  const repo = createFakeGitHub()
  await on('A')
  await createAccount('Giro', 0, '2026-12-01')
  await runSync(repo)
  const head = (await repo.getHead())!
  await repo.commit({ parent: head.commit, baseTree: head.tree, write: new Map(), inline: new Map([['budget/groups.json', 'kaputt']]), remove: [], message: 'hand' })
  await runSync(repo)
  expect((await repo.files()).get('budget/groups.json')).toBe('kaputt')
})
