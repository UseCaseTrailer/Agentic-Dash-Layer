import { clearCache } from '../lib/asana.mjs';
import { session, cookie, json, requirePost } from '../lib/session.mjs';
export default function handler(req, res) {
  if (!requirePost(req, res)) return;
  const auth = session(req); if (auth) clearCache(auth.token);
  res.setHeader('Set-Cookie', cookie('', 0)); return json(res, 200, { connected: false });
}
