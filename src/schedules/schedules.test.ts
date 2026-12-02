import { beforeEach, expect, test } from 'vitest'
import { clearAll, getRecord, listAll, listLive, mergeIncoming, putRecords } from '../storage/db'
import { createAccount, deleteTransaction } from '../storage/records'
import { createSchedule, generateDue, nextDate, occurrences, saveSchedule } from './schedules'
import { READY, type Schedule } from '../model/types'
import { dueInMonth, nextBills } from './dates'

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

test('repeating expenses due in a month, per category', () => {
  const sport = { ...schedule('2026-12-04', 'month'), template: { ...schedule('', 'month').template, amount: -1300, categoryId: 'sport' } }
  const weekly = { ...schedule('2026-12-01', 'week'), id: 'w', template: { ...schedule('', 'month').template, amount: -1000, categoryId: 'food' } }
  const salary = { ...schedule('2026-12-01', 'month'), id: 'p', template: { ...schedule('', 'month').template, amount: 250000, categoryId: READY } }
  const yearly = { ...schedule('2026-03-10', 'year'), id: 'y', template: { ...schedule('', 'month').template, amount: -31000, categoryId: 'tax' } }
  const due = dueInMonth([sport, weekly, salary, yearly], '2027-01')
  expect(due.get('sport')).toEqual({ amount: 1300, first: '2027-01-04', times: 1 })
  // Weekly from 01.12.: 05., 12., 19., 26. January.
  expect(due.get('food')).toEqual({ amount: 4000, first: '2027-01-05', times: 4 })
  expect(due.has(READY)).toBe(false)
  expect(due.has('tax')).toBe(false)
  expect(dueInMonth([yearly], '2027-03').get('tax')).toEqual({ amount: 31000, first: '2027-03-10', times: 1 })
  // Ended schedules and dates before the start do not count.
  expect(dueInMonth([{ ...sport, until: '2026-12-31' }], '2027-01').size).toBe(0)
  expect(dueInMonth([sport], '2026-11').size).toBe(0)
})

test('next date of repeating expenses per category', () => {
  const sport = { ...schedule('2026-10-04', 'month'), template: { ...schedule('', 'month').template, amount: -1300, categoryId: 'sport' } }
  const salary = { ...schedule('2026-12-01', 'month'), id: 'p', template: { ...schedule('', 'month').template, amount: 250000, categoryId: READY } }
  const bills = nextBills([sport, salary, { ...sport, id: 'x', until: '2026-11-30' }], '2026-12')
  expect([...bills]).toEqual([['sport', '2026-12-04']])
})
