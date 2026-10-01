import { ConvexError } from "convex/values";

// Chat metering is called by the app server, never by browsers. The shared
// secret proves the caller, so a user cannot settle their own usage for less.
// Set the same BILLING_SERVER_SECRET (32+ random characters) on Convex and the
// app server.
export function assertServerSecret(provided: string) {
  const expected = process.env.BILLING_SERVER_SECRET;
  if (!expected || expected.length < 32) {
    throw new Error("BILLING_SERVER_SECRET must be set on Convex (32+ characters).");
  }
  // Constant-time comparison.
  let diff = provided.length ^ expected.length;
  for (let i = 0; i < expected.length; i++) {
    diff |= expected.charCodeAt(i) ^ (provided.charCodeAt(i) || 0);
  }
  if (diff !== 0) throw new ConvexError("Unauthorized.");
}
