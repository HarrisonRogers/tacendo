import '@tanstack/react-start/server-only'
import { createHash, timingSafeEqual } from 'node:crypto'
import { readWorkspaceInfo } from './site.server'

// Dev-only UI preview that skips wallet sign-in. It grants no server access:
// /api/chat and Convex still require a real wallet session.
function previewSecrets() {
  if (!import.meta.env.DEV) return null
  const code = process.env.PREVIEW_ROUTE_CODE?.trim()
  const password = process.env.PREVIEW_PASSWORD?.trim()
  if (!code || !password) return null
  return { code, password }
}

// Hash first so the comparison is constant-time regardless of input length.
function matches(input: string, expected: string) {
  const digest = (value: string) => createHash('sha256').update(value).digest()
  return timingSafeEqual(digest(input), digest(expected))
}

export function isPreviewCode(code: string) {
  const secrets = previewSecrets()
  return Boolean(secrets && matches(code, secrets.code))
}

export function unlockPreview(code: string, password: string) {
  const secrets = previewSecrets()
  if (!secrets) return null
  // Evaluate both so a wrong code and a wrong password take the same time.
  const codeOk = matches(code, secrets.code)
  const passwordOk = matches(password, secrets.password)
  return codeOk && passwordOk ? readWorkspaceInfo() : null
}
