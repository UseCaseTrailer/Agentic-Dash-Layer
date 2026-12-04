import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
export const SESSION_HOURS = 8;
const cookieName = 'ash_session';
function key(secret = process.env.APP_SESSION_SECRET) {
  if (!secret || secret.length < 32) throw new Error('The server session secret is not configured.');
  return createHash('sha256').update(secret).digest();
}
export function seal(value, secret) {
  const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key(secret), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url');
}
export function unseal(value, secret) {
  try {
    const bytes = Buffer.from(value, 'base64url');
    if (bytes.length < 29 || bytes.length > 4000) return null;
    const decipher = createDecipheriv('aes-256-gcm', key(secret), bytes.subarray(0, 12));
    decipher.setAuthTag(bytes.subarray(12, 28));
    const data = JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8'));
    return data.exp > Date.now() && typeof data.token === 'string' ? data : null;
  } catch { return null; }
}
export function session(req) {
  const raw = (req.headers.cookie || '').split(';').map(v => v.trim()).find(v => v.startsWith(cookieName + '='));
  return raw ? unseal(raw.slice(cookieName.length + 1)) : null;
}
export function cookie(value, maxAge = SESSION_HOURS * 3600) {
  return `${cookieName}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${process.env.VERCEL ? '; Secure' : ''}`;
}
export function json(res, status, value) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('Vary', 'Cookie');
  return res.status(status).json(value);
}
export function validOrigin(req) {
  const origin = req.headers.origin;
  try { return Boolean(origin && new URL(origin).host === req.headers.host); } catch { return false; }
}
export function requirePost(req, res) {
  if (req.method !== 'POST') { json(res, 405, { error: 'Use POST.' }); return false; }
  if (!validOrigin(req)) { json(res, 403, { error: 'The request must come from this dashboard.' }); return false; }
  if (!String(req.headers['content-type'] || '').startsWith('application/json')) { json(res, 415, { error: 'Use JSON.' }); return false; }
  return true;
}
export function body(req) { return typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {}; }
