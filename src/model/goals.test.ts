import { describe, expect, test } from 'vitest'
import { categoryStatus, goalStatus, isValidGoal, nextDue, sortCategories } from './goals'
import type { Goal } from './types'

// No spending this month: available = carried over + assigned.
const row = (assigned: number, available: number) => ({ assigned, activity: 0, available })

describe('goalStatus', () => {
  test('monthly: what is still missing of this month’s assignment', () => {
    expect(goalStatus({ kind: 'monthly', amount: 10000 }, row(3000, 3000), '2026-12')).toEqual({ need: 7000, progress: 0.3, done: false })
    expect(goalStatus({ kind: 'monthly', amount: 10000 }, row(12000, 500), '2026-12')).toEqual({ need: 0, progress: 1, done: true })
  })

  test('by-date: the rest spread over the months left, rounded up to a cent', () => {
    const goal = { kind: 'by-date', amount: 10000, month: '2026-12' } as const
    expect(goalStatus(goal, row(0, 4000), '2026-10').need).toBe(2000)
    // Assigning does not move the target: the start leaves this month's assignment out.
    expect(goalStatus(goal, row(2000, 6000), '2026-10')).toMatchObject({ need: 0, done: true })
    expect(goalStatus({ kind: 'by-date', amount: 10000, month: '2027-02' }, row(0, 0), '2026-12').need).toBe(3334)
  })

  test('by-date: an overspent month before also needs its minus covered', () => {
    // −20 € came over from November.
    expect(goalStatus({ kind: 'by-date', amount: 10000, month: '2026-12' }, { assigned: 0, activity: 0, available: -2000 }, '2026-12').need).toBe(12000)
  })

  test('by-date: spending the saved money in the target month does not ask for it again', () => {
    // 100 € came over from November, spent in December.
    expect(goalStatus({ kind: 'by-date', amount: 10000, month: '2026-12' }, { assigned: 0, activity: -10000, available: 0 }, '2026-12').need).toBe(0)
  })

  test('by-date: no need after the month, done by the balance', () => {
    const goal = { kind: 'by-date', amount: 10000, month: '2026-03' } as const
    expect(goalStatus(goal, row(0, 4000), '2026-05')).toEqual({ need: 0, progress: 0.4, done: false })
    expect(goalStatus(goal, row(0, 12000), '2026-05')).toEqual({ need: 0, progress: 1, done: true })
  })

  test('balance: progress only', () => {
    expect(goalStatus({ kind: 'balance', amount: 50000 }, row(1000, 35000), '2026-12')).toEqual({ need: 0, progress: 0.7, done: false })
    expect(goalStatus({ kind: 'balance', amount: 50000 }, row(0, -100), '2026-12').progress).toBe(0)
  })
})

test('isValidGoal', () => {
  expect(isValidGoal({ kind: 'monthly', amount: 100 })).toBe(true)
  expect(isValidGoal({ kind: 'by-date', amount: 100, month: '2026-12' })).toBe(true)
  expect(isValidGoal({ kind: 'by-date', amount: 100 })).toBe(false)
  expect(isValidGoal({ kind: 'by-date', amount: 100, month: '2026-13' })).toBe(false)
  expect(isValidGoal({ kind: 'monthly', amount: 0 })).toBe(false)
  expect(isValidGoal({ kind: 'monthly', amount: 1.5 })).toBe(false)
  expect(isValidGoal({ kind: 'weekly', amount: 100 })).toBe(false)
  expect(isValidGoal(null)).toBe(false)
})

describe('yearly goals', () => {
  const goal = { kind: 'yearly', amount: 31000, dueMonth: 8 } as const
  test('due this year or next, never in the past', () => {
    expect(nextDue(goal, '2026-03')).toBe('2026-08')
    expect(nextDue(goal, '2026-08')).toBe('2026-08')
    expect(nextDue(goal, '2026-09')).toBe('2027-08')
  })

  test('spread over the months up to the due month, then over the next year', () => {
    // March to August: 6 months.
    expect(goalStatus(goal, row(0, 0), '2026-03').need).toBe(5167)
    // After August the next year begins: 12 months (September to August).
    expect(goalStatus(goal, row(0, 0), '2026-09').need).toBe(2584)
    // In August, with the money there and spent, nothing more is asked.
    expect(goalStatus(goal, { assigned: 0, activity: -31000, available: 0 }, '2026-08').need).toBe(0)
  })

  test('isValidGoal checks the month of the year', () => {
    expect(isValidGoal(goal)).toBe(true)
    expect(isValidGoal({ kind: 'yearly', amount: 100 })).toBe(false)
    expect(isValidGoal({ kind: 'yearly', amount: 100, dueMonth: 13 })).toBe(false)
  })
})

test('sortCategories: by due date when asked, the rest after, by order', () => {
  const c = (name: string, order: number, goal?: Goal) => ({ id: name, updatedAt: '', groupId: 'g', name, order, goal })
  const list = [
    c('Rückmeldung', 0, { kind: 'yearly', amount: 1, dueMonth: 8 }),
    c('Nikolaus', 1, { kind: 'yearly', amount: 1, dueMonth: 12 }),
    c('Parship', 2),
    c('Reifen', 3, { kind: 'yearly', amount: 1, dueMonth: 1 }),
    c('Alt', 4, { kind: 'by-date', amount: 1, month: '2026-01' }),
  ]
  expect(sortCategories(list, true, '2026-12').map((x) => x.name)).toEqual(['Nikolaus', 'Reifen', 'Rückmeldung', 'Parship', 'Alt'])
  expect(sortCategories(list, false, '2026-12').map((x) => x.name)).toEqual(['Rückmeldung', 'Nikolaus', 'Parship', 'Reifen', 'Alt'])
})

test('sortCategories: a repeating expense counts on its next date', () => {
  const c = (name: string, order: number, goal?: Goal) => ({ id: name, updatedAt: '', groupId: 'g', name, order, goal })
  const list = [c('Versicherung', 0, { kind: 'yearly', amount: 1, dueMonth: 1 }), c('Sport', 1), c('Netflix', 2), c('Sonstiges', 3)]
  const bills = new Map([['Sport', '2027-01-04'], ['Netflix', '2026-12-20']])
  expect(sortCategories(list, true, '2026-12', bills).map((x) => x.name)).toEqual(['Netflix', 'Sport', 'Versicherung', 'Sonstiges'])
})

describe('categoryStatus', () => {
  const bill = { amount: 1300, first: '2027-01-04', times: 1 }
  test('a repeating expense due this month asks for what is not covered yet', () => {
    expect(categoryStatus(undefined, bill, row(0, 0), '2027-01')).toEqual({ need: 1300, progress: 0, done: false, bill })
    // 5 € came over, 3 € assigned: 5 € still missing.
    expect(categoryStatus(undefined, bill, row(300, 800), '2027-01')).toMatchObject({ need: 500 })
    // Paid already this month: the payment does not ask for the money again.
    expect(categoryStatus(undefined, bill, { assigned: 1300, activity: -1300, available: 0 }, '2027-01')).toMatchObject({ need: 0, done: true })
  })

  test('the larger of goal and bill wins; neither gives null', () => {
    expect(categoryStatus({ kind: 'monthly', amount: 5000 }, bill, row(0, 0), '2027-01')).toEqual({ need: 5000, progress: 0, done: false })
    expect(categoryStatus({ kind: 'balance', amount: 5000 }, bill, row(0, 0), '2027-01')).toMatchObject({ need: 1300, bill })
    expect(categoryStatus(undefined, undefined, row(0, 0), '2027-01')).toBeNull()
  })
})
