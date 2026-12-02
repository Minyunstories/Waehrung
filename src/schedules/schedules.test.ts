import { beforeEach, expect, test } from 'vitest'
import { clearAll, getRecord, listAll, listLive, mergeIncoming, putRecords } from '../storage/db'
import { createAccount, deleteTransaction } from '../storage/records'
import { createSchedule, generateDue, nextDate, occurrences, saveSchedule } from './schedules'
import type { Schedule } from '../model/types'

beforeEach(async () => {
  await clearAll()
})

const schedule = (start: string, every: Schedule['every'], until?: string): Schedule => ({
  id: 's', updatedAt: '', start, every, until,
  template: { accountId: 'a', amount: -85000, payee: 'Vermieter', categoryId: 'rent', memo: '' },
})

test('dates of a schedule', () => {
  expect(occurrences(schedule('2026-01-31', 'month'), '2026-05-01')).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30'])
  expect(occurrences(schedule('2024-01-31', 'month'), '2024-02-29')).toEqual(['2024-01-31', '2024-02-29'])
  expect(occurrences(schedule('2026-11-15', 'quarter'), '2027-06-01')).toEqual(['2026-11-15', '2027-02-15', '2027-05-15'])
  expect(occurrences(schedule('2025-12-02', 'year'), '2026-12-02')).toEqual(['2025-12-02', '2026-12-02'])
  expect(occurrences(schedule('2026-12-28', 'week'), '2027-01-11')).toEqual(['2026-12-28', '2027-01-04', '2027-01-11'])
  expect(occurrences(schedule('2026-10-01', 'month', '2026-11-30'), '2027-03-01')).toEqual(['2026-10-01', '2026-11-01'])
  expect(occurrences(schedule('2027-01-01', 'month'), '2026-12-02')).toEqual([])
  expect(nextDate(schedule('2026-01-31', 'month'), '2026-03-01')).toBe('2026-03-31')
  expect(nextDate(schedule('2026-10-01', 'month', '2026-11-30'), '2026-12-01')).toBeNull()
})

test('due transactions are entered once, as open, and stay deleted when deleted', async () => {
  const giro = await createAccount('Giro', 0, '2026-01-01')
  await createSchedule({ ...schedule('2026-10-01', 'month'), template: { ...schedule('', 'month').template, accountId: giro } })
  expect(await generateDue('2026-12-02')).toBe(3)
  expect(await generateDue('2026-12-02')).toBe(0)
  const entered = (await listLive('transactions')).sort((a, b) => a.date.localeCompare(b.date))
  expect(entered.map((t) => t.date)).toEqual(['2026-10-01', '2026-11-01', '2026-12-01'])
  expect(entered[0]).toMatchObject({ accountId: giro, amount: -85000, payee: 'Vermieter', categoryId: 'rent', cleared: 'open' })
  await deleteTransaction(entered[2].id)
  expect(await generateDue('2026-12-02')).toBe(0)
  expect(await listLive('transactions')).toHaveLength(2)
})

test('two devices enter exactly the same record, so a sync never doubles it', async () => {
  await putRecords('schedules', [schedule('2026-12-01', 'month')])
  const s = (await getRecord('schedules', 's'))!
  await generateDue('2026-12-02')
  const first = await listAll('transactions')
  await clearAll()
  await mergeIncoming({ schedules: [s] })
  await generateDue('2026-12-02')
  expect(await listAll('transactions')).toEqual(first)
  expect(first[0].updatedAt).toBe('1970-01-01T00:00:00.000Z')
})

test('a repeated transfer enters both halves', async () => {
  const giro = await createAccount('Giro', 0, '2026-01-01')
  const savings = await createAccount('Tagesgeld', 0, '2026-01-01')
  await createSchedule({ ...schedule('2026-12-01', 'month'), template: { accountId: giro, amount: -10000, payee: '', categoryId: null, memo: '', transferAccountId: savings } })
  await generateDue('2026-12-02')
  const all = await listLive('transactions')
  expect(all).toHaveLength(2)
  expect(all.find((t) => t.accountId === savings)).toMatchObject({ amount: 10000, transferAccountId: giro, categoryId: null })
  expect(new Set(all.map((t) => t.transferId)).size).toBe(1)
})

test('an ended schedule enters nothing new', async () => {
  await putRecords('schedules', [{ ...schedule('2026-12-01', 'month'), deleted: true }])
  expect(await generateDue('2027-02-02')).toBe(0)
})

test('changing the rhythm later does not fill in past dates', async () => {
  await putRecords('schedules', [schedule('2026-01-15', 'month')])
  expect(await generateDue('2026-12-02')).toBe(11)
  const s = (await getRecord('schedules', 's'))!
  await saveSchedule({ ...s, every: 'week', from: '2026-12-02' })
  expect(await generateDue('2026-12-02')).toBe(0)
  expect(await generateDue('2026-12-09')).toBe(1)
  expect(occurrences({ ...s, every: 'week', from: '2026-12-02' }, '2026-12-16')).toEqual(['2026-12-03', '2026-12-10'])
  expect(nextDate({ ...s, from: '2026-12-20' }, '2026-12-02')).toBe('2027-01-15')
})
