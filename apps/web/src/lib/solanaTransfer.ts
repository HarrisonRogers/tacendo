import {
  address,
  appendTransactionMessageInstructions,
  blockhash,
  compileTransaction,
  createNoopSigner,
  createTransactionMessage,
  getTransactionEncoder,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
} from '@solana/kit'
import {
  findAssociatedTokenPda,
  getCreateAssociatedTokenIdempotentInstruction,
  getTransferCheckedInstruction,
  TOKEN_PROGRAM_ADDRESS,
} from '@solana-program/token'
import type { BillingNetworkConfig } from './billing'

// The payer's balance and a recent blockhash, read on the server by
// billing.actions.payments.prepare (Solana's public mainnet RPC refuses
// browser requests).
export type TransferInputs = {
  balanceBaseUnits: bigint
  blockhash: string
  lastValidBlockHeight: bigint
}

// A failure with a message that's safe to show as-is.
export class TransferError extends Error {}

// Builds an unsigned transfer of `amount` base units from the payer's token
// account to the treasury's, for the wallet to sign and send. Creates the
// treasury's token account if it doesn't exist yet, at the payer's expense.
export async function buildTokenTransfer({ network, token, payer, amount, prepare }: {
  network: BillingNetworkConfig
  token: BillingNetworkConfig['tokens'][number]
  payer: string
  amount: bigint
  // Fetches the transfer's inputs for the payer's token account.
  prepare: (sourceAccount: string) => Promise<TransferInputs>
}) {
  const mint = address(token.address)
  const owner = address(payer)
  const treasury = address(network.treasury)
  const [[source], [destination]] = await Promise.all([
    findAssociatedTokenPda({ owner, mint, tokenProgram: TOKEN_PROGRAM_ADDRESS }),
    findAssociatedTokenPda({ owner: treasury, mint, tokenProgram: TOKEN_PROGRAM_ADDRESS }),
  ])

  const inputs = await prepare(source)
  if (inputs.balanceBaseUnits < amount) {
    throw new TransferError(`This wallet doesn’t have enough ${token.asset} for that amount.`)
  }

  // The wallet signs as fee payer and token owner when it sends.
  const signer = createNoopSigner(owner)
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    tx => setTransactionMessageFeePayerSigner(signer, tx),
    tx => setTransactionMessageLifetimeUsingBlockhash({
      blockhash: blockhash(inputs.blockhash),
      lastValidBlockHeight: inputs.lastValidBlockHeight,
    }, tx),
    tx => appendTransactionMessageInstructions([
      getCreateAssociatedTokenIdempotentInstruction({ payer: signer, ata: destination, owner: treasury, mint }),
      getTransferCheckedInstruction({ source, mint, destination, authority: signer, amount, decimals: token.decimals }),
    ], tx),
  )
  return new Uint8Array(getTransactionEncoder().encode(compileTransaction(message)))
}
