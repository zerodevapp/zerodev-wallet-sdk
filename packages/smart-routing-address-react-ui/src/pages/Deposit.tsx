import {
  cn,
  DataRow,
  Icon,
  Pill,
  Select,
  SelectContent,
  SelectIcon,
  SelectItem,
  SelectTrigger,
  Text,
  TokenListItem,
  WrappedPressable,
  Wrapper,
} from '@zerodev/react-ui'
import type { DepositedToken, TOKEN_TYPE } from '@zerodev/smart-routing-address'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { base } from 'viem/chains'
import { AddressDisplay } from '../components/AddressDisplay'
import { ErrorRetryCard } from '../components/ErrorRetryCard'
import {
  FeeBreakdownRows,
  FeeDisclosureButton,
  FeeSummary,
  LiveValue,
} from '../components/FeeBreakdown'
import { FEE_INFO } from '../components/FeeBreakdown/feeInfo'
import { LoadingCard } from '../components/LoadingCard'
import { PendingDeposits } from '../components/PendingDeposits'
import { DEFAULT_FILL_TIME_SECONDS, DEFAULT_SOURCE_TOKENS } from '../constants'
import { useSmartRoutingAddressContext } from '../context/SmartRoutingAddressContext'
import { useDepositStatus } from '../hooks/useDepositStatus'
import { useNewDeposits } from '../hooks/useNewDeposits'
import { useProviderFees } from '../hooks/useProviderFees'
import { CHAIN_ICONS, TOKEN_ICONS } from '../iconAssets'
import type { SourceToken } from '../types'
import {
  getSourceTokenSymbol,
  resolveDestChain,
  sourceTokensFromFees,
} from '../utils/config'
import { decimalFee, findFeeData, resolveTokenAddress } from '../utils/fees'
import {
  formatDisplayAmount,
  formatDuration,
  formatSlippage,
} from '../utils/format'
import { buildFeeBreakdown } from '../utils/providerFees'
import { Buy } from './Buy'

export interface DepositProps {
  onQrClick?: () => void
  /** Navigate to the "Past deposits" view. When omitted, the row is hidden. */
  onViewPastDeposits?: () => void
  /** Fired when a pending-deposit row is tapped. Wires through to
   * `PendingDeposits` so an in-flight deposit opens the transaction-details
   * view, matching the past-deposits behaviour. */
  onSelectDeposit?: (deposit: DepositedToken) => void
}

// The two picker panels span the full pill row (Figma "Send" layout), not
// just the trigger cell each Select lives in. Trigger width = half the row
// minus half the 4px gap, so full-row width = trigger * 2 + 4px.
const FULL_ROW_PANEL_STYLE = { width: 240 }

export function Deposit({
  onQrClick,
  onViewPastDeposits,
  onSelectDeposit,
}: DepositProps) {
  const {
    config,
    setTargetChainId,
    addressState,
    recipient,
    retry,
    setActiveRoute,
  } = useSmartRoutingAddressContext()
  const [mode, setMode] = useState<'send' | 'buy'>('send')
  const [feeOpen, setFeeOpen] = useState(false)
  const [retrying, setRetrying] = useState(false)

  const success = addressState.status === 'success' ? addressState : null
  const address = success?.address
  const estimatedFees = success?.estimatedFees ?? []

  // The server only returns estimates for source tokens it can route, so
  // the routable set is exactly the tokens the fee estimates came back with.
  const srcTokens = useMemo(
    () => sourceTokensFromFees(estimatedFees),
    [estimatedFees],
  )

  // What can arrive on the destination chain, whatever routes exist today.
  const destTokens = useMemo(
    () =>
      DEFAULT_SOURCE_TOKENS.filter(
        (token) => token.chain.id === config.targetChainId,
      ),
    [config.targetChainId],
  )

  // Track the user's picker selection. `null` means "no explicit choice yet" —
  // an effect below seeds it to the first routable option once srcTokens land.
  const [selectedTokenType, setSelectedTokenType] = useState<TOKEN_TYPE | null>(
    null,
  )
  const [selectedChainId, setSelectedChainId] = useState<number | null>(null)

  // Keep the token when the new destination has it, otherwise prefer USDC.
  useEffect(() => {
    if (destTokens.some((t) => t.tokenType === selectedTokenType)) return
    const next = destTokens.find((t) => t.tokenType === 'USDC') ?? destTokens[0]
    setSelectedTokenType(next?.tokenType ?? null)
  }, [destTokens, selectedTokenType])

  // Send from Base, or the cheapest other chain, until the user picks one.
  useEffect(() => {
    const options = srcTokens.filter((t) => t.tokenType === selectedTokenType)
    if (options.length === 0) return
    if (options.some((t) => t.chain.id === selectedChainId)) return
    const fee = (t: SourceToken) => {
      const data = findFeeData(estimatedFees, t.chain.id, t.tokenType)
      return data ? decimalFee(data) : Infinity
    }
    const cheapest = options
      .filter((t) => t.chain.id !== config.targetChainId)
      .sort((a, b) => fee(a) - fee(b))[0]
    const familiar = options.find(
      (t) => t.chain.id === base.id && t.chain.id !== config.targetChainId,
    )
    setSelectedChainId((familiar ?? cheapest ?? options[0])?.chain.id ?? null)
  }, [
    srcTokens,
    selectedTokenType,
    selectedChainId,
    estimatedFees,
    config.targetChainId,
  ])

  const source: SourceToken | null = useMemo(() => {
    return (
      srcTokens.find(
        (t) =>
          t.tokenType === selectedTokenType && t.chain.id === selectedChainId,
      ) ?? null
    )
  }, [srcTokens, selectedTokenType, selectedChainId])

  const {
    deposits,
    hasLoaded,
    error: depositsError,
    refetch: refetchDeposits,
  } = useDepositStatus({
    address,
    baseUrl: config.baseUrl,
  })
  const newDeposits = useNewDeposits(deposits, hasLoaded)
  const pastDepositsCount = deposits.length - newDeposits.length

  const destChain = resolveDestChain(config)
  // Widget's default actions forward the deposited token, so the destination
  // token equals the source token — one symbol and logo serve both cards.
  // Only the chain differs, hence the source/dest split below.
  const destToken = destTokens.find((t) => t.tokenType === selectedTokenType)
  const tokenSymbol = destToken ? getSourceTokenSymbol(destToken) : undefined
  const tokenLogo = tokenSymbol
    ? TOKEN_ICONS[tokenSymbol.toUpperCase()]
    : undefined
  const sourceChainLogo = source ? CHAIN_ICONS[source.chain.id] : undefined
  const destChainLogo = CHAIN_ICONS[destChain.id]
  const feeData = source
    ? findFeeData(estimatedFees, source.chain.id, source.tokenType)
    : null
  const fillTime = formatDuration(DEFAULT_FILL_TIME_SECONDS)

  // Live bridge quotes from Across / Relay, keyed off the selected route.
  // Enriches the SRA fee estimate with the itemised legs it doesn't expose.
  const providerFees = useProviderFees(source, destChain, feeData, recipient)
  const breakdown =
    feeData && tokenSymbol
      ? buildFeeBreakdown(feeData, tokenSymbol, providerFees.fees)
      : null

  // Publish the current picker selection so hosts (e.g. a demo "send" panel)
  // can mirror the widget's route. Cleared when the picker is empty so
  // downstream mocks show their fallback instead of stale state.
  useEffect(() => {
    if (!source || !feeData || !tokenSymbol) {
      setActiveRoute(null)
      return
    }
    const token = resolveTokenAddress(source.tokenType, source.chain.id)
    if (!token) {
      setActiveRoute(null)
      return
    }
    setActiveRoute({
      sourceChainId: source.chain.id,
      sourceChainName: source.chain.name,
      token,
      symbol: tokenSymbol,
      decimals: feeData.decimal,
      // `feeData.fee` is a `Hex` string from the SDK — normalise to a
      // decimal atomic-units string here so `activeRoute.feeAmount` has
      // one consistent representation across every write path (see
      // `ActiveRoute.feeAmount` — the demo's fallback uses decimals too).
      // Hosts using `BigInt()` work either way, but `Number()` /
      // `parseInt(x, 10)` would silently misread the hex form.
      feeAmount: BigInt(feeData.fee).toString(),
    })
  }, [source, feeData, tokenSymbol, setActiveRoute])

  // Chains that carry the currently-selected token — the chain picker's rows.
  const availableChains = useMemo(() => {
    if (!selectedTokenType) return []
    const seen = new Set<number>()
    const out: SourceToken[] = []
    for (const token of srcTokens) {
      if (token.tokenType !== selectedTokenType) continue
      if (seen.has(token.chain.id)) continue
      seen.add(token.chain.id)
      out.push(token)
    }
    return out
  }, [srcTokens, selectedTokenType])

  // Always present: config.slippage is required now that the SRA server no
  // longer supplies a default.
  const slippage = formatSlippage(config.slippage)

  const minDepositAmount =
    feeData && tokenSymbol
      ? `${formatDisplayAmount(feeData.minDeposit, feeData.decimal, 'up')} ${tokenSymbol}`
      : null

  // Flash key re-triggers the LiveValue animation on the estimated-fee row
  // when the underlying quote changes; combining every meaningful component
  // catches all updates in one dependency.
  const feeFlashKey = breakdown
    ? `${breakdown.totalText ?? ''}|${breakdown.ratePct ?? ''}|${breakdown.flatUsd ?? ''}`
    : ''

  const pickerDisabled = availableChains.length === 0
  const sourceChainName = source?.chain.name

  // Error surfaces the retry card handles. Only one is shown at a time,
  // matched top-down in severity order: (1) address creation itself failed,
  // (2) creation succeeded but no routes came back, (3) deposit polling is
  // erroring after we already have an address. `hasLoaded` gates the polling
  // case so first-load latency isn't mistaken for an error.
  const addressError = addressState.status === 'error'
  const noRoutesError =
    !!success &&
    !!selectedTokenType &&
    !srcTokens.some((t) => t.tokenType === selectedTokenType)
  const pollingError = !!address && !!depositsError && hasLoaded
  const errorMessage = addressError
    ? 'Failed to create deposit address...'
    : noRoutesError
      ? 'No routes found, try one more time...'
      : pollingError
        ? 'Failed to load deposits, try again...'
        : null

  const handleRetry = useCallback(async () => {
    if (retrying) return
    setRetrying(true)
    try {
      if (pollingError && !addressError && !noRoutesError) {
        refetchDeposits()
      } else {
        await retry()
      }
    } finally {
      setRetrying(false)
    }
  }, [
    retrying,
    pollingError,
    addressError,
    noRoutesError,
    refetchDeposits,
    retry,
  ])

  return (
    // min-h-full, not h-full: with a fixed height, overflowing content
    // scrolls past the padding box and pb-6 never lands after the last row
    // (the "Past deposits" row hits the bottom edge). min-h keeps short
    // content filling the viewport while letting tall content grow so the
    // bottom padding is honoured.
    <div className="zd:flex zd:min-h-full zd:w-full zd:flex-col zd:items-center zd:gap-4 zd:pt-4 zd:pb-6">
      <div className="zd:relative zd:flex zd:w-full zd:flex-1 zd:flex-col zd:gap-2">
        <Wrapper
          variant="ghost"
          className="zd:flex zd:w-full zd:shrink-0 zd:flex-col zd:rounded-2xl zd:p-1"
        >
          <CardTitle>Arrives as</CardTitle>
          <PillRow
            left={
              <PillSelect
                label="Token"
                value={selectedTokenType ?? ''}
                text={tokenSymbol}
                logo={tokenLogo}
                onChange={(id) => setSelectedTokenType(id as TOKEN_TYPE)}
                items={destTokens.map((token) => {
                  const symbol = getSourceTokenSymbol(token)
                  return {
                    value: token.tokenType,
                    text: symbol,
                    logo: TOKEN_ICONS[symbol.toUpperCase()],
                  }
                })}
                align="start"
              />
            }
            right={
              <PillSelect
                label="Destination chain"
                value={String(config.targetChainId)}
                text={destChain.name}
                logo={destChainLogo}
                onChange={(id) => setTargetChainId(Number(id))}
                items={DESTINATION_CHAINS.map((chain) => ({
                  value: String(chain.id),
                  text: chain.name,
                  logo: CHAIN_ICONS[chain.id],
                }))}
                align="end"
                network
              />
            }
          />
        </Wrapper>

        {config.onramp && (
          <Wrapper className="zd:flex zd:w-full zd:shrink-0 zd:gap-1 zd:rounded-2xl zd:p-1">
            <Tab active={mode === 'send'} onClick={() => setMode('send')}>
              Send crypto
            </Tab>
            <Tab active={mode === 'buy'} onClick={() => setMode('buy')}>
              Buy with card
            </Tab>
          </Wrapper>
        )}

        {mode === 'buy' && config.onramp && selectedTokenType && tokenSymbol ? (
          <Buy
            key={`${config.targetChainId}-${selectedTokenType}`}
            onramp={config.onramp}
            tokenType={selectedTokenType}
            symbol={tokenSymbol}
            destChain={destChain}
            recipient={recipient}
            depositAddress={address}
            estimatedFees={estimatedFees}
            deposits={deposits}
            onRoute={setActiveRoute}
          />
        ) : (
          <Wrapper
            variant="ghost"
            className="zd:relative zd:flex zd:w-full zd:shrink-0 zd:flex-col zd:gap-2 zd:rounded-2xl zd:p-1"
          >
            <CardTitle>Send from</CardTitle>
            <PillSelect
              label="Source chain"
              value={selectedChainId !== null ? String(selectedChainId) : ''}
              text={sourceChainName}
              logo={sourceChainLogo}
              onChange={(id) => setSelectedChainId(Number(id))}
              items={availableChains.map(({ chain }) => ({
                value: String(chain.id),
                text: chain.name,
                logo: CHAIN_ICONS[chain.id],
              }))}
              disabled={pickerDisabled}
              align="end"
              network
            />
            <div className="zd:flex zd:w-full zd:flex-col zd:items-start zd:gap-1 zd:px-2">
              <DataRow
                label="Estimated fee"
                value={
                  breakdown ? (
                    <FeeDisclosureButton
                      open={feeOpen}
                      onToggle={() => setFeeOpen((prev) => !prev)}
                    >
                      <LiveValue
                        loading={providerFees.loading}
                        flashKey={feeFlashKey}
                      >
                        <FeeSummary breakdown={breakdown} />
                      </LiveValue>
                    </FeeDisclosureButton>
                  ) : (
                    <div className="zd:h-3.5 zd:w-20 zd:rounded-md zd:bg-inverse-hover zd:animate-skel-pulse" />
                  )
                }
                info
                infoTooltip={FEE_INFO.estimatedFee}
              />
              {feeOpen && breakdown && (
                <FeeBreakdownRows breakdown={breakdown} />
              )}
              <DataRow
                label="Max slippage"
                value={slippage}
                info
                infoTooltip={FEE_INFO.maxSlippage}
              />
              <DataRow
                label="Ready in"
                value={fillTime}
                info
                infoTooltip={FEE_INFO.readyIn}
              />
            </div>
            <AddressDisplay
              status={addressState.status}
              address={address}
              onQrClick={onQrClick}
            />
            {address && <CopyAddressButton address={address} />}
            {errorMessage && (
              <ErrorRetryCard
                message={errorMessage}
                onRetry={handleRetry}
                busy={retrying}
              />
            )}
            <DataRow
              label="Min deposit"
              value={
                minDepositAmount ?? (
                  <output
                    aria-busy="true"
                    aria-label="Loading minimum deposit"
                    className="zd:block zd:h-3.5 zd:w-20 zd:rounded-md zd:bg-inverse-hover zd:animate-skel-pulse"
                  />
                )
              }
              info
              infoTooltip={FEE_INFO.minDeposit}
              variant="warning"
            />
          </Wrapper>
        )}

        {/* Deposit watching only makes sense once the address exists —
            while creation is loading (or failed) there is nothing to watch,
            so neither card renders. */}
        {address &&
          mode === 'send' &&
          (newDeposits.length > 0 ? (
            <PendingDeposits
              deposits={newDeposits}
              estimatedFees={estimatedFees}
              config={config}
              {...(onSelectDeposit && { onSelectDeposit })}
            />
          ) : (
            <LoadingCard
              text={
                source
                  ? `Watching for your deposit on ${source.chain.name}…`
                  : 'Watching for your deposit…'
              }
            />
          ))}

        {pastDepositsCount > 0 &&
          (onViewPastDeposits ? (
            <WrappedPressable
              onClick={onViewPastDeposits}
              className={cn('zd:w-full', PAST_DEPOSITS_CARD)}
            >
              <PastDepositsRow count={pastDepositsCount} />
            </WrappedPressable>
          ) : (
            <Wrapper
              variant="ghost"
              className={cn(
                'zd:flex zd:w-full zd:items-center',
                PAST_DEPOSITS_CARD,
              )}
            >
              <PastDepositsRow count={pastDepositsCount} />
            </Wrapper>
          ))}
      </div>
    </div>
  )
}

/**
 * Full-width dark "Copy Address" pill under the address row (Figma
 * `20002:36049`). Not react-ui's `Button`: that primitive is locked to the
 * 64px/24px-radius spec, while this is the design system's smaller
 * 48px/14px button — worth promoting as a Button size variant if it
 * recurs. Label flips to "Copied!" for 2s as tap feedback (the design has
 * no pressed state).
 */
function CopyAddressButton({ address }: { address: string }) {
  const [copied, setCopied] = useState(false)

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(address)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Clipboard can reject on insecure contexts / denied permission —
      // keep the label unchanged rather than claim a copy happened.
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      className={cn(
        'zd:relative zd:flex zd:h-12 zd:w-full zd:shrink-0 zd:cursor-pointer zd:items-center zd:justify-center zd:gap-2',
        // The inverse-primary surface the design binds (Background/Neutral
        // Inverse/Primary): ink in light, off-white in dark.
        'zd:rounded-[14px] zd:bg-inverse-primary zd:backdrop-blur-[15px] zd:transition-colors zd:hover:bg-inverse-secondary',
        'zd:shadow-[inset_0_-4px_4px_0_rgba(255,255,255,0.1),inset_0_3px_4px_0_rgba(0,0,0,0.02)]',
      )}
    >
      <Text className="zd:text-body1 zd:text-inverse-primary">
        {copied ? 'Copied!' : 'Copy Address'}
      </Text>
      <Icon
        name="copy"
        className="zd:size-4 zd:shrink-0 zd:text-icon-inverse-primary"
        aria-hidden
      />
    </button>
  )
}

// Past-deposits card treatment (Figma 20002:36111): 16px radius plus the
// universal inner shadow; border/blur/tint come from the ghost Wrapper.
const PAST_DEPOSITS_CARD =
  'zd:rounded-2xl zd:shadow-[inset_0_-4px_4px_0_rgba(255,255,255,0.1),inset_0_3px_4px_0_rgba(0,0,0,0.02)]'

/** Row content shared by the tappable and inert past-deposits variants. */
function PastDepositsRow({ count }: { count: number }) {
  return (
    <div className="zd:flex zd:w-full zd:items-center zd:gap-3 zd:p-4">
      <div className="zd:flex zd:min-w-0 zd:flex-1 zd:items-center zd:gap-2">
        <Icon
          name="clockFill"
          className="zd:size-4 zd:shrink-0 zd:text-icon-brand-primary"
          aria-hidden
        />
        <Text className="zd:flex-1 zd:text-left zd:text-h3">
          Past deposits ({count})
        </Text>
      </div>
      <Icon
        name="chevronRight"
        className="zd:size-4.5 zd:shrink-0 zd:text-icon-neutral-primary"
        aria-hidden
      />
    </div>
  )
}

/** Every chain with a token that can arrive there. */
const DESTINATION_CHAINS = [
  ...new Map(DEFAULT_SOURCE_TOKENS.map(({ chain }) => [chain.id, chain])),
].map(([, chain]) => chain)

function Tab({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: string
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'zd:h-11 zd:flex-1 zd:cursor-pointer zd:rounded-xl zd:transition-colors',
        active && 'zd:bg-bright-primary',
      )}
    >
      <Text className={cn('zd:text-body1', !active && 'zd:opacity-60')}>
        {children}
      </Text>
    </button>
  )
}

function PillSelect({
  label,
  value,
  text,
  logo,
  items,
  onChange,
  disabled = false,
  align,
  network = false,
}: {
  label: string
  value: string
  text: string | undefined
  logo: string | undefined
  items: { value: string; text: string; logo: string | undefined }[]
  onChange: (value: string) => void
  disabled?: boolean
  align: 'start' | 'end'
  network?: boolean
}) {
  return (
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger asChild aria-label={label}>
        <Pill
          label={text ?? ''}
          {...(logo && { logoUri: logo })}
          disabled={disabled}
          loading={!text}
          trailingIcon={!disabled && <SelectIcon />}
        />
      </SelectTrigger>
      <SelectContent align={align} style={FULL_ROW_PANEL_STYLE}>
        {items.map((item) => (
          <SelectItem
            key={item.value}
            value={item.value}
            textValue={item.text}
            className="zd:p-0"
          >
            <TokenListItem
              symbol={item.text}
              {...(network && { iconVariant: 'network' as const })}
              {...(item.logo && { imageSource: item.logo })}
            />
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function CardTitle({ children }: { children: string }) {
  return (
    <div className={cn('zd:flex zd:items-center zd:px-2 zd:py-3')}>
      <Text className="zd:whitespace-nowrap zd:text-h3">{children}</Text>
    </div>
  )
}

function PillRow({
  left,
  right,
}: {
  left: React.ReactNode
  right: React.ReactNode
}) {
  return (
    <div className="zd:flex zd:w-full zd:items-start zd:gap-1">
      <div className="zd:min-w-0 zd:flex-5">{left}</div>
      <div className="zd:min-w-0 zd:flex-6">{right}</div>
    </div>
  )
}
