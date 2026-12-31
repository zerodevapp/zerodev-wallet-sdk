'use client'

import type { OnrampOptions, OnrampQuote } from '@zerodev/data-api-contract'
import {
  ArrowCardPair,
  Button,
  cn,
  DataRow,
  Icon,
  Input,
  Text,
  Wrapper,
} from '@zerodev/react-ui'
import { type ReactNode, useEffect, useState } from 'react'
import {
  getOnrampOptions,
  getOnrampQuotes,
  type OnrampConfig,
  openOnramp,
} from '../../client'
import { format, formatFiat, providerName, shorten } from '../../utils/format'
import { QUOTE_MISMATCH, SANDBOX_NOTE } from '../../utils/notes'
import { OnrampPicker } from '../OnrampPicker'
import { type Purchase, PurchaseStatus } from '../PurchaseStatus'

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

/** The options, together with the request that produced them. */
type Loaded = { key: string; options: OnrampOptions }
/** The best quote, together with the request that produced it. */
type Quoted = { key: string; quote: OnrampQuote }

const QUOTE_DELAY_MS = 500
const ADDRESS = /^0x[0-9a-fA-F]{40}$/
/** Digits and one dot: Number() would also take "0x10" or "1e3". */
const AMOUNT = /^\d+\.?\d*$/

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
  const [loaded, setLoaded] = useState<Loaded>()
  const [quoted, setQuoted] = useState<Quoted>()
  const [quoting, setQuoting] = useState(false)
  const [purchase, setPurchase] = useState<Purchase>()
  const [buying, setBuying] = useState(false)
  const [message, setMessage] = useState<string>()
  // Bumped by "Try again" when the options could not be loaded.
  const [attempt, setAttempt] = useState(0)

  const set = (change: Partial<Values>) =>
    setValues((current) => ({ ...current, ...change }))

  // The options count only for the request that is current. While another
  // country loads, or when it failed, there is nothing to quote or buy, and
  // the previous country's quote cannot slip through.
  const key = [
    baseUrl,
    projectId,
    environment ?? '',
    values.country ?? '',
    attempt, // a retry is a new request
  ].join('\0')
  const options = loaded?.key === key ? loaded.options : undefined
  // The country list of the last answer stays, so the user can still pick.
  const countries = options?.countries ?? loaded?.options.countries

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
  const fiatAmount = AMOUNT.test(values.amount) ? Number(values.amount) : 0
  // A half-typed address is not asked about: the API would only say it is invalid.
  const complete =
    available &&
    !!country &&
    !!token &&
    !!paymentMethod &&
    !!fiatCurrency &&
    ADDRESS.test(walletAddress) &&
    fiatAmount > 0
  // A quote counts only for the request it answered. The provider echoes the
  // amount rounded to the currency, so the answer cannot be matched by value.
  const quoteKey = [
    key,
    country,
    fiatCurrency,
    fiatAmount,
    paymentMethod,
    token,
    walletAddress,
  ].join('\0')

  useEffect(() => {
    const abort = new AbortController()
    setMessage(undefined)
    getOnrampOptions({
      baseUrl,
      projectId,
      environment,
      country: values.country,
      signal: abort.signal,
    }).then(
      (options) => setLoaded({ key, options }),
      (error: Error) => {
        if (!abort.signal.aborted) setMessage(error.message)
      },
    )
    return () => abort.abort()
  }, [baseUrl, projectId, environment, values.country, key])

  // Quotes while the form is shown. A purchase pauses it, and going back
  // starts it again, so the next purchase never shows the previous offer.
  const showingForm = purchase === undefined
  useEffect(() => {
    setQuoted(undefined)
    if (
      !showingForm ||
      !complete ||
      !country ||
      !token ||
      !paymentMethod ||
      !fiatCurrency
    )
      return
    const abort = new AbortController()
    setQuoting(true)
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
      })
        .then(
          ([best]) => {
            // The purchase is made from the selection, so an offer for
            // anything else is no offer: it is not shown, let alone sold.
            if (
              best.token !== token ||
              best.fiatCurrency !== fiatCurrency ||
              best.paymentMethod !== paymentMethod
            ) {
              setMessage(QUOTE_MISMATCH)
              return
            }
            setQuoted({ key: quoteKey, quote: best })
          },
          (error: Error) => {
            if (!abort.signal.aborted) setMessage(error.message)
          },
        )
        .finally(() => {
          if (!abort.signal.aborted) setQuoting(false)
        })
    }, QUOTE_DELAY_MS)
    return () => {
      clearTimeout(timer)
      abort.abort()
      setQuoting(false)
    }
  }, [
    baseUrl,
    projectId,
    environment,
    showingForm,
    complete,
    country,
    fiatCurrency,
    fiatAmount,
    paymentMethod,
    token,
    walletAddress,
    quoteKey,
  ])

  const selectedToken = tokens.find(({ code }) => code === token)
  // Everything the quote was made for is still what is on screen.
  const quote = quoted?.key === quoteKey ? quoted.quote : undefined
  const ready = !!quote && !!options && !!selectedToken

  const buy = async () => {
    if (
      !ready ||
      !quote ||
      !options ||
      !selectedToken ||
      !token ||
      !country ||
      !paymentMethod ||
      !fiatCurrency ||
      buying
    )
      return
    setBuying(true)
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
      setPurchase({
        baseUrl,
        projectId,
        environment,
        sessionId: session.id,
        quote,
        token: selectedToken,
        walletAddress,
        options,
      })
    } catch (error) {
      setMessage((error as Error).message)
    } finally {
      setBuying(false)
    }
  }

  if (purchase) {
    return (
      <PurchaseStatus
        purchase={purchase}
        onBack={() => setPurchase(undefined)}
      />
    )
  }

  const note =
    message ??
    (options && !available ? 'Not available in this country.' : undefined)
  // Nothing to show and nothing to do: the options never arrived.
  const optionsFailed = options === undefined && message !== undefined

  return (
    <div className="zd-scope zd:flex zd:min-h-full zd:w-full zd:flex-col zd:gap-2 zd:pt-4 zd:pb-6">
      <ArrowCardPair
        topCard={
          <Card title="You pay">
            <Input
              aria-label="Amount"
              inputMode="decimal"
              value={values.amount}
              onChange={(event) =>
                // Many keyboards type a comma for decimals.
                set({ amount: event.target.value.replace(',', '.') })
              }
              containerClassName="zd:h-13 zd:min-w-0 zd:flex-1 zd:rounded-2xl"
              className="zd:text-h3"
            />
            <div className="zd:min-w-0 zd:flex-1">
              <OnrampPicker
                label="Currency"
                value={fiatCurrency}
                items={options?.fiatCurrencies.map(
                  ({ code, name, logoUrl }) => ({
                    code,
                    name: code,
                    subtitle: name,
                    logoUrl,
                  }),
                )}
                loading={!options && !message}
                align="end"
                onChange={(code) => set({ fiatCurrency: code })}
              />
            </div>
          </Card>
        }
        bottomCard={
          <Card title="You receive">
            <div className="zd:flex zd:h-13 zd:min-w-0 zd:flex-1 zd:items-center zd:px-3">
              {quoting ? (
                <Icon
                  name="loading"
                  aria-label="Getting a quote"
                  role="img"
                  className="zd:size-5 zd:animate-spin zd:text-icon-brand-primary"
                />
              ) : (
                <Text className="zd:truncate zd:text-h3">
                  {ready && quote ? format(quote.tokenAmount) : '–'}
                </Text>
              )}
            </div>
            <div className="zd:min-w-0 zd:flex-1">
              <OnrampPicker
                label="Token"
                value={token}
                items={tokens.map(({ code, symbol, chainName, logoUrl }) => ({
                  code,
                  name: symbol,
                  subtitle: chainName,
                  logoUrl,
                }))}
                loading={!options && !message}
                align="end"
                onChange={(code) => set({ token: code })}
              />
            </div>
          </Card>
        }
      />

      <Wrapper
        variant="ghost"
        className="zd:flex zd:w-full zd:flex-col zd:gap-2 zd:rounded-2xl zd:px-3 zd:py-3"
      >
        <DataRow
          label="Country"
          value={
            <OnrampPicker
              label="Country"
              variant="inline"
              value={values.country ?? country ?? loaded?.options.country}
              items={countries?.map(({ code, name, flagUrl }) => ({
                code,
                name,
                logoUrl: flagUrl,
              }))}
              onChange={(code) => set({ country: code })}
            />
          }
        />
        <DataRow
          label="Pay with"
          value={
            <OnrampPicker
              label="Payment method"
              variant="inline"
              value={paymentMethod}
              items={options?.paymentMethods.map(
                ({ code, name, logoUrls }) => ({
                  code,
                  name,
                  logoUrls,
                }),
              )}
              onChange={(code) => set({ paymentMethod: code })}
            />
          }
        />
        {/* The chain is not part of the token pill, so it is named here in both address modes. */}
        {selectedToken && (
          <DataRow label="Network" value={selectedToken.chainName} />
        )}
        {fixedAddress ? (
          <DataRow label="To" value={shorten(fixedAddress)} />
        ) : (
          <Input
            aria-label="Wallet address"
            placeholder="Wallet address (0x…)"
            spellCheck={false}
            iconName="wallet"
            value={values.walletAddress}
            onChange={(event) =>
              set({ walletAddress: event.target.value.trim() })
            }
            containerClassName="zd:h-13 zd:rounded-2xl"
          />
        )}
        {ready && quote && selectedToken && (
          <>
            <DataRow
              label="Rate"
              value={
                quote.exchangeRate
                  ? `1 ${selectedToken.symbol} ≈ ${formatFiat(quote.exchangeRate, quote.fiatCurrency, 'rate')}`
                  : '–'
              }
            />
            <DataRow
              label="Fees"
              value={
                quote.fees.total === null
                  ? '–'
                  : formatFiat(quote.fees.total, quote.fiatCurrency)
              }
              info
              infoTooltip={feeInfo(quote)}
            />
            <DataRow
              label="Provider"
              value={
                <ProviderValue
                  name={providerName(options, quote.provider)}
                  logoUrls={
                    options?.providers.find(
                      ({ code }) => code === quote.provider,
                    )?.logoUrls
                  }
                />
              }
            />
          </>
        )}
      </Wrapper>

      <div className="zd:flex-1" />
      {note && (
        <Text
          role="status"
          className="zd:px-2 zd:text-center zd:text-body2 zd:text-neutral-secondary"
        >
          {note}
        </Text>
      )}
      {environment === 'sandbox' && (
        <Text className="zd:px-2 zd:text-center zd:text-body3 zd:text-neutral-tertiary">
          {SANDBOX_NOTE}
        </Text>
      )}
      {optionsFailed ? (
        <Button text="Try again" onClick={() => setAttempt((n) => n + 1)} />
      ) : (
        <Button
          text={selectedToken ? `Buy ${selectedToken.symbol}` : 'Continue'}
          disabled={!ready || buying}
          onClick={buy}
        />
      )}
    </div>
  )
}

function pick(
  list: { code: string }[] | undefined,
  chosen: string | null | undefined,
): string | undefined {
  return (list?.find(({ code }) => code === chosen) ?? list?.[0])?.code
}

function feeInfo({ fees, fiatCurrency }: OnrampQuote): string {
  const parts = [
    fees.provider !== null &&
      `Provider ${formatFiat(fees.provider, fiatCurrency)}`,
    fees.network !== null &&
      `Network ${formatFiat(fees.network, fiatCurrency)}`,
    fees.partner !== null &&
      `Service ${formatFiat(fees.partner, fiatCurrency)}`,
  ].filter((part): part is string => !!part)
  return parts.length
    ? parts.join(' · ')
    : 'The provider includes its fees in the rate.'
}

function ProviderValue({
  name,
  logoUrls,
}: {
  name: string
  logoUrls: { light: string | null; dark: string | null } | undefined
}) {
  const light = logoUrls?.light
  const dark = logoUrls?.dark ?? light
  return (
    <span className="zd:inline-flex zd:items-center zd:gap-1.5">
      <Text className="zd:text-body2">{name}</Text>
      {light && (
        <img
          src={light}
          alt=""
          aria-hidden
          className={cn(
            'zd:size-4 zd:shrink-0 zd:rounded-[4px] zd:object-contain',
            dark !== light && 'zd:dark:hidden',
          )}
        />
      )}
      {dark && dark !== light && (
        <img
          src={dark}
          alt=""
          aria-hidden
          className="zd:hidden zd:size-4 zd:shrink-0 zd:rounded-[4px] zd:object-contain zd:dark:block"
        />
      )}
    </span>
  )
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Wrapper
      variant="ghost"
      className="zd:relative zd:flex zd:w-full zd:flex-col zd:rounded-2xl zd:p-1"
    >
      <div className="zd:flex zd:items-center zd:px-2 zd:py-3">
        <Text className="zd:whitespace-nowrap zd:text-h3">{title}</Text>
      </div>
      <div className="zd:flex zd:w-full zd:items-start zd:gap-1">
        {children}
      </div>
    </Wrapper>
  )
}
