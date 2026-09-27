/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as chats_mutations_save from "../chats/mutations/save.js";
import type * as chats_queries_list from "../chats/queries/list.js";
import type * as chats_schemas_chatsSchema from "../chats/schemas/chatsSchema.js";
import type * as crons from "../crons.js";
import type * as http from "../http.js";
import type * as lib_access from "../lib/access.js";
import type * as lib_ciphertext from "../lib/ciphertext.js";
import type * as lib_privy from "../lib/privy.js";
import type * as lib_svix from "../lib/svix.js";
import type * as lib_userRecords from "../lib/userRecords.js";
import type * as privyWebhooks from "../privyWebhooks.js";
import type * as users from "../users.js";
import type * as vaults_lib_passkeys from "../vaults/lib/passkeys.js";
import type * as vaults_mutations_vault from "../vaults/mutations/vault.js";
import type * as vaults_queries_current from "../vaults/queries/current.js";
import type * as vaults_schemas_vaultsSchema from "../vaults/schemas/vaultsSchema.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  "chats/mutations/save": typeof chats_mutations_save;
  "chats/queries/list": typeof chats_queries_list;
  "chats/schemas/chatsSchema": typeof chats_schemas_chatsSchema;
  crons: typeof crons;
  http: typeof http;
  "lib/access": typeof lib_access;
  "lib/ciphertext": typeof lib_ciphertext;
  "lib/privy": typeof lib_privy;
  "lib/svix": typeof lib_svix;
  "lib/userRecords": typeof lib_userRecords;
  privyWebhooks: typeof privyWebhooks;
  users: typeof users;
  "vaults/lib/passkeys": typeof vaults_lib_passkeys;
  "vaults/mutations/vault": typeof vaults_mutations_vault;
  "vaults/queries/current": typeof vaults_queries_current;
  "vaults/schemas/vaultsSchema": typeof vaults_schemas_vaultsSchema;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
