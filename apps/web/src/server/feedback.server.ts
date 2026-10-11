import '@tanstack/react-start/server-only'
import { getRequest } from '@tanstack/react-start/server'
import { verifySession } from './auth.server'
import { bugReportAreas, type BugReport } from '../lib/bugReport'
import { legalContactEmail } from '../lib/legal'
import type { SupportRequest } from '../lib/support'

const RESEND_URL = 'https://api.resend.com/emails'
const SEND_TIMEOUT_MS = 10_000

export type FeedbackResult = { ok: true } | { ok: false; message: string }

type Email = {
  subject: string
  text: string
  replyTo?: string
}

// Sends a message to the support inbox through Resend's HTTP API. The inbox
// address forwards through Cloudflare Email Routing.
// Never log the message or the sender's address.
async function sendToSupportInbox({ subject, text, replyTo }: Email): Promise<FeedbackResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim()
  const from = process.env.SUPPORT_EMAIL_FROM?.trim()
  if (!apiKey || !from) {
    return { ok: false, message: `Messages can’t be sent right now. Email us at ${legalContactEmail} instead.` }
  }
  const to = process.env.SUPPORT_EMAIL_TO?.trim() || legalContactEmail

  try {
    const response = await fetch(RESEND_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from,
        to: [to],
        // Keep user text on one line so it can't break the subject header.
        subject: subject.replace(/\s+/g, ' '),
        text,
        ...(replyTo ? { reply_to: replyTo } : {}),
      }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    })
    if (response.ok) return { ok: true }
  } catch {
    // Fall through to the generic failure.
  }
  return { ok: false, message: 'Your message couldn’t be sent. Please try again in a moment.' }
}

// Bug reports come from the signed-in workspace. They carry no account
// details, only what the user typed.
export async function sendBugReport(report: BugReport): Promise<FeedbackResult> {
  const session = await verifySession(getRequest())
  if (!session.ok) return { ok: false, message: session.message }

  const area = bugReportAreas.find(item => item.value === report.area)?.label ?? report.area
  return sendToSupportInbox({
    subject: `Bug Reported: ${report.summary}`,
    text: `Area: ${area}\nSummary: ${report.summary}\n\nWhat happened:\n${report.details}\n`,
  })
}

// The support page is public, so people who can't sign in can still reach us.
export async function sendSupportRequest(request: SupportRequest): Promise<FeedbackResult> {
  // Pretend success to bots that filled the hidden field.
  if (request.website) return { ok: true }

  return sendToSupportInbox({
    subject: `Support Wanted: ${request.subject}`,
    text: `From: ${request.email}\nSubject: ${request.subject}\n\n${request.message}\n`,
    replyTo: request.email,
  })
}
