import { expect, test } from 'vitest'
import { formatAmount, formatPlain, parseAmount, parseAmountExpression } from './money'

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

test('a leading + or − changes the current amount, other sums replace it', () => {
  expect(parseAmountExpression('+25', 5000)).toBe(7500)
  expect(parseAmountExpression('-10,50', 5000)).toBe(3950)
  expect(parseAmountExpression('− 60', 5000)).toBe(-1000)
  expect(parseAmountExpression('+1.000', 0)).toBe(100000)
  expect(parseAmountExpression('75', 5000)).toBe(7500)
  expect(parseAmountExpression('50,00+25', 5000)).toBe(7500)
  expect(parseAmountExpression('100-20+5', 0)).toBe(8500)
  expect(parseAmountExpression('0-25', 5000)).toBe(-2500)
  expect(parseAmountExpression('-50', 5000)).toBe(0)
})

test('rejects broken sums', () => {
  expect(parseAmountExpression('+', 5000)).toBeNull()
  expect(parseAmountExpression('50+', 5000)).toBeNull()
  expect(parseAmountExpression('--5', 5000)).toBeNull()
  expect(parseAmountExpression('5+abc', 5000)).toBeNull()
  expect(parseAmountExpression('', 5000)).toBeNull()
})
