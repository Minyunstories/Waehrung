import { describe, expect, test } from 'vitest'
import { goalStatus, isValidGoal } from './goals'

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
