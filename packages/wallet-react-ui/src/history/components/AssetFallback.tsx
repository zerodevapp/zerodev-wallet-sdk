import { cn, Icon } from '@zerodev/react-ui'
import { useState } from 'react'
import type { AssetFallback, StackedAsset } from '../utils/toTxHistoryEntry'

/** Where a fallback is drawn: a 20px circle of a stack, the 32px circle of
 * a row or a side card, or the large tile of the details hero. */
export type AssetFallbackSize = 'stack' | 'tile' | 'hero'

/**
 * A symbol of up to five characters is shown whole, and a shorter one
 * larger, so "ETH", "USDC" and "USDT0" each fill the circle. The steps come
 * from the widest capitals at about 0.7em each. The hero tile is wide enough
 * for one size.
 */
const TEXT_SIZE: Record<AssetFallbackSize, [string, string, string]> = {
  stack: ['zd:text-[8px]', 'zd:text-[6.5px]', 'zd:text-[5.5px]'],
  tile: ['zd:text-[13px]', 'zd:text-[10px]', 'zd:text-[8px]'],
  hero: ['zd:text-body1', 'zd:text-body1', 'zd:text-body1'],
}

function textSize(text: string, size: AssetFallbackSize): string {
  const [short, four, five] = TEXT_SIZE[size]
  return text.length <= 3 ? short : text.length === 4 ? four : five
}

/** What the row, the details hero and the side card draw for an asset
 * without an image. A symbol longer than five characters loses its end at
 * the edge, with a little room before it. */
export function AssetFallbackMark({
  fallback,
  size = 'tile',
}: {
  fallback: AssetFallback
  size?: AssetFallbackSize
}) {
  if ('icon' in fallback) {
    return (
      <Icon
        name={fallback.icon}
        className={size === 'stack' ? 'zd:size-3' : 'zd:size-5'}
      />
    )
  }
  return (
    // Narrower than the circle by the room kept at each edge. A width and
    // not padding, and `safe center` and not auto margins: an app that also
    // loads another SDK stylesheet gets that sheet's reset after this one's
    // utilities, which zeroes margins and padding.
    <span
      className={cn(
        'zd:flex zd:justify-center zd:justify-center-safe zd:overflow-hidden',
        size === 'stack' ? 'zd:w-[calc(100%-2px)]' : 'zd:w-[calc(100%-4px)]',
      )}
    >
      {/* `safe center` centres a symbol that fits and starts one that does
          not at the left edge, so a long symbol loses its end, not both
          ends. A browser without it centres both. */}
      <span
        className={cn(
          'zd:whitespace-nowrap zd:font-sans zd:font-medium zd:leading-none zd:text-neutral-primary',
          textSize(fallback.text, size),
        )}
      >
        {fallback.text}
      </span>
    </span>
  )
}

/** Two circles side by side for a transaction that moved several assets:
 * small in a row's tile, large in the details hero. They do not overlap:
 * tile backgrounds are translucent in the dark themes, so one circle would
 * show through the other. */
export function AssetStack({
  stack,
  large,
}: {
  stack: StackedAsset[]
  large?: boolean
}) {
  const [first, second] = stack
  return (
    <span className="zd:flex zd:items-center zd:gap-0.5">
      {first && <StackedCircle asset={first} large={large} />}
      {second && <StackedCircle asset={second} large={large} />}
    </span>
  )
}

function StackedCircle({
  asset,
  large,
}: {
  asset: StackedAsset
  large: boolean | undefined
}) {
  const [failed, setFailed] = useState(false)
  const image = asset.imageUri && !failed ? asset.imageUri : undefined
  return (
    <span
      className={cn(
        'zd:flex zd:shrink-0 zd:items-center zd:justify-center zd:overflow-hidden zd:rounded-full zd:bg-neutral-secondary',
        large ? 'zd:size-8' : 'zd:size-5',
      )}
    >
      {image ? (
        <img
          src={image}
          alt=""
          aria-hidden
          onError={() => setFailed(true)}
          className="zd:size-full zd:object-cover"
        />
      ) : (
        <AssetFallbackMark
          fallback={asset.fallback}
          size={large ? 'tile' : 'stack'}
        />
      )}
    </span>
  )
}
