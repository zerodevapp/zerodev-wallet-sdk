import { cn } from '@zerodev/react-ui'
import { useState } from 'react'

/** A chain's icon, or nothing when it has none or the image fails to load.
 * The chain name always sits beside it, so there is no text fallback. */
export function ChainIcon({
  iconUri,
  className,
}: {
  iconUri: string | undefined
  className?: string
}) {
  const [failed, setFailed] = useState(false)
  if (!iconUri || failed) return null
  return (
    <span
      className={cn(
        'zd:shrink-0 zd:overflow-hidden zd:rounded-full',
        className,
      )}
    >
      <img
        src={iconUri}
        alt=""
        aria-hidden
        onError={() => setFailed(true)}
        className="zd:size-full zd:object-cover"
      />
    </span>
  )
}
