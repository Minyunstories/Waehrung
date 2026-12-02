import { expect, test } from 'vitest'
import { addMonths, formatDate, monthLabel, monthOf, today } from './months'

test('month arithmetic', () => {
  expect(addMonths('2026-12', 1)).toBe('2027-01')
  expect(addMonths('2026-01', -1)).toBe('2025-12')
  expect(addMonths('2026-05', 14)).toBe('2027-07')
  expect(monthOf('2026-12-31')).toBe('2026-12')
})

test('labels', () => {
  expect(monthLabel('2026-12')).toBe('Dezember 2026')
  expect(monthLabel('2027-03')).toBe('März 2027')
  expect(formatDate('2026-12-02')).toBe('02.12.2026')
  expect(today()).toMatch(/^\d{4}-\d{2}-\d{2}$/)
})
