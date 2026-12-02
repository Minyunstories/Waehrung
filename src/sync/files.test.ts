import { expect, test } from 'vitest'
import { classifyPath, filesToRecords, mergeRecord, recordsToFiles, stableJson, type AllRecords } from './files'
import { READY, type Transaction } from '../model/types'

const T = '2026-12-01T10:00:00.000Z'
const tx = (id: string, date: string, extra: Partial<Transaction> = {}): Transaction => ({
  id, accountId: 'a', date, amount: -500, payee: 'Bäcker', categoryId: 'food', memo: '', cleared: 'open', updatedAt: T, ...extra,
})

const sample: AllRecords = {
  accounts: [{ id: 'a', name: 'Giro', order: 0, updatedAt: T }],
  groups: [{ id: 'g', name: 'Alltag', order: 0, updatedAt: T }],
  categories: [{ id: 'food', groupId: 'g', name: 'Lebensmittel', order: 0, updatedAt: T }],
  assignments: [{ id: '2026-12:food', month: '2026-12', categoryId: 'food', amount: 20000, updatedAt: T }],
  transactions: [tx('t2', '2026-12-03'), tx('t1', '2026-11-30', { categoryId: READY, amount: 100000 }), tx('t3', '2026-12-01', { deleted: true })],
  schedules: [{ id: 's', updatedAt: T, start: '2026-12-01', every: 'month', template: { accountId: 'a', amount: -100, payee: 'Abo', categoryId: 'food', memo: '' } }],
}

test('records become files and come back unchanged', () => {
  const files = recordsToFiles(sample)
  expect([...files.keys()].sort()).toEqual([
    'budget/accounts.json',
    'budget/categories.json',
    'budget/groups.json',
    'budget/months/2026-12.json',
    'budget/schedules.json',
    'budget/transactions/2026-11.json',
    'budget/transactions/2026-12.json',
  ])
  const back = filesToRecords(files)
  expect(back.transactions.map((t) => t.id).sort()).toEqual(['t1', 't2', 't3'])
  expect(back.accounts).toEqual(sample.accounts)
  expect(back.transactions.find((t) => t.id === 't3')).toEqual(sample.transactions[2])
})

test('the same data always gives the same bytes, one record per line', () => {
  const shuffled: AllRecords = { ...sample, transactions: [...sample.transactions].reverse() }
  expect(recordsToFiles(shuffled)).toEqual(recordsToFiles(sample))
  const text = recordsToFiles(sample).get('budget/transactions/2026-12.json')!
  expect(text.split('\n')).toHaveLength(5)
  expect(text.endsWith(']\n')).toBe(true)
  expect(text.indexOf('"t3"')).toBeLessThan(text.indexOf('"t2"'))
})

test('a transaction moved to another month lives only in the new month file', () => {
  const moved = recordsToFiles({ ...sample, transactions: [tx('t2', '2027-01-02')] })
  expect(moved.has('budget/transactions/2026-12.json')).toBe(false)
  expect(moved.get('budget/transactions/2027-01.json')).toContain('"t2"')
})

test('merge: newer wins, a tie is decided the same way on every device', () => {
  const a = tx('t', '2026-12-01', { payee: 'A' })
  const b = tx('t', '2026-12-01', { payee: 'B' })
  expect(mergeRecord(a, b)).toBe(mergeRecord(b, a))
  const newer = { ...a, updatedAt: '2026-12-02T00:00:00.000Z' }
  expect(mergeRecord(newer, b)).toBe(newer)
  expect(mergeRecord(b, newer)).toBe(newer)
  expect(mergeRecord(undefined, b)).toBe(b)
})

test('unknown fields survive the round trip; broken files and records are skipped', () => {
  const future = { ...sample.accounts[0], colour: 'blue' }
  const files = recordsToFiles({ ...sample, accounts: [future] })
  expect(filesToRecords(files).accounts[0]).toEqual(future)
  const broken = new Map([
    ['budget/accounts.json', 'not json'],
    ['budget/groups.json', '[{"name":"no id"}]'],
  ])
  const read = filesToRecords(broken)
  expect(read.accounts).toEqual([])
  expect(read.groups).toEqual([])
  expect(read.unreadable).toEqual(['budget/accounts.json'])
})

test('only budget files take part', () => {
  expect(classifyPath('budget/accounts.json')).toBe(true)
  expect(classifyPath('budget/transactions/2026-12.json')).toBe(true)
  expect(classifyPath('budget/months/2026-12.json')).toBe(true)
  expect(classifyPath('budget/schedules.json')).toBe(true)
  expect(classifyPath('README.md')).toBe(false)
  expect(classifyPath('budget/.minyunbudget.json')).toBe(false)
  expect(classifyPath('budget/transactions/notes.json')).toBe(false)
  expect(stableJson({ b: 1, a: [2, { d: 1, c: 2 }] })).toBe('{"a":[2,{"c":2,"d":1}],"b":1}')
})

test('a split whose parts do not add up is skipped', () => {
  const good = tx('s1', '2026-12-01', { categoryId: 'split', amount: -500, splits: [{ categoryId: 'a', amount: -200 }, { categoryId: 'b', amount: -300 }] })
  const bad = tx('s2', '2026-12-01', { categoryId: 'split', amount: -500, splits: [{ categoryId: 'a', amount: -200 }] })
  const read = filesToRecords(recordsToFiles({ ...sample, transactions: [good, bad] }))
  expect(read.transactions.map((t) => t.id)).toEqual(['s1'])
})

test('schedules with a broken date or rhythm are skipped', () => {
  const ok = sample.schedules[0]
  const files = recordsToFiles({ ...sample, schedules: [ok, { ...ok, id: 'x', start: '1.12.2026' }, { ...ok, id: 'y', every: 'daily' as never }] })
  expect(filesToRecords(files).schedules.map((s) => s.id)).toEqual(['s'])
})

test('a goal travels with its category; a broken goal is dropped, the category kept', () => {
  const goal = { kind: 'monthly' as const, amount: 5000 }
  const files = recordsToFiles({ ...sample, categories: [{ ...sample.categories[0], goal }] })
  expect(filesToRecords(files).categories[0].goal).toEqual(goal)
  const broken = new Map([['budget/categories.json', JSON.stringify([{ ...sample.categories[0], goal: { kind: 'monthly', amount: -1 } }])]])
  const loaded = filesToRecords(broken).categories
  expect(loaded).toHaveLength(1)
  expect('goal' in loaded[0]).toBe(false)
})
