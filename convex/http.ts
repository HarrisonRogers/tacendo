import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";
import { httpAction } from "./_generated/server";
import { MAX_ATTACHMENT_BYTES, MIN_ATTACHMENT_BYTES } from "./chats/lib/attachments";
import { eligibleWallet, fetchPrivyProfile } from "./lib/privy";
import { verifySvixSignature } from "./lib/svix";

const http = httpRouter();

type AffectedUsers = { deleted: string[]; reconcile: string[] };

function userId(value: unknown) {
  if (!value || typeof value !== "object") return null;
  const id = (value as { id?: unknown }).id;
  return typeof id === "string" && id ? id : null;
}

// Which users an event touches. Event data is only used to find the users;
// their state is re-read from Privy so stale or out-of-order events are safe.
function affectedUsers(event: unknown): AffectedUsers | "ignored" | "invalid" {
  if (!event || typeof event !== "object") return "invalid";
  const payload = event as Record<string, unknown>;
  switch (payload.type) {
    case "user.deleted": {
      const id = userId(payload.user);
      return id ? { deleted: [id], reconcile: [] } : "invalid";
    }
    case "user.transferred_account": {
      const from = userId(payload.fromUser);
      const to = userId(payload.toUser);
      if (!from || !to) return "invalid";
      return payload.deletedUser === true
        ? { deleted: [from], reconcile: [to] }
        : { deleted: [], reconcile: [from, to] };
    }
    case "user.linked_account":
    case "user.unlinked_account":
    case "user.updated_account": {
      const id = userId(payload.user);
      return id ? { deleted: [], reconcile: [id] } : "invalid";
    }
    default:
      return typeof payload.type === "string" ? "ignored" : "invalid";
  }
}

function text(body: string, status: number, headers: Record<string, string> = {}) {
  return new Response(body, { status, headers: { ...headers, "Content-Type": "text/plain" } });
}

// The browser uploads from the app's origin. Requests authenticate with a
// bearer token, not cookies, so allowing any origin grants nothing extra.
const UPLOAD_CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
  "Access-Control-Max-Age": "86400",
};

http.route({
  path: "/chats/attachments",
  method: "OPTIONS",
  handler: httpAction(async () => new Response(null, { status: 204, headers: UPLOAD_CORS })),
});

// Stores one encrypted attachment for the signed-in user and returns its
// storage ID, which saveMessage (convex/chats/mutations/save.ts) accepts only
// from the same user. The body is ciphertext; it's never read here.
http.route({
  path: "/chats/attachments",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    if (!(await ctx.auth.getUserIdentity())) return text("Unauthorized", 401, UPLOAD_CORS);
    if (Number(request.headers.get("Content-Length")) > MAX_ATTACHMENT_BYTES) {
      return text("Too large", 413, UPLOAD_CORS);
    }
    const blob = await request.blob();
    if (blob.size < MIN_ATTACHMENT_BYTES || blob.size > MAX_ATTACHMENT_BYTES) {
      return text("Invalid size", 413, UPLOAD_CORS);
    }

    const storageId = await ctx.storage.store(blob);
    let result: "recorded" | "forbidden" | "tooMany";
    try {
      result = await ctx.runMutation(internal.chats.mutations.upload.recordUpload, { storageId });
    } catch (error) {
      await ctx.storage.delete(storageId);
      throw error;
    }
    if (result !== "recorded") {
      await ctx.storage.delete(storageId);
      return result === "tooMany"
        ? text("Too many pending uploads", 429, UPLOAD_CORS)
        : text("Forbidden", 403, UPLOAD_CORS);
    }
    return new Response(JSON.stringify({ storageId }), {
      status: 200,
      headers: { ...UPLOAD_CORS, "Content-Type": "application/json" },
    });
  }),
});

http.route({
  path: "/privy/webhook",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const secret = process.env.PRIVY_WEBHOOK_SECRET;
    if (!secret) return text("Webhook not configured", 500);

    // Verify the raw body before trusting anything in it.
    const body = await request.text();
    const id = request.headers.get("svix-id");
    const timestamp = request.headers.get("svix-timestamp");
    const signatureHeader = request.headers.get("svix-signature");
    if (
      !id ||
      !timestamp ||
      !signatureHeader ||
      !(await verifySvixSignature({ secret, id, timestamp, signatureHeader, body }))
    ) {
      return text("Invalid signature", 401);
    }

    let event: unknown;
    try {
      event = JSON.parse(body);
    } catch {
      return text("Invalid payload", 400);
    }
    const affected = affectedUsers(event);
    if (affected === "invalid") return text("Invalid payload", 400);
    if (affected === "ignored") return text("Ignored", 200);

    if (await ctx.runQuery(internal.privyWebhooks.isProcessed, { eventId: id })) {
      return text("Already processed", 200);
    }

    // A failed Privy lookup returns 500 so the delivery is retried.
    try {
      const profiles = await Promise.all(
        affected.reconcile.map(async (privyUserId) => {
          const fetchedAt = Date.now();
          const profile = await fetchPrivyProfile(privyUserId);
          return {
            privyUserId,
            found: profile.found,
            walletAddress: eligibleWallet(profile),
            fetchedAt,
          };
        }),
      );
      await ctx.runMutation(internal.privyWebhooks.apply, {
        eventId: id,
        deletedPrivyUserIds: affected.deleted,
        profiles,
      });
    } catch {
      return text("Temporary failure", 500);
    }
    return text("OK", 200);
  }),
});

export default http;
