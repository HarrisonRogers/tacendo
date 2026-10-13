import '@tanstack/react-start/server-only';
import { serverHmac } from './billing.server';

// The caller's address as the hosting proxy reports it. On Vercel these
// headers are set by the platform and can't be spoofed by the client.
// Elsewhere, make sure the proxy in front of the app overwrites them; if it
// doesn't, each visitor's daily quota can be dodged (the daily budget for
// free messages still caps the total).
function clientAddress(request: Request) {
  const header = request.headers.get('x-vercel-forwarded-for')
    ?? request.headers.get('x-real-ip')
    ?? request.headers.get('x-forwarded-for');
  const address = (header?.split(',')[0] ?? '').trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/%.*$/, '');
  if (!address.includes(':')) return address;
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(address);
  if (mapped) return mapped[1];
  // An IPv6 visitor usually controls a whole /64, so it counts as one.
  const [head, tail] = address.split('::');
  const headGroups = head ? head.split(':') : [];
  const tailGroups = tail ? tail.split(':') : [];
  const groups = tail === undefined
    ? headGroups
    : [...headGroups, ...Array(Math.max(0, 8 - headGroups.length - tailGroups.length)).fill('0'), ...tailGroups];
  return `${groups.slice(0, 4).map(group => (parseInt(group, 16) || 0).toString(16)).join(':')}::/64`;
}

function utcDay() {
  return new Date().toISOString().slice(0, 10);
}

// Identifies a visitor for their daily free-message quota without storing
// their address: a keyed hash of it and the day, so the value changes daily
// and can't be reversed or linked without the server secret. Never log the
// address or the hash.
export function guestClientHash(request: Request) {
  return serverHmac('guest-client/v1', `${utcDay()}\n${clientAddress(request)}`);
}
