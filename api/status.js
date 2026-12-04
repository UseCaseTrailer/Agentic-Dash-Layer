import { session, json } from '../lib/session.mjs';
export default function handler(req, res) {
  if (req.method !== 'GET') return json(res, 405, { error: 'Use GET.' });
  const auth = session(req);
  return json(res, 200, { connected: Boolean(auth), name: auth?.name || '', expiresAt: auth?.exp || null,
    sessionReady: Boolean(process.env.APP_SESSION_SECRET?.length >= 32),
    aiReady: Boolean(process.env.AI_GATEWAY_API_KEY || req.headers['x-vercel-oidc-token'] || process.env.VERCEL_OIDC_TOKEN),
    model: process.env.AI_GATEWAY_MODEL || 'openai/gpt-5-mini' });
}
