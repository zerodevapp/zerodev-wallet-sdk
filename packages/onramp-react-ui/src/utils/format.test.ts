import { expect, it } from 'vitest'
import { format, formatFiat } from './format'

it('rounds token amounts down to six decimals', () => {
  expect(format('93.9399999')).toBe('93.939999')
  expect(format('1234.5')).toBe('1,234.5')
})

it('shows the first digits of an amount too small for six decimals', () => {
  expect(format('0.00000007')).toBe('0.00000007')
  expect(format('0.000000123456')).toBe('0.000000123')
  expect(format('0')).toBe('0')
})

it('formats money, and never shows a fee as free', () => {
  expect(formatFiat(6.07, 'USD')).toBe('$6.07')
  expect(formatFiat(0.001, 'USD')).toBe('< $0.01')
  expect(formatFiat(0, 'USD')).toBe('$0.00')
})

it('keeps four decimals for a rate', () => {
  expect(formatFiat(1.075268817, 'USD', 'rate')).toBe('$1.0753')
  expect(formatFiat(1.075268817, 'Z', 'rate')).toBe('1.0753 Z')
})
