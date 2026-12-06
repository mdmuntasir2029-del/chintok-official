// Small HTTP helpers for the Vercel Node functions: JSON replies, cookies, request checks.

export class HttpError extends Error {
  constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; }
}

export function send(res, status, body, headers = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (!('Cache-Control' in headers)) res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end(JSON.stringify(body));
}

export function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('='); if (i < 0) continue;
    const k = part.slice(0, i).trim(); if (!k) continue;
    try { out[k] = decodeURIComponent(part.slice(i + 1).trim()); } catch { /* ignore a malformed cookie */ }
  }
  return out;
}

const isLocal = req => /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(String(req.headers.host || ''));

/** Session cookies: httpOnly (scripts cannot read them), Secure, SameSite=Strict, sent only to /api. */
export function cookie(req, name, value, maxAgeSeconds) {
  const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/api', 'HttpOnly', 'SameSite=Strict', `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`];
  if (!isLocal(req)) parts.push('Secure');
  return parts.join('; ');
}

export function addCookies(res, list) {
  const prev = res.getHeader('Set-Cookie');
  res.setHeader('Set-Cookie', [].concat(prev || [], list));
}

/** Read a JSON body (Vercel parses it already for application/json; this also covers raw streams). */
export async function readBody(req, limit = 256 * 1024) {
  if (req.body !== undefined && req.body !== null && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
  let raw = typeof req.body === 'string' ? req.body : Buffer.isBuffer(req.body) ? req.body.toString('utf8') : null;
  if (raw === null) {
    raw = '';
    for await (const chunk of req) { raw += chunk; if (raw.length > limit) throw new HttpError(413, 'Request too large'); }
  }
  if (raw.length > limit) throw new HttpError(413, 'Request too large');
  if (!raw) return {};
  try { return JSON.parse(raw); } catch { throw new HttpError(400, 'Body is not valid JSON'); }
}

/**
 * CSRF protection for every state-changing request: the cookies are SameSite=Strict, and on top of that
 * the request must carry the admin app's header and, when the browser sends an Origin, come from this site.
 */
export function checkCsrf(req) {
  if (req.method === 'GET' || req.method === 'HEAD') return;
  if (req.headers['x-om-admin'] !== '1') throw new HttpError(403, 'Missing admin request header');
  const origin = req.headers.origin;
  if (origin) {
    let host = '';
    try { host = new URL(origin).host; } catch { /* fall through */ }
    if (host !== req.headers.host) throw new HttpError(403, 'Cross-site request refused');
  }
}

export function clientIp(req) {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || req.socket?.remoteAddress || 'unknown';
}

export function siteOrigin(req) {
  const proto = isLocal(req) ? 'http' : 'https';
  return `${proto}://${req.headers.host}`;
}
