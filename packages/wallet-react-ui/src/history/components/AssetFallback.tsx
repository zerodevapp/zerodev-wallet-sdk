import { Icon, Text } from '@zerodev/react-ui'
import type { AssetFallback } from '../utils/toTxHistoryEntry'

/** What the row, the details hero and the side card draw for an asset
 * without an image. */
export function AssetFallbackMark({ fallback }: { fallback: AssetFallback }) {
  return 'icon' in fallback ? (
    <Icon name={fallback.icon} className="zd:size-5" />
  ) : (
    <Text className="zd:text-body1 zd:text-neutral-primary">
      {fallback.text}
    </Text>
  )
}
