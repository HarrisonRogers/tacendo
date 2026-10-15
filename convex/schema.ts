import { authTables } from "@convex-dev/auth/server";
import { defineSchema } from "convex/server";
import { billingSchema } from "./billing/schemas/billingSchema";
import { chatsSchema } from "./chats/schemas/chatsSchema";
import { guestsSchema } from "./guests/schemas/guestsSchema";
import { modelsSchema } from "./models/schemas/modelsSchema";
import { usersSchema } from "./users/schemas/usersSchema";
import { vaultsSchema } from "./vaults/schemas/vaultsSchema";

export default defineSchema({
  // Convex Auth's sessions, accounts and refresh tokens. Its default users
  // table is replaced by the one in usersSchema.
  ...authTables,
  ...usersSchema(),

  ...vaultsSchema(),
  ...chatsSchema(),
  ...billingSchema(),
  ...guestsSchema(),
  ...modelsSchema(),
});
