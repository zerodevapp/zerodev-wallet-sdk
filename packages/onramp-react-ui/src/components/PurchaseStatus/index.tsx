'use client'

import type {
  OnrampOptions,
  OnrampQuote,
  OnrampSessionStatus,
  OnrampStatus,
  OnrampToken,
} from '@zerodev/data-api-contract'
import {
  Button,
  DataRow,
  ProgressStep,
  type ProgressStepStatus,
  Section,
  Text,
  TokenSummary,
  Wrapper,
} from '@zerodev/react-ui'
import { useEffect, useRef, useState } from 'react'
import { getOnrampStatus, type OnrampConfig } from '../../client'
import {
  format,
  formatFiat,
  paymentMethodName,
  providerName,
  shorten,
} from '../../utils/format'
import { SANDBOX_NOTE } from '../../utils/notes'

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

const STATUS_POLL_MS = 5_000
/** How long the status is looked up for before the user is told it stopped. */
const STATUS_POLL_FOR_MS = 30 * 60_000
/** Consecutive status lookups that may fail before the user is told. */
const STATUS_FAILURES_SHOWN = 3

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
 * where the purchase stands, and a way back. Another purchase starts from
 * scratch: nothing of the previous session's status, failures or clock stays.
 */
export function PurchaseStatus(props: PurchaseStatusProps) {
  return <PurchaseStatusOf key={props.purchase.sessionId} {...props} />
}

function PurchaseStatusOf({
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
  const [gaveUp, setGaveUp] = useState(false)
  // When the screen opened. Counting lookups would stretch the half hour by
  // however long each lookup took.
  const openedAt = useRef(Date.now())
  const status = session.status

  // One lookup at a time, the next one after the previous settled, so that a
  // slow answer can never overwrite a newer one. `failed` is not final: the
  // user can still succeed with another card, so only `completed` stops it,
  // or half an hour: a tab left open must not poll the API for ever.
  useEffect(() => {
    if (status === 'completed' || gaveUp) return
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
      if (abort.signal.aborted) return
      if (Date.now() - openedAt.current >= STATUS_POLL_FOR_MS) {
        setGaveUp(true)
        return
      }
      timer = setTimeout(poll, STATUS_POLL_MS)
    }
    timer = setTimeout(poll, STATUS_POLL_MS)
    return () => {
      abort.abort()
      clearTimeout(timer)
    }
  }, [baseUrl, projectId, environment, sessionId, status, gaveUp])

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
        {gaveUp ? (
          <Text className="zd:text-body3 zd:text-neutral-tertiary">
            We stopped checking after 30 minutes. A payment you made still goes
            through.
          </Text>
        ) : (
          failures >= STATUS_FAILURES_SHOWN && (
            <Text className="zd:text-body3 zd:text-neutral-tertiary">
              We cannot reach the status right now and keep trying.
            </Text>
          )
        )}
        {!over && (
          <Text className="zd:text-body3 zd:text-neutral-tertiary">
            Going back does not cancel a payment you already made.
          </Text>
        )}
        {environment === 'sandbox' && (
          <Text className="zd:text-body3 zd:text-neutral-tertiary">
            {SANDBOX_NOTE}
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
