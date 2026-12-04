const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n, compact = false) => n == null ? 'Not supplied' : new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: compact ? 'compact' : 'standard', maximumFractionDigits: 2 }).format(n);
const count = n => Number(n || 0).toLocaleString('en-US');
const date = s => s ? new Date(s.length === 10 ? s + 'T12:00:00' : s).toLocaleDateString('en-CA', { timeZone: 'America/Edmonton', month: 'short', day: 'numeric', year: 'numeric' }) : 'Not supplied';
const time = s => s ? new Date(s).toLocaleTimeString('en-CA', { timeZone: 'America/Edmonton', hour: 'numeric', minute: '2-digit' }) : '—';
const pages = [['overview', '◈', 'Executive brief'], ['contracts', '▱', 'Contract intake'], ['finance', '▤', 'Cash & collections'], ['margins', '◒', 'Project margins'], ['inventory', '▦', 'Inventory intelligence'], ['jobs', '◇', 'Job explorer'], ['workflow', '☑', 'Decision workflow'], ['analyst', '✧', 'Ask intelligence']];
const portfolio = 'https://app.asana.com/0/portfolio/1221153369565149/list';
let state = { page: pages.some(p => p[0] === location.hash.slice(1)) ? location.hash.slice(1) : 'overview', data: null, auth: {}, mode: 'sample', loading: false, stale: false, error: '', search: '', direction: 'All', status: 'Open', assetState: 'All states', marginFilter: 'All projects', pageNumber: 0, recovery: 25, chat: [], asking: false };
let controller, previousFocus;
const badge = (text, type = '') => `<span class="badge ${type}">${esc(text)}</span>`;
const sourceBadge = r => badge(r?.sample || state.data?.mode === 'sample' ? 'SAMPLE' : state.data?.mode === 'asana' ? 'ASANA' : 'EXPORT', r?.sample || state.data?.mode === 'sample' ? 'sample' : '');
const link = (url, text) => /^https:\/\/app\.asana\.com\//.test(url || '') ? `<a class="anchor-button" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(text)}</a>` : '';
const metric = (label, value, detail, action = '', red = false, sample = false) => `<${action ? 'button' : 'section'} class="kpi" ${action ? `data-action="${action}"` : ''}><label>${esc(label)}${sample ? badge('SAMPLE', 'sample') : sourceBadge()}</label><strong class="${red ? 'red' : ''}">${value}</strong><small>${esc(detail)}</small></${action ? 'button' : 'section'}>`;
const title = (label, heading, description, extra = '') => `<div class="page-heading"><div><div class="eyebrow">${esc(label)}</div><h1>${esc(heading)}</h1><p>${esc(description)}</p></div>${extra}</div>`;
const panel = (heading, description, content, extra = '') => `<section class="card pad"><div class="card-head"><div><h2>${esc(heading)}</h2><div class="subtitle">${esc(description)}</div></div>${extra}</div>${content}</section>`;
const empty = text => `<div class="empty">${esc(text)}</div>`;
async function api(path, options = {}) {
  const response = await fetch('/api/' + path, { credentials: 'same-origin', cache: 'no-store', ...options });
  let result; try { result = await response.json(); } catch { throw new Error('The server returned an unreadable response.'); }
  if (!response.ok) throw new Error(result.error || 'The request could not be completed.'); return result;
}
async function refresh(mode = state.mode, silent = false) {
  controller?.abort(); controller = new AbortController();
  state.loading = true; $('#refresh').disabled = true;
  if (!silent) $('#refresh').innerHTML = '<span class="spinner"></span>Refreshing';
  try {
    const data = await api('data?mode=' + encodeURIComponent(mode), { signal: controller.signal });
    if (mode !== state.mode) { state.chat = []; resetFilters(); }
    state.data = data; state.mode = mode; state.stale = false; state.error = '';
    render();
  } catch (e) {
    if (e.name === 'AbortError') return;
    state.stale = Boolean(state.data); state.error = e.message;
    $('#source').value = state.mode; renderShell();
  } finally { state.loading = false; $('#refresh').disabled = false; $('#refresh').innerHTML = '↻ <span>Refresh</span>'; }
}
function resetFilters() { state.search = ''; state.pageNumber = 0; state.direction = 'All'; state.status = 'Open'; state.assetState = 'All states'; state.marginFilter = 'All projects'; }
function renderShell() {
  $('#nav').innerHTML = pages.map(([id, icon, label]) => `<button data-action="nav" data-id="${id}" ${id === state.page ? 'aria-current="page"' : ''}><span class="icon" aria-hidden="true">${icon}</span>${label}</button>`).join('');
  $('#source').value = state.mode;
  $('#connect-button').textContent = state.auth.connected ? 'Connection' : 'Connect Asana';
  $('#connection').innerHTML = `<div class="connect-state"><strong>${state.auth.connected ? 'Asana connected' : 'Explore the demo'}</strong><span>${state.auth.connected ? esc(state.auth.name) + '<br>Read-only · refresh every 60s' : 'Connect to the Timesheets workspace for current data.'}</span><button class="text-button" data-action="connect">${state.auth.connected ? 'Manage connection' : 'Set up connection'}</button></div>`;
  const d = state.data;
  $('#source-bar').innerHTML = d ? `<div class="source-bar">${badge(state.stale ? 'REFRESH FAILED' : d.mode === 'asana' ? 'LIVE ASANA' : d.mode === 'snapshot' ? 'HISTORICAL EXPORT' : 'ILLUSTRATIVE DEMO', state.stale ? 'alert' : d.mode === 'sample' ? 'sample' : '')}<span>${esc(d.provenance)}</span><span class="source-detail">${d.mode === 'asana' ? 'Last refreshed ' + time(d.syncedAt) : 'As of ' + date(d.asOf)} · ${count(d.invoices.length)} invoices · ${count(d.assets.length)} assets</span></div>` : '';
  $('#error').innerHTML = state.error ? `<div class="callout error">${esc(state.error)}${state.stale ? ' Displaying the last successful result; it has not been replaced with sample data.' : ''}</div>` : '';
}
function render() {
  renderShell(); if (!state.data) return;
  document.title = 'ASH — ' + pages.find(p => p[0] === state.page)[2];
  $('#page').innerHTML = ({ overview, contracts, finance, margins, inventory, jobs, workflow, analyst })[state.page]();
  bind();
}
function cashScenario() {
  const d = state.data, receipts = d.stats.overdueAR * state.recovery / 100, after = d.sample.cashOnHand - d.sample.escrow + receipts - d.stats.pendingAP;
  return `<div class="cash-metrics"><div class="hint">Modelled recovery · ${state.recovery}%<strong>${money(receipts, true)}</strong></div><div class="hint">Assumed AP disbursement<strong>${money(d.stats.pendingAP, true)}</strong></div><div class="hint">Scenario operating cash<strong>${money(after, true)}</strong></div></div>`;
}
function stateChart() {
  const s = state.data.stats, colors = { Available: 'var(--lime)', 'Rented Out': 'var(--cyan)', Retired: 'var(--purple)', 'Under Maintenance': 'var(--gold)' };
  return Object.entries(s.assetStates).map(([label, value]) => `<div class="state-row"><button class="text-button" data-action="asset-state" data-id="${esc(label)}">${esc(label)}</button><div class="track"><div class="fill" style="width:${s.uniqueAssets ? value / s.uniqueAssets * 100 : 0}%;background:${colors[label] || 'var(--muted)'}"></div></div><span class="num">${count(value)}</span></div>`).join('');
}
function overview() {
  const d = state.data, s = d.stats, focus = d.jobs[0];
  const signals = [
    ['Validate receivables before escalation', `${s.overdueARCount} invoice records total ${money(s.overdueAR)} past their original due date.`, 'overdue', 'Review collections'],
    ['Use available inventory before new spend', `${count(s.assetStates.Available)} unique assets are marked Available. Verify condition and location before reservation.`, 'inventory', 'Explore available stock'],
    ['Make the handoff explicit', 'Contract intake owns signature and job setup. Dispatch waits for finance readiness and verified stock.', 'workflow', 'Open the decision workflow']
  ];
  const hero = focus ? `<section class="hero"><div>${badge('PRIORITY · CASH & DELIVERY', 'alert')}<h2>Start with the job.<br>See the decision behind the numbers.</h2><p>${esc(focus.name)} connects ${money(focus.ar)} in open receivables to ${focus.assetCount} historically associated assets. Inspect the evidence, then follow the responsible work in Asana.</p><button class="primary" data-action="job" data-id="${esc(focus.id)}">Investigate job exposure</button> <button class="quiet" data-action="nav" data-id="analyst">Ask intelligence</button></div><div class="hero-value"><strong>${money(focus.overdue, true)}</strong><span>Past original due date</span><br>${badge('Job ' + focus.id, 'info')}</div></section>` : '';
  return title('Executive brief', 'See the signal. Make the decision.', 'Contract intake, delivery, finance and inventory in one leadership workspace.') + hero +
    `<div class="kpis">${metric('Open receivables', money(s.openAR, true), `${s.openARCount} issued, unsettled records`, 'ar')}${metric('Past original due date', money(s.overdueAR, true), `${s.overdueARCount} records to validate`, 'overdue', true)}${metric('Pending payables', money(s.pendingAP, true), `${s.pendingAPCount} unsettled vendor records`, 'ap')}${metric('Available inventory', count(s.assetStates.Available), `${count(s.uniqueAssets)} unique assets in this source`, 'inventory')}</div>` +
    `<div class="grid">${panel('The leadership attention queue', 'Calculated from the selected source', signals.map(([h, p, action, label]) => `<div class="signal"><div class="signal-mark">◇</div><div><h3>${esc(h)}</h3><p>${esc(p)}</p><button class="text-button" data-action="${action}">${esc(label)}</button></div></div>`).join(''))}${panel('Capital already in the business', 'Unique assets by recorded state', stateChart())}</div>` +
    cashMovementChart() + `<div class="planning"><div class="card">${badge('SAMPLE', 'sample')}<div class="subtitle">Operating cash scenario</div><strong>${money(d.sample.cashOnHand - d.sample.escrow, true)}</strong><p>Cash on hand less escrow. Illustrative balances, separate from invoice data.</p></div><div class="card">${badge('SAMPLE', 'sample')}<div class="subtitle">Monthly operating result</div><strong>${money(d.sample.monthlyRevenue - d.sample.monthlyExpenses, true)}</strong><p>Illustrative revenue and expense assumptions; not an accounting P&L.</p></div><div class="card">${badge('SAMPLE', 'sample')}<div class="subtitle">Monthly depreciation</div><strong>${money(d.sample.depreciation, true)}</strong><p>Planning assumption. Acquisition cost is not depreciated book value.</p></div></div>` +
    `<div class="section-head"><h2>Connected business process</h2>${link(portfolio, 'Open Asana portfolio')}</div>${projectCards()}`;
}
function projectCards() {
  if (!state.data.projects.length) return panel('Contract first. Delivery with control.', 'The workflow represented in Asana', '<p class="hint">Intake and signed agreement → validated job → billing and finance clearance, alongside design and stock checks → dispatch → installation → reconciliation and return.</p><button class="text-button" data-action="nav" data-id="workflow">Explore the workflow</button>');
  const names = { green: 'On track', yellow: 'At risk', red: 'Off track', blue: 'On hold', none: 'No update' };
  return `<div class="project-grid">${state.data.projects.map(p => `<section class="card project-card">${badge(names[p.status] || 'No update', p.status === 'yellow' || p.status === 'red' ? 'alert' : '')}<h3>${esc(p.label)}</h3><p class="hint">${p.taskCount} tasks · Due ${date(p.due)}</p>${link(p.url, 'Open project')}</section>`).join('')}</div>`;
}
function filteredInvoices() {
  const q = state.search.toLowerCase();
  return state.data.invoices.filter(r => r.eligible !== false && (state.direction === 'All' || r.direction === state.direction) &&
    (state.status === 'All statuses' || state.status === 'Open' && !['Paid', 'Void', 'Draft'].includes(r.stage) || state.status === 'Past due' && r.overdue > 0 || state.status === 'Paid' && r.stage === 'Paid' || state.status === 'Draft / review' && ['Draft', 'Requested'].includes(r.stage) || state.status === 'Draft' && r.stage === 'Draft' || state.status === 'Review / requested' && r.stage === 'Requested' || state.status === 'Awaiting due' && r.stage === 'Sent' && !r.overdue || state.status === 'Void' && r.stage === 'Void') &&
    (!q || [r.name, r.invoice, r.job, r.geo].join(' ').toLowerCase().includes(q)));
}
function statusLabel(r) { return r.status || (r.overdue ? 'Past due' : r.stage === 'Sent' ? 'Awaiting due' : r.stage); }
function pager(rows, type) {
  const max = Math.max(0, Math.ceil(rows.length / 20) - 1); state.pageNumber = Math.max(0, Math.min(state.pageNumber, max));
  return `<div class="pager"><span>${count(rows.length)} matching records · page ${state.pageNumber + 1} of ${max + 1}</span><div><button data-action="prev" data-id="${type}" ${!state.pageNumber ? 'disabled' : ''}>Previous</button> <button data-action="next" data-id="${type}" ${state.pageNumber === max ? 'disabled' : ''}>Next</button></div></div>`;
}
function invoiceTable() {
  const rows = filteredInvoices(), pages = pager(rows, 'finance'), shown = rows.slice(state.pageNumber * 20, state.pageNumber * 20 + 20);
  return `<div class="table-scroll"><table><thead><tr><th>Invoice / job</th><th>Cash direction</th><th>Invoice status</th><th>Original due</th><th class="num">Invoice amount</th><th>Source</th></tr></thead><tbody>${shown.map(r => `<tr><td><button class="row-button" data-action="invoice" data-id="${esc(r.id)}">${esc(r.invoice)}</button><div class="sub">${esc(r.job || 'Job not supplied')} · ${esc(r.name)}</div></td><td>${badge(r.direction, r.direction === 'AP' ? 'info' : '')}</td><td>${badge(statusLabel(r), r.overdue ? 'alert' : 'muted')}</td><td>${date(r.due)}${r.overdue ? `<div class="sub">${r.overdue} days past due</div>` : ''}</td><td class="num">${money(r.amount)}</td><td>${sourceBadge(r)}</td></tr>`).join('')}</tbody></table></div>${rows.length ? '' : empty('No invoice records match these filters.')}${pages}`;
}
function finance() {
  const s = state.data.stats;
  return title('Cash & collections', 'Know what is owed. Decide what comes next.', 'Invoice amounts are stored in structured fields. Reviews and approvals reference exposure without creating another invoice.') +
    `<div class="kpis">${metric('Open AR', money(s.openAR, true), `${s.openARCount} issued, unsettled invoices`, 'ar')}${metric('Past original due', money(s.overdueAR, true), `${s.overdueARCount} records`, 'overdue', true)}${metric('Pending AP', money(s.pendingAP, true), `${s.pendingAPCount} unsettled vendor records`, 'ap')}${metric('AR drafts & requests', money(s.draftAR, true), 'Pipeline value; not revenue')}</div>` +
    `<div id="status-counts">${invoiceCountCards()}</div>${cashMovementChart()}<section class="card"><div class="filters"><input id="search" aria-label="Search invoices" placeholder="Search invoice, job code, property or region" value="${esc(state.search)}"><select id="direction" aria-label="Cash direction">${['All', 'AR', 'AP'].map(x => `<option ${state.direction === x ? 'selected' : ''}>${x}</option>`).join('')}</select><select id="status" aria-label="Invoice status">${['Open', 'Past due', 'Awaiting due', 'Paid', 'Draft', 'Review / requested', 'Void', 'Draft / review', 'All statuses'].map(x => `<option ${state.status === x ? 'selected' : ''}>${x}</option>`).join('')}</select><button data-action="export" data-id="invoices">Export filtered CSV</button></div><div id="results">${invoiceTable()}</div></section>` +
    `<div class="grid">${panel('What would stronger collections change?', 'Sample cash scenario; selected source provides the AR/AP pools', `<div class="callout">${badge('SAMPLE', 'sample')} Cash and escrow are illustrative. This scenario assumes the chosen share of overdue AR is received and all pending AP is paid.</div><label class="scenario-control">Collection recovery <input id="recovery" type="range" min="0" max="100" step="5" value="${state.recovery}" aria-label="Collection recovery percentage"><output id="recovery-value">${state.recovery}%</output></label><div id="cash-scenario">${cashScenario()}</div>`)}${panel('Payment evidence controls settlement', 'Financial records and delivery tasks have different meanings', '<p class="hint">AR is customer money in. AP is vendor money out. Finance validates the ledger and payment terms before setting an invoice to Paid.</p><p class="hint">A delivery milestone does not establish payment. The native Finance rule completes the invoice task only after its Invoice status is changed to Paid.</p><button class="text-button" data-action="nav" data-id="workflow">Inspect finance and delivery gates</button>')}</div>`;
}
function invoiceCountCards() {
  const counts = state.data.stats.invoiceStatusCounts;
  return `<div class="section-head"><div><h2>Invoices by status</h2><div class="subtitle">${esc(state.direction === 'All' ? 'AR + AP' : state.direction)} · unique invoice records, including missing amounts · select a status to inspect</div></div></div><div class="status-counts">${Object.entries(counts).map(([label, c]) => `<button class="kpi status-count ${state.status === label ? 'selected' : ''}" data-action="invoice-status" data-id="${esc(label)}" aria-pressed="${state.status === label}"><label>${esc(label)}</label><strong>${count(state.direction === 'All' ? c.total : c[state.direction])}</strong><small>${state.direction === 'All' ? `${c.AR} AR · ${c.AP} AP` : 'invoice records'}${state.data.mode === 'sample' ? ' · sample' : ''}</small></button>`).join('')}</div>`;
}
function cashMovementChart() {
  const c = state.data.cash, max = Math.max(1, ...c.periods.flatMap(p => [p.inflow, p.outflow]));
  const basis = c.proxy ? 'Paid invoice proxy' : c.sample ? 'Sample payments' : 'Recorded payments';
  return `<section class="card pad cash-chart"><div class="card-head"><div><h2>Recorded cash movements</h2><div class="subtitle">Cash in, cash out and net movement · last six calendar months · USD</div></div>${badge(basis, c.proxy || c.sample ? 'sample' : 'info')}</div><div class="cash-metrics"><div class="hint">Cash in<strong>${money(c.inflow, true)}</strong></div><div class="hint">Cash out<strong>${money(c.outflow, true)}</strong></div><div class="hint">Net movement<strong class="${c.inflow < c.outflow ? 'red' : ''}">${money(c.inflow - c.outflow, true)}</strong></div></div>${c.rows.length ? `<div class="cash-plot" role="group" aria-label="Monthly cash movement chart">${c.periods.map(p => `<button class="cash-month" data-action="cash-month" data-id="${esc(p.month)}" aria-label="${esc(p.month)}: cash in ${money(p.inflow)}, cash out ${money(p.outflow)}, net ${money(p.net)}"><span class="cash-columns"><span class="cash-column in" style="height:${p.inflow / max * 100}%"></span><span class="cash-column out" style="height:${p.outflow / max * 100}%"></span></span><span class="cash-month-label">${esc(new Date(p.month + '-01T12:00:00Z').toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }))}</span><span class="cash-net ${p.net < 0 ? 'red' : ''}">${money(p.net, true)}</span></button>`).join('')}</div><div class="legend"><span><i></i>Cash in (AR)</span><span><i class="out"></i>Cash out (AP)</span><span>Net shown below each month · click for evidence</span></div>` : empty('No dated payment evidence is available in this source. Add payment dates and amounts to populate the chart.')}<p class="hint">${c.proxy ? 'Paid-invoice proxy: invoice face values grouped by recorded paid date. This is not a bank ledger and does not establish partial-payment amounts.' : c.sample ? 'Illustrative payment ledger only; these movements are invented demo examples.' : 'Uses recorded payment amounts and payment dates; excludes unpaid invoices.'} ${c.excluded ? `${count(c.excluded)} records excluded because a date, direction or positive amount was missing, invalid or in the future.` : ''}</p></section>`;
}
function filteredMargins() {
  const q = state.search.toLowerCase();
  return state.data.margins.filter(m => (!q || (m.job + ' ' + m.name).toLowerCase().includes(q)) &&
    (state.marginFilter === 'All projects' || state.marginFilter === 'Below target' && m.variance !== null && m.variance < 0 || state.marginFilter === 'Loss-making' && m.grossProfit !== null && m.grossProfit < 0 || state.marginFilter === 'Missing inputs' && m.margin === null));
}
const percent = n => n === null ? 'Not supplied' : n.toFixed(1) + '%';
function marginTable() {
  const rows = filteredMargins(), pagination = pager(rows, 'margins');
  return `<div class="table-scroll"><table><thead><tr><th>Project / Job Code</th><th class="num">Project revenue</th><th class="num">Direct costs</th><th class="num">Gross profit</th><th class="num">Gross margin</th><th class="num">Target / gap</th><th>Basis</th></tr></thead><tbody>${rows.slice(state.pageNumber * 20, state.pageNumber * 20 + 20).map(m => `<tr><td><button class="row-button" data-action="margin" data-id="${esc(m.job)}">${esc(m.name)}</button><div class="sub">Job ${esc(m.job)}</div></td><td class="num">${money(m.revenue)}</td><td class="num">${money(m.directCost)}</td><td class="num ${m.grossProfit < 0 ? 'red' : ''}">${money(m.grossProfit)}</td><td class="num ${m.margin < 0 ? 'red' : ''}">${percent(m.margin)}</td><td class="num">${percent(m.target)}<div class="sub ${m.variance < 0 ? 'red' : ''}">${m.variance === null ? 'Gap not supplied' : (m.variance > 0 ? '+' : '') + m.variance.toFixed(1) + ' pp'}</div></td><td>${badge(m.basis, m.sample ? 'sample' : m.margin === null ? 'muted' : '')}</td></tr>`).join('')}</tbody></table></div>${rows.length ? '' : empty('No projects match these filters.')}${pagination}`;
}
function margins() {
  const all = state.data.margins, ready = all.filter(m => m.margin !== null), recorded = ready.filter(m => !m.sample), sample = ready.filter(m => m.sample);
  const weighted = rows => { const revenue = rows.reduce((s, r) => s + r.revenue, 0); return revenue > 0 ? rows.reduce((s, r) => s + r.grossProfit, 0) / revenue * 100 : null; };
  return title('Project margins', 'See which projects protect profitability.', 'Gross profit = project revenue − direct project costs. Gross margin = gross profit ÷ project revenue. Track each staging project by its Job Code.') +
    `<div class="kpis">${metric('Recorded gross margin', percent(weighted(recorded)), `${recorded.length} projects with complete recorded inputs`)}${metric('Sample gross margin', percent(weighted(sample)), `${sample.length} illustrative project estimates`, '', false, true)}${metric('Below margin target', count(ready.filter(m => m.variance !== null && m.variance < 0).length), 'Includes clearly labelled sample estimates', '', true)}${metric('Missing margin inputs', count(all.filter(m => m.margin === null).length), 'Missing values remain unknown; zero revenue has no margin %')}</div><div class="callout info">Project revenue is a separate input from contract value, billed invoices and cash received. Direct cost is the total project cost input, not pending AP or inventory acquisition value. Sample estimates remain separate from recorded margins. This is gross margin before overhead and tax.</div><section class="card"><div class="filters"><input id="search" aria-label="Search project margins" placeholder="Search project or Job Code" value="${esc(state.search)}"><select id="margin-filter" aria-label="Project margin filter">${['All projects', 'Below target', 'Loss-making', 'Missing inputs'].map(x => `<option ${state.marginFilter === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div><div id="results">${marginTable()}</div></section><div class="section-head"><h2>From margin signal to action</h2></div>${panel('Inspect the cost drivers', 'Keep project economics attached to delivery', '<p class="hint">Open a project row to inspect revenue, direct costs, target margin and the gap in percentage points. Validate labor, freight, installation, rental/depreciation allocation and project supplies with Finance before approving an action.</p><p class="hint">Live Asana reads Project revenue (USD), Project direct cost (USD) and Margin target (%) fields from one delivery baseline task per Job Code. Multiple baselines are flagged for review.</p>')}`;
}
function showMargin(job) {
  const m = state.data.margins.find(m => m.job === job); if (!m) return;
  modal('Project margin · Job ' + job, `${badge(m.basis, m.sample ? 'sample' : 'info')}<p>${esc(m.name)}</p>${details([['Project revenue', money(m.revenue)], ['Direct project costs', money(m.directCost)], ['Gross profit', money(m.grossProfit)], ['Gross margin', percent(m.margin)], ['Margin target', percent(m.target)], ['Gap to target', m.variance === null ? 'Not supplied' : m.variance.toFixed(1) + ' percentage points']])}<div class="callout info">${m.sample ? 'Sample estimate only. These are not recorded project actuals. ' : ''}${esc(m.costBasis)}. Missing inputs are not treated as zero. Zero revenue has no margin percentage.</div><p class="hint">Formula: (project revenue − direct project costs) ÷ project revenue × 100. Contract value, invoices, cash and asset acquisition cost are distinct measures.</p>${link(m.url, 'Open project financial baseline')}<button data-action="job" data-id="${esc(job)}">Inspect linked job evidence</button>`);
}
function showCashMonth(month) {
  const c = state.data.cash, rows = c.rows.filter(r => r.date.startsWith(month)), p = c.periods.find(p => p.month === month); if (!p) return;
  modal('Cash movements · ' + month, `${details([['Cash in', money(p.inflow)], ['Cash out', money(p.outflow)], ['Net movement', money(p.net)], ['Dated records', rows.length]])}${rows.map(r => `<div class="mini-card"><div class="title"><span>${esc(r.invoice || r.id)}</span><strong>${r.direction === 'AP' ? '−' : '+'}${money(r.amount)}</strong></div><p>${date(r.date)} · ${esc(r.direction)} · Job ${esc(r.job || 'Not supplied')}</p>${badge(r.sample ? 'Sample payment' : r.basis, r.sample || r.basis === 'Paid invoice proxy' ? 'sample' : 'info')}${r.invoiceId ? `<button class="text-button" data-action="invoice" data-id="${esc(r.invoiceId)}">Inspect invoice evidence</button>` : ''}</div>`).join('') || empty('No cash movements in this month.')}<p class="hint">Paid-invoice proxies use face value and recorded paid date, not verified cash transaction amounts. Unpaid invoices are excluded.</p>`);
}
function filteredAssets() {
  const q = state.search.toLowerCase(); return state.data.assets.filter(a => (state.assetState === 'All states' || a.state === state.assetState) && (!q || [a.id, a.name, ...a.jobs].join(' ').toLowerCase().includes(q)));
}
function assetTable() {
  const rows = filteredAssets(), pages = pager(rows, 'inventory');
  return `<div class="table-scroll"><table><thead><tr><th>Asset / ID</th><th>Recorded state</th><th>Historical job codes</th><th class="num">Acquisition cost</th></tr></thead><tbody>${rows.slice(state.pageNumber * 20, state.pageNumber * 20 + 20).map(a => `<tr><td><button class="row-button" data-action="asset" data-id="${esc(a.id)}">${esc(a.name)}</button><div class="sub">${esc(a.id)}</div></td><td>${badge(a.state, a.state === 'Under Maintenance' ? 'sample' : a.state === 'Rented Out' ? 'info' : '')}</td><td>${esc(a.jobs.join(', ') || 'Not supplied')}</td><td class="num">${money(a.cost)}</td></tr>`).join('')}</tbody></table></div>${rows.length ? '' : empty('No assets match these filters.')}${pages}`;
}
function inventory() {
  const s = state.data.stats;
  return title('Inventory intelligence', 'Protect capital already invested.', 'Count each asset once. Use current recorded state, then verify availability and location in the inventory system.') +
    `<div class="kpis">${metric('Unique assets', count(s.uniqueAssets), 'Deduplicated by asset ID')}${metric('Available', count(s.assetStates.Available), 'Validate before reservation')}${metric('Rented out', count(s.assetStates['Rented Out']), 'Recorded source state')}${metric('Recorded acquisition cost', money(s.assetCost, true), 'Not depreciated book value')}</div>` +
    `<section class="card"><div class="filters"><input id="search" aria-label="Search assets" placeholder="Search asset name, ID or job code" value="${esc(state.search)}"><select id="asset-state" aria-label="Asset state">${['All states', ...Object.keys(s.assetStates)].map(x => `<option ${x === state.assetState ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select><button data-action="export" data-id="assets">Export filtered CSV</button></div><div id="results">${assetTable()}</div></section><div class="callout info">${s.lowCostAssets} asset records have cost of $0–$5. Validate placeholder costs before valuation. Historical job associations are not evidence of current site placement, and asset costs are not additive across jobs.</div>`;
}
function jobs() {
  return title('Job explorer', 'The job connects the business.', 'Inspect invoice evidence, contract context, asset associations and the work needed to move delivery forward.') + `<div class="filters" style="padding-left:0;border:0"><input id="search" aria-label="Search jobs" placeholder="Search job code or property" value="${esc(state.search)}"></div><div id="job-results">${jobCards()}</div>`;
}
function jobCards() {
  const q = state.search.toLowerCase(), rows = state.data.jobs.filter(j => (j.id + ' ' + j.name).toLowerCase().includes(q)).slice(0, 48);
  return rows.length ? `<div class="job-grid">${rows.map(j => `<section class="card job-card">${badge('Job ' + j.id, 'info')}<h3>${esc(j.name)}</h3><div class="pair"><span>Open AR</span><strong>${money(j.ar)}</strong></div><div class="pair"><span>Past original due</span><strong class="red">${money(j.overdue)}</strong></div><div class="pair"><span>Pending AP</span><strong>${money(j.ap)}</strong></div><div class="pair"><span>Associated assets</span><strong>${j.assetCount}</strong></div><button data-action="job" data-id="${esc(j.id)}">Inspect job evidence</button></section>`).join('')}</div><p class="hint">Showing ${rows.length} jobs. Use search to narrow the results. Reused job codes require property/customer validation.</p>` : empty('No jobs match this search.');
}
function contracts() {
  const d = state.data, stages = ['New requests', 'Qualification and scope', 'Contract review', 'Awaiting signature', 'Signed — delivery handoff', 'Closed or withdrawn'];
  return title('Contract & job intake', 'Every delivery starts with a clear agreement.', 'One intake task per customer contract. Retain it after handoff; create separate invoice records for each billing event.', link(portfolio, 'Open Asana portfolio')) +
    `<div class="callout info"><strong>Handoff criteria:</strong> Signed agreement, validated customer/property and unique Job Code, approved scope, billing schedule, planned dates and delivery owner. Signed documents remain in Box; this dashboard does not sign or accept agreements.</div>` +
    (d.contracts.length ? `<div class="board">${stages.map(stage => { const rows = d.contracts.filter(c => c.stage.replace(/^\d+\s*\|\s*/, '') === stage); return `<section class="column"><h3>${esc(stage)} ${badge(rows.length, 'muted')}</h3>${rows.map(c => `<div class="mini-card"><h4>${esc(c.name)}</h4>${sourceBadge(c)}<p>${esc(c.job ? 'Job ' + c.job : 'Job code assigned at handoff')}</p><strong>${money(c.value)}</strong><p>${c.value == null ? 'Contract total needs verification; do not use the invoice amount.' : 'Proposed/agreed contract value; not cash received.'}</p>${link(c.url, 'Open intake record')}</div>`).join('') || '<p class="hint">No records at this stage.</p>'}</section>`; }).join('')}</div>` : empty('The historical invoice/asset exports contain no contract pipeline. Switch to Live Asana to inspect Contract & Job Intake.')) +
    panel('The handoff stays traceable', 'One shared record, a separate delivery project', '<p class="hint">For Job 1706, the signed-handoff task is shared between Intake and Delivery. Its downstream job-setup task depends on that handoff. Finance owns the linked invoice record, while Inventory owns the asset records.</p><p class="hint">Moving a card does not automatically create a project in this demo. HubSpot/Zapier project provisioning remains a separate integration.</p>');
}
function workflow() {
  const d = state.data, sections = [...new Set(d.workflow.map(t => t.section))].sort();
  return title('Decision workflow', 'From contract to delivery, with accountable gates.', 'Finance review can start while an invoice is unpaid. Dispatch waits for payment-readiness approval and verified stock.', link(portfolio, 'Open Asana portfolio')) +
    `<div class="callout info">Start in Contract & Job Intake. A signed and validated handoff starts the delivery project. Design/stock and billing checks can run alongside each other. Dependencies indicate ordering; authorized people still verify evidence and approve readiness.</div>` +
    (sections.length ? sections.map(section => panel(section, 'Current tasks and dependency state', d.workflow.filter(t => t.section === section).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true })).map(t => `<div class="workflow-step"><span class="step-icon ${t.completed ? 'done' : ''}">${t.completed ? '✓' : t.approval === 'pending' ? '◇' : '·'}</span><div><h3><button class="row-button" data-action="task" data-id="${esc(t.id)}">${esc(t.name)}</button></h3><p>${esc(t.owner)} · Due ${date(t.due)}${t.job ? ' · Job ' + esc(t.job) : ''}</p>${t.blockedBy.length ? `<p>Waiting for ${t.blockedBy.length} preceding task${t.blockedBy.length > 1 ? 's' : ''}.</p>` : ''}${t.exposure != null ? `<p>Related exposure: ${money(t.exposure)} · reference only</p>` : ''}</div>${badge(t.completed ? 'Complete' : t.approval === 'pending' ? 'Approval pending' : t.blockedBy.length ? 'Waiting' : 'Ready / in progress', t.completed ? '' : t.blockedBy.length ? 'sample' : 'info')}</div>`).join(''))).join('<div style="height:18px"></div>') : empty('Workflow tasks are available in Live Asana and the illustrative demo, not in the historical exports.'));
}
function analyst() {
  const questions = ['What should leadership focus on?', 'Which invoices are past due?', 'What is blocking dispatch for job 1706?', 'Explain the contract-to-cash workflow', 'How much inventory is available?', 'What would better collections change?', 'Which projects are below their margin target?', 'Explain recorded cash movements and their evidence'];
  return title('Ask intelligence', 'A better question. A clearer decision.', 'Ask a real AI analyst grounded in the selected data source, with record citations and proposed internal next steps.') + `<div class="chat-layout"><section class="card"><div class="pad" style="padding-bottom:0">${badge('AI ANALYST', 'info')}<p class="hint">${state.auth.connected ? 'Uses the displayed data source. Answers are generated by a language model; inspect cited records before acting.' : 'Connect Asana to enable the AI analyst. Calculated insights and all illustrative dashboard views are available now.'}</p></div><div class="chat-log" id="chat-log">${chatHTML()}</div><form id="ask-form" class="chat-form"><input id="question" maxlength="2000" aria-label="Question for the AI analyst" placeholder="Ask about a job, cash exposure or a delivery blocker…" ${state.asking ? 'disabled' : ''}><button class="primary" type="submit" ${state.asking ? 'disabled' : ''}>${state.asking ? 'Thinking…' : 'Ask'}</button></form></section><aside>${panel('Start with a leadership question', 'Explore the business, then inspect its evidence', questions.map(q => `<button class="prompt" data-action="prompt" data-id="${esc(q)}" ${state.asking ? 'disabled' : ''}>${esc(q)}</button>`).join(''))}<div style="height:18px"></div>${panel('The numbers stay accountable', 'A distinct source for each statement', '<p class="hint">Financial totals are calculated in code. Invoice amounts exclude review/approval exposure. Sample cash, escrow, P&L and depreciation remain explicitly illustrative.</p><p class="hint">The analyst cannot send messages, change Asana or execute payments.</p>')}</aside></div>`;
}
function chatHTML() {
  if (!state.chat.length && !state.asking) return `<div class="chat-message"><div class="who">ASH INTELLIGENCE</div><p>Where would you like to start? Ask about receivables, inventory, contract handoffs or the work holding up delivery.</p><p class="hint">Selected source: ${esc(state.data.provenance)}</p></div>`;
  return state.chat.map(m => `<div class="chat-message ${m.role === 'user' ? 'user' : ''}"><div class="who">${m.role === 'user' ? 'YOU' : m.error ? 'CONNECTION NOTICE' : 'ASH INTELLIGENCE'}</div><p>${esc(m.text)}</p>${m.nextSteps?.length ? `<ul class="inline-list">${m.nextSteps.map(s => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}${m.sources?.length ? `<div class="source-note">Cited records${m.sources.map(s => `<div class="mini-card"><button class="text-button" data-action="evidence" data-id="${esc(s.id)}" data-type="${esc(s.type)}">${esc(s.name)}</button> ${s.sample ? badge('SAMPLE', 'sample') : ''}${link(s.url, 'Open in Asana')}</div>`).join('')}</div>` : ''}${m.source ? `<div class="source-note">${esc(m.source)} · As of ${date(m.asOf)}<br>Generated with ${esc(m.model)}</div>` : ''}</div>`).join('') + (state.asking ? '<div class="hint"><span class="spinner"></span>Reviewing the selected source and its evidence…</div>' : '');
}
async function askQuestion(question) {
  if (state.asking || !question.trim()) return;
  if (!state.auth.connected) { connect(); return; }
  state.chat.push({ role: 'user', text: question.trim() }); state.asking = true; state.page = 'analyst'; location.hash = 'analyst'; render();
  try {
    const answer = await api('ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question, mode: state.mode }) });
    state.chat.push({ role: 'assistant', text: answer.answer, ...answer });
  } catch (e) { state.chat.push({ role: 'assistant', text: e.message, error: true }); }
  finally { state.asking = false; if (state.page === 'analyst') { render(); $('#chat-log').scrollTop = $('#chat-log').scrollHeight; } }
}
function bind() {
  if ($('#search')) $('#search').oninput = e => { state.search = e.target.value; state.pageNumber = 0; if (state.page === 'jobs') $('#job-results').innerHTML = jobCards(); else $('#results').innerHTML = state.page === 'finance' ? invoiceTable() : state.page === 'margins' ? marginTable() : assetTable(); };
  for (const [id, key] of [['direction', 'direction'], ['status', 'status'], ['asset-state', 'assetState'], ['margin-filter', 'marginFilter']]) if ($('#' + id)) $('#' + id).onchange = e => { state[key] = e.target.value; state.pageNumber = 0; $('#results').innerHTML = state.page === 'finance' ? invoiceTable() : state.page === 'margins' ? marginTable() : assetTable(); if (state.page === 'finance') $('#status-counts').innerHTML = invoiceCountCards(); };
  if ($('#recovery')) $('#recovery').oninput = e => { state.recovery = Number(e.target.value); $('#recovery-value').textContent = state.recovery + '%'; $('#cash-scenario').innerHTML = cashScenario(); };
  if ($('#ask-form')) $('#ask-form').onsubmit = e => { e.preventDefault(); askQuestion($('#question').value); };
}
function modal(heading, html) {
  previousFocus = document.activeElement;
  $('#modal').innerHTML = `<div class="overlay"><section class="drawer" role="dialog" aria-modal="true" aria-label="${esc(heading)}"><div class="drawer-top"><span class="eyebrow">EVIDENCE & DECISION CONTEXT</span><button data-action="close" aria-label="Close details">✕</button></div><h2>${esc(heading)}</h2>${html}</section></div>`;
  document.body.style.overflow = 'hidden'; $('#modal [data-action="close"]').focus();
}
function closeModal() { $('#modal').innerHTML = ''; document.body.style.overflow = ''; if (previousFocus?.isConnected) previousFocus.focus(); }
function details(pairs) { return `<dl class="detail-grid">${pairs.map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>`; }
function showInvoice(id) {
  const r = state.data.invoices.find(r => r.id === id); if (!r) return;
  modal(r.invoice, `${sourceBadge(r)}<p>${esc(r.name)}</p><div class="metric-large">${money(r.amount)}</div><p class="provenance">Invoice amount · USD · ${esc(r.source || state.data.provenance)}</p>${details([['Job Code', r.job || 'Not supplied'], ['Cash direction', r.direction], ['Invoice status', statusLabel(r)], ['Original due', date(r.due)], ['Forecast due', date(r.forecast)], ['Paid date', date(r.paidDate)]])}${r.overdue ? `<div class="callout">${r.overdue} days past original due date as of ${date(state.data.asOf)}. Validate the remaining balance and agreed terms; invoice face value does not account for unrecorded partial payments.</div>` : ''}<div class="callout info">This is an invoice/bill record. Review exposure is a separate reference amount and is excluded from invoice totals. ${state.data.mode === 'asana' ? 'The status comes from the Asana Invoice status field.' : 'The status comes from the selected source.'}</div>${link(r.url, 'Open invoice in Asana')}${r.job ? `<button data-action="job" data-id="${esc(r.job)}">View job context</button>` : ''}`);
}
function showAsset(id) {
  const a = state.data.assets.find(a => a.id === id); if (!a) return;
  modal(a.name, `${sourceBadge(a)}${details([['Asset ID', a.id], ['Recorded state', a.state], ['Acquisition cost', money(a.cost)], ['Source rows consolidated', a.rows || 1]])}<div class="callout info">Historical job links do not establish current placement. Verify availability, condition and location before reservation. Acquisition cost is not book value or depreciation.</div><h3>Historical job associations</h3>${a.jobs.map(job => `<button style="margin:4px" data-action="job" data-id="${esc(job)}">Job ${esc(job)}</button>`).join('') || '<p class="hint">Not supplied.</p>'}<h3>Recorded order labels</h3><p class="hint">${esc((a.orders || []).join('; ') || 'Not supplied')}</p>${link(a.url, 'Open asset in Asana')}`);
}
function showJob(id) {
  const j = state.data.jobs.find(j => j.id === id); if (!j) return;
  const inv = state.data.invoices.filter(r => r.job === id), assets = state.data.assets.filter(a => a.jobs.includes(id)), work = state.data.workflow.filter(t => t.job === id);
  modal('Job ' + id + ' · ' + j.name, `${sourceBadge()}${details([['Open AR', money(j.ar)], ['Past original due', money(j.overdue)], ['Pending AP', money(j.ap)], ['Associated unique assets', j.assetCount]])}<div class="callout">Validate customer/property identity when a job code is reused. Historical asset associations do not prove current site placement.</div><h3>Project margin</h3><button data-action="margin" data-id="${esc(id)}">Inspect project revenue, costs and margin</button><h3>Invoice evidence</h3>${inv.map(r => `<div class="mini-card"><div class="title"><button class="text-button" data-action="invoice" data-id="${esc(r.id)}">${esc(r.invoice)}</button><strong>${money(r.amount)}</strong></div><p>${esc(r.direction)} · ${esc(statusLabel(r))} · ${esc(r.name)}</p></div>`).join('') || '<p class="hint">No invoices found.</p>'}<h3>Asset evidence</h3>${assets.slice(0, 10).map(a => `<div class="mini-card"><button class="text-button" data-action="asset" data-id="${esc(a.id)}">${esc(a.name)}</button><p>${esc(a.id)} · ${esc(a.state)} · ${money(a.cost)}</p></div>`).join('') || '<p class="hint">No assets found.</p>'}<h3>Delivery and decision context</h3>${work.slice(0, 14).map(t => `<div class="mini-card"><button class="text-button" data-action="task" data-id="${esc(t.id)}">${esc(t.name)}</button><p>${t.completed ? 'Complete' : t.blockedBy.length ? 'Waiting for preceding work' : 'Open'} · ${esc(t.owner)}</p></div>`).join('') || '<p class="hint">Open Live Asana for current workflow tasks.</p>'}`);
}
function showTask(id) {
  const t = state.data.workflow.find(t => t.id === id); if (!t) return;
  const deps = t.dependencies.map(id => state.data.workflow.find(t => t.id === id)).filter(Boolean);
  modal(t.name, `${sourceBadge()}${details([['Job Code', t.job || 'Not supplied'], ['Owner', t.owner], ['Status', t.completed ? 'Complete' : t.approval || 'Open'], ['Due date', date(t.due)]])}${t.exposure == null ? '' : `<div class="callout info">Related exposure: ${money(t.exposure)}. Reference only; excluded from invoice totals.</div>`}<h3>Preceding work</h3>${deps.map(dep => `<div class="mini-card"><button class="text-button" data-action="task" data-id="${esc(dep.id)}">${esc(dep.name)}</button><p>${dep.completed ? 'Complete' : 'Open'}</p></div>`).join('') || '<p class="hint">No preceding workflow task in this dataset.</p>'}${link(t.url, 'Open task in Asana')}`);
}
function sources() {
  const d = state.data;
  modal('Know what the numbers mean', `<p>${esc(d.provenance)}</p><ul class="inline-list">${d.warnings.map(w => `<li>${esc(w)}</li>`).join('')}</ul><h3>Three separate data sources</h3><p class="hint">Live Asana refreshes the five configured demo projects every 60 seconds while this page is visible. This is a curated subset. The historical export contains the full supplied invoice/asset snapshot as of 25 November 2026. Illustrative demo mode contains invented records only. A failed refresh keeps the previous result visibly marked as stale.</p><h3>Financial calculations</h3><p class="hint">Open AR: eligible, issued AR invoice face values that are not Paid. Overdue AR: open AR with an original due date before the selected source date. Pending AP: eligible unsettled AP records. Missing amounts are excluded from monetary totals. Paid status is derived from the financial status field/source stage, not task completion.</p><p class="hint">Invoice amounts, contract value and review exposure are distinct. Exposure is never added to invoice totals. No partial-payment balance is inferred. USD is assumed because the exports do not include a currency column.</p><h3>Cash movements and project margins</h3><p class="hint">Cash movements use dated payment records when supplied. Otherwise paid invoice face values and paid dates are shown as a labelled proxy. Missing, invalid or future dates are excluded. Project gross margin is (project revenue minus total direct project costs) divided by project revenue; missing values and zero revenue do not create a margin percentage. Sample margins are separate from recorded figures.</p><h3>Inventory calculations</h3><p class="hint">Assets are deduplicated by Asset ID. Current recorded state and historical job associations are separate. Acquisition cost is not depreciated book value. Asset cost across jobs is not additive.</p><h3>Sample planning figures</h3><p class="hint">Cash on hand, escrow, monthly revenue/expenses and depreciation are labelled sample scenarios. The collection slider is a sensitivity calculation, not a forecast or payment instruction.</p><h3>Access and AI</h3><p class="hint">Asana access is read-only and limited to this demo's project allowlist. Credentials are stored in an encrypted, HttpOnly session cookie for up to eight hours, never in browser storage or repository source. The historical export is encrypted on the server. AI receives calculated metrics and relevant records only, and cannot change data or execute payments.</p>`);
}
function connect() {
  modal(state.auth.connected ? 'Your Asana connection' : 'Connect the Timesheets demo', state.auth.connected ? `<p>Connected as <strong>${esc(state.auth.name)}</strong>.</p><p class="hint">Read-only access to the configured ASH demo projects. Session expires ${date(new Date(state.auth.expiresAt).toISOString())} at ${time(state.auth.expiresAt)}.</p><div class="callout info">The page refreshes every 60 seconds while visible. Changes in Asana appear after the next successful refresh. A private project the token cannot access is shown as a source warning.</div><button class="primary" data-action="use-asana">Open live data</button> <button data-action="disconnect">Disconnect</button>` : `<p>Use an Asana personal access token from the account that can open the ASH demo projects in the Timesheets workspace.</p><form id="connection-form" class="connection-form"><label for="asana-token">Asana personal access token</label><input id="asana-token" type="password" autocomplete="off" spellcheck="false" required maxlength="2000" placeholder="Enter directly here, not in chat"><p>The token is sent to this site's backend over HTTPS, validated against Asana, then encrypted in an HttpOnly session cookie. It is not saved in browser storage or logged. The dashboard only reads the configured ASH projects.</p><button class="primary" type="submit">Connect securely</button><div id="connect-error" role="alert"></div></form><p class="hint">Create a token in Asana's Developer Console → Personal access tokens. Do not share it in chat or commit it to GitHub. The session lasts up to eight hours.</p>${state.auth.sessionReady === false ? '<div class="callout error">Server session configuration is not ready. Set APP_SESSION_SECRET on Vercel before connecting.</div>' : ''}`);
  if ($('#connection-form')) $('#connection-form').onsubmit = async e => {
    e.preventDefault(); const token = $('#asana-token').value.trim(); $('#asana-token').value = '';
    const button = $('#connection-form button'); button.disabled = true; button.textContent = 'Connecting…';
    try { state.auth = { ...state.auth, ...await api('connect', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) }) }; closeModal(); await refresh('asana'); toast('Connected to Asana'); }
    catch (e) { if ($('#connect-error')) $('#connect-error').innerHTML = `<div class="callout error">${esc(e.message)}</div>`; }
    finally { if (button.isConnected) { button.disabled = false; button.textContent = 'Connect securely'; } }
  };
}
function toast(text) { $('#toast').innerHTML = `<div class="toast">${esc(text)}</div>`; setTimeout(() => $('#toast').innerHTML = '', 3500); }
function csv(type) {
  const rows = type === 'invoices' ? filteredInvoices().map(r => [r.id, r.invoice, r.name, r.job, r.direction, statusLabel(r), r.amount, r.due, state.data.provenance]) : filteredAssets().map(a => [a.id, a.name, a.state, a.cost, a.jobs.join('; '), state.data.provenance]);
  const headers = type === 'invoices' ? ['Record ID', 'Invoice', 'Property', 'Job Code', 'Cash direction', 'Invoice status', 'Invoice amount USD', 'Original due', 'Source'] : ['Asset ID', 'Name', 'State', 'Acquisition cost USD', 'Historical job codes', 'Source'];
  const quote = v => '"' + (/^[=+@\-\t\r]/.test(String(v ?? '')) ? "'" : '') + String(v ?? '').replace(/"/g, '""') + '"';
  const url = URL.createObjectURL(new Blob(['\ufeff' + [headers, ...rows].map(r => r.map(quote).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = `ASH_${type}_${state.data.mode}_${state.data.asOf}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); toast('Filtered data exported');
}
function nav(page) { closeModal(); if (state.page !== page) resetFilters(); state.page = page; location.hash = page; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-action]'); if (!b || b.disabled) return;
  const { action, id, type } = b.dataset;
  if (action === 'nav') nav(id);
  else if (action === 'refresh') refresh();
  else if (action === 'close') closeModal();
  else if (action === 'connect') connect();
  else if (action === 'use-asana') { closeModal(); refresh('asana'); }
  else if (action === 'disconnect') { try { await api('disconnect', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }); state.auth = { ...state.auth, connected: false }; closeModal(); await refresh('sample'); toast('Disconnected'); } catch (e) { toast(e.message); } }
  else if (action === 'sources') sources();
  else if (action === 'job') showJob(id);
  else if (action === 'margin') showMargin(id);
  else if (action === 'cash-month') showCashMonth(id);
  else if (action === 'invoice-status') { state.status = id; state.pageNumber = 0; render(); }
  else if (action === 'invoice') showInvoice(id);
  else if (action === 'asset') showAsset(id);
  else if (action === 'task') showTask(id);
  else if (action === 'evidence') { if (type === 'invoice') showInvoice(id); else if (type === 'asset') showAsset(id); else if (type === 'margin') showMargin(state.data.margins.find(m => m.id === id)?.job); else if (type === 'payment') showCashMonth(state.data.cash.rows.find(r => r.id === id)?.date.slice(0, 7)); else if (type === 'contract') { const c = state.data.contracts.find(c => c.id === id); if (c) modal(c.name, details([['Job Code', c.job || 'Not supplied'], ['Contract value', money(c.value)], ['Stage', c.stage]]) + link(c.url, 'Open intake record')); } else showTask(id); }
  else if (action === 'ar' || action === 'ap' || action === 'overdue') { nav('finance'); state.direction = action === 'ap' ? 'AP' : 'AR'; state.status = action === 'overdue' ? 'Past due' : 'Open'; render(); }
  else if (action === 'inventory' || action === 'asset-state') { nav('inventory'); state.assetState = action === 'inventory' ? 'Available' : id; render(); }
  else if (action === 'workflow') nav('workflow');
  else if (action === 'prev' || action === 'next') { state.pageNumber += action === 'next' ? 1 : -1; $('#results').innerHTML = id === 'finance' ? invoiceTable() : id === 'margins' ? marginTable() : assetTable(); }
  else if (action === 'export') csv(id);
  else if (action === 'prompt') askQuestion(id);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeModal();
  if (e.key === 'Tab' && $('#modal .drawer')) { const all = [...$('#modal .drawer').querySelectorAll('button,a[href],input,select')].filter(e => !e.disabled), first = all[0], last = all.at(-1); if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); } }
});
window.addEventListener('hashchange', () => { const next = location.hash.slice(1); if (pages.some(p => p[0] === next) && next !== state.page) { resetFilters(); state.page = next; render(); } });
$('#source').onchange = e => { const mode = e.target.value; if (!state.auth.connected && mode !== 'sample') { e.target.value = state.mode; connect(); } else refresh(mode); };
document.addEventListener('visibilitychange', () => { if (!document.hidden && state.mode === 'asana') refresh('asana', true); });
setInterval(() => { if (!document.hidden && state.mode === 'asana' && !state.loading && !state.asking) refresh('asana', true); }, 60000);
async function boot() { try { state.auth = await api('status'); } catch { state.auth = {}; } await refresh(state.auth.connected ? 'asana' : 'sample'); }
boot();
