import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createDecipheriv, createHash } from 'node:crypto';
import { loadAsana } from './asana.mjs';
import { summarize } from './domain.mjs';
import { sampleData } from './sample.mjs';
let exported;
export async function dataset(mode, auth) {
  if (mode === 'sample') return sampleData();
  if (!auth) { const e = new Error('Connect Asana to open workspace data or the supplied export snapshot.'); e.status = 401; throw e; }
  if (mode === 'asana') return loadAsana(auth.token);
  if (mode === 'snapshot') {
    if (!exported) {
      const secret = process.env.APP_SESSION_SECRET;
      if (!secret || secret.length < 32) throw new Error('The private export is not configured.');
      const bytes = readFileSync(new URL('../server-data/export-snapshot.enc', import.meta.url));
      const key = createHash('sha256').update(secret + ':snapshot-v1').digest();
      const decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
      decipher.setAuthTag(bytes.subarray(12, 28));
      exported = JSON.parse(gunzipSync(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()])));
    }
    return summarize({ ...exported, mode: 'snapshot', syncedAt: exported.asOf + 'T12:00:00Z', contracts: [], workflow: [], projects: [],
      provenance: 'Supplied exports • 25 November 2026 • fixed historical snapshot',
      warnings: ['This is the full historical export, not the current curated Asana demo.', 'Job codes can be reused and asset associations are historical. Validate identity and placement.', 'Invoice face values are used; partial payment balances were not supplied.'],
      invoices: exported.invoices.map(r => ({ ...r, amount: r.amountMissing ? null : r.amount,
        url: exported.links?.invoiceMap?.[r.id], status: r.stage === 'Sent' ? 'Issued' : r.stage, sample: false })),
      assets: exported.assets.map(a => ({ ...a, sample: false })) });
  }
  const e = new Error('Unknown data source.'); e.status = 400; throw e;
}
