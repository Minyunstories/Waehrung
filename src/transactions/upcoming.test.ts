import { expect, test } from 'vitest'
import type { Schedule, Transaction } from '../model/types'
import { dayAfter, upcomingOf } from './upcoming'

const tx = (id: string, date: string, accountId = 'giro'): Transaction => ({
  id, accountId, date, amount: -100, payee: id, categoryId: 'food', memo: '', cleared: 'open', updatedAt: '',
})

const rent: Schedule = {
  id: 'rent', start: '2026-11-01', every: 'month', updatedAt: '',
  template: { accountId: 'giro', amount: -85000, payee: 'Vermieter', categoryId: 'miete', memo: '' },
}

test('dayAfter crosses months and years', () => {
  expect(dayAfter('2026-12-31')).toBe('2027-01-01')
  expect(dayAfter('2026-02-28')).toBe('2026-03-01')
})

test('only what comes after today, latest first; the next date of each repeating one', () => {
  const items = upcomingOf([tx('heute', '2026-12-09'), tx('morgen', '2026-12-10'), tx('später', '2026-12-20')], [rent], '2026-12-09')
  expect(items.map((i) => [i.key, i.date])).toEqual([
    ['s:rent', '2027-01-01'],
    ['später', '2026-12-20'],
    ['morgen', '2026-12-10'],
  ])
})

test('a date due today is not shown as upcoming (it is entered today)', () => {
  expect(upcomingOf([], [rent], '2026-12-01').map((i) => i.date)).toEqual(['2027-01-01'])
})

test('per account: a repeating transfer shows on both sides with the right sign', () => {
  const save: Schedule = { ...rent, id: 'save', template: { ...rent.template, amount: -5000, payee: '', categoryId: null, transferAccountId: 'spar' } }
  expect(upcomingOf([], [save], '2026-12-09', 'giro').map((i) => i.amount)).toEqual([-5000])
  expect(upcomingOf([], [save], '2026-12-09', 'spar').map((i) => i.amount)).toEqual([5000])
  expect(upcomingOf([], [save], '2026-12-09')).toHaveLength(1)
  expect(upcomingOf([tx('x', '2026-12-30', 'other')], [save], '2026-12-09', 'bar')).toEqual([])
})
