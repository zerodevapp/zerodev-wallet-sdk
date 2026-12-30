import {
  getOnrampOptions,
  getOnrampQuotes,
  getOnrampStatus,
  type OnrampConfig,
  type OnrampOptions,
  OnrampPicker,
  type OnrampQuote,
  type OnrampStatus,
  type OnrampToken,
  openOnramp,
} from '@zerodev/onramp-react-ui'
import {
  Badge,
  Button,
  cn,
  Icon,
  Input,
  ProgressStep,
  Text,
  Wrapper,
} from '@zerodev/react-ui'
import type { DepositedToken, TOKEN_TYPE } from '@zerodev/smart-routing-address'
import { useEffect, useMemo, useState } from 'react'
import type { Address, Chain } from 'viem'
import { formatUnits, parseUnits } from 'viem'
import { CHAIN_ICONS } from '../iconAssets'
import type { ActiveRoute, EstimatedFee, EstimatedFeeData } from '../types'
import {
  chargedFee,
  decimalFee,
  resolveTokenAddress,
  tokenAddressMatches,
} from '../utils/fees'

/** How many SRA routes to price. They are already sorted by fee. */
const ROUTES_TO_QUOTE = 3

type Candidate = {
  token: OnrampToken
  /** Where the provider sends the crypto: the user, or the routing address. */
  to: Address
  /** SRA's terms for this route, or null when nothing needs routing. */
  sra: EstimatedFeeData | null
}
/** `arrives` is a decimal amount, because chains can differ in decimals. */
type Offer = Candidate & { quote: OnrampQuote; arrives: number }

/** What the user receives, or null when SRA would not route the amount. */
export function amountArriving(
  tokenAmount: string,
  sra: EstimatedFeeData | null,
): number | null {
  if (!sra) return Number(tokenAmount)
  const bought = parseUnits(tokenAmount, sra.decimal)
  if (bought < BigInt(sra.minDeposit)) return null
  if (sra.maxDeposit && bought > BigInt(sra.maxDeposit)) return null
  return Number(formatUnits(bought - chargedFee(sra), sra.decimal))
}

/** For display only. Rounds down, so it never promises too much. */
export function format(amount: number): string {
  return amount.toLocaleString('en-US', {
    minimumFractionDigits: amount < 1 ? 0 : 2,
    maximumFractionDigits: amount < 1 ? 6 : 2,
    roundingMode: 'floor', // ES2023, not in our TypeScript lib yet
  } as Intl.NumberFormatOptions)
}

/** Pays for `symbol` on `destChain`, through whichever chain delivers the most. */
export function Buy({
  onramp,
  tokenType,
  symbol,
  destChain,
  recipient,
  depositAddress,
  estimatedFees,
  deposits,
  onRoute,
}: {
  onramp: OnrampConfig
  tokenType: TOKEN_TYPE
  symbol: string
  destChain: Chain
  recipient: Address | undefined
  depositAddress: Address | undefined
  estimatedFees: EstimatedFee[]
  /** What the routing address has received so far. */
  deposits: DepositedToken[]
  onRoute: (route: ActiveRoute | null) => void
}) {
  const [country, setCountry] = useState<string>()
  const [method, setMethod] = useState<string>()
  const [amount, setAmount] = useState('100')
  const [options, setOptions] = useState<OnrampOptions>()
  const [offers, setOffers] = useState<Offer[]>()
  const [message, setMessage] = useState<string>()
  const [purchase, setPurchase] = useState<{ id: string; offer: Offer }>()
  const [status, setStatus] = useState<OnrampStatus>('waiting')
  const [hash, setHash] = useState<string | null>()

  const { baseUrl, projectId, environment } = onramp
  const paymentMethod = (
    options?.paymentMethods.find(({ code }) => code === method) ??
    options?.paymentMethods[0]
  )?.code
  const fiatCurrency = options?.defaultFiatCurrency
  const fiatAmount = Number(amount)

  useEffect(() => {
    const abort = new AbortController()
    getOnrampOptions({
      baseUrl,
      projectId,
      environment,
      country,
      signal: abort.signal,
    }).then(setOptions, (error: Error) => {
      if (!abort.signal.aborted) setMessage(error.message)
    })
    return () => abort.abort()
  }, [baseUrl, projectId, environment, country])

  const candidates = useMemo<Candidate[]>(() => {
    if (!options || !recipient) return []
    const find = (chainId: number, address: string | null) =>
      options.tokens.find(
        (token) =>
          token.chainId === chainId &&
          token.address?.toLowerCase() === address?.toLowerCase(),
      )
    const direct = find(
      destChain.id,
      resolveTokenAddress(tokenType, destChain.id),
    )
    const routes = depositAddress
      ? estimatedFees.flatMap(({ chainId, data }) =>
          data.flatMap((fee) => {
            const token = find(chainId, fee.token)
            if (chainId === destChain.id || !token) return []
            if (!tokenAddressMatches(tokenType, chainId, fee.token)) return []
            return [{ token, to: depositAddress, sra: fee }]
          }),
        )
      : []
    return [
      ...(direct ? [{ token: direct, to: recipient, sra: null }] : []),
      ...routes
        .sort((a, b) => decimalFee(a.sra) - decimalFee(b.sra))
        .slice(0, ROUTES_TO_QUOTE),
    ]
  }, [
    options,
    recipient,
    depositAddress,
    estimatedFees,
    tokenType,
    destChain.id,
  ])

  useEffect(() => {
    setOffers(undefined)
    setMessage(undefined)
    if (!options || !paymentMethod || !fiatCurrency || !(fiatAmount > 0)) return
    if (candidates.length === 0) return
    const abort = new AbortController()
    const timer = setTimeout(async () => {
      const results = await Promise.allSettled(
        candidates.map(async (candidate) => {
          const [quote] = await getOnrampQuotes({
            baseUrl,
            projectId,
            environment,
            country: options.country,
            fiatCurrency,
            fiatAmount,
            paymentMethod,
            token: candidate.token.code,
            walletAddress: candidate.to,
            signal: abort.signal,
          })
          if (!quote) return
          const arrives = amountArriving(quote.tokenAmount, candidate.sra)
          return arrives === null ? undefined : { ...candidate, quote, arrives }
        }),
      )
      if (abort.signal.aborted) return
      const priced = results.flatMap((result) =>
        result.status === 'fulfilled' && result.value ? [result.value] : [],
      )
      setOffers(priced.sort((a, b) => b.arrives - a.arrives))
      if (priced.length > 0) return
      const failed = results.find((result) => result.status === 'rejected')
      setMessage(
        failed
          ? (failed.reason as Error).message
          : 'This amount cannot be routed. Please try another one.',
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
    options,
    candidates,
    fiatAmount,
    fiatCurrency,
    paymentMethod,
  ])

  useEffect(() => {
    if (!purchase || status === 'completed') return
    const timer = setInterval(() => {
      getOnrampStatus({
        baseUrl,
        projectId,
        environment,
        sessionId: purchase.id,
      }).then(
        (session) => {
          setStatus(session.status)
          setHash(session.transaction?.transactionHash)
        },
        () => {},
      )
    }, 3_000)
    return () => clearInterval(timer)
  }, [baseUrl, projectId, environment, purchase, status])

  const best = offers?.[0]
  const provider = (code: string) =>
    options?.providers.find((item) => item.code === code)?.name ?? code

  const buy = async () => {
    if (!best || !options || !fiatCurrency) return
    try {
      const session = await openOnramp({
        baseUrl,
        projectId,
        environment,
        country: options.country,
        fiatCurrency,
        fiatAmount,
        paymentMethod: best.quote.paymentMethod,
        token: best.token.code,
        walletAddress: best.to,
        provider: best.quote.provider,
      })
      onRoute(
        best.sra && {
          sourceChainId: best.token.chainId,
          sourceChainName: best.token.chainName,
          token: best.sra.token,
          symbol,
          decimals: best.sra.decimal,
          feeAmount: chargedFee(best.sra).toString(),
        },
      )
      setStatus('waiting')
      setHash(undefined)
      setPurchase({ id: session.id, offer: best })
    } catch (error) {
      setMessage((error as Error).message)
    }
  }

  if (purchase) {
    const { offer } = purchase
    const paid = status === 'pending' || status === 'completed'
    const bought = status === 'completed'
    const failed = status === 'failed'
    // The provider's transfer is the deposit: same transaction on both sides.
    const deposit = deposits.find(
      ({ deposit }) =>
        !!hash && deposit.transactionHash.toLowerCase() === hash.toLowerCase(),
    )
    return (
      <>
        <Wrapper
          variant="ghost"
          className="zd:flex zd:w-full zd:flex-col zd:gap-3 zd:rounded-2xl zd:p-4"
        >
          <Text className="zd:text-h3">
            {format(offer.arrives)} {symbol} on {destChain.name}
          </Text>
          <ProgressStep
            label={
              failed
                ? 'Payment failed'
                : `Pay ${fiatAmount} ${fiatCurrency} at ${provider(offer.quote.provider)}`
            }
            status={failed ? 'failed' : paid ? 'done' : 'active'}
          />
          <ProgressStep
            label={`Receive ${symbol} on ${offer.token.chainName}`}
            status={bought ? 'done' : paid ? 'active' : 'pending'}
            isLast={!offer.sra}
          />
          {offer.sra && (
            <ProgressStep
              label={`Route to ${destChain.name}`}
              status={
                deposit?.error
                  ? 'failed'
                  : deposit?.execution
                    ? 'done'
                    : bought
                      ? 'active'
                      : 'pending'
              }
              isLast
            />
          )}
        </Wrapper>
        <Button
          text={failed ? 'Try again' : bought ? 'Buy more' : 'Start over'}
          action="secondary"
          onClick={() => setPurchase(undefined)}
        />
      </>
    )
  }

  const unavailable =
    options && (candidates.length === 0 || !paymentMethod) && depositAddress
  return (
    <>
      <Wrapper
        variant="ghost"
        className="zd:flex zd:w-full zd:shrink-0 zd:flex-col zd:gap-1 zd:rounded-2xl zd:p-1"
      >
        <Row label="You pay">
          <Input
            aria-label="Amount"
            inputMode="decimal"
            value={amount}
            onChange={(event) =>
              // Many keyboards type a comma for decimals.
              setAmount(event.target.value.replace(',', '.'))
            }
            containerClassName="zd:h-13 zd:w-44"
          >
            <Text className="zd:pr-2 zd:text-body1 zd:text-neutral-secondary">
              {fiatCurrency}
            </Text>
          </Input>
        </Row>
        <Row label="Pay with">
          <OnrampPicker
            label="Payment method"
            value={paymentMethod}
            items={options?.paymentMethods}
            onChange={setMethod}
          />
        </Row>
        <Row label="Country">
          <OnrampPicker
            label="Country"
            value={country ?? options?.country}
            items={options?.countries}
            onChange={setCountry}
          />
        </Row>
      </Wrapper>

      <Wrapper
        variant="ghost"
        className="zd:flex zd:w-full zd:shrink-0 zd:flex-col zd:gap-3 zd:rounded-2xl zd:p-3"
      >
        <div className="zd:flex zd:items-baseline zd:justify-between">
          <Text>You get</Text>
          <Text className="zd:text-h2">
            {best ? `${format(best.arrives)} ${symbol}` : '–'}
          </Text>
        </div>
        {unavailable ? (
          <Text>
            {symbol} on {destChain.name} cannot be bought here yet.
          </Text>
        ) : message ? (
          <Text>{message}</Text>
        ) : offers ? (
          offers.map((offer, index) => (
            <OfferRow
              key={offer.token.code}
              offer={offer}
              destChain={destChain}
              best={index === 0 && offers.length > 1}
            />
          ))
        ) : (
          [0, 1, 2].map((row) => (
            <div
              key={row}
              className="zd:h-6 zd:w-full zd:animate-skel-pulse zd:rounded-md zd:bg-inverse-hover"
            />
          ))
        )}
      </Wrapper>

      <Button
        text={
          best ? `Continue to ${provider(best.quote.provider)}` : 'Continue'
        }
        disabled={!best}
        onClick={buy}
      />
    </>
  )
}

/** Shows the path of the money: bought here, delivered there. */
function OfferRow({
  offer,
  destChain,
  best,
}: {
  offer: Offer
  destChain: Chain
  best: boolean
}) {
  return (
    <div
      className={cn(
        'zd:flex zd:w-full zd:items-center zd:gap-2',
        !best && 'zd:opacity-60',
      )}
    >
      <ChainLogo id={offer.token.chainId} />
      {offer.sra && (
        <>
          <Icon
            name="chevronRight"
            className="zd:size-3 zd:text-icon-neutral-primary"
            aria-hidden
          />
          <ChainLogo id={destChain.id} />
        </>
      )}
      <Text className="zd:min-w-0 zd:flex-1 zd:truncate">
        {offer.sra ? `Via ${offer.token.chainName}` : 'Direct'}
      </Text>
      {best && <Badge text="Best" className="zd:self-center" />}
      <Text>{format(offer.arrives)}</Text>
    </div>
  )
}

function ChainLogo({ id }: { id: number }) {
  return (
    <img
      src={CHAIN_ICONS[id]}
      alt=""
      className="zd:size-5 zd:shrink-0 zd:object-contain"
    />
  )
}

function Row({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <div className="zd:flex zd:w-full zd:items-center zd:gap-1">
      <Text className="zd:flex-1 zd:px-3">{label}</Text>
      {children}
    </div>
  )
}
