import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Charges the full hold for chat requests whose server never settled them.
crons.interval(
  "settle stale billing reservations",
  { minutes: 5 },
  internal.billing.mutations.usage.sweepStale,
  {},
);

// Deletes closed chat usage rows past their 90-day retention.
crons.interval(
  "prune closed billing usage",
  { hours: 24 },
  internal.billing.mutations.usage.pruneClosed,
  {},
);

// Not scheduled yet. Uncomment to prune processed Privy webhook event IDs
// older than 7 days. Until then the table grows by one small row per event.
// crons.interval(
//   "prune processed Privy webhook events",
//   { hours: 24 },
//   internal.privyWebhooks.pruneEvents,
//   {},
// );

export default crons;
