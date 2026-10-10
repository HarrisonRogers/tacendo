import posthog, { type CaptureResult, type Properties } from 'posthog-js'
import { ConvexError } from 'convex/values'

// Product analytics, feature flags and error tracking through PostHog. Only
// pageviews, errors and events we capture explicitly are sent: autocapture,
// session replay, heatmaps and surveys stay off so chat content on the page is
// never collected. Every event is scrubbed before it leaves the browser.

const KEY = (import.meta.env.VITE_POSTHOG_KEY as string | undefined)?.trim()
const HOST = (import.meta.env.VITE_POSTHOG_HOST as string | undefined)?.trim() || 'https://us.i.posthog.com'

let started = false

// Query strings and fragments can hold a prompt (/chat?prompt=) or sign-in
// keys (/mobile-auth?key=), and some path segments are identifiers or secrets.
function sanitizePath(path: string) {
  return path
    .replace(/^\/chat\/[^/]+/, '/chat/:chatId')
    .replace(/^\/preview\/[^/]+/, '/preview/:code')
}

export function sanitizeUrl(value: string) {
  try {
    const url = new URL(value)
    return url.origin + sanitizePath(url.pathname)
  } catch {
    return sanitizePath(value.split(/[?#]/)[0])
  }
}

const URL_IN_TEXT = /https?:\/\/[^\s"'<>()]+/g
const URL_KEY = /(url|pathname|referrer)$/i

// Sanitizes URL properties ($current_url, $pathname, $referrer and their
// $initial_ variants) and any URL inside other strings, such as stack frames
// and error messages.
function scrub(value: unknown, key = ''): unknown {
  if (typeof value === 'string') {
    return URL_KEY.test(key) ? sanitizeUrl(value) : value.replace(URL_IN_TEXT, sanitizeUrl)
  }
  if (Array.isArray(value)) return value.map(item => scrub(item))
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, scrub(item, name)]))
  }
  return value
}

function scrubEvent(event: CaptureResult | null): CaptureResult | null {
  if (!event) return null
  return {
    ...event,
    properties: scrub(event.properties) as Properties,
    $set: event.$set && scrub(event.$set) as Properties,
    $set_once: event.$set_once && scrub(event.$set_once) as Properties,
  }
}

export function initAnalytics() {
  if (started || !KEY || typeof window === 'undefined') return
  started = true
  posthog.init(KEY, {
    api_host: HOST,
    defaults: '2026-08-30',
    // Anonymous visitors don't get person profiles until they sign in.
    person_profiles: 'identified_only',
    persistence: 'localStorage',
    respect_dnt: true,
    capture_pageview: 'history_change',
    capture_pageleave: true,
    autocapture: false,
    rageclick: false,
    capture_dead_clicks: false,
    capture_heatmaps: false,
    capture_performance: false,
    disable_session_recording: true,
    disable_surveys: true,
    disable_web_experiments: true,
    disable_product_tours: true,
    disable_conversations: true,
    mask_personal_data_properties: true,
    // Console errors can include arbitrary logged values, so only thrown errors.
    capture_exceptions: {
      capture_unhandled_errors: true,
      capture_unhandled_rejections: true,
      capture_console_errors: false,
    },
    before_send: scrubEvent,
  })
}

// Child effects run before the root's, so each helper starts PostHog itself.
// Users are identified by their Convex user ID only, never a wallet address.
export function identifyUser(userId: string) {
  initAnalytics()
  if (started) posthog.identify(userId)
}

export function resetAnalytics() {
  initAnalytics()
  if (started) posthog.reset()
}

// Failures the user chose, or that come with a message written for them, are
// expected rather than bugs: a rejected wallet request, a cancelled passkey
// prompt, or a ConvexError such as insufficient credit.
function isExpectedError(error: unknown) {
  if (error instanceof ConvexError && typeof error.data === 'string') return true
  if (error instanceof Error && (error.name === 'AbortError' || error.name === 'NotAllowedError')) return true
  // EIP-1193 and WalletConnect codes for a request the user rejected.
  const code = (error as { code?: unknown } | null | undefined)?.code
  if (code === 4001 || code === 5000) return true
  const message = error instanceof Error ? error.message : String((error as { message?: unknown } | null | undefined)?.message ?? error)
  return /\b(rejected|denied|declined|cancell?ed)\b/i.test(message)
}

// Sends only the name, message and stack. Errors can carry request bodies (the
// AI SDK's APICallError holds the prompt), response bodies or ConvexError data.
function reportable(error: unknown) {
  if (!(error instanceof Error)) {
    const message = (error as { message?: unknown } | null | undefined)?.message
    return new Error(typeof message === 'string' ? message : typeof error === 'string' ? error : 'Non-error value thrown')
  }
  const copy = new Error(error.message)
  copy.name = error.name
  copy.stack = error.stack
  return copy
}

// `area` names the flow that failed (sign_in, payment_send, chat, ...) so
// errors can be filtered by it in PostHog.
export function captureError(error: unknown, area?: string) {
  if (isExpectedError(error)) return
  initAnalytics()
  if (started) posthog.captureException(reportable(error), area ? { area } : undefined)
}
