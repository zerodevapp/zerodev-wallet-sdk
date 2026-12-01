import { cn, Icon, type IconName, Text } from '@zerodev/react-ui'
import { useState } from 'react'
import type { TxHistoryStatus } from '../../types'
import type { AssetFallback, StackedAsset } from '../../utils/toTxHistoryEntry'
import { AssetFallbackMark, AssetStack } from '../AssetFallback'

export const TX_HISTORY_STATUS_COLOR: Record<TxHistoryStatus, string> = {
  Pending: 'zd:text-brand-primary',
  Success: 'zd:text-success-primary',
  Failed: 'zd:text-error-primary',
  Unknown: 'zd:text-neutral-tertiary',
}

export interface TxHistoryItemProps {
  /** The operation glyph: the tile when the row has no asset, a badge otherwise. */
  icon: IconName
  /** The asset image for the tile. */
  imageUri?: string
  /** Stands in for `imageUri` when it is absent or fails to load. */
  fallback?: AssetFallback
  /** Several assets: up to two, drawn side by side in place of the image. */
  stack?: StackedAsset[]
  /** Truncates when long; the value keeps its space. */
  title: string
  /** Truncates past roughly half the row. */
  value?: string
  /** The unit `value` ends with; it stays visible while the amount truncates. */
  unit?: string
  chain: { name: string; iconUri?: string | undefined }
  status: TxHistoryStatus
  className?: string
}

export function TxHistoryItem({
  icon,
  imageUri,
  fallback,
  stack,
  title,
  value,
  unit,
  chain,
  status,
  className,
}: TxHistoryItemProps) {
  return (
    <div
      className={cn(
        'zd:flex zd:w-full zd:items-center zd:gap-2 zd:p-2',
        className,
      )}
    >
      <Tile icon={icon} imageUri={imageUri} fallback={fallback} stack={stack} />

      <div className="zd:flex zd:min-w-0 zd:flex-1 zd:flex-col zd:gap-2">
        <div className="zd:flex zd:w-full zd:items-center zd:justify-between zd:gap-2">
          <Text className="zd:min-w-0 zd:truncate zd:text-body1">{title}</Text>
          {value && (
            <Text className="zd:flex zd:max-w-[55%] zd:shrink-0 zd:justify-end zd:text-right zd:text-body1">
              <RowValue value={value} unit={unit} />
            </Text>
          )}
        </div>

        <div className="zd:flex zd:w-full zd:items-center zd:justify-between zd:gap-2">
          <div className="zd:flex zd:min-w-0 zd:items-center zd:gap-[5px]">
            {chain.iconUri && (
              <span className="zd:size-3 zd:shrink-0 zd:overflow-hidden zd:rounded-full zd:bg-bright-primary">
                <img
                  src={chain.iconUri}
                  alt=""
                  aria-hidden
                  className="zd:size-full zd:object-cover"
                />
              </span>
            )}
            <Text className="zd:truncate zd:text-body3">{chain.name}</Text>
          </div>
          <Text
            className={cn(
              'zd:shrink-0 zd:text-body3',
              TX_HISTORY_STATUS_COLOR[status],
            )}
          >
            {status}
          </Text>
        </div>
      </div>
    </div>
  )
}

/** An asset: its image or its fallback, with the operation as a badge.
 * Several assets: two of them side by side, with the badge. No asset: the
 * operation glyph alone. */
function Tile({
  icon,
  imageUri,
  fallback,
  stack,
}: {
  icon: IconName
  imageUri: string | undefined
  fallback: AssetFallback | undefined
  stack: StackedAsset[] | undefined
}) {
  const [failed, setFailed] = useState(false)
  const image = imageUri && !failed ? imageUri : undefined
  const asset = stack ? (
    <AssetStack stack={stack} />
  ) : image ? (
    <img
      src={image}
      alt=""
      aria-hidden
      onError={() => setFailed(true)}
      className="zd:size-8 zd:rounded-full zd:object-cover"
    />
  ) : (
    fallback && (
      <span className="zd:flex zd:size-8 zd:items-center zd:justify-center zd:rounded-full zd:bg-neutral-secondary">
        <AssetFallbackMark fallback={fallback} />
      </span>
    )
  )
  return (
    <div className="zd:relative zd:flex zd:size-11 zd:shrink-0 zd:items-center zd:justify-center zd:rounded-xl zd:bg-bright-primary">
      {asset ? (
        <>
          {asset}
          <span className="zd:absolute zd:-right-1 zd:-bottom-1 zd:flex zd:size-5 zd:items-center zd:justify-center zd:rounded-full zd:bg-bright-primary zd:shadow-sm">
            <Icon name={icon} className="zd:size-3" />
          </span>
        </>
      ) : (
        <Icon name={icon} className="zd:size-5" />
      )}
    </div>
  )
}

/**
 * An amount gives way before its unit: the amount shrinks a thousand times
 * faster, so a long amount truncates first. A unit is capped at a fixed
 * width that every ordinary symbol fits in, so a long symbol truncates
 * and leaves the amount legible. (A share of the column would not work:
 * the column shrink-wraps its content, so the share would be circular.)
 * Anything without a unit truncates as a whole. The unit spells out the
 * truncate utilities so `whitespace-pre`, which keeps its leading space, is
 * not undone by a second zd-prefixed stylesheet on the page re-declaring
 * `truncate` after it.
 */
function RowValue({
  value,
  unit,
}: {
  value: string
  unit: string | undefined
}) {
  const suffix = unit && ` ${unit}`
  if (!suffix || !value.endsWith(suffix)) {
    return <span className="zd:min-w-0 zd:truncate">{value}</span>
  }
  return (
    <>
      <span className="zd:min-w-0 zd:shrink-[1000] zd:truncate">
        {value.slice(0, -suffix.length)}
      </span>
      <span className="zd:min-w-0 zd:max-w-20 zd:overflow-hidden zd:text-ellipsis zd:whitespace-pre">
        {suffix}
      </span>
    </>
  )
}

export function TxHistoryItemSkeleton({ className }: { className?: string }) {
  return (
    <div
      data-testid="tx-history-item-skeleton"
      className={cn(
        'zd:flex zd:w-full zd:items-center zd:gap-2 zd:p-2',
        className,
      )}
    >
      <div className="zd:size-11 zd:shrink-0 zd:rounded-xl zd:bg-inverse-hover zd:animate-skel-pulse" />
      <div className="zd:flex zd:min-w-0 zd:flex-1 zd:flex-col zd:gap-2">
        <div className="zd:flex zd:w-full zd:items-center zd:justify-between zd:gap-2">
          <div className="zd:h-3 zd:w-28 zd:rounded-lg zd:bg-inverse-hover zd:animate-skel-pulse" />
          <div className="zd:h-3 zd:w-16 zd:rounded-lg zd:bg-inverse-hover zd:animate-skel-pulse" />
        </div>
        <div className="zd:flex zd:w-full zd:items-center zd:justify-between zd:gap-2">
          <div className="zd:h-3 zd:w-20 zd:rounded-lg zd:bg-inverse-hover zd:animate-skel-pulse" />
          <div className="zd:h-3 zd:w-12 zd:rounded-lg zd:bg-inverse-hover zd:animate-skel-pulse" />
        </div>
      </div>
    </div>
  )
}
