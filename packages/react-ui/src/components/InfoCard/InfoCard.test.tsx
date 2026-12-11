import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { InfoCard } from './index'

afterEach(() => {
  cleanup()
})

describe('InfoCard', () => {
  describe('rendering', () => {
    it('renders the title', () => {
      render(<InfoCard title="My Title" />)
      expect(screen.getByText('My Title')).toBeDefined()
    })

    it('renders the subtitle when provided', () => {
      render(<InfoCard title="My Title" subtitle="My Subtitle" />)
      expect(screen.getByText('My Subtitle')).toBeDefined()
    })

    it('does not render subtitle when omitted', () => {
      render(<InfoCard title="My Title" />)
      expect(screen.queryByText('My Subtitle')).toBeNull()
    })

    it('lets the title and subtitle wrap by default', () => {
      render(<InfoCard title="My Title" subtitle="My Subtitle" />)
      expect(screen.getByText('My Title').className).not.toContain('truncate')
      expect(screen.getByText('My Subtitle').className).not.toContain(
        'truncate',
      )
    })

    it('keeps the title and subtitle on one line with truncate', () => {
      render(<InfoCard truncate title="My Title" subtitle="My Subtitle" />)
      expect(screen.getByText('My Title').className).toContain('zd:truncate')
      expect(screen.getByText('My Subtitle').className).toContain('zd:truncate')
    })
  })

  describe('imageStyle', () => {
    it('wraps the image in a contained translucent tile by default', () => {
      const { container } = render(
        <InfoCard title="My Title" imageSource="https://example.com/x.png" />,
      )
      // Contained variant renders the PairMark tile — an isolated,
      // backdrop-blurred bright-secondary wrapper with a circular token disc.
      const tile = container.querySelector('.zd\\:isolate')
      expect(tile).not.toBeNull()
      expect(tile?.className).toContain('zd:bg-bright-secondary')
      const img = container.querySelector('img') as HTMLImageElement
      expect(img.src).toBe('https://example.com/x.png')
      expect(img.className).toContain('size-full')
    })

    it('renders a bare image when imageStyle is "filled"', () => {
      const { container } = render(
        <InfoCard
          title="My Title"
          imageSource="https://example.com/x.png"
          imageStyle="filled"
        />,
      )
      expect(container.querySelector('.zd\\:isolate')).toBeNull()
      const img = container.querySelector('img') as HTMLImageElement
      expect(img.className).toContain('size-full')
    })

    it('does not render an <img> when no imageSource or chain icon is provided', () => {
      const { container } = render(<InfoCard title="My Title" />)
      expect(container.querySelector('img')).toBeNull()
    })
  })

  describe('chainIconUrl', () => {
    it('draws imageFallback in the tile when there is no image', () => {
      const { container } = render(
        <InfoCard title="My Title" imageFallback="TST" imageStyle="filled" />,
      )
      expect(screen.getByText('TST')).toBeDefined()
      expect(container.querySelector('img')).toBeNull()
    })

    it('does not draw imageFallback over an image that loads', () => {
      render(
        <InfoCard
          title="My Title"
          imageSource="https://x/a.png"
          imageFallback="TST"
        />,
      )
      expect(screen.queryByText('TST')).toBeNull()
    })

    it.each(['contained', 'filled'] as const)(
      'switches to imageFallback when a %s image fails to load',
      (imageStyle) => {
        const { container } = render(
          <InfoCard
            title="My Title"
            imageSource="https://x/broken.png"
            imageFallback="TST"
            imageStyle={imageStyle}
          />,
        )
        fireEvent.error(container.querySelector('img') as Element)
        expect(container.querySelector('img')).toBeNull()
        expect(screen.getByText('TST')).toBeDefined()
      },
    )

    it('renders the chain badge overlay when provided', () => {
      const { container } = render(
        <InfoCard
          title="My Title"
          imageSource="https://example.com/token.png"
          chainIconUrl="https://example.com/chain.png"
        />,
      )
      const imgs = Array.from(container.querySelectorAll('img'))
      expect(imgs.map((i) => (i as HTMLImageElement).src)).toEqual([
        'https://example.com/token.png',
        'https://example.com/chain.png',
      ])
    })

    it('hides a chain badge that fails to load and keeps the image', () => {
      const { container } = render(
        <InfoCard
          title="My Title"
          imageSource="https://example.com/token.png"
          chainIconUrl="https://example.com/chain.png"
        />,
      )
      fireEvent.error(
        container.querySelector(
          'img[src="https://example.com/chain.png"]',
        ) as Element,
      )
      const imgs = Array.from(container.querySelectorAll('img'))
      expect(imgs.map((i) => (i as HTMLImageElement).src)).toEqual([
        'https://example.com/token.png',
      ])
    })

    it('renders the chain badge even without a token image', () => {
      const { container } = render(
        <InfoCard
          title="My Title"
          chainIconUrl="https://example.com/chain.png"
        />,
      )
      const img = container.querySelector('img') as HTMLImageElement
      expect(img.src).toBe('https://example.com/chain.png')
    })
  })

  describe('rightElement', () => {
    it('renders the rightElement when provided', () => {
      render(
        <InfoCard
          title="My Title"
          rightElement={<span data-testid="right">Action</span>}
        />,
      )
      expect(screen.getByTestId('right')).toBeDefined()
    })
  })
})
