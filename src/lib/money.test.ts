import { expect, test } from 'vitest'
import { formatAmount, formatPlain, parseAmount } from './money'

test('parses German and English input to cents', () => {
  expect(parseAmount('12,5')).toBe(1250)
  expect(parseAmount('1.234,56')).toBe(123456)
  expect(parseAmount('12.50')).toBe(1250)
  expect(parseAmount('-3')).toBe(-300)
  expect(parseAmount('−3,10')).toBe(-310)
  expect(parseAmount(' 7 € ')).toBe(700)
  expect(parseAmount('1.000')).toBe(100000)
  expect(parseAmount('0,1')).toBe(10)
  expect(parseAmount(',99')).toBe(99)
})

test('rejects what is not an amount', () => {
  expect(parseAmount('abc')).toBeNull()
  expect(parseAmount('')).toBeNull()
  expect(parseAmount('1,2,3')).toBeNull()
  expect(parseAmount('12,345')).toBeNull()
  expect(parseAmount('1e5')).toBeNull()
  expect(parseAmount('0.500')).toBeNull()
  expect(parseAmount('00.500')).toBeNull()
})

test('formats cents the German way', () => {
  expect(formatAmount(123456)).toBe('1.234,56 €')
  expect(formatAmount(-1200)).toBe('−12,00 €')
  expect(formatAmount(0)).toBe('0,00 €')
  expect(formatAmount(5)).toBe('0,05 €')
  expect(formatPlain(-123456)).toBe('-1234,56')
  expect(formatPlain(1250)).toBe('12,50')
})
