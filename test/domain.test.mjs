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
test('status counts are disjoint, deduplicated and include missing amounts', () => {
  const rows = [
    { id: 'paid', job: 'J1', direction: 'AR', stage: 'Paid', amount: 300 },
    { id: 'late', job: 'J1', direction: 'AR', stage: 'Sent', due: '2026-11-01', amount: null },
    { id: 'late', job: 'J1', direction: 'AR', stage: 'Sent', due: '2026-11-01', amount: null },
    { id: 'future', direction: 'AP', stage: 'Sent', due: '2026-12-30', amount: 50 },
    { id: 'draft', direction: 'AR', stage: 'Draft', amount: 20 },
    { id: 'review', direction: 'AP', stage: 'Requested', amount: 10 },
    { id: 'void', direction: 'AR', stage: 'Void', amount: 10 },
    { id: 'excluded', direction: 'AR', stage: 'Paid', amount: 900, eligible: false }
  ];
  const d = summarize({ asOf: '2026-12-04', invoices: rows, assets: [] }), c = d.stats.invoiceStatusCounts;
  assert.equal(Object.values(c).reduce((n, b) => n + b.total, 0), 6);
  assert.equal(c['Past due'].AR, 1); assert.equal(c.Paid.AR, 1); assert.equal(c['Awaiting due'].AP, 1);
});
test('cash ledger supports partial payments and excludes undated, future and duplicate movements', () => {
  const movement = { id: 'p1', job: 'J1', direction: 'AR', date: '2026-11-11', amount: 40 };
  const d = summarize({ asOf: '2026-12-04', invoices: [], assets: [], cashMovements: [movement, movement,
    { ...movement, id: 'p2', amount: 60 }, { ...movement, id: 'out', direction: 'AP', amount: 30 },
    { ...movement, id: 'bad', date: '2026-11-31' }, { ...movement, id: 'future', date: '2027-01-01' }, { ...movement, id: 'missing', date: '' }] });
  assert.equal(d.cash.inflow, 100); assert.equal(d.cash.outflow, 30); assert.equal(d.stats.cashNet, 70);
  assert.equal(d.cash.excluded, 3); assert.equal(d.cash.proxy, false); assert.equal(d.cash.periods.length, 6);
  const proxy = summarize({ asOf: '2026-12-04', assets: [], invoices: [
    { id: 'paid', direction: 'AR', stage: 'Paid', amount: 100, paidDate: '2026-12-01' },
    { id: 'open', direction: 'AR', stage: 'Sent', amount: 9000, paidDate: '2026-12-01' },
    { id: 'unknown', direction: 'AP', stage: 'Paid', amount: 50, paidDate: '' }] });
  assert.equal(proxy.cash.inflow, 100); assert.equal(proxy.cash.proxy, true); assert.equal(proxy.cash.excluded, 1);
});
test('project margins keep revenue/cost baselines independent from invoices and preserve unknown or conflicting inputs', () => {
  const d = summarize({ asOf: '2026-12-04', assets: [], invoices: [{ id: 'i', job: 'J1', direction: 'AR', stage: 'Paid', amount: 9999 }],
    projectFinancials: [
      { id: 'm1', job: 'J1', revenue: 1000, directCost: 800, targetMargin: 25 },
      { id: 'm2', job: 'J2', revenue: 100, directCost: 125 },
      { id: 'm3', job: 'J3', revenue: 0, directCost: 20 },
      { id: 'm4', job: 'J4', revenue: 100, directCost: null },
      { id: 'm5', job: 'J5', revenue: 100, directCost: 0, sample: true },
      { id: 'm6', job: 'J6', revenue: 100, directCost: 20 }, { id: 'm7', job: 'J6', revenue: 200, directCost: 30 }
    ] });
  const margin = id => d.margins.find(m => m.job === id);
  assert.equal(margin('J1').grossProfit, 200); assert.equal(margin('J1').margin, 20); assert.equal(margin('J1').variance, -5);
  assert.equal(margin('J2').margin, -25); assert.equal(margin('J3').grossProfit, -20); assert.equal(margin('J3').margin, null);
  assert.equal(margin('J4').grossProfit, null); assert.equal(margin('J5').margin, 100); assert.equal(margin('J5').sample, true);
  assert.equal(margin('J6').basis, 'Conflicting baselines'); assert.equal(d.stats.marginProjects, 2);
});

test('live Asana reads structured project economics and explicit payment values', () => {
  const membership = role => ({ project: { gid: PROJECTS.find(p => p.role === role).id }, section: { name: 'Finance baseline' } });
  const data = normalizeAsana([], [{ gid: 'baseline', name: 'Project baseline', memberships: [membership('delivery')], custom_fields: [
    { gid: FIELDS.job, text_value: '1706' }, { name: 'Project revenue (USD)', number_value: 1000 },
    { name: 'Project direct cost (USD)', number_value: 650 }, { name: 'Margin target (%)', number_value: 30 }
  ] }, { gid: 'payment', name: 'Invoice', memberships: [membership('finance')], custom_fields: [
    { gid: FIELDS.job, text_value: '1706' }, { gid: FIELDS.amount, number_value: 1000 },
    { gid: FIELDS.direction, enum_value: { name: 'AR' } }, { gid: FIELDS.invoiceStatus, enum_value: { name: 'Paid' } },
    { name: 'Payment amount (USD)', number_value: 400 }, { name: 'Payment date', text_value: '2026-12-01' }
  ] }]);
  assert.equal(data.margins[0].margin, 35); assert.equal(data.margins[0].sample, false);
  assert.equal(data.cash.rows[0].amount, 400); assert.equal(data.cash.proxy, false);
});
