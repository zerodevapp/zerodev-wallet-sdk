'use client'

import type {
  OnrampOptions,
  OnrampQuote,
  OnrampStatus,
} from '@zerodev/data-api-contract'
import { Button, DataRow, Input, Text, Wrapper } from '@zerodev/react-ui'
import { type ReactNode, useEffect, useState } from 'react'
import {
  getOnrampOptions,
  getOnrampQuotes,
  getOnrampStatus,
  type OnrampConfig,
  openOnramp,
} from './client'
import { OnrampPicker } from './OnrampPicker'

export type OnrampFormProps = OnrampConfig & {
  /** Fixed when given. Without it the user pastes an address. */
  walletAddress?: string | undefined
  /** The tokens the user may pick from. Native tokens have the zero address. Omit for all. */
  tokens?: { chainId: number; address: string }[] | undefined
}

type Values = {
  country?: string
  fiatCurrency?: string
  paymentMethod?: string
  token?: string
  walletAddress: string
  amount: string
}

const STATUS_TEXT: Record<OnrampStatus, string> = {
  waiting: 'Finish your purchase in the other tab.',
  pending: 'Purchase in progress.',
  completed: 'Purchase complete.',
  failed: 'Purchase failed.',
}

export function OnrampForm({
  baseUrl,
  projectId,
  environment,
  walletAddress: fixedAddress,
  tokens: allowedTokens,
}: OnrampFormProps) {
  const [values, setValues] = useState<Values>({
    walletAddress: '',
    amount: '100',
  })
  const [options, setOptions] = useState<OnrampOptions>()
  const [quote, setQuote] = useState<OnrampQuote>()
  const [sessionId, setSessionId] = useState<string>()
  const [status, setStatus] = useState<OnrampStatus>()
  const [message, setMessage] = useState<string>()

  const set = (change: Partial<Values>) =>
    setValues((current) => ({ ...current, ...change }))

  // Never offers a token outside `allowedTokens`: a deposit route may expect exactly one.
  const tokens = (options?.tokens ?? []).filter(
    ({ chainId, address }) =>
      !allowedTokens ||
      allowedTokens.some(
        (allowed) =>
          allowed.chainId === chainId &&
          allowed.address.toLowerCase() === address?.toLowerCase(),
      ),
  )
  const available = tokens.length > 0 && !!options?.paymentMethods.length

  // What the user picked, or the default when the country does not offer it.
  const country = options?.country
  const token = pick(tokens, values.token)
  const paymentMethod = pick(options?.paymentMethods, values.paymentMethod)
  const fiatCurrency = pick(
    options?.fiatCurrencies,
    values.fiatCurrency ?? options?.defaultFiatCurrency,
  )
  const walletAddress = fixedAddress ?? values.walletAddress
  const fiatAmount = Number(values.amount)

  useEffect(() => {
    const abort = new AbortController()
    setMessage(undefined)
    getOnrampOptions({
      baseUrl,
      projectId,
      environment,
      country: values.country,
      signal: abort.signal,
    }).then(setOptions, (error: Error) => {
      if (!abort.signal.aborted) setMessage(error.message)
    })
    return () => abort.abort()
  }, [baseUrl, projectId, environment, values.country])

  useEffect(() => {
    setQuote(undefined)
    if (!available || !country || !token || !paymentMethod || !fiatCurrency)
      return
    if (!walletAddress || !(fiatAmount > 0)) return
    const abort = new AbortController()
    const timer = setTimeout(() => {
      setMessage(undefined)
      getOnrampQuotes({
        baseUrl,
        projectId,
        environment,
        country,
        fiatCurrency,
        fiatAmount,
        paymentMethod,
        token,
        walletAddress,
        signal: abort.signal,
      }).then(
        ([best]) => setQuote(best),
        (error: Error) => {
          if (!abort.signal.aborted) setMessage(error.message)
        },
      )
    }, 500)
    return () => {
      clearTimeout(timer)
      abort.abort()
    }
  }, [
    baseUrl,
    projectId,
    environment,
    available,
    country,
    fiatCurrency,
    fiatAmount,
    paymentMethod,
    token,
    walletAddress,
  ])

  useEffect(() => {
    if (!sessionId || status === 'completed') return
    const timer = setInterval(() => {
      // A failed request is ignored; the next one tries again.
      getOnrampStatus({ baseUrl, projectId, environment, sessionId }).then(
        (session) => setStatus(session.status),
        () => {},
      )
    }, 5_000)
    return () => clearInterval(timer)
  }, [baseUrl, projectId, environment, sessionId, status])

  const purchase = async () => {
    if (!quote || !country || !token || !paymentMethod || !fiatCurrency) return
    try {
      const session = await openOnramp({
        baseUrl,
        projectId,
        environment,
        country,
        fiatCurrency,
        fiatAmount,
        paymentMethod,
        token,
        walletAddress,
        provider: quote.provider,
      })
      setMessage(undefined)
      setStatus('waiting')
      setSessionId(session.id)
    } catch (error) {
      setMessage((error as Error).message)
    }
  }

  const note =
    message ??
    (options && !available
      ? 'Not available in this country.'
      : status && STATUS_TEXT[status])

  return (
    <div className="zd:flex zd:min-h-full zd:w-full zd:flex-col zd:gap-2 zd:pt-4 zd:pb-6">
      <Card title="You pay">
        <Input
          aria-label="Amount"
          inputMode="decimal"
          value={values.amount}
          onChange={(event) =>
            // Many keyboards type a comma for decimals.
            set({ amount: event.target.value.replace(',', '.') })
          }
          containerClassName="zd:h-13 zd:flex-1"
        />
        <OnrampPicker
          label="Currency"
          className="zd:w-44"
          value={fiatCurrency}
          items={options?.fiatCurrencies.map(({ code }) => ({
            code,
            name: code,
          }))}
          onChange={(code) => set({ fiatCurrency: code })}
        />
      </Card>
      <Card title="You receive">
        <div className="zd:flex zd:h-13 zd:min-w-0 zd:flex-1 zd:items-center zd:px-4">
          <Text className="zd:truncate zd:text-h2">
            {quote ? format(quote.tokenAmount) : '–'}
          </Text>
        </div>
        <OnrampPicker
          label="Token"
          className="zd:w-44"
          value={token}
          items={tokens.map(({ code, symbol, chainName }) => ({
            code,
            name: `${symbol} on ${chainName}`,
          }))}
          onChange={(code) => set({ token: code })}
        />
      </Card>
      <Wrapper
        variant="ghost"
        className="zd:flex zd:w-full zd:flex-col zd:gap-1 zd:rounded-2xl zd:p-1"
      >
        <Field label="Country">
          <OnrampPicker
            label="Country"
            value={values.country ?? country}
            items={options?.countries}
            onChange={(code) => set({ country: code })}
          />
        </Field>
        <Field label="Pay with">
          <OnrampPicker
            label="Payment method"
            value={paymentMethod}
            items={options?.paymentMethods}
            onChange={(code) => set({ paymentMethod: code })}
          />
        </Field>
        {fixedAddress ? (
          <DataRow
            className="zd:px-3 zd:py-3"
            label="To"
            value={`${fixedAddress.slice(0, 6)}…${fixedAddress.slice(-4)}`}
          />
        ) : (
          <Input
            aria-label="Wallet address"
            placeholder="Wallet address (0x…)"
            spellCheck={false}
            value={values.walletAddress}
            onChange={(event) =>
              set({ walletAddress: event.target.value.trim() })
            }
            containerClassName="zd:h-13"
          />
        )}
        {quote && (
          <DataRow
            className="zd:px-3 zd:pb-3"
            label="Provider"
            value={
              options?.providers.find(({ code }) => code === quote.provider)
                ?.name ?? quote.provider
            }
          />
        )}
      </Wrapper>
      <div className="zd:flex-1" />
      <Text
        role="status"
        className="zd:min-h-5 zd:text-center zd:text-neutral-secondary"
      >
        {note}
      </Text>
      <Button text="Continue" disabled={!quote} onClick={purchase} />
    </div>
  )
}

function pick(
  list: { code: string }[] | undefined,
  chosen: string | null | undefined,
): string | undefined {
  return (list?.find(({ code }) => code === chosen) ?? list?.[0])?.code
}

/** For display only. Rounds down, so it never promises too much. */
function format(amount: string): string {
  return Number(amount).toLocaleString('en-US', {
    maximumFractionDigits: 6,
    roundingMode: 'floor', // ES2023, not in our TypeScript lib yet
  } as Intl.NumberFormatOptions)
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Wrapper
      variant="ghost"
      className="zd:flex zd:w-full zd:flex-col zd:rounded-2xl zd:p-1"
    >
      <Text className="zd:px-2 zd:py-3 zd:text-h3">{title}</Text>
      <div className="zd:flex zd:w-full zd:gap-1">{children}</div>
    </Wrapper>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="zd:flex zd:w-full zd:items-center zd:gap-1">
      <Text className="zd:flex-1 zd:px-3">{label}</Text>
      {children}
    </div>
  )
}
