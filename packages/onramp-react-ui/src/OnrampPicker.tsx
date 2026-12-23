'use client'

import {
  cn,
  Select,
  SelectContent,
  SelectIcon,
  SelectItem,
  SelectItemText,
  SelectTrigger,
  SelectValue,
  Text,
  Wrapper,
} from '@zerodev/react-ui'

export type OnrampPickerProps = {
  label: string
  value: string | undefined
  /** Fits the countries, currencies and payment methods from `getOnrampOptions`. */
  items?: { code: string; name: string }[] | undefined
  className?: string | undefined
  onChange: (code: string) => void
}

export function OnrampPicker({
  label,
  value,
  items = [],
  className,
  onChange,
}: OnrampPickerProps) {
  // One choice is no choice: shown, but not clickable.
  const fixed = items.length < 2
  return (
    <Select value={value ?? ''} onValueChange={onChange} disabled={fixed}>
      <SelectTrigger asChild aria-label={label}>
        <button
          type="button"
          className={cn('zd:shrink-0 zd:text-left', className)}
        >
          <Wrapper
            variant={fixed ? 'soft' : 'solid'}
            className="zd:flex zd:h-13 zd:w-full zd:items-center zd:justify-between zd:gap-2 zd:rounded-2xl zd:px-4"
          >
            <Text as="span" className="zd:truncate zd:text-body1">
              <SelectValue placeholder="–" />
            </Text>
            {!fixed && <SelectIcon />}
          </Wrapper>
        </button>
      </SelectTrigger>
      <SelectContent align="end">
        {items.map(({ code, name }) => (
          <SelectItem key={code} value={code}>
            <SelectItemText>
              <Text as="span">{name}</Text>
            </SelectItemText>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
