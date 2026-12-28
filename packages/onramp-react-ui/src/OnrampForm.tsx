'use client'

import type {
  OnrampOptions,
  OnrampQuote,
  OnrampSessionStatus,
  OnrampStatus,
  OnrampToken,
} from '@zerodev/data-api-contract'
import {
  ArrowCardPair,
  Button,
  cn,
  DataRow,
  Icon,
  Input,
  ProgressStep,
  type ProgressStepStatus,
  Section,
  Text,
  TokenSummary,
  Wrapper,
} from '@zerodev/react-ui'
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

/** The options, together with the request that produced them. */
type Loaded = { key: string; options: OnrampOptions }

/**
 * What the user started, kept until they go back to the form. It carries the
 * configuration it was created with, so that a host that changes its
 * configuration mid-purchase cannot send the session to another API.
 */
export type Purchase = OnrampConfig & {
  sessionId: string
  quote: OnrampQuote
  token: OnrampToken
  walletAddress: string
  /** For the names of the provider and the payment method. */
  options: OnrampOptions
}

const QUOTE_DELAY_MS = 500
const STATUS_POLL_MS = 5_000
/** Consecutive status lookups that may fail before the user is told. */
const STATUS_FAILURES_SHOWN = 3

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
  const [quote, setQuote] = useState<OnrampQuote>()
  const [quoting, setQuoting] = useState(false)
  const [purchase, setPurchase] = useState<Purchase>()
  const [buying, setBuying] = useState(false)
  const [message, setMessage] = useState<string>()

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
  const fiatAmount = Number(values.amount)
  const complete =
    available &&
    !!country &&
    !!token &&
    !!paymentMethod &&
    !!fiatCurrency &&
    !!walletAddress &&
    fiatAmount > 0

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
    setQuote(undefined)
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
          ([best]) => setQuote(best),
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
  ])

  const selectedToken = tokens.find(({ code }) => code === token)
  // Everything the quote was made for is still what is on screen.
  const ready =
    !!quote &&
    !!options &&
    !!selectedToken &&
    quote.token === token &&
    quote.fiatCurrency === fiatCurrency &&
    quote.fiatAmount === fiatAmount &&
    quote.paymentMethod === paymentMethod

  const buy = async () => {
    if (
      !ready ||
      !quote ||
      !options ||
      !selectedToken ||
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
        token: quote.token,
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
      <Button
        text={selectedToken ? `Buy ${selectedToken.symbol}` : 'Continue'}
        disabled={!ready || buying}
        onClick={buy}
      />
    </div>
  )
}

export type PurchaseStatusProps = {
  purchase: Purchase
  /** Back to the form. A payment that was already made at the provider goes on. */
  onBack: () => void
  /** Where the purchase starts. The status is looked up from there. */
  initialStatus?: OnrampStatus | undefined
}

const STATUS_NOTE: Record<OnrampStatus, string> = {
  waiting: 'Finish your purchase in the other tab.',
  pending: 'The provider is sending your crypto. This can take a few minutes.',
  completed: 'Your crypto has arrived.',
  failed:
    'The purchase did not go through. You can try again with another card.',
}

/** The three steps of a purchase, by the session status. */
const STEPS: Record<
  OnrampStatus,
  [ProgressStepStatus, ProgressStepStatus, ProgressStepStatus]
> = {
  waiting: ['active', 'pending', 'pending'],
  pending: ['done', 'active', 'pending'],
  completed: ['done', 'done', 'done'],
  failed: ['done', 'failed', 'pending'],
}

/**
 * What the user sees after the provider opened: the amount they are buying,
 * where the purchase stands, and a way back.
 */
export function PurchaseStatus({
  purchase,
  onBack,
  initialStatus = 'waiting',
}: PurchaseStatusProps) {
  const { baseUrl, projectId, environment, sessionId, quote, token, options } =
    purchase
  const [session, setSession] = useState<OnrampSessionStatus>({
    status: initialStatus,
    transaction: null,
  })
  const [failures, setFailures] = useState(0)
  const status = session.status

  // One lookup at a time, the next one after the previous settled, so that a
  // slow answer can never overwrite a newer one. `failed` is not final: the
  // user can still succeed with another card, so only `completed` stops it.
  useEffect(() => {
    if (status === 'completed') return
    const abort = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    const poll = async () => {
      try {
        const next = await getOnrampStatus({
          baseUrl,
          projectId,
          environment,
          sessionId,
          signal: abort.signal,
        })
        if (abort.signal.aborted) return
        setFailures(0)
        setSession(next)
      } catch {
        if (abort.signal.aborted) return
        setFailures((count) => count + 1)
      }
      if (!abort.signal.aborted) timer = setTimeout(poll, STATUS_POLL_MS)
    }
    timer = setTimeout(poll, STATUS_POLL_MS)
    return () => {
      abort.abort()
      clearTimeout(timer)
    }
  }, [baseUrl, projectId, environment, sessionId, status])

  const [paid, sent, delivered] = STEPS[status]
  // What settled, where the provider reported it; the quote until then.
  const transaction = session.transaction
  const tokenAmount = transaction?.tokenAmount ?? quote.tokenAmount
  const fiatAmount = transaction?.fiatAmount ?? quote.fiatAmount
  const fiatCurrency = transaction?.fiatCurrency ?? quote.fiatCurrency
  const provider = providerName(
    options,
    transaction?.provider ?? quote.provider,
  )
  const paymentMethod = paymentMethodName(
    options,
    transaction?.paymentMethod ?? quote.paymentMethod,
  )
  const settled = transaction?.tokenAmount != null
  const hash = transaction?.transactionHash
  const over = status === 'completed' || status === 'failed'

  return (
    <div className="zd-scope zd:flex zd:min-h-full zd:w-full zd:flex-col zd:gap-3 zd:pt-4 zd:pb-6">
      <TokenSummary
        primaryValue={`${settled ? '' : '≈ '}${format(tokenAmount)} ${token.symbol}`}
        primarySize="h2"
        secondaryValue={`for ${formatFiat(fiatAmount, fiatCurrency)}`}
        {...(token.logoUrl && { tokenLogoUrl: token.logoUrl })}
        tokenFallback={
          <Text className="zd:text-h3">{token.symbol.charAt(0)}</Text>
        }
      />

      <Section title="Purchase progress">
        <ProgressStep label={`Pay ${provider}`} status={paid} />
        <ProgressStep
          label={status === 'failed' ? 'Payment failed' : 'Sending your crypto'}
          status={sent}
        />
        <ProgressStep
          label={`Delivered on ${token.chainName}`}
          status={delivered}
          isLast
          right={
            hash && (
              <Text className="zd:text-body3 zd:text-neutral-tertiary">
                {shorten(hash)}
              </Text>
            )
          }
        />
      </Section>

      <Wrapper
        variant="ghost"
        className="zd:flex zd:w-full zd:flex-col zd:gap-2 zd:rounded-2xl zd:px-3 zd:py-3"
      >
        <DataRow label="Pay with" value={paymentMethod} />
        <DataRow label="Provider" value={provider} />
        <DataRow label="Network" value={token.chainName} />
        <DataRow label="To" value={shorten(purchase.walletAddress)} />
      </Wrapper>

      <div className="zd:flex-1" />
      <div className="zd:flex zd:flex-col zd:gap-1 zd:px-2 zd:text-center">
        <Text role="status" className="zd:text-body2 zd:text-neutral-secondary">
          {STATUS_NOTE[status]}
        </Text>
        {failures >= STATUS_FAILURES_SHOWN && (
          <Text className="zd:text-body3 zd:text-neutral-tertiary">
            We cannot reach the status right now and keep trying.
          </Text>
        )}
        {!over && (
          <Text className="zd:text-body3 zd:text-neutral-tertiary">
            Going back does not cancel a payment you already made.
          </Text>
        )}
      </div>
      {status === 'completed' && (
        <Button text="Buy more" action="secondary" onClick={onBack} />
      )}
      {status === 'failed' && <Button text="Try again" onClick={onBack} />}
      {!over && (
        <Button text="Start over" action="secondary" onClick={onBack} />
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

function providerName(
  options: OnrampOptions | undefined,
  code: string,
): string {
  return (
    options?.providers.find((provider) => provider.code === code)?.name ?? code
  )
}

function paymentMethodName(
  options: OnrampOptions | undefined,
  code: string,
): string {
  return (
    options?.paymentMethods.find((method) => method.code === code)?.name ?? code
  )
}

/** For display only. Rounds down, so it never promises too much. */
function format(amount: string): string {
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
function formatFiat(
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

function shorten(hex: string): string {
  return `${hex.slice(0, 6)}…${hex.slice(-4)}`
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
