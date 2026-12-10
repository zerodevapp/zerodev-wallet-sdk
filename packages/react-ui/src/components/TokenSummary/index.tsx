import { type ReactNode, useState } from 'react'
import { cn } from '../../utils/common'
import { Text } from '../Text'
import { Wrapper } from '../Wrapper'

export interface TokenSummaryProps {
  /** Token logo URL, shown in the tile floating over the card's top edge.
   * The tile renders empty (neutral background) when omitted. */
  tokenLogoUrl?: string | undefined
  /** Rendered centred in the tile when there is no `tokenLogoUrl` or it fails
   * to load: initials, an icon. The tile stays empty when both are omitted. */
  tokenFallback?: ReactNode
  /** Small round badge on the tile's bottom-right corner — typically the
   * chain logo (Figma `20002:38009`). Omitted → no badge. */
  badgeLogoUrl?: string | undefined
  /** Headline, e.g. `"+$170.27"` (wallet home) or `"249.78 USDG"`
   * (transaction details). Display-agnostic on purpose: which of fiat /
   * token amount leads varies per screen. */
  primaryValue: string
  /** The headline's text size. A long headline, such as a list of amounts,
   * reads better a step or two smaller. Default `'h1'`. */
  primarySize?: 'h1' | 'h2' | 'h3'
  /** Secondary line under the headline; omitted → single-line hero. */
  secondaryValue?: string | undefined
  className?: string
}

const PRIMARY_SIZE = {
  h1: 'zd:text-h1',
  h2: 'zd:text-h2',
  h3: 'zd:text-h3',
} as const

/**
 * Token-value hero (Figma "Portfolio Value", `15873:58532` /
 * `20002:38000`): a card headed by a token logo tile that overhangs the top
 * edge, with a large headline and an optional secondary line beneath. The
 * overhang headroom is part of the component, so consumers can stack it
 * without clipping the tile.
 */
export function TokenSummary({
  tokenLogoUrl,
  tokenFallback,
  badgeLogoUrl,
  primaryValue,
  primarySize = 'h1',
  secondaryValue,
  className,
}: TokenSummaryProps) {
  const [failed, setFailed] = useState(false)
  const [badgeFailed, setBadgeFailed] = useState(false)
  const logo = tokenLogoUrl && !failed ? tokenLogoUrl : undefined
  return (
    <div className={cn('zd:relative zd:w-full zd:pt-7', className)}>
      <Wrapper
        variant="ghost"
        className="zd:flex zd:w-full zd:flex-col zd:items-center zd:gap-2 zd:rounded-2xl zd:px-2 zd:pt-16 zd:pb-2"
      >
        <Text
          className={cn(
            'zd:max-w-full zd:line-clamp-2 zd:wrap-anywhere zd:text-balance zd:text-center',
            PRIMARY_SIZE[primarySize],
          )}
        >
          {primaryValue}
        </Text>
        {secondaryValue && (
          <Text className="zd:max-w-full zd:truncate zd:text-center zd:text-h3">
            {secondaryValue}
          </Text>
        )}
      </Wrapper>
      {/* Token tile — straddles the card's top edge, centred. */}
      <div className="zd:absolute zd:top-0 zd:left-1/2 zd:size-18.5 zd:-translate-x-1/2 zd:rounded-3xl zd:border zd:border-neutral-secondary zd:bg-neutral-primary zd:backdrop-blur-[15px]">
        {logo ? (
          <img
            src={logo}
            alt=""
            aria-hidden
            onError={() => setFailed(true)}
            className="zd:absolute zd:top-1/2 zd:left-1/2 zd:size-10.5 zd:-translate-x-1/2 zd:-translate-y-1/2 zd:rounded-full zd:object-contain"
          />
        ) : (
          tokenFallback && (
            <span className="zd:absolute zd:inset-0 zd:flex zd:items-center zd:justify-center">
              {tokenFallback}
            </span>
          )
        )}
        {badgeLogoUrl && !badgeFailed && (
          <img
            src={badgeLogoUrl}
            alt=""
            aria-hidden
            onError={() => setBadgeFailed(true)}
            className="zd:absolute zd:right-1.5 zd:bottom-1.5 zd:size-5 zd:rounded-full zd:object-cover"
          />
        )}
      </div>
    </div>
  )
}
