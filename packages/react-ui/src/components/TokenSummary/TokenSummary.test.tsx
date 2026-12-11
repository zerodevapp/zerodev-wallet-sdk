/**
 * @vitest-environment happy-dom
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { TokenSummary } from './index'

afterEach(cleanup)

describe('TokenSummary', () => {
  it('renders the fiat value and crypto amount', () => {
    render(<TokenSummary primaryValue="+$170.27" secondaryValue="0.0652 ETH" />)
    expect(screen.getByText('+$170.27')).toBeDefined()
    expect(screen.getByText('0.0652 ETH')).toBeDefined()
  })

  it('renders the token logo when a URL is supplied', () => {
    const { container } = render(
      <TokenSummary
        primaryValue="+$170.27"
        secondaryValue="0.0652 ETH"
        tokenLogoUrl="https://x/eth.png"
      />,
    )
    expect(
      container.querySelector('img[src="https://x/eth.png"]'),
    ).not.toBeNull()
  })

  it('renders an empty tile without a logo URL', () => {
    const { container } = render(
      <TokenSummary primaryValue="+$170.27" secondaryValue="0.0652 ETH" />,
    )
    expect(container.querySelector('img')).toBeNull()
  })
})

describe('TokenSummary badge and secondary line', () => {
  it('lets a long headline wrap to two lines before clipping', () => {
    render(<TokenSummary primaryValue="Robinhood Chain: Jumper Season Pass" />)
    expect(
      screen.getByText('Robinhood Chain: Jumper Season Pass').className,
    ).toContain('zd:line-clamp-2')
  })

  it('renders the fallback in the tile only without a logo', () => {
    render(<TokenSummary primaryValue="5 USDC" tokenFallback="USD" />)
    expect(screen.getByText('USD')).toBeDefined()
    cleanup()
    render(
      <TokenSummary
        primaryValue="5 USDC"
        tokenLogoUrl="https://x/usdc.png"
        tokenFallback="USD"
      />,
    )
    expect(screen.queryByText('USD')).toBeNull()
  })

  it('switches to the fallback when the logo fails to load', () => {
    const { container } = render(
      <TokenSummary
        primaryValue="5 USDC"
        tokenLogoUrl="https://x/broken.png"
        tokenFallback="USD"
      />,
    )
    fireEvent.error(
      container.querySelector('img[src="https://x/broken.png"]') as Element,
    )
    expect(container.querySelector('img')).toBeNull()
    expect(screen.getByText('USD')).toBeDefined()
  })

  it('sizes the headline h1 by default and smaller on request', () => {
    render(<TokenSummary primaryValue="5 USDC" />)
    expect(screen.getByText('5 USDC').className).toContain('zd:text-h1')
    cleanup()
    render(<TokenSummary primaryValue="5 USDC, 1 ETH" primarySize="h3" />)
    const headline = screen.getByText('5 USDC, 1 ETH')
    expect(headline.className).toContain('zd:text-h3')
    expect(headline.className).not.toContain('zd:text-h1')
  })

  it('omits the secondary line when not provided', () => {
    render(<TokenSummary primaryValue="249.78 USDG" />)
    expect(screen.getByText('249.78 USDG')).toBeDefined()
  })

  it('renders the badge when a URL is supplied', () => {
    const { container } = render(
      <TokenSummary
        primaryValue="249.78 USDG"
        tokenLogoUrl="https://x/usdg.png"
        badgeLogoUrl="https://x/base.png"
      />,
    )
    expect(
      container.querySelector('img[src="https://x/base.png"]'),
    ).not.toBeNull()
  })

  it('hides a badge that fails to load and keeps the logo', () => {
    const { container } = render(
      <TokenSummary
        primaryValue="249.78 USDG"
        tokenLogoUrl="https://x/usdg.png"
        badgeLogoUrl="https://x/base.png"
      />,
    )
    fireEvent.error(
      container.querySelector('img[src="https://x/base.png"]') as Element,
    )
    expect(container.querySelector('img[src="https://x/base.png"]')).toBeNull()
    expect(
      container.querySelector('img[src="https://x/usdg.png"]'),
    ).not.toBeNull()
  })
})
