/**
 * Connects the lab to MetaMask, driving both halves: the sheet in the page and
 * the approval in the extension.
 */

import { type Page, test } from '@playwright/test'
import { expectConnected, type Namespace } from '../connector-bar.js'
import { openSignInAndPickChain } from '../ui-login.js'
import { type MetaMask, RequestNeverArrived } from './metamask.js'

export async function connectThroughMetaMask(
  page: Page,
  metamask: MetaMask,
  namespace: Namespace,
  /**
   * Whether MetaMask is expected to prompt. False only where the wallet has
   * already authorised the namespace, in which case there is no request to
   * answer and reaching `connected` is itself the assertion.
   */
  prompts = true,
): Promise<void> {
  await openSignInAndPickChain(page, 'MetaMask', namespace)

  if (prompts) await approveWithRetry(page, metamask, namespace)
  await expectConnected(page, namespace)
}

/**
 * Approves the connect, reloading once when the lab fails it before MetaMask
 * sees it.
 *
 * A MetaMask still busy after launch (seen on loaded CI runners) can miss the
 * lab's Solana request, and the lab shows its "Error occurred" screen. The
 * lab's own "Try again" reuses the failed page and does not recover; a reload
 * does. It is skipped while something is connected, since a reload would
 * change what that test is checking. The retry is annotated on the test.
 */
async function approveWithRetry(
  page: Page,
  metamask: MetaMask,
  namespace: Namespace,
): Promise<void> {
  const labFailure = page
    .getByText('Error occurred', { exact: true })
    .locator('..')

  try {
    return await metamask.approveConnection(labFailure)
  } catch (error) {
    if (
      !(error instanceof RequestNeverArrived) ||
      !(await nothingConnected(page))
    )
      throw error
    test.info().annotations.push({
      type: 'metamask-connect-retry',
      description: `reloaded after: ${error.message}`,
    })
  }
  await page.reload()
  await openSignInAndPickChain(page, 'MetaMask', namespace)
  await metamask.approveConnection(labFailure)
}

async function nothingConnected(page: Page): Promise<boolean> {
  const status = page.getByTestId('connector-status')
  return (await status.getAttribute('data-connected')) === 'false'
}
