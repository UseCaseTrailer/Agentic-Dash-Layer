import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { sampleData } from '../lib/sample.mjs';
test('all eight client views render, filter and safely escape record/model content', async () => {
  const elements = new Map(), listeners = {}, d = sampleData();
  function el(id) { if (!elements.has(id)) elements.set(id, { innerHTML: '', textContent: '', value: '', style: {}, disabled: false, isConnected: true, focus() {}, querySelectorAll() { return []; } }); return elements.get(id); }
  const document = { body: { style: {} }, activeElement: el('focused'), hidden: false, querySelector: el, addEventListener(t, f) { listeners[t] = f; }, createElement() { return { click() {} }; } };
  const context = vm.createContext({ document, window: { scrollTo() {}, addEventListener() {} }, location: { hash: '' }, Intl, Date, console, URL, Blob, AbortController, setInterval() {}, setTimeout() {}, fetch: async path => ({ ok: true, json: async () => path.includes('/status') ? { connected: false } : d }) });
  vm.runInContext(readFileSync('public/app.js', 'utf8'), context);
  await new Promise(resolve => setImmediate(resolve));
  const run = code => vm.runInContext(code, context);
  for (const page of ['overview', 'contracts', 'finance', 'margins', 'inventory', 'jobs', 'workflow', 'analyst']) {
    run(`state.page='${page}';render()`); const html = el('#page').innerHTML;
    assert(html.length > 600, page); assert(!html.includes('undefined'), page); assert(!html.includes('NaN'), page);
  }
  assert.equal(run('filteredInvoices().length'), d.invoices.filter(r => !['Paid', 'Void', 'Draft'].includes(r.stage)).length);
  run("state.direction='AR';state.status='Past due'"); assert(run('filteredInvoices().every(r=>r.direction===\'AR\'&&r.overdue>0)'));
  run("state.assetState='Available'"); assert.equal(run('filteredAssets().length'), 32);
  run("state.chat=[{role:'assistant',text:'<img src=x onerror=alert(1)>'}]"); assert(!run('chatHTML()').includes('<img'));
  run("state.data.invoices[0].invoice='<script>bad</script>';state.status='All statuses'"); assert(!run('invoiceTable()').includes('<script>'));
  assert(run('finance()').includes('Invoices by status')); assert(run('cashMovementChart()').includes('Recorded cash movements'));
  run("state.marginFilter='Loss-making';state.search=''"); assert.equal(run('filteredMargins().length'), 1);
  run("showMargin('D103')"); assert(el('#modal').innerHTML.includes('-5.0%'));
  run("showCashMonth(state.data.cash.periods.at(-1).month)"); assert(el('#modal').innerHTML.includes('Cash movements'));
  run("showJob('D101')"); assert(el('#modal').innerHTML.includes('Historical asset associations'));
});
