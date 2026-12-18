import type { WalletAccount } from '@wallet-standard/base'
import { describe, expect, it, vi } from 'vitest'
import { buildSolanaSigning, SolanaFeatureUnsupportedError } from './signing'
import type { SolanaConnection, SolanaStandardWallet } from './types'

const account: WalletAccount = {
  address: '7S3P4HxJpyyigGzodYwHtCxZyUQe9JiBMHyRWXArAaKv',
  publicKey: new Uint8Array(32).fill(1),
  chains: ['solana:mainnet', 'solana:devnet'],
  features: [
    'solana:signMessage',
    'solana:signTransaction',
    'solana:signAndSendTransaction',
  ],
}

function connectionWith(
  features: Record<string, unknown>,
  connectedAccount: WalletAccount = account,
): SolanaConnection {
  const wallet = {
    version: '1.0.0',
    name: 'Phantom',
    icon: 'data:image/svg+xml;base64,',
    chains: ['solana:mainnet'],
    accounts: [connectedAccount],
    features: {
      'standard:connect': {
        version: '1.0.0',
        connect: async () => ({ accounts: [connectedAccount] }),
      },
      ...features,
    },
  } as unknown as SolanaStandardWallet
  return {
    source: 'standard',
    wallet,
    account: connectedAccount,
    address: connectedAccount.address,
    publicKey: new Uint8Array(connectedAccount.publicKey),
    chains: ['solana:mainnet', 'solana:devnet'],
  }
}

/** The rejection of `promise` as a `SolanaFeatureUnsupportedError`. */
async function unsupported(promise: Promise<unknown>) {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  )
  expect(error).toBeInstanceOf(SolanaFeatureUnsupportedError)
  return error as SolanaFeatureUnsupportedError
}

describe('buildSolanaSigning', () => {
  it('declares nothing and rejects every call without a connection', async () => {
    const signing = buildSolanaSigning(null)
    expect(signing.features).toEqual([])
    const error = await unsupported(signing.signMessage(new Uint8Array([1])))
    expect(error.reason).toBe('disconnected')
    expect(error.feature).toBe('solana:signMessage')
    expect(error.message).toMatch(/No Solana wallet is connected/)
    for (const call of [
      signing.signTransaction(new Uint8Array([1])),
      signing.signAllTransactions([new Uint8Array([1])]),
      signing.signAndSendTransaction(new Uint8Array([1])),
    ]) {
      expect((await unsupported(call)).reason).toBe('disconnected')
    }
  })

  it('wraps the wallet signing features with the connected account', async () => {
    const signMessage = vi.fn(async () => [
      { signature: new Uint8Array([9]), signedMessage: new Uint8Array([1]) },
    ])
    const signTransaction = vi.fn(async () => [
      { signedTransaction: new Uint8Array([2, 2]) },
    ])
    const signAndSendTransaction = vi.fn(async () => [
      { signature: new Uint8Array([3]) },
    ])
    const signing = buildSolanaSigning(
      connectionWith({
        'solana:signMessage': { version: '1.1.0', signMessage },
        'solana:signTransaction': {
          version: '1.0.0',
          supportedTransactionVersions: ['legacy', 0],
          signTransaction,
        },
        'solana:signAndSendTransaction': {
          version: '1.0.0',
          supportedTransactionVersions: ['legacy', 0],
          signAndSendTransaction,
        },
      }),
    )
    expect(signing.features).toEqual([
      'solana:signMessage',
      'solana:signTransaction',
      'solana:signAndSendTransaction',
    ])

    const message = new Uint8Array([104, 105])
    await expect(signing.signMessage(message)).resolves.toEqual({
      signature: new Uint8Array([9]),
      signedMessage: new Uint8Array([1]),
    })
    expect(signMessage).toHaveBeenCalledWith({ account, message })

    const tx = new Uint8Array([7])
    await expect(signing.signTransaction(tx)).resolves.toEqual(
      new Uint8Array([2, 2]),
    )
    expect(signTransaction).toHaveBeenCalledWith({
      account,
      transaction: tx,
      chain: 'solana:mainnet',
    })

    await signing.signAndSendTransaction(tx, 'solana:devnet', {
      skipPreflight: true,
    })
    expect(signAndSendTransaction).toHaveBeenCalledWith({
      account,
      transaction: tx,
      chain: 'solana:devnet',
      options: { skipPreflight: true },
    })
  })

  describe('signAllTransactions', () => {
    const feature = () => {
      const signTransaction = vi.fn(
        async (...inputs: { transaction: Uint8Array }[]) =>
          inputs.map(({ transaction }) => ({
            signedTransaction: new Uint8Array([...transaction, 0xff]),
          })),
      )
      return {
        signTransaction,
        signing: buildSolanaSigning(
          connectionWith({
            'solana:signTransaction': { version: '1.0.0', signTransaction },
          }),
        ),
      }
    }

    it('passes every transaction to one signTransaction call, in order', async () => {
      const { signTransaction, signing } = feature()
      const txs = [
        new Uint8Array([1]),
        new Uint8Array([2]),
        new Uint8Array([3]),
      ]
      await expect(
        signing.signAllTransactions(txs, 'solana:devnet'),
      ).resolves.toEqual([
        new Uint8Array([1, 0xff]),
        new Uint8Array([2, 0xff]),
        new Uint8Array([3, 0xff]),
      ])
      expect(signTransaction).toHaveBeenCalledTimes(1)
      expect(signTransaction).toHaveBeenCalledWith(
        { account, transaction: txs[0], chain: 'solana:devnet' },
        { account, transaction: txs[1], chain: 'solana:devnet' },
        { account, transaction: txs[2], chain: 'solana:devnet' },
      )
    })

    it('defaults every input to the account first chain', async () => {
      const { signTransaction, signing } = feature()
      await signing.signAllTransactions([new Uint8Array([1])])
      expect(signTransaction).toHaveBeenCalledWith({
        account,
        transaction: new Uint8Array([1]),
        chain: 'solana:mainnet',
      })
    })

    it('signs nothing for an empty list', async () => {
      const { signTransaction, signing } = feature()
      await expect(signing.signAllTransactions([])).resolves.toEqual([])
      expect(signTransaction).not.toHaveBeenCalled()
    })

    it('refuses a wallet answer that is short', async () => {
      const signTransaction = vi.fn(async () => [
        { signedTransaction: new Uint8Array([1]) },
      ])
      const signing = buildSolanaSigning(
        connectionWith({
          'solana:signTransaction': { version: '1.0.0', signTransaction },
        }),
      )
      await expect(
        signing.signAllTransactions([new Uint8Array([1]), new Uint8Array([2])]),
      ).rejects.toThrow('returned 1 of 2 transactions')
    })

    it('rejects alongside signTransaction when the feature is missing', async () => {
      const signing = buildSolanaSigning(connectionWith({}))
      expect(signing.features).not.toContain('solana:signTransaction')
      const error = await unsupported(
        signing.signAllTransactions([new Uint8Array([1])]),
      )
      expect(error.feature).toBe('solana:signTransaction')
      expect(error.reason).toBe('wallet')
    })
  })

  describe('chain', () => {
    const feature = () => {
      const signTransaction = vi.fn(async () => [
        { signedTransaction: new Uint8Array([1]) },
      ])
      const connection = connectionWith({
        'solana:signTransaction': { version: '1.0.0', signTransaction },
      })
      return { signTransaction, connection }
    }

    it('defaults every call to the app chain when one is given', async () => {
      const { signTransaction, connection } = feature()
      const signing = buildSolanaSigning(connection, 'solana:devnet')
      await signing.signTransaction(new Uint8Array([1]))
      expect(signTransaction).toHaveBeenCalledWith(
        expect.objectContaining({ chain: 'solana:devnet' }),
      )
      await signing.signTransaction(new Uint8Array([1]), 'solana:mainnet')
      expect(signTransaction).toHaveBeenLastCalledWith(
        expect.objectContaining({ chain: 'solana:mainnet' }),
      )
    })

    it('rejects a chain the connected account does not list, before the wallet is asked', async () => {
      const { signTransaction, connection } = feature()
      const signing = buildSolanaSigning(connection, 'solana:testnet')
      await expect(
        signing.signTransaction(new Uint8Array([1])),
      ).rejects.toThrow(
        'The connected Phantom account is not available on solana:testnet (it lists solana:mainnet, solana:devnet)',
      )
      await expect(
        signing.signAllTransactions([new Uint8Array([1])], 'solana:testnet'),
      ).rejects.toThrow('not available on solana:testnet')
      expect(signTransaction).not.toHaveBeenCalled()
    })
  })

  it('rejects, naming the wallet, for features the wallet lacks', async () => {
    const signing = buildSolanaSigning(connectionWith({}))
    expect(signing.features).toEqual([])
    const error = await unsupported(signing.signMessage(new Uint8Array([1])))
    expect(error.reason).toBe('wallet')
    expect(error.message).toBe('Phantom does not support solana:signMessage')
    expect(
      (await unsupported(signing.signAndSendTransaction(new Uint8Array([1]))))
        .feature,
    ).toBe('solana:signAndSendTransaction')
  })

  it('rejects for features the connected account lacks, without calling the wallet', async () => {
    // The wallet signs transactions, but this account (hardware, say) only
    // signs messages.
    const signTransaction = vi.fn()
    const signing = buildSolanaSigning(
      connectionWith(
        {
          'solana:signMessage': { version: '1.0.0', signMessage: vi.fn() },
          'solana:signTransaction': { version: '1.0.0', signTransaction },
        },
        { ...account, features: ['solana:signMessage'] },
      ),
    )
    expect(signing.features).toEqual(['solana:signMessage'])
    const error = await unsupported(
      signing.signTransaction(new Uint8Array([1])),
    )
    expect(error.reason).toBe('account')
    expect(error.message).toBe(
      'The connected Phantom account does not support solana:signTransaction',
    )
    expect(signTransaction).not.toHaveBeenCalled()
  })
})
