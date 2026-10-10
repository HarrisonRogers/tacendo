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

// Deletes attachment uploads never saved with a message.
crons.interval(
  "expire unsaved chat uploads",
  { minutes: 15 },
  internal.chats.mutations.upload.expireUploads,
  {},
);

// Deletes used sign-in nonces once their challenge has expired.
crons.interval(
  "prune used sign-in nonces",
  { hours: 1 },
  internal.users.mutations.signIn.pruneNonces,
  {},
);

export default crons;
