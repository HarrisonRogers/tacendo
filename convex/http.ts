import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";
import { httpAction } from "./_generated/server";
import { auth } from "./auth";
import { MAX_ATTACHMENT_BYTES, MIN_ATTACHMENT_BYTES } from "./chats/lib/attachments";

const http = httpRouter();

// OpenID configuration and JWKS that auth.config.ts verifies tokens against.
auth.addHttpRoutes(http);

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

export default http;
