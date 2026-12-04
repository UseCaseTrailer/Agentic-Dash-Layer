import test from 'node:test';
import assert from 'node:assert/strict';
import { summarize, evidenceFor, jobCode } from '../lib/domain.mjs';
import { normalizeAsana, loadAsana } from '../lib/asana.mjs';
import { PROJECTS, FIELDS } from '../lib/config.mjs';
import { sampleData } from '../lib/sample.mjs';
test('deduplicates shared records, excludes noninvoice exposure and uses financial settlement', () => {
  const rows = [
    { id: 'a', job: '101', name: 'Example', amount: 123.45, stage: 'Sent', direction: 'AR', due: '2026-11-01', eligible: true },
    { id: 'a', job: '101', name: 'Example', amount: 123.45, stage: 'Sent', direction: 'AR', due: '2026-11-01', eligible: true },
    { id: 'b', job: '101', amount: 12, stage: 'Paid', direction: 'AR', completed: false },
    { id: 'c', job: '101', amount: 34.56, stage: 'Requested', direction: 'AP', completed: true },
    { id: 'd', job: '102', amount: 500, stage: 'Draft', direction: 'AR' },
    { id: 'e', job: '101', amount: null, stage: 'Sent', direction: 'AR', due: '2026-10-01' },
    { id: 'v', amount: 900, stage: 'Sent', direction: 'AR', due: '2026-01-01', eligible: false }
  ];
  const asset = { id: 'asset-a', cost: 100, state: 'Available', jobs: ['101', '102'] };
  const data = summarize({ asOf: '2026-12-03', invoices: rows, assets: [asset, asset], contracts: [{ id: 'contract', job: '101', value: 9999 }], workflow: [{ id: 'review', exposure: 123.45, completed: false }] });
  assert.equal(data.stats.openAR, 123.45); assert.equal(data.stats.overdueAR, 123.45);
  assert.equal(data.stats.pendingAP, 34.56); assert.equal(data.stats.paid, 12);
  assert.equal(data.stats.contractValue, 9999); assert.equal(data.stats.assetCost, 100);
  assert.equal(data.stats.uniqueAssets, 1); assert.equal(data.stats.missingAmounts, 1);
  assert.equal(data.jobs.find(j => j.id === '101').assetCount, 1);
});
test('current Asana fields are normalized without promoting review exposure into invoice amounts', () => {
  const fields = values => Object.entries(values).map(([key, value]) => ({ gid: FIELDS[key], ...(typeof value === 'number' ? { number_value: value } : { display_value: value }) }));
  const membership = role => ({ project: { gid: PROJECTS.find(p => p.role === role).id }, section: { name: '02 | Billing' } });
  const records = [
    { gid: 'invoice', name: 'Invoice', completed: true, due_on: '2026-01-01', memberships: [membership('finance'), membership('delivery')], custom_fields: fields({ amount: 123.45, direction: 'AR', invoiceStatus: 'Past due', job: '101' }) },
    { gid: 'review', name: 'Review', completed: false, memberships: [membership('finance'), membership('delivery')], custom_fields: fields({ exposure: 123.45, direction: 'AR', invoiceStatus: 'Review', job: '101' }), dependencies: [] },
    { gid: 'stock', name: 'A-1 | Chair', notes: 'Asset ID: A-1\nHistorical job codes: 101, 102', memberships: [membership('inventory')], custom_fields: fields({ cost: 75, assetState: 'Rented Out', job: '101' }) }
  ];
  const data = normalizeAsana([], records);
  assert.equal(data.invoices.length, 1); assert.equal(data.stats.openAR, 123.45);
  assert.equal(data.invoices[0].stage, 'Sent'); assert.equal(data.workflow[0].exposure, 123.45);
  assert.deepEqual(data.assets[0].jobs, ['101', '102']);
});
test('workflow join waits for both finance approval and stock validation', () => {
  const d = sampleData(), dispatch = d.workflow.find(t => t.id === 'sample-step-4');
  assert.equal(dispatch.blockedBy.length, 2);
  d.workflow.find(t => t.id === 'sample-step-2').completed = true;
  assert.equal(summarize(d).workflow.find(t => t.id === dispatch.id).blockedBy.length, 1);
  assert.equal(jobCode('1706.00'), '1706'); assert.equal(jobCode('D101'), 'D101');
});
test('Asana pagination reads complete projects and reports inaccessible optional projects', async () => {
  let pages = 0;
  const fetcher = async url => {
    const u = new URL(url), id = u.pathname.match(/projects\/([^/]+)/)?.[1];
    if (id === PROJECTS[0].id) return { ok: false, status: 403 };
    if (!u.pathname.endsWith('/tasks')) return { ok: true, json: async () => ({ data: { name: 'Example project', current_status: { color: 'green' } } }) };
    assert.equal(u.searchParams.get('completed_since'), '1970-01-01T00:00:00Z');
    if (id === PROJECTS[2].id) { pages++; return { ok: true, json: async () => ({ data: [], next_page: u.searchParams.has('offset') ? null : { offset: 'second-page' } }) }; }
    return { ok: true, json: async () => ({ data: [] }) };
  };
  const data = await loadAsana('fixture-pagination-token', { fetcher });
  assert.equal(pages, 2); assert.equal(data.projects.length, 4);
  assert(data.warnings.some(w => w.includes('Contract & Job Intake')));
});
test('AI evidence ranks a specific job before unrelated records', () => {
  const d = sampleData(), evidence = evidenceFor(d, 'Explain job D101');
  assert.equal(evidence.filter(e => e.evidenceType === 'invoice')[0].job, 'D101');
});
