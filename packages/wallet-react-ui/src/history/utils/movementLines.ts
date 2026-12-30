import type {
  TransactionHistoryApproval,
  TransactionHistoryTransaction,
  TransactionHistoryTransfer,
} from '@zerodev/wallet-data'
import {
  formatAllowance,
  formatAmount,
  formatQuantity,
  formatTokenId,
} from './toTxHistoryEntry'

/** "−3 USDC", "+ZeroDev Pass": one asset movement as the wallet saw it. */
export function transferLine(transfer: TransactionHistoryTransfer): string {
  const sign = transfer.direction === 'in' ? '+' : '−'
  switch (transfer.kind) {
    case 'token':
      return `${sign}${formatAmount(transfer.quantity, transfer.token)}`
    case 'nft': {
      const name = transfer.nft.name ?? formatTokenId(transfer.nft.tokenId)
      // The ERC-1155 amount, as on the row.
      const count =
        transfer.quantity.float > 1
          ? ` ×${formatQuantity(transfer.quantity)}`
          : ''
      return `${sign}${name}${count}`
    }
  }
}

/** A revoke is spelled three ways: a token allowance of 0, an NFT approval
 * cleared with approve(address(0), id), a cancelled collection approval. */
export function isRevoke(approval: TransactionHistoryApproval): boolean {
  switch (approval.kind) {
    case 'token':
      return approval.quantity.int === '0'
    case 'nft':
    case 'collection':
      return approval.revoked
  }
}

/** "Approved 5 USDC", "Revoked all Heroes of Valdir". */
export function approvalLine(approval: TransactionHistoryApproval): string {
  const verb = isRevoke(approval) ? 'Revoked' : 'Approved'
  switch (approval.kind) {
    case 'token':
      return `${verb} ${formatAllowance(approval.quantity, approval.token)}`
    case 'nft':
      return `${verb} ${approval.nft.name ?? formatTokenId(approval.nft.tokenId)}`
    case 'collection':
      return `${verb} all ${approval.collection.name ?? 'NFTs in a collection'}`
  }
}

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000'

/** Who the address of a line is: the label of its details row. */
export type MovementRole = 'To' | 'From' | 'Spender' | 'Operator'

export interface MovementLine {
  /** Stable within one transaction. */
  id: string
  text: string
  role: MovementRole
  /** Absent when the Data API has none (as for a cleared NFT approval), for a
   * transfer to the wallet itself, and for a mint or a burn, whose other side
   * is the zero address. */
  address?: string
}

/** Every transfer of a transaction in the response's order, then every
 * approval. Empty for a transaction that moved and approved nothing. */
export function movementLines(
  tx: TransactionHistoryTransaction,
): MovementLine[] {
  const transfers = (tx.transfers ?? []).map(
    (transfer, index): MovementLine => ({
      id: `transfer-${index}`,
      text: transferLine(transfer),
      role: transfer.direction === 'in' ? 'From' : 'To',
      ...(transfer.counterparty &&
        transfer.counterparty !== ZERO_ADDRESS && {
          address: transfer.counterparty,
        }),
    }),
  )
  const approvals = (tx.approvals ?? []).map(
    (approval, index): MovementLine => ({
      id: `approval-${index}`,
      text: approvalLine(approval),
      role: approval.kind === 'collection' ? 'Operator' : 'Spender',
      ...(approval.spender && { address: approval.spender }),
    }),
  )
  return [...transfers, ...approvals]
}
