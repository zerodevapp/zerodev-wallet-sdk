import { expect, it } from 'vitest'
import type { EstimatedFeeData } from '../types'
import { chargedFee, decimalFee } from '../utils/fees'
import { amountArriving, format } from './Buy'

// Real answers from the SRA service, which sends plain digits despite the Hex type.
const optimism = {
  token: '0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85',
  name: 'USDC',
  decimal: 6,
  fee: '39586',
  minDeposit: '5582641',
  maxDeposit: '157964103702',
  isSponsored: false,
} as unknown as EstimatedFeeData
const bnb = {
  ...optimism,
  decimal: 18,
  fee: '79988102589435517',
  minDeposit: '11280373442099880603',
  maxDeposit: '100038414751264485562455',
} as unknown as EstimatedFeeData

it('makes chains with other decimals comparable', () => {
  expect(amountArriving('94.01', optimism)).toBe(93.970414)
  expect(amountArriving('94', bnb)).toBeCloseTo(93.920012, 6)
  expect(decimalFee(optimism)).toBeLessThan(decimalFee(bnb))
})

it('takes no fee when the app sponsors it', () => {
  const sponsored = { ...optimism, isSponsored: true }
  expect(chargedFee(sponsored)).toBe(0n)
  expect(amountArriving('94.01', sponsored)).toBe(94.01)
})

it('drops amounts that SRA would not route', () => {
  expect(amountArriving('5.582641', optimism)).not.toBeNull()
  expect(amountArriving('5.58264', optimism)).toBeNull()
  expect(amountArriving('157964.103703', optimism)).toBeNull()
})

it('leaves a direct purchase as it is', () => {
  expect(amountArriving('93.93', null)).toBe(93.93)
})

it('never shows more than arrives', () => {
  expect(format(93.999)).toBe('93.99')
  expect(format(94)).toBe('94.00')
  expect(format(0.0634148679)).toBe('0.063414')
})
