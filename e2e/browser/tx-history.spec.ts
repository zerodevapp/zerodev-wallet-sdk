/**
 * Browser E2E for the TxHistory widget on the QA lab's fixture feed: every
 * recorded Data API shape, paged like the real feed, with no Data API call.
 *
 * Expected titles and amounts are the ones `toTxHistoryEntry`'s conformance
 * tests pin for each golden, so a mismatch here is the rendering, not the map.
 */

import { expect, type Locator, type Page, test } from '@playwright/test'
import { LAB_TIMEOUT_MS } from '../helpers/constants.js'
import { createNewAccount } from '../helpers/temp-email.js'
import { loginWithOtp } from '../helpers/ui-login.js'

/** Fixture rows end on the three borrowed operations, in this order. */
const LAST_ROWS = ['Placed bid', 'Delegated', 'Revoked delegation'] as const

/** Five pages of twelve cover the 58 fixture rows; anything past is a loop. */
const MAX_LOAD_MORE_CLICKS = 10

/**
 * Logs in with OTP, opens Transaction History, switches the widget to fixtures
 * and opens it. `failNextPage` is set before opening, as a user would.
 */
async function openFixtureHistory(
  page: Page,
  { failNextPage = false } = {},
): Promise<Locator> {
  const account = await createNewAccount()
  await loginWithOtp(page, account.address, account.authToken)

  // Client-side navigation: a full load would drop the wallet into a reconnect.
  await page.getByTestId('nav-feature-transaction-history').click()
  const surface = page.getByTestId('tx-history-widget-surface')
  await expect(surface).toBeVisible({ timeout: LAB_TIMEOUT_MS })

  await surface.getByTestId('tx-history-widget-fixtures-toggle').check()
  await expect(surface).toHaveAttribute('data-fixtures', 'on')

  if (failNextPage) {
    await surface.getByTestId('tx-history-widget-fail-next-page').check()
  }

  await surface.getByTestId('tx-history-widget-toggle').click()
  const widget = page.getByTestId('tx-history-widget')
  await expect(widget.getByText('History', { exact: true })).toBeVisible()
  return widget
}

/** Rows with a transaction render as buttons ending in their status. */
const rows = (widget: Locator) =>
  widget
    .getByRole('button')
    .filter({ hasText: /(Success|Pending|Failed|Unknown)$/ })

/** Anchored on the title, which opens the row's text: a later page repeats
 * titles, and a substring would also match a longer title. */
const row = (widget: Locator, title: string) =>
  rows(widget).filter({ hasText: new RegExp(`^${title}`) })

test.describe('Transaction history widget', { tag: '@kms' }, () => {
  test('renders fixture titles and amounts with their units', async ({
    page,
  }) => {
    const widget = await openFixtureHistory(page)

    // innerText, so CSS that drops the space before the unit fails here.
    const shown = { useInnerText: true }
    await expect(row(widget, 'Sent USDC')).toContainText('5 USDC', shown)
    await expect(row(widget, 'Swapped USDT0')).toContainText(
      '1.4999 USDT0',
      shown,
    )
    await expect(row(widget, 'Swapped USDC → USDT0')).toContainText(
      '1.4999 USDT0',
      shown,
    )
    await expect(row(widget, 'Received CRV and CVX')).toBeVisible()
    await expect(row(widget, 'Claimed USDT and ETH')).toBeVisible()
  })

  test('loads every page and ends on the last fixtures', async ({ page }) => {
    const widget = await openFixtureHistory(page)
    const loadMore = widget.getByRole('button', { name: 'Load more' })
    const loading = widget.getByRole('button', { name: 'Loading…' })

    let clicks = 0
    while (await loadMore.isVisible()) {
      expect(clicks, 'Load more never ran out').toBeLessThan(
        MAX_LOAD_MORE_CLICKS,
      )
      await loadMore.click()
      clicks++
      // The button reads "Loading…" for the page's delay, then returns as
      // "Load more" or goes away on the last page.
      await expect(loading).toBeVisible()
      await expect(loading).toBeHidden()
    }
    await expect(loadMore).toBeHidden()

    const all = rows(widget)
    const count = await all.count()
    for (const [i, title] of LAST_ROWS.entries()) {
      const item = all.nth(count - LAST_ROWS.length + i)
      await expect(item).toContainText(title)
      await expect(item).toContainText('Ethereum')
      await expect(item).toContainText(/Success$/)
    }
  })

  test('shows the inline error when the next page fails', async ({ page }) => {
    const widget = await openFixtureHistory(page, { failNextPage: true })

    await widget.getByRole('button', { name: 'Load more' }).click()

    await expect(
      widget
        .getByRole('alert')
        .filter({ hasText: "Couldn't load transactions. Try again." }),
    ).toBeVisible()
  })
})
