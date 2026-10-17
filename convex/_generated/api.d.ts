/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as auth from "../auth.js";
import type * as billing_actions_payments from "../billing/actions/payments.js";
import type * as billing_lib_accounts from "../billing/lib/accounts.js";
import type * as billing_lib_cost from "../billing/lib/cost.js";
import type * as billing_lib_networks from "../billing/lib/networks.js";
import type * as billing_lib_serverSecret from "../billing/lib/serverSecret.js";
import type * as billing_lib_transfers from "../billing/lib/transfers.js";
import type * as billing_mutations_payments from "../billing/mutations/payments.js";
import type * as billing_mutations_usage from "../billing/mutations/usage.js";
import type * as billing_queries_account from "../billing/queries/account.js";
import type * as billing_queries_config from "../billing/queries/config.js";
import type * as billing_queries_payments from "../billing/queries/payments.js";
import type * as billing_schemas_billingSchema from "../billing/schemas/billingSchema.js";
import type * as chats_lib_attachments from "../chats/lib/attachments.js";
import type * as chats_lib_messages from "../chats/lib/messages.js";
import type * as chats_mutations_remove from "../chats/mutations/remove.js";
import type * as chats_mutations_save from "../chats/mutations/save.js";
import type * as chats_mutations_upload from "../chats/mutations/upload.js";
import type * as chats_queries_list from "../chats/queries/list.js";
import type * as chats_schemas_chatsSchema from "../chats/schemas/chatsSchema.js";
import type * as crons from "../crons.js";
import type * as guests_mutations_quota from "../guests/mutations/quota.js";
import type * as guests_schemas_guestsSchema from "../guests/schemas/guestsSchema.js";
import type * as http from "../http.js";
import type * as lib_access from "../lib/access.js";
import type * as lib_ciphertext from "../lib/ciphertext.js";
import type * as models_actions_refresh from "../models/actions/refresh.js";
import type * as models_lib_fetchCatalog from "../models/lib/fetchCatalog.js";
import type * as models_mutations_catalog from "../models/mutations/catalog.js";
import type * as models_queries_catalog from "../models/queries/catalog.js";
import type * as models_schemas_modelsSchema from "../models/schemas/modelsSchema.js";
import type * as users_actions_signIn from "../users/actions/signIn.js";
import type * as users_lib_modelPreference from "../users/lib/modelPreference.js";
import type * as users_lib_solanaSignIn from "../users/lib/solanaSignIn.js";
import type * as users_mutations_preferences from "../users/mutations/preferences.js";
import type * as users_mutations_signIn from "../users/mutations/signIn.js";
import type * as users_queries_current from "../users/queries/current.js";
import type * as users_schemas_usersSchema from "../users/schemas/usersSchema.js";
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
  auth: typeof auth;
  "billing/actions/payments": typeof billing_actions_payments;
  "billing/lib/accounts": typeof billing_lib_accounts;
  "billing/lib/cost": typeof billing_lib_cost;
  "billing/lib/networks": typeof billing_lib_networks;
  "billing/lib/serverSecret": typeof billing_lib_serverSecret;
  "billing/lib/transfers": typeof billing_lib_transfers;
  "billing/mutations/payments": typeof billing_mutations_payments;
  "billing/mutations/usage": typeof billing_mutations_usage;
  "billing/queries/account": typeof billing_queries_account;
  "billing/queries/config": typeof billing_queries_config;
  "billing/queries/payments": typeof billing_queries_payments;
  "billing/schemas/billingSchema": typeof billing_schemas_billingSchema;
  "chats/lib/attachments": typeof chats_lib_attachments;
  "chats/lib/messages": typeof chats_lib_messages;
  "chats/mutations/remove": typeof chats_mutations_remove;
  "chats/mutations/save": typeof chats_mutations_save;
  "chats/mutations/upload": typeof chats_mutations_upload;
  "chats/queries/list": typeof chats_queries_list;
  "chats/schemas/chatsSchema": typeof chats_schemas_chatsSchema;
  crons: typeof crons;
  "guests/mutations/quota": typeof guests_mutations_quota;
  "guests/schemas/guestsSchema": typeof guests_schemas_guestsSchema;
  http: typeof http;
  "lib/access": typeof lib_access;
  "lib/ciphertext": typeof lib_ciphertext;
  "models/actions/refresh": typeof models_actions_refresh;
  "models/lib/fetchCatalog": typeof models_lib_fetchCatalog;
  "models/mutations/catalog": typeof models_mutations_catalog;
  "models/queries/catalog": typeof models_queries_catalog;
  "models/schemas/modelsSchema": typeof models_schemas_modelsSchema;
  "users/actions/signIn": typeof users_actions_signIn;
  "users/lib/modelPreference": typeof users_lib_modelPreference;
  "users/lib/solanaSignIn": typeof users_lib_solanaSignIn;
  "users/mutations/preferences": typeof users_mutations_preferences;
  "users/mutations/signIn": typeof users_mutations_signIn;
  "users/queries/current": typeof users_queries_current;
  "users/schemas/usersSchema": typeof users_schemas_usersSchema;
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
