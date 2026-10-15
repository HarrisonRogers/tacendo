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

// Deletes free-message quota rows once their day has passed.
crons.interval(
  "prune guest quotas",
  { hours: 1 },
  internal.guests.mutations.quota.prune,
  {},
);

// Deletes used sign-in nonces once their challenge has expired.
crons.interval(
  "prune used sign-in nonces",
  { hours: 1 },
  internal.users.mutations.signIn.pruneNonces,
  {},
);

// Refreshes the chat model catalog from the provider, so the app never
// fetches it per page load. Hourly keeps billing prices close to the
// provider's.
crons.interval(
  "refresh model catalog",
  { hours: 1 },
  internal.models.actions.refresh.run,
  {},
);

export default crons;
