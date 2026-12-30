/** Data API features work only for the ZeroDev embedded wallet, whose address KMS manages. */
export class UnsupportedWalletError extends Error {
  override name = 'UnsupportedWalletError'
  constructor() {
    super(
      'Data API features are available only for the ZeroDev embedded wallet.',
    )
  }
}

export function isEmbeddedWallet(
  connector: { id: string } | undefined,
): boolean {
  return connector?.id === 'zerodev-wallet'
}
