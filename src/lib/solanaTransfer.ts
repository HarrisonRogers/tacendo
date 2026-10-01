import {
  address,
  appendTransactionMessageInstructions,
  compileTransaction,
  createNoopSigner,
  createSolanaRpc,
  createTransactionMessage,
  getTransactionEncoder,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
} from '@solana/kit'
import {
  fetchMaybeToken,
  findAssociatedTokenPda,
  getCreateAssociatedTokenIdempotentInstruction,
  getTransferCheckedInstruction,
  TOKEN_PROGRAM_ADDRESS,
} from '@solana-program/token'
import type { SolanaNetworkConfig } from './billing'

const PUBLIC_RPC_URLS: Record<SolanaNetworkConfig['network'], string> = {
  'solana:mainnet': 'https://api.mainnet-beta.solana.com',
  'solana:devnet': 'https://api.devnet.solana.com',
}

// Browser RPC for building transfers. Must point at the same cluster as the
// Convex deployment's billing mode; the public endpoints are rate-limited.
function rpcUrl(network: SolanaNetworkConfig['network']) {
  return (import.meta.env.VITE_SOLANA_RPC_URL as string | undefined)?.trim() || PUBLIC_RPC_URLS[network]
}

// A failure with a message that's safe to show as-is.
export class TransferError extends Error {}

// Builds an unsigned transfer of `amount` base units from the payer's token
// account to the treasury's, for the wallet to sign and send. Creates the
// treasury's token account if it doesn't exist yet, at the payer's expense.
export async function buildTokenTransfer({ network, token, payer, amount }: {
  network: SolanaNetworkConfig
  token: SolanaNetworkConfig['tokens'][number]
  payer: string
  amount: bigint
}) {
  const rpc = createSolanaRpc(rpcUrl(network.network))
  const mint = address(token.address)
  const owner = address(payer)
  const treasury = address(network.treasury)
  const [[source], [destination]] = await Promise.all([
    findAssociatedTokenPda({ owner, mint, tokenProgram: TOKEN_PROGRAM_ADDRESS }),
    findAssociatedTokenPda({ owner: treasury, mint, tokenProgram: TOKEN_PROGRAM_ADDRESS }),
  ])

  const [account, latest] = await Promise.all([
    fetchMaybeToken(rpc, source),
    rpc.getLatestBlockhash({ commitment: 'confirmed' }).send(),
  ]).catch(() => {
    throw new TransferError('Couldn’t reach the Solana network. Please retry.')
  })
  if ((account.exists ? account.data.amount : 0n) < amount) {
    throw new TransferError(`This wallet doesn’t have enough ${token.asset} for that amount.`)
  }

  // The wallet signs as fee payer and token owner when it sends.
  const signer = createNoopSigner(owner)
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    tx => setTransactionMessageFeePayerSigner(signer, tx),
    tx => setTransactionMessageLifetimeUsingBlockhash(latest.value, tx),
    tx => appendTransactionMessageInstructions([
      getCreateAssociatedTokenIdempotentInstruction({ payer: signer, ata: destination, owner: treasury, mint }),
      getTransferCheckedInstruction({ source, mint, destination, authority: signer, amount, decimals: token.decimals }),
    ], tx),
  )
  return new Uint8Array(getTransactionEncoder().encode(compileTransaction(message)))
}
