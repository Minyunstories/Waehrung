import { beforeEach, expect, test } from 'vitest'
import { clearAll, getRecord, listAll, listLive } from './db'
import { mergeIncoming } from './db'
import {
  accountBalances, confirmReconciled, repairTransfers, addCategory, addGroup, assign, createAccount, deleteCategory, deleteTransaction, moveMoney,
  payeeSuggestions, reconcile, saveTransaction, seedStarter, setGoal, fillGoals, placeCategory, placeGroup, assignEach, coverOverspent, type TransactionDraft,
} from './records'
import { READY, SPLIT } from '../model/types'
import { createSchedule } from '../schedules/schedules'

beforeEach(async () => {
  await clearAll()
})

const draft = (accountId: string, amount: number, extra: Partial<TransactionDraft> = {}): TransactionDraft => ({
  accountId, date: '2026-12-02', amount, payee: 'Bäcker', categoryId: 'food', memo: '', cleared: 'open', ...extra,
})

test('a new account starts with an opening balance that waits to be assigned', async () => {
  const id = await createAccount('Girokonto', 150000, '2026-12-01')
  const [opening] = await listLive('transactions')
  expect(opening).toMatchObject({ accountId: id, amount: 150000, categoryId: READY, payee: 'Anfangssaldo', cleared: 'cleared' })
  expect((await accountBalances()).get(id)).toEqual({ cleared: 150000, total: 150000 })
})

test('a new account with 0 € has no opening transaction', async () => {
  await createAccount('Bargeld', 0, '2026-12-01')
  expect(await listAll('transactions')).toEqual([])
})

test('starter categories are created once', async () => {
  await seedStarter()
  const groups = await listLive('groups')
  const categories = await listLive('categories')
  expect(groups.map((g) => g.name)).toContain('Fixkosten')
  expect(categories.map((c) => c.name)).toContain('Lebensmittel')
  await seedStarter()
  expect(await listLive('categories')).toHaveLength(categories.length)
})

test('a transfer writes both halves and keeps them in step', async () => {
  const giro = await createAccount('Giro', 0, '2026-12-01')
  const cash = await createAccount('Bargeld', 0, '2026-12-01')
  const id = await saveTransaction(draft(giro, -5000, { transferAccountId: cash, categoryId: 'food' }))
  let all = await listLive('transactions')
  expect(all).toHaveLength(2)
  const mine = all.find((t) => t.id === id)!
  const mirror = all.find((t) => t.id !== id)!
  expect(mine.categoryId).toBeNull()
  expect(mirror).toMatchObject({ accountId: cash, amount: 5000, transferAccountId: giro, transferId: mine.transferId, categoryId: null })

  await saveTransaction({ ...mine, amount: -7000, date: '2026-12-05' })
  all = await listLive('transactions')
  expect(all).toHaveLength(2)
  expect(all.find((t) => t.id === mirror.id)).toMatchObject({ amount: 7000, date: '2026-12-05' })

  await deleteTransaction(mirror.id)
  expect(await listLive('transactions')).toEqual([])
})

test('turning a transfer into a normal expense removes the other half', async () => {
  const giro = await createAccount('Giro', 0, '2026-12-01')
  const cash = await createAccount('Bargeld', 0, '2026-12-01')
  const id = await saveTransaction(draft(giro, -5000, { transferAccountId: cash }))
  const mine = (await getRecord('transactions', id))!
  await saveTransaction({ ...mine, transferAccountId: undefined, categoryId: 'food' })
  const all = await listLive('transactions')
  expect(all).toHaveLength(1)
  expect(all[0]).toMatchObject({ id, categoryId: 'food' })
  expect(all[0].transferId).toBeUndefined()
})

test('assigning and moving money between categories', async () => {
  await assign('2026-12', 'food', 20000)
  await moveMoney('2026-12', 'food', 'rent', 5000)
  expect((await getRecord('assignments', '2026-12:food'))!.amount).toBe(15000)
  expect((await getRecord('assignments', '2026-12:rent'))!.amount).toBe(5000)
  await moveMoney('2026-12', READY, 'food', 1000)
  expect((await getRecord('assignments', '2026-12:food'))!.amount).toBe(16000)
  await moveMoney('2026-12', 'rent', READY, 5000)
  expect((await getRecord('assignments', '2026-12:rent'))!.amount).toBe(0)
})

test('reconcile: matching balance locks cleared transactions, a difference adds exactly one adjustment', async () => {
  const giro = await createAccount('Giro', 10000, '2026-12-01')
  await saveTransaction(draft(giro, -2000, { cleared: 'cleared' }))
  await saveTransaction(draft(giro, -999))
  await reconcile(giro, 8000, '2026-12-03')
  let all = await listLive('transactions')
  expect(all.filter((t) => t.cleared === 'reconciled')).toHaveLength(2)
  expect(all.filter((t) => t.cleared === 'open')).toHaveLength(1)
  expect(all).toHaveLength(3)

  await reconcile(giro, 7500, '2026-12-04')
  all = await listLive('transactions')
  const adjustment = all.find((t) => t.payee === 'Abgleich')!
  expect(adjustment).toMatchObject({ amount: -500, categoryId: READY, cleared: 'reconciled', date: '2026-12-04' })
  expect((await accountBalances()).get(giro)).toEqual({ cleared: 7500, total: 7500 - 999 })
})

test('payee suggestions bring the category used last', async () => {
  const giro = await createAccount('Giro', 0, '2026-12-01')
  await saveTransaction(draft(giro, -100, { payee: 'Rewe', categoryId: 'food', date: '2026-11-01' }))
  await saveTransaction(draft(giro, -100, { payee: 'Rewe', categoryId: 'drugstore', date: '2026-12-01' }))
  await saveTransaction(draft(giro, -100, { payee: 'Drogerie', categoryId: 'drugstore' }))
  const found = await payeeSuggestions('E')
  expect(found[0]).toEqual({ payee: 'Rewe', categoryId: 'drugstore' })
  expect(found.map((f) => f.payee)).toEqual(['Rewe', 'Drogerie'])
})

test('a category with transactions cannot be deleted without a new home, an empty one can', async () => {
  const group = await addGroup('Alltag')
  const used = await addCategory(group, 'Lebensmittel')
  const empty = await addCategory(group, 'Leer')
  const giro = await createAccount('Giro', 0, '2026-12-01')
  await saveTransaction(draft(giro, -100, { categoryId: used }))
  expect(await deleteCategory(used)).toBe(false)
  expect(await deleteCategory(empty)).toBe(true)
  expect((await listLive('categories')).map((c) => c.name)).toEqual(['Lebensmittel'])
})

test('saving a transaction that another device deleted brings it back', async () => {
  const giro = await createAccount('Giro', 0, '2026-12-01')
  const id = await saveTransaction(draft(giro, -100))
  const open = (await getRecord('transactions', id))!
  await mergeIncoming({ transactions: [{ ...open, deleted: true, updatedAt: '2099-01-01T00:00:00.000Z' }] })
  await saveTransaction({ ...open, memo: 'geändert' })
  const saved = (await getRecord('transactions', id))!
  expect(saved.deleted).toBeUndefined()
  expect(saved.memo).toBe('geändert')
})

test('„Mit Konto abgeglichen“ only locks and notes the date; it never books a difference', async () => {
  const giro = await createAccount('Giro', 10000, '2026-12-01')
  await saveTransaction(draft(giro, -2000, { cleared: 'cleared' }))
  await confirmReconciled(giro, '2026-12-09')
  const all = await listLive('transactions')
  expect(all).toHaveLength(2)
  expect(all.every((t) => t.cleared === 'reconciled')).toBe(true)
  expect((await getRecord('accounts', giro))!.reconciledAt).toBe('2026-12-09')
})

test('a transfer half whose partner was deleted elsewhere is deleted too', async () => {
  const giro = await createAccount('Giro', 0, '2026-12-01')
  const cash = await createAccount('Bargeld', 0, '2026-12-01')
  const id = await saveTransaction(draft(giro, -5000, { transferAccountId: cash }))
  const mirror = (await listLive('transactions')).find((t) => t.id !== id)!
  await mergeIncoming({ transactions: [{ ...mirror, deleted: true, updatedAt: '2099-01-01T00:00:00.000Z' }] })
  expect(await repairTransfers()).toBe(1)
  expect(await listLive('transactions')).toEqual([])
  expect(await repairTransfers()).toBe(0)
})

test('split transactions: a used category cannot be deleted; no category is suggested for the payee', async () => {
  const group = await addGroup('Alltag')
  const food = await addCategory(group, 'Lebensmittel')
  const drug = await addCategory(group, 'Drogerie')
  const giro = await createAccount('Giro', 0, '2026-12-01')
  await saveTransaction(draft(giro, -500, { payee: 'dm', categoryId: SPLIT, splits: [{ categoryId: food, amount: -200 }, { categoryId: drug, amount: -300 }] }))
  expect(await deleteCategory(drug)).toBe(false)
  expect(await payeeSuggestions('dm')).toEqual([{ payee: 'dm', categoryId: null }])
})

test('a transaction that is no longer split loses its parts', async () => {
  const giro = await createAccount('Giro', 0, '2026-12-01')
  const id = await saveTransaction(draft(giro, -500, { categoryId: SPLIT, splits: [{ categoryId: 'a', amount: -200 }, { categoryId: 'b', amount: -300 }] }))
  await saveTransaction({ ...(await getRecord('transactions', id))!, categoryId: 'a', splits: undefined })
  expect((await getRecord('transactions', id))!.splits).toBeUndefined()
})

test('a category used by a repeating transaction cannot be deleted', async () => {
  const group = await addGroup('Fixkosten')
  const rent = await addCategory(group, 'Miete')
  const { putRecords } = await import('./db')
  await putRecords('schedules', [{ id: 's', updatedAt: '', start: '2099-01-01', every: 'month', template: { accountId: 'a', amount: -1, payee: '', categoryId: rent, memo: '' } }])
  expect(await deleteCategory(rent)).toBe(false)
})

test('a goal is set and removed on the category', async () => {
  const group = await addGroup('Rücklagen')
  const id = await addCategory(group, 'Urlaub')
  await setGoal(id, { kind: 'by-date', amount: 10000, month: '2027-03' })
  expect((await getRecord('categories', id))!.goal).toEqual({ kind: 'by-date', amount: 10000, month: '2027-03' })
  await setGoal(id, null)
  expect('goal' in (await getRecord('categories', id))!).toBe(false)
})

test('filling goals assigns what is missing, in table order, as far as „Zu verteilen“ lasts', async () => {
  await createAccount('Giro', 15000, '2026-12-01')
  const first = await addGroup('Fixkosten')
  const second = await addGroup('Rücklagen')
  const later = await addCategory(second, 'Urlaub')
  const rent = await addCategory(first, 'Miete')
  const phone = await addCategory(first, 'Handy')
  await setGoal(later, { kind: 'monthly', amount: 8000 })
  await setGoal(rent, { kind: 'monthly', amount: 10000 })
  await setGoal(phone, { kind: 'monthly', amount: 2000 })
  await assign('2026-12', phone, 500)
  // 150 € income − 5 € assigned = 145 €: Miete 100 €, Handy 15 €, Urlaub only the last 30 €.
  expect(await fillGoals('2026-12')).toBe(14500)
  expect((await getRecord('assignments', `2026-12:${rent}`))!.amount).toBe(10000)
  expect((await getRecord('assignments', `2026-12:${phone}`))!.amount).toBe(2000)
  expect((await getRecord('assignments', `2026-12:${later}`))!.amount).toBe(3000)
  expect(await fillGoals('2026-12')).toBe(0)
})

test('filling also covers repeating expenses due in the month', async () => {
  const giro = await createAccount('Giro', 10000, '2026-12-01')
  const group = await addGroup('Fixkosten')
  const sport = await addCategory(group, 'Sport')
  await createSchedule({ start: '2027-01-04', every: 'month', template: { accountId: giro, amount: -1300, payee: 'Verein', categoryId: sport, memo: '' } })
  expect(await fillGoals('2026-12')).toBe(0)
  expect(await fillGoals('2027-01')).toBe(1300)
  expect(await fillGoals('2027-01')).toBe(0)
})

test('covering the minus takes from „Zu verteilen“, as far as it lasts', async () => {
  const giro = await createAccount('Giro', 3000, '2026-12-01')
  const group = await addGroup('Alltag')
  const food = await addCategory(group, 'Essen')
  const fun = await addCategory(group, 'Spaß')
  await saveTransaction(draft(giro, -2000, { categoryId: food }))
  await saveTransaction(draft(giro, -2500, { categoryId: fun }))
  // 30 € to give: Essen gets its 20 €, Spaß the last 10 €.
  expect(await coverOverspent('2026-12')).toBe(3000)
  expect((await getRecord('assignments', `2026-12:${food}`))!.amount).toBe(2000)
  expect((await getRecord('assignments', `2026-12:${fun}`))!.amount).toBe(1000)
  expect(await coverOverspent('2026-12')).toBe(0)
})

test('deleting a category that only had money gives the money back to „Zu verteilen“', async () => {
  const group = await addGroup('Alltag')
  const fun = await addCategory(group, 'Ausgehen')
  await assign('2026-11', fun, 3000)
  await assign('2026-12', fun, 2000)
  expect(await deleteCategory(fun)).toBe(true)
  expect((await listLive('assignments')).filter((a) => a.amount !== 0)).toEqual([])
  expect((await getRecord('categories', fun))!.deleted).toBe(true)
})

test('deleting into another category moves transactions, parts, repeating transactions and money', async () => {
  const group = await addGroup('Alltag')
  const old = await addCategory(group, 'Alt')
  const keep = await addCategory(group, 'Neu')
  const other = await addCategory(group, 'Anderes')
  const giro = await createAccount('Giro', 0, '2026-12-01')
  const plain = await saveTransaction(draft(giro, -100, { categoryId: old }))
  const split = await saveTransaction(draft(giro, -500, { categoryId: SPLIT, splits: [{ categoryId: old, amount: -200 }, { categoryId: other, amount: -300 }] }))
  const { putRecords } = await import('./db')
  await putRecords('schedules', [{ id: 's', updatedAt: '', start: '2099-01-01', every: 'month', template: { accountId: giro, amount: -1, payee: '', categoryId: old, memo: '' } }])
  await assign('2026-12', old, 4000)
  await assign('2026-12', keep, 1000)
  expect(await deleteCategory(old, old)).toBe(false)
  expect(await deleteCategory(old, keep)).toBe(true)
  expect((await getRecord('transactions', plain))!.categoryId).toBe(keep)
  expect((await getRecord('transactions', split))!.splits!.map((p) => p.categoryId)).toEqual([keep, other])
  expect((await getRecord('schedules', 's'))!.template.categoryId).toBe(keep)
  expect((await getRecord('assignments', `2026-12:${keep}`))!.amount).toBe(5000)
  expect((await getRecord('assignments', `2026-12:${old}`))!.amount).toBe(0)
})

test('placing categories and groups by dragging', async () => {
  const a = await addGroup('A')
  const b = await addGroup('B')
  const one = await addCategory(a, 'Eins')
  const two = await addCategory(a, 'Zwei')
  const three = await addCategory(b, 'Drei')
  const names = async (group: string) => (await listLive('categories')).filter((c) => c.groupId === group).sort((x, y) => x.order - y.order).map((c) => c.name)
  await placeCategory(two, a, one)
  expect(await names(a)).toEqual(['Zwei', 'Eins'])
  await placeCategory(two, b, null)
  expect(await names(a)).toEqual(['Eins'])
  expect(await names(b)).toEqual(['Drei', 'Zwei'])
  await placeCategory(two, b, three)
  expect(await names(b)).toEqual(['Zwei', 'Drei'])
  await placeGroup(b, a)
  expect((await listLive('groups')).sort((x, y) => x.order - y.order).map((g) => g.name)).toEqual(['B', 'A'])
})

test('filling only the chosen categories, and giving several the same amount', async () => {
  await createAccount('Giro', 50000, '2026-12-01')
  const group = await addGroup('Fixkosten')
  const rent = await addCategory(group, 'Miete')
  const phone = await addCategory(group, 'Handy')
  await setGoal(rent, { kind: 'monthly', amount: 10000 })
  await setGoal(phone, { kind: 'monthly', amount: 2000 })
  expect(await fillGoals('2026-12', new Set([phone]))).toBe(2000)
  expect(await getRecord('assignments', `2026-12:${rent}`)).toBeUndefined()
  await assignEach('2026-12', [rent, phone], 1500)
  expect((await getRecord('assignments', `2026-12:${rent}`))!.amount).toBe(1500)
  expect((await getRecord('assignments', `2026-12:${phone}`))!.amount).toBe(3500)
})
