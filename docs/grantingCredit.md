# Granting credit manually

There is no built-in way to give a user credit. Only a verified Solana payment
adds to a balance (`resolve` in `convex/billing/mutations/payments.ts`). Until
a proper grant mutation exists, testers can be given credit by editing their
billing account in the Convex dashboard.

This is a stopgap: nothing records that the credit was granted, so keep your
own note of who got what.

## Units

Every credit amount is an `int64` count of billionths of a US dollar
(`usdNanos`):

| USD   | `usdNanos`       |
| ----- | ---------------- |
| $1    | `1000000000`     |
| $5    | `5000000000`     |
| $10   | `10000000000`    |
| $25   | `25000000000`    |

In the dashboard editor, `int64` values are written with an `n` suffix, for
example `5000000000n`. A plain number is stored as a float and breaks the
billing math.

## Steps

1. **Have the tester sign in once** with their wallet so they have a `users`
   row.
2. In the Convex dashboard, pick the right deployment (dev or prod) and open
   **Data → `users`**. Find the tester by `walletAddress` and copy their
   `_id`.
3. Open **Data → `billingAccounts`** and filter by `ownerId` equal to that
   `_id`.
4. **If a row exists**, edit it:
   - Add the grant to `balanceUsdNanos`, e.g. `0n` → `5000000000n`.
   - Set `topUpBalanceUsdNanos` to the same new balance. This is the "full"
     mark of the usage bar in the credits dialog; if it is left lower than the
     balance the bar looks wrong.
   - Set `updatedAt` to the current time in milliseconds (`Date.now()`).
   - Leave `reservedUsdNanos` alone. It tracks replies currently streaming.
5. **If no row exists** (the tester has never paid), add a document:

   ```js
   {
     ownerId: "<the tester's users _id>",
     balanceUsdNanos: 5000000000n,
     reservedUsdNanos: 0n,
     topUpBalanceUsdNanos: 5000000000n,
     updatedAt: 1760400000000, // Date.now() at the time you add it
   }
   ```

6. Ask the tester to open the credits dialog. The new balance should show as
   available, and they can chat until it runs out.

## Taking credit back

Lower `balanceUsdNanos` (and `topUpBalanceUsdNanos` to match) the same way.
Do not set the balance below what is currently reserved while the tester is
mid-reply.

## Gotchas

- Edit only while the tester is idle. If a reply settles between opening the
  row and saving it, saving the values you typed can undo that charge.
- Granted credit does not show in the tester's payment history, which only
  lists on-chain payments.
- Dev and prod are separate databases. Credit granted on dev does not exist on
  prod.

## Better options for later

- **Internal `grant` mutation**: a `billingGrants` audit table plus an
  `internalMutation` that looks the user up by wallet and calls
  `adjustAccount(ctx, ownerId, { balance, topUp: true })`. Run it with
  `npx convex run` or the dashboard's "Run function" panel. Safer than
  hand-editing, and it keeps a record of every grant.
- **Redeemable invite codes**: codes with a value and a usage limit that
  testers enter on the billing screen. Worth it once there are many testers.
