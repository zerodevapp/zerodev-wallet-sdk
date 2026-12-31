'use client'

import {
  cn,
  Pill,
  Select,
  SelectContent,
  SelectIcon,
  SelectItem,
  SelectTrigger,
  Text,
  TokenListItem,
} from '@zerodev/react-ui'
import type { CSSProperties } from 'react'

export type OnrampPickerItem = {
  code: string
  /** The headline of the row, and what the trigger shows. */
  name: string
  /** Second line of the row, for example the chain of a token. */
  subtitle?: string | undefined
  /** Flags, token logos and currency logos have one image. */
  logoUrl?: string | null | undefined
  /** Payment methods and providers have one per mode. */
  logoUrls?: { light: string | null; dark: string | null } | undefined
}

export type OnrampPickerProps = {
  label: string
  value: string | undefined
  /** Fits the countries, currencies, payment methods and tokens from `getOnrampOptions`. */
  items?: OnrampPickerItem[] | undefined
  /** `pill` is the large trigger of the amount cards, `inline` the small one of a detail row. */
  variant?: 'pill' | 'inline' | undefined
  /** The lists are not there yet: the pill shows a skeleton. Empty lists show a dash. */
  loading?: boolean | undefined
  /** Which edge of the trigger the list lines up with. */
  align?: 'start' | 'end' | undefined
  /** Width of the list. The pill list spans its card row by default. */
  contentStyle?: CSSProperties | undefined
  className?: string | undefined
  onChange: (code: string) => void
}

/** Lines up with the pill row of the card, not only with the pill. */
const CARD_ROW_PANEL_STYLE = {
  width: 'calc(var(--radix-select-trigger-width) * 2 + 4px)',
}

/** Wider than its small trigger, so that a row with a logo and a name fits. */
const INLINE_PANEL_STYLE = {
  width: 'max-content',
  minWidth: '13rem',
  maxWidth: '20rem',
}

export function OnrampPicker({
  label,
  value,
  items = [],
  variant = 'pill',
  loading = false,
  align,
  contentStyle,
  className,
  onChange,
}: OnrampPickerProps) {
  const selected = items.find(({ code }) => code === value)
  const selectedLogo = logoOf(selected)
  // One choice is no choice: shown, but not clickable.
  const fixed = items.length < 2
  const pill = variant === 'pill'

  return (
    <Select value={value ?? ''} onValueChange={onChange} disabled={fixed}>
      {/* Both triggers are real buttons: Radix measures and controls the trigger
          through a ref, which a react-ui component only forwards on React 19. */}
      <SelectTrigger asChild aria-label={label}>
        {pill ? (
          <button
            type="button"
            className={cn(
              'zd:flex zd:w-full zd:min-w-0 zd:rounded-2xl zd:bg-transparent zd:p-0 zd:text-left',
              className,
            )}
          >
            <Pill
              label={selected?.name ?? '–'}
              {...(selectedLogo && { logoUri: selectedLogo })}
              disabled={fixed}
              loading={loading}
              trailingIcon={!fixed && <SelectIcon />}
            />
          </button>
        ) : (
          <button
            type="button"
            className={cn(
              'zd:flex zd:max-w-full zd:items-center zd:gap-1.5 zd:rounded-lg zd:bg-transparent zd:text-left',
              className,
            )}
          >
            <Logo item={selected} />
            <Text as="span" className="zd:truncate zd:text-body2">
              {selected?.name ?? '–'}
            </Text>
            {!fixed && <SelectIcon />}
          </button>
        )}
      </SelectTrigger>
      <SelectContent
        align={align ?? (pill ? 'start' : 'end')}
        style={
          contentStyle ?? (pill ? CARD_ROW_PANEL_STYLE : INLINE_PANEL_STYLE)
        }
      >
        {items.map((item) => {
          const logo = logoOf(item)
          return (
            <SelectItem
              key={item.code}
              value={item.code}
              textValue={item.name}
              className="zd:p-0"
            >
              <TokenListItem
                symbol={item.name}
                {...(item.subtitle && { subtitle: item.subtitle })}
                {...(logo && { imageSource: logo })}
                iconVariant={pill ? 'token' : 'network'}
              />
            </SelectItem>
          )
        })}
      </SelectContent>
    </Select>
  )
}

/** The one logo, or the light one: `TokenListItem` and `Pill` take a single image. */
function logoOf(item: OnrampPickerItem | undefined): string | undefined {
  return item?.logoUrl ?? item?.logoUrls?.light ?? undefined
}

/** A small logo that follows the mode when there is one per mode. */
function Logo({ item }: { item: OnrampPickerItem | undefined }) {
  if (!item) return null
  const light = item.logoUrl ?? item.logoUrls?.light
  const dark = item.logoUrl ?? item.logoUrls?.dark ?? light
  if (!light && !dark) return null
  const className = 'zd:size-4 zd:shrink-0 zd:rounded-full zd:object-contain'
  return (
    <>
      {light && (
        <img
          src={light}
          alt=""
          aria-hidden
          className={cn(className, dark !== light && 'zd:dark:hidden')}
        />
      )}
      {dark && dark !== light && (
        <img
          src={dark}
          alt=""
          aria-hidden
          className={cn(className, 'zd:hidden zd:dark:block')}
        />
      )}
    </>
  )
}
