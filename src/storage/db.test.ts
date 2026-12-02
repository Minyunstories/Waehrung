import { beforeEach, expect, test, vi } from 'vitest'
import { CHANGED_EVENT, clearAll, getRecord, listAll, listLive, mergeIncoming, putRecords } from './db'
import type { Account } from '../model/types'

beforeEach(async () => {
  await clearAll()
})

const account = (id: string, name: string, updatedAt = ''): Account => ({ id, name, order: 0, updatedAt })

test('put stamps updatedAt and announces the change', async () => {
  const heard = vi.fn()
  window.addEventListener(CHANGED_EVENT, heard)
  await putRecords('accounts', [account('a', 'Giro')])
  window.removeEventListener(CHANGED_EVENT, heard)
  const stored = await getRecord('accounts', 'a')
  expect(stored?.name).toBe('Giro')
  expect(stored?.updatedAt).toMatch(/^\d{4}-/)
  expect(heard).toHaveBeenCalledTimes(1)
})

test('saving without a real change writes nothing', async () => {
  await putRecords('accounts', [account('a', 'Giro')])
  const first = (await getRecord('accounts', 'a'))!
  const heard = vi.fn()
  window.addEventListener(CHANGED_EVENT, heard)
  const written = await putRecords('accounts', [{ ...first, updatedAt: 'something else' }])
  window.removeEventListener(CHANGED_EVENT, heard)
  expect(written).toBe(0)
  expect(heard).not.toHaveBeenCalled()
  expect((await getRecord('accounts', 'a'))!.updatedAt).toBe(first.updatedAt)
})

test('a change always gets a newer updatedAt than before, even within the same millisecond', async () => {
  await putRecords('accounts', [account('a', 'Giro')])
  const first = (await getRecord('accounts', 'a'))!
  await putRecords('accounts', [{ ...first, name: 'Girokonto' }])
  const second = (await getRecord('accounts', 'a'))!
  expect(second.updatedAt > first.updatedAt).toBe(true)
})

test('tombstones are listed in listAll but not in listLive', async () => {
  await putRecords('accounts', [account('a', 'Giro'), { ...account('b', 'Alt'), deleted: true }])
  expect((await listAll('accounts')).map((a) => a.id)).toEqual(['a', 'b'])
  expect((await listLive('accounts')).map((a) => a.id)).toEqual(['a'])
})

test('mergeIncoming keeps the newer record and reports how many changed', async () => {
  await putRecords('accounts', [account('a', 'Giro')])
  const mine = (await getRecord('accounts', 'a'))!
  const older = { ...mine, name: 'Älter', updatedAt: '2000-01-01T00:00:00.000Z' }
  const newer = { ...account('b', 'Neu'), updatedAt: '2030-01-01T00:00:00.000Z' }
  const changed = await mergeIncoming({ accounts: [older, newer] })
  expect(changed).toBe(1)
  expect((await getRecord('accounts', 'a'))!.name).toBe('Giro')
  expect((await getRecord('accounts', 'b'))!.name).toBe('Neu')
})
