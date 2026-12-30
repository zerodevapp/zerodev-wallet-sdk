import { type Config, getAccount } from '@wagmi/core'
import {
  type DataApiChainId,
  type TransactionHistoryResponse,
  TransactionHistoryResponseSchema,
} from '@zerodev/data-api-contract'
import type { DataApiEnvironment } from '@zerodev/data-api-stamp'
import {
  getZeroDevStore,
  getZeroDevWallet,
  NotAuthenticatedError,
} from '@zerodev/wallet-react'
import { isEmbeddedWallet, UnsupportedWalletError } from '../embeddedWallet.js'
import { InvalidDataApiResponseError } from '../errors.js'
import {
  DEFAULT_DATA_API_URL,
  requestDataApiGet,
} from '../transport/requestDataApi.js'

const TRANSACTION_HISTORY_PATH = '/v1/me/transaction-history'

/**
 * Fetch one page for the ZeroDev embedded wallet: the account its connector
 * exposes to the dapp (Kernel in 4337 mode, EOA in 7702/EOA mode). That
 * account is also the signed `X-Wallet-Address` header.
 *
 * There is no address parameter. With any other wallet connected this throws
 * `UnsupportedWalletError` before it reads the session or sends a request.
 */
export async function getTransactionHistory(
  config: Config,
  parameters: getTransactionHistory.Parameters = {},
): Promise<getTransactionHistory.ReturnType> {
  const { chainIds } = parameters
  if (chainIds?.length === 0) throw new TypeError('chainIds must not be empty')

  // The connected wallet, not the configured one: a user who switched to
  // another wallet can still have a live ZeroDev session.
  const { connector } = getAccount(config)
  if (!connector) throw new NotAuthenticatedError()
  if (!isEmbeddedWallet(connector)) throw new UnsupportedWalletError()

  const accounts = await connector.getAccounts()
  if (!accounts[0]) throw new NotAuthenticatedError()

  const store = await getZeroDevStore(connector)
  const projectId = store.getState().oauthConfig?.projectId
  if (projectId === undefined) throw new NotAuthenticatedError()
  const wallet = getZeroDevWallet(store)
  const query: Record<string, string> = {
    ...(chainIds === undefined ? {} : { chainIds: chainIds.join(',') }),
    ...(parameters.next === undefined ? {} : { next: parameters.next }),
    ...(parameters.fresh === true ? { fresh: 'true' } : {}),
  }
  const body = await requestDataApiGet({
    baseUrl: parameters.baseUrl ?? DEFAULT_DATA_API_URL,
    environment: parameters.environment ?? 'mainnet',
    path: TRANSACTION_HISTORY_PATH,
    projectId,
    query,
    stamper: wallet.client.apiKeyStamper,
    walletAddress: accounts[0],
    ...(parameters.signal === undefined ? {} : { signal: parameters.signal }),
  })

  const parsed = TransactionHistoryResponseSchema.safeParse(body)
  if (!parsed.success) throw new InvalidDataApiResponseError(parsed.error)
  return parsed.data
}

export declare namespace getTransactionHistory {
  type Parameters = {
    /** Overrides the Data API origin. Defaults to `DEFAULT_DATA_API_URL`. */
    baseUrl?: string | undefined
    chainIds?: readonly DataApiChainId[]
    environment?: DataApiEnvironment
    signal?: AbortSignal
  } & (
    | {
        next?: undefined
        /**
         * Skip the server cache for the first page. Spends one lookup from the
         * monthly budget. Requires a Data API that supports `fresh`.
         */
        fresh?: boolean
      }
    | { next: string; fresh?: false }
  )
  type ReturnType = TransactionHistoryResponse
  type ErrorType = Error
}
