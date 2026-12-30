import { today } from '../lib/months'
import { computeMonth, type CategoryMonth } from '../model/budget'
import { categoryStatus, sortCategories } from '../model/goals'
import { dueInMonth, nextBills } from '../schedules/dates'
import { assignmentId, live, partsOf, READY, SPLIT, type Account, type Category, type CategoryGroup, type Goal, type Split, type Transaction } from '../model/types'
import { getRecord, listAll, listLive, putMany, putRecords } from './db'

export const newId = (): string => crypto.randomUUID()

/** A transaction as the form hands it over: without id it is new. */
export type TransactionDraft = Omit<Transaction, 'id' | 'updatedAt'> & { id?: string }

const STARTER: [string, string[]][] = [
  ['Fixkosten', ['Miete', 'Strom', 'Internet und Handy', 'Versicherungen', 'Abos']],
  ['Alltag', ['Lebensmittel', 'Drogerie', 'Mobilität', 'Kleidung', 'Ausgehen']],
  ['Rücklagen', ['Notgroschen', 'Urlaub', 'Geschenke', 'Reparaturen']],
]

/** Example categories for a fresh start. Does nothing when there are categories already. */
export async function seedStarter(): Promise<void> {
  if ((await listLive('categories')).length > 0) return
  const groups: CategoryGroup[] = []
  const categories: Category[] = []
  STARTER.forEach(([name, children], order) => {
    const group: CategoryGroup = { id: newId(), name, order, updatedAt: '' }
    groups.push(group)
    children.forEach((child, index) => categories.push({ id: newId(), groupId: group.id, name: child, order: index, updatedAt: '' }))
  })
  await putMany({ groups, categories })
}

export async function createAccount(name: string, balance: number, date: string): Promise<string> {
  const accounts = await listLive('accounts')
  const account: Account = { id: newId(), name: name.trim(), order: accounts.length, updatedAt: '' }
  const transactions: Transaction[] = []
  if (balance !== 0) {
    transactions.push({
      id: newId(), accountId: account.id, date, amount: balance, payee: 'Anfangssaldo', categoryId: READY, memo: '', cleared: 'cleared', updatedAt: '',
    })
  }
  await putMany({ accounts: [account], transactions })
  return account.id
}

export async function saveAccount(account: Account): Promise<void> {
  await putRecords('accounts', [account])
}

async function mirrorOf(transferId: string | undefined, ownId: string): Promise<Transaction | undefined> {
  if (!transferId) return undefined
  return live(await listAll('transactions')).find((t) => t.transferId === transferId && t.id !== ownId)
}

/**
 * Saves a transaction. With transferAccountId it is a transfer: the other account gets
 * the opposite half, and both stay in step from then on. Returns the transaction's id.
 */
export async function saveTransaction(draft: TransactionDraft): Promise<string> {
  const id = draft.id ?? newId()
  const before = draft.id ? await getRecord('transactions', draft.id) : undefined
  const oldMirror = await mirrorOf(before?.transferId, id)
  const changes: Transaction[] = []

  if (draft.transferAccountId) {
    const transferId = before?.transferId ?? draft.transferId ?? newId()
    const mine: Transaction = { ...before, ...draft, id, payee: '', categoryId: null, transferId, updatedAt: before?.updatedAt ?? '' }
    // Saving brings back a transaction another device deleted meanwhile.
    delete mine.deleted
    delete mine.splits
    const keep = oldMirror && oldMirror.accountId === draft.transferAccountId ? oldMirror : undefined
    if (oldMirror && !keep) changes.push({ ...oldMirror, deleted: true })
    changes.push(mine, {
      ...(keep ?? {}),
      id: keep?.id ?? newId(),
      accountId: draft.transferAccountId,
      transferAccountId: draft.accountId,
      transferId,
      date: draft.date,
      amount: -draft.amount,
      memo: draft.memo,
      payee: '',
      categoryId: null,
      cleared: keep?.cleared ?? 'open',
      updatedAt: keep?.updatedAt ?? '',
    })
  } else {
    const mine: Transaction = { ...before, ...draft, id, updatedAt: before?.updatedAt ?? '' }
    delete mine.deleted
    if (mine.categoryId !== SPLIT) delete mine.splits
    delete mine.transferId
    delete mine.transferAccountId
    if (oldMirror) changes.push({ ...oldMirror, deleted: true })
    changes.push(mine)
  }
  await putMany({ transactions: changes })
  return id
}

export async function deleteTransaction(id: string): Promise<void> {
  const transaction = await getRecord('transactions', id)
  if (!transaction || transaction.deleted) return
  const mirror = await mirrorOf(transaction.transferId, id)
  await putMany({ transactions: [transaction, ...(mirror ? [mirror] : [])].map((t) => ({ ...t, deleted: true as const })) })
}

export async function setCleared(id: string, cleared: Transaction['cleared']): Promise<void> {
  const transaction = await getRecord('transactions', id)
  if (transaction && !transaction.deleted) await putRecords('transactions', [{ ...transaction, cleared }])
}

export async function assign(month: string, categoryId: string, amount: number): Promise<void> {
  const id = assignmentId(month, categoryId)
  const before = await getRecord('assignments', id)
  await putRecords('assignments', [{ ...before, id, month, categoryId, amount, updatedAt: before?.updatedAt ?? '' }])
}

async function assigned(month: string, categoryId: string): Promise<number> {
  const record = await getRecord('assignments', assignmentId(month, categoryId))
  return record && !record.deleted ? record.amount : 0
}

/** Moves money in one month. READY stands for „Zu verteilen“ on either side. */
export async function moveMoney(month: string, from: string, to: string, amount: number): Promise<void> {
  if (from === to || amount === 0) return
  if (from !== READY) await assign(month, from, (await assigned(month, from)) - amount)
  if (to !== READY) await assign(month, to, (await assigned(month, to)) + amount)
}

export interface Balance {
  /** Only cleared and reconciled transactions: what the bank should show. */
  cleared: number
  total: number
}

export async function accountBalances(): Promise<Map<string, Balance>> {
  const balances = new Map<string, Balance>()
  for (const account of await listLive('accounts')) balances.set(account.id, { cleared: 0, total: 0 })
  for (const t of await listLive('transactions')) {
    const balance = balances.get(t.accountId) ?? { cleared: 0, total: 0 }
    balance.total += t.amount
    if (t.cleared !== 'open') balance.cleared += t.amount
    balances.set(t.accountId, balance)
  }
  return balances
}

/**
 * Reconciles an account with the balance the bank shows. Cleared transactions are locked;
 * a difference becomes one transaction „Abgleich“ that changes „Zu verteilen“.
 */
export async function reconcile(accountId: string, actual: number, date: string): Promise<void> {
  const transactions = (await listLive('transactions')).filter((t) => t.accountId === accountId)
  const cleared = transactions.filter((t) => t.cleared !== 'open').reduce((sum, t) => sum + t.amount, 0)
  const changes: Transaction[] = transactions.filter((t) => t.cleared === 'cleared').map((t) => ({ ...t, cleared: 'reconciled' }))
  if (actual !== cleared) {
    changes.push({
      id: newId(), accountId, date, amount: actual - cleared, payee: 'Abgleich', categoryId: READY, memo: '', cleared: 'reconciled', updatedAt: '',
    })
  }
  await putMany({ transactions: changes, accounts: await stampReconciled(accountId, date) })
}

/** „Mit Konto abgeglichen“: the bank shows the confirmed balance. Only locks; never books a difference. */
export async function confirmReconciled(accountId: string, date: string): Promise<void> {
  const cleared = (await listLive('transactions')).filter((t) => t.accountId === accountId && t.cleared === 'cleared')
  await putMany({ transactions: cleared.map((t) => ({ ...t, cleared: 'reconciled' as const })), accounts: await stampReconciled(accountId, date) })
}

async function stampReconciled(accountId: string, date: string): Promise<Account[]> {
  const account = await getRecord('accounts', accountId)
  return account && !account.deleted ? [{ ...account, reconciledAt: date }] : []
}

/**
 * A transfer must never be half there. When one device deleted a transfer while another
 * changed only one half, the surviving half is deleted too. Returns how many were deleted.
 */
export async function repairTransfers(): Promise<number> {
  const all = await listAll('transactions')
  const alive = new Map<string, number>()
  const gone = new Set<string>()
  for (const t of all) {
    if (!t.transferId) continue
    if (t.deleted) gone.add(t.transferId)
    else alive.set(t.transferId, (alive.get(t.transferId) ?? 0) + 1)
  }
  const orphans = all.filter((t) => !t.deleted && t.transferId && gone.has(t.transferId) && alive.get(t.transferId) === 1)
  if (orphans.length === 0) return 0
  await putMany({ transactions: orphans.map((t) => ({ ...t, deleted: true as const })) })
  return orphans.length
}

export interface PayeeSuggestion {
  payee: string
  categoryId: string | null
}

/** Earlier payees containing the text, most used first, each with the category used last. */
export async function payeeSuggestions(text: string, limit = 6): Promise<PayeeSuggestion[]> {
  const needle = text.trim().toLocaleLowerCase('de')
  const found = new Map<string, { payee: string; count: number; last: Transaction }>()
  const categories = new Set((await listLive('categories')).map((c) => c.id))
  for (const t of await listAll('transactions')) {
    if (t.deleted && !t.archived) continue
    if (!t.payee || t.transferId || t.payee === 'Anfangssaldo' || t.payee === 'Abgleich') continue
    const key = t.payee.toLocaleLowerCase('de')
    if (needle && !key.includes(needle)) continue
    const entry = found.get(key)
    if (!entry) found.set(key, { payee: t.payee, count: 1, last: t })
    else {
      entry.count++
      if (t.date > entry.last.date || (t.date === entry.last.date && t.updatedAt > entry.last.updatedAt)) entry.last = t
    }
  }
  return [...found.values()]
    .sort((a, b) => b.count - a.count || a.payee.localeCompare(b.payee, 'de'))
    .slice(0, limit)
    .map(({ payee, last }) => {
      // Deleting a category moves only live transactions, so an archived one can still name it.
      const gone = last.archived && last.categoryId !== READY && !categories.has(last.categoryId ?? '')
      return { payee, categoryId: last.categoryId === SPLIT || gone ? null : last.categoryId }
    })
}

export async function addGroup(name: string): Promise<string> {
  const groups = await listLive('groups')
  const id = newId()
  await putRecords('groups', [{ id, name: name.trim(), order: Math.max(-1, ...groups.map((g) => g.order)) + 1, updatedAt: '' }])
  return id
}

export async function addCategory(groupId: string, name: string): Promise<string> {
  const siblings = (await listLive('categories')).filter((c) => c.groupId === groupId)
  const id = newId()
  await putRecords('categories', [{ id, groupId, name: name.trim(), order: Math.max(-1, ...siblings.map((c) => c.order)) + 1, updatedAt: '' }])
  return id
}

export async function saveGroup(group: CategoryGroup): Promise<void> {
  await putRecords('groups', [group])
}

export async function saveCategory(category: Category): Promise<void> {
  await putRecords('categories', [category])
}

/** Sets or (with null) removes the goal of a category. */
export async function setGoal(categoryId: string, goal: Goal | null): Promise<void> {
  const category = await getRecord('categories', categoryId)
  if (!category || category.deleted) return
  const next: Category = { ...category }
  if (goal) next.goal = goal
  else delete next.goal
  await putRecords('categories', [next])
}

/**
 * Assigns to every visible category with a goal or a repeating expense due what it still needs in `month`, in the order of the
 * budget table, as long as „Zu verteilen“ lasts; with `only`, just those categories. Returns the cents assigned.
 */
export async function fillGoals(month: string, only?: ReadonlySet<string>): Promise<number> {
  return assignInTableOrder(month, (category, row, bills) => {
    if (only && !only.has(category.id)) return 0
    return categoryStatus(category.goal, bills.get(category.id), row, month)?.need ?? 0
  })
}

/** Covers every visible category in the minus in `month` from „Zu verteilen“, as far as it lasts. Returns the cents assigned. */
export async function coverOverspent(month: string): Promise<number> {
  return assignInTableOrder(month, (_category, row) => Math.max(0, -row.available))
}

/**
 * Walks the visible categories in the order of the budget table (groups by order, inside a group by
 * order or by due date) and assigns to each what `want` asks for on top, while „Zu verteilen“ lasts.
 */
async function assignInTableOrder(
  month: string,
  want: (category: Category, row: CategoryMonth, bills: ReturnType<typeof dueInMonth>) => number,
): Promise<number> {
  const [groups, categories, assignments, transactions, schedules] = await Promise.all([
    listLive('groups'),
    listAll('categories'),
    listAll('assignments'),
    listAll('transactions'),
    listLive('schedules'),
  ])
  const summary = computeMonth({ categories, assignments, transactions, asOf: today() }, month)
  const bills = dueInMonth(schedules, month)
  let left = summary.readyToAssign
  let total = 0
  const visible = categories.filter((c) => !c.deleted && !c.hidden)
  const upcoming = nextBills(schedules, month)
  const ordered = [...groups].sort(byOrderName).flatMap((g) => sortCategories(visible.filter((c) => c.groupId === g.id), !!g.sortByDue, month, upcoming))
  for (const category of ordered) {
    if (left <= 0) break
    const row = summary.rows.get(category.id) ?? { assigned: 0, activity: 0, available: 0 }
    const give = Math.min(want(category, row, bills), left)
    if (give <= 0) continue
    await assign(month, category.id, row.assigned + give)
    left -= give
    total += give
  }
  return total
}

/** Whether transactions or repeating transactions use the category (then deleting needs a new home for them). */
export async function categoryHasBookings(id: string): Promise<boolean> {
  return (
    (await listLive('transactions')).some((t) => partsOf(t).some((p) => p.categoryId === id)) ||
    (await listLive('schedules')).some((s) => partsOf(s.template).some((p) => p.categoryId === id))
  )
}

/**
 * Deletes a category. Its money goes back to „Zu verteilen“, or with `target` to that category, together with
 * all its transactions and repeating transactions. A category with bookings needs a target: returns false without one.
 */
export async function deleteCategory(id: string, target?: string): Promise<boolean> {
  const category = await getRecord('categories', id)
  if (!category || category.deleted || target === id) return false
  if (!target && (await categoryHasBookings(id))) return false
  const swap = <T extends { categoryId: string | null; splits?: Split[] }>(x: T): T =>
    x.categoryId === id
      ? { ...x, categoryId: target! }
      : x.categoryId === SPLIT && x.splits?.some((p) => p.categoryId === id)
        ? { ...x, splits: x.splits.map((p) => (p.categoryId === id ? { ...p, categoryId: target! } : p)) }
        : x
  if (target) {
    const transactions = (await listLive('transactions')).map((t) => [t, swap(t)] as const).filter(([a, b]) => a !== b).map(([, b]) => b)
    const schedules = (await listLive('schedules')).map((s) => [s, { ...s, template: swap(s.template) }] as const).filter(([a, b]) => a.template !== b.template).map(([, b]) => b)
    if (transactions.length) await putRecords('transactions', transactions)
    if (schedules.length) await putRecords('schedules', schedules)
  }
  for (const a of await listLive('assignments')) {
    if (a.categoryId !== id || a.amount === 0) continue
    if (target) await assign(a.month, target, (await assigned(a.month, target)) + a.amount)
    await assign(a.month, id, 0)
  }
  await putRecords('categories', [{ ...category, deleted: true }])
  return true
}

/** Only an empty group can be deleted. */
export async function deleteGroup(id: string): Promise<boolean> {
  if ((await listLive('categories')).some((c) => c.groupId === id)) return false
  const group = await getRecord('groups', id)
  if (!group) return false
  await putRecords('groups', [{ ...group, deleted: true }])
  return true
}

/** Adds the same amount to each category's assignment in `month` (quick „je 20 € dazu“). */
export async function assignEach(month: string, categoryIds: readonly string[], amount: number): Promise<void> {
  if (amount === 0) return
  for (const id of categoryIds) await assign(month, id, (await assigned(month, id)) + amount)
}

const byOrderName = <T extends { order: number; name: string }>(a: T, b: T) => a.order - b.order || a.name.localeCompare(b.name, 'de')

/** Puts a category into `groupId` right before `beforeId` (null: at the end) and renumbers that group. */
export async function placeCategory(id: string, groupId: string, beforeId: string | null): Promise<void> {
  const all = await listLive('categories')
  const moving = all.find((c) => c.id === id)
  if (!moving || id === beforeId) return
  const siblings = all.filter((c) => c.groupId === groupId && c.id !== id).sort(byOrderName)
  const at = beforeId ? siblings.findIndex((c) => c.id === beforeId) : -1
  siblings.splice(at < 0 ? siblings.length : at, 0, { ...moving, groupId })
  await putMany({ categories: siblings.map((c, order) => ({ ...c, order })) })
}

/** Puts a group right before `beforeId` (null: at the end) and renumbers the groups. */
export async function placeGroup(id: string, beforeId: string | null): Promise<void> {
  const all = await listLive('groups')
  const moving = all.find((g) => g.id === id)
  if (!moving || id === beforeId) return
  const rest = all.filter((g) => g.id !== id).sort(byOrderName)
  const at = beforeId ? rest.findIndex((g) => g.id === beforeId) : -1
  rest.splice(at < 0 ? rest.length : at, 0, moving)
  await putMany({ groups: rest.map((g, order) => ({ ...g, order })) })
}

/** Swaps a record's place with its neighbour (direction −1 = up, +1 = down). */
export async function moveInList<T extends { id: string; order: number }>(list: T[], id: string, direction: -1 | 1, save: (items: T[]) => Promise<void>): Promise<void> {
  const sorted = [...list].sort((a, b) => a.order - b.order)
  const index = sorted.findIndex((item) => item.id === id)
  const other = index + direction
  if (index < 0 || other < 0 || other >= sorted.length) return
  ;[sorted[index], sorted[other]] = [sorted[other], sorted[index]]
  await save(sorted.map((item, order) => ({ ...item, order })))
}
