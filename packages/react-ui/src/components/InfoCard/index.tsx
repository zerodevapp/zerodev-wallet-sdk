import { type ReactNode, useState } from 'react'
import { cn } from '../../utils/common'
import { Text } from '../Text'
import { Wrapper } from '../Wrapper'

/** `'contained'` wraps the image in a white 44px tile; `'filled'` renders the
 *  image directly at 44px (no wrapper). */
export type InfoCardImageStyle = 'contained' | 'filled'

export interface InfoCardProps {
  title: string
  subtitle?: string
  imageSource?: string
  /** Drawn in the image tile when `imageSource` is absent or fails to load:
   * initials, an icon. */
  imageFallback?: ReactNode
  /** Optional small chain-badge overlay on the token icon (bottom-right).
   * Follows the same pattern as `TxnItem`'s pair-mark. */
  chainIconUrl?: string
  rightElement?: ReactNode
  imageStyle?: InfoCardImageStyle
  /** Keep the title and subtitle on one line each, ending in an ellipsis.
   * Without it they wrap. */
  truncate?: boolean
  className?: string
}

export function InfoCard({
  title,
  subtitle,
  imageSource,
  imageFallback,
  chainIconUrl,
  imageStyle = 'contained',
  rightElement,
  truncate = false,
  className,
}: InfoCardProps) {
  return (
    <Wrapper
      className={cn(
        'zd:h-[84px] zd:px-3 zd:rounded-2xl zd:flex zd:flex-row zd:items-center zd:gap-2 zd:w-full zd:justify-between',
        className,
      )}
    >
      <div
        className={cn(
          'zd:gap-2 zd:flex zd:flex-row zd:items-center zd:h-[52px]',
          truncate && 'zd:min-w-0',
        )}
      >
        {imageSource || imageFallback || chainIconUrl ? (
          <IconWithBadge
            imageStyle={imageStyle}
            imageFallback={imageFallback}
            {...(imageSource && { imageSource })}
            {...(chainIconUrl && { chainIconUrl })}
          />
        ) : null}
        <div className={cn('zd:flex zd:flex-col', truncate && 'zd:min-w-0')}>
          <Text className={cn('zd:text-body1', truncate && 'zd:truncate')}>
            {title}
          </Text>
          {subtitle && (
            <Text
              className={cn(
                'zd:text-neutral-tertiary',
                truncate && 'zd:truncate',
              )}
            >
              {subtitle}
            </Text>
          )}
        </div>
      </div>
      {rightElement}
    </Wrapper>
  )
}

function IconWithBadge({
  imageSource,
  imageFallback,
  chainIconUrl,
  imageStyle,
}: {
  imageSource?: string
  imageFallback: ReactNode
  chainIconUrl?: string
  imageStyle: InfoCardImageStyle
}) {
  const [failed, setFailed] = useState(false)
  const [badgeFailed, setBadgeFailed] = useState(false)
  const image = imageSource && !failed ? imageSource : undefined
  const fallback = !image && imageFallback && (
    <span className="zd:absolute zd:inset-0 zd:flex zd:items-center zd:justify-center">
      {imageFallback}
    </span>
  )
  return (
    <div className="zd:relative zd:size-11 zd:shrink-0">
      {imageStyle === 'contained' ? (
        <div
          className={cn(
            'zd:size-full zd:rounded-xl zd:isolate zd:bg-bright-secondary zd:backdrop-blur-[30px]',
            'zd:shadow-[inset_0_3px_4px_0_rgba(0,0,0,0.02),inset_0_-4px_4px_0_rgba(255,255,255,0.1)]',
          )}
        >
          {image && (
            <div className="zd:absolute zd:top-1/2 zd:left-1/2 zd:size-8.5 zd:-translate-x-1/2 zd:-translate-y-1/2 zd:overflow-hidden zd:rounded-full zd:bg-inverse-hover">
              <img
                src={image}
                alt=""
                onError={() => setFailed(true)}
                className="zd:size-full zd:object-contain"
              />
            </div>
          )}
          {fallback}
        </div>
      ) : image ? (
        <img
          src={image}
          alt=""
          onError={() => setFailed(true)}
          className="zd:size-full zd:rounded-xl"
        />
      ) : (
        fallback && (
          <div className="zd:size-full zd:rounded-xl zd:bg-bright-secondary">
            {fallback}
          </div>
        )
      )}
      {chainIconUrl && !badgeFailed && (
        <div className="zd:absolute zd:right-1 zd:bottom-1 zd:h-3 zd:w-3 zd:overflow-hidden zd:rounded-full zd:bg-bright-primary zd:p-px">
          <img
            src={chainIconUrl}
            alt=""
            onError={() => setBadgeFailed(true)}
            className="zd:h-full zd:w-full zd:object-contain"
          />
        </div>
      )}
    </div>
  )
}
