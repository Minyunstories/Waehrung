import { zipSync } from 'fflate'
import { beforeEach, expect, test } from 'vitest'
import { live, type Base } from '../model/types'
import { createSchedule } from '../schedules/schedules'
import { clearAll, listAll, mergeIncoming, readEverything } from '../storage/db'
import { accountBalances, addCategory, addGroup, assign, createAccount, deleteTransaction, saveTransaction } from '../storage/records'
import { restartBudget } from '../storage/restart'
import { backupName, buildBackup, readBackup, restoreBackup } from './backup'
import { RECORD_STORES, type AllRecords } from './files'

beforeEach(async () => {
  await clearAll()
})

const DAY = '2026-12-30'
/** What counts of a state: live records, without times and empty assignments. */
const content = (all: AllRecords) =>
  Object.fromEntries(
    RECORD_STORES.map((store) => [
      store,
      live(all[store] as Base[])
        .filter((r) => (r as { amount?: number }).amount !== 0)
        .map(({ updatedAt: _time, ...r }) => r)
        .sort((a, b) => a.id.localeCompare(b.id)),
    ]),
  )

async function setUp() {
  const food = await addCategory(await addGroup('Alltag'), 'Lebensmittel')
  const giro = await createAccount('Giro', 100000, '2026-11-01')
  await assign('2026-12', food, 20000)
  const book = (payee: string) => saveTransaction({ accountId: giro, date: '2026-12-05', amount: -1000, payee, categoryId: food, memo: '', cleared: 'reconciled' })
  await book('Rewe')
  await deleteTransaction(await book('Irrtum'))
  await createSchedule({ start: '2026-12-10', every: 'month', template: { accountId: giro, amount: -500, payee: 'Abo', categoryId: food, memo: '' } })
  return { food, giro, book }
}

test('after a restart the backup brings back the old state exactly', async () => {
  const { food, giro, book } = await setUp()
  const before = await readEverything()
  const zip = await buildBackup()
  await restartBudget(new Map([[giro, 5000]]), DAY)
  await book('Danach')
  await assign('2027-01', food, 700)
  await addCategory('g', 'Neu')

  await restoreBackup(readBackup(zip)!)
  expect(content(await readEverything())).toEqual(content(before))
  expect((await accountBalances()).get(giro)!.total).toBe(99000)
  // A month that was emptied can be used again.
  await assign('2027-01', food, 300)
  expect(live(await listAll('assignments')).find((a) => a.month === '2027-01')!.amount).toBe(300)
})

test('the restored state wins on a device that still has the state after the restart', async () => {
  const { giro } = await setUp()
  const before = content(await readEverything())
  const zip = await buildBackup()
  await restartBudget(new Map([[giro, 5000]]), DAY)
  const other = await readEverything()
  await restoreBackup(readBackup(zip)!)
  const restored = await readEverything()
  await clearAll()
  await mergeIncoming(other)
  await mergeIncoming(restored)
  expect(content(await readEverything())).toEqual(before)
})

test('anything but a complete backup is refused', async () => {
  const text = (value: string) => new TextEncoder().encode(value)
  expect(readBackup(text('kein zip'))).toBeNull()
  expect(readBackup(zipSync({ 'foto.txt': text('x') }))).toBeNull()
  await setUp()
  const { unzipSync } = await import('fflate')
  expect(readBackup(zipSync({ ...unzipSync(await buildBackup()), 'budget/transactions/2026-12.json': text('[{') }))).toBeNull()
})

test('backups of one day have different names', () => {
  expect(backupName(new Date(2026, 11, 2, 14, 5))).toBe('Budget-Sicherung-2026-12-02-1405.zip')
})
