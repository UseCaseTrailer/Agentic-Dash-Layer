import { dataset } from '../lib/dataset.mjs';
import { session, json } from '../lib/session.mjs';
export default async function handler(req, res) {
  if (req.method !== 'GET') return json(res, 405, { error: 'Use GET.' });
  try {
    const mode = new URL(req.url, 'https://dashboard.local').searchParams.get('mode') || 'sample';
    return json(res, 200, await dataset(mode, session(req)));
  } catch (e) { return json(res, e.status === 401 ? 401 : e.status === 400 ? 400 : 502, { error: e.message, stale: false }); }
}
