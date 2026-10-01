import { z } from "zod";
import {
  type BillingAsset,
  type BillingNetwork,
  isAccepted,
  networkConfig,
  tokenAddress,
} from "./networks";

export type TransferCheck =
  // Not found or not finalized yet; check again later.
  | { kind: "pending" }
  // Finalized, but it failed or moved no accepted tokens from payer to treasury.
  | { kind: "invalid" }
  | { kind: "paid"; amountBaseUnits: bigint };

type PaymentToCheck = {
  network: BillingNetwork;
  asset: BillingAsset;
  transactionId: string;
  payerAddress: string;
  recipientAddress: string;
};

async function rpc(url: string, method: string, params: unknown[]): Promise<unknown> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`RPC ${method} failed (${response.status}).`);
  const body = z
    .object({ result: z.unknown().optional(), error: z.unknown().optional() })
    .parse(await response.json());
  if (body.error !== undefined) throw new Error(`RPC ${method} returned an error.`);
  return body.result ?? null;
}

const solanaTokenBalance = z.object({
  mint: z.string(),
  owner: z.string().optional(),
  uiTokenAmount: z.object({ amount: z.string() }),
});

const solanaTransaction = z.object({
  meta: z
    .object({
      err: z.unknown(),
      preTokenBalances: z.array(solanaTokenBalance).nullish(),
      postTokenBalances: z.array(solanaTokenBalance).nullish(),
    })
    .nullable(),
});

// Uses finalized token balance changes, so plain and checked transfers,
// inner instructions and new token accounts are all handled. The payer's
// balance can only drop with their signature (or a delegate they approved).
async function checkSolana(
  payment: PaymentToCheck,
  rpcUrl: string,
  mint: string,
): Promise<TransferCheck> {
  const result = await rpc(rpcUrl, "getTransaction", [
    payment.transactionId,
    { commitment: "finalized", encoding: "jsonParsed", maxSupportedTransactionVersion: 0 },
  ]);
  if (result === null) return { kind: "pending" };
  const { meta } = solanaTransaction.parse(result);
  if (!meta || meta.err !== null) return { kind: "invalid" };

  const change = (owner: string) => {
    const sum = (balances: z.infer<typeof solanaTokenBalance>[] | null | undefined) =>
      (balances ?? [])
        .filter((balance) => balance.mint === mint && balance.owner === owner)
        .reduce((total, balance) => total + BigInt(balance.uiTokenAmount.amount), 0n);
    return sum(meta.postTokenBalances) - sum(meta.preTokenBalances);
  };

  const received = change(payment.recipientAddress);
  const sent = -change(payment.payerAddress);
  if (received <= 0n || sent < received) return { kind: "invalid" };
  return { kind: "paid", amountBaseUnits: received };
}

export async function checkTransfer(payment: PaymentToCheck): Promise<TransferCheck> {
  // Re-checked here in case the deployment's mode changed after submission.
  const token = tokenAddress(payment.network, payment.asset);
  if (!token || !isAccepted(payment.network, payment.asset)) return { kind: "invalid" };
  if (payment.payerAddress === payment.recipientAddress) return { kind: "invalid" };
  const { rpcUrl } = networkConfig();
  return await checkSolana(payment, rpcUrl, token);
}
