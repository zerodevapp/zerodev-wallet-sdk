import type { OnrampOptions } from '@zerodev/data-api-contract'

export function providerName(
  options: OnrampOptions | undefined,
  code: string,
): string {
  return (
    options?.providers.find((provider) => provider.code === code)?.name ?? code
  )
}

export function paymentMethodName(
  options: OnrampOptions | undefined,
  code: string,
): string {
  return (
    options?.paymentMethods.find((method) => method.code === code)?.name ?? code
  )
}

/** For display only. Rounds down, so it never promises too much. */
export function format(amount: string): string {
  return Number(amount).toLocaleString('en-US', {
    maximumFractionDigits: 6,
    roundingMode: 'floor', // ES2023, not in our TypeScript lib yet
  } as Intl.NumberFormatOptions)
}

/**
 * An amount of money. A `rate` keeps more digits, since a unit price can be
 * small. A positive amount that would round to zero shows as less than the
 * currency's smallest unit instead, so that a fee never reads as free.
 */
export function formatFiat(
  amount: number,
  currency: string,
  kind: 'amount' | 'rate' = 'amount',
): string {
  let formatter: Intl.NumberFormat
  try {
    formatter = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      ...(kind === 'rate' && { maximumFractionDigits: 6 }),
    })
  } catch {
    // An unknown currency code: Intl throws.
    return `${amount.toFixed(kind === 'rate' ? 6 : 2)} ${currency}`
  }
  const text = formatter.format(amount)
  if (kind === 'amount' && amount > 0 && formatter.format(0) === text) {
    const unit = 10 ** -(formatter.resolvedOptions().maximumFractionDigits ?? 2)
    return `< ${formatter.format(unit)}`
  }
  return text
}

export function shorten(hex: string): string {
  return `${hex.slice(0, 6)}…${hex.slice(-4)}`
}
