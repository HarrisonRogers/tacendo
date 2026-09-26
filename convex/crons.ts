import { cronJobs } from "convex/server";

const crons = cronJobs();

// Not scheduled yet. Uncomment to prune processed Privy webhook event IDs
// older than 7 days. Until then the table grows by one small row per event.
// crons.interval(
//   "prune processed Privy webhook events",
//   { hours: 24 },
//   internal.privyWebhooks.pruneEvents,
//   {},
// );

export default crons;
