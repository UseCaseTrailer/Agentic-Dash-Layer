import { asanaGet } from '../lib/asana.mjs';
import { PROJECTS } from '../lib/config.mjs';
import { body, cookie, json, requirePost, seal, SESSION_HOURS } from '../lib/session.mjs';
export default async function handler(req, res) {
  if (!requirePost(req, res)) return;
  try {
    const { token } = body(req);
    if (typeof token !== 'string' || token.length < 12 || token.length > 2000 || /\s/.test(token)) return json(res, 400, { error: 'Enter a valid Asana personal access token.' });
    const [user] = await Promise.all([asanaGet(token, 'users/me?opt_fields=name'), asanaGet(token, `projects/${PROJECTS.find(p => p.role === 'finance').id}?opt_fields=name`)]);
    const exp = Date.now() + SESSION_HOURS * 3600000;
    const value = seal({ token, name: user.data.name, exp });
    res.setHeader('Set-Cookie', cookie(value));
    return json(res, 200, { connected: true, name: user.data.name, expiresAt: exp });
  } catch (e) { return json(res, e.status === 401 || e.status === 403 ? e.status : 503, { error: e.message }); }
}
