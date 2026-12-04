export const round = n => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
export const total = rows => round(rows.reduce((s, r) => s + Number(r.amount || 0), 0));
export function today() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Edmonton', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
export function jobCode(v) { return String(v ?? '').trim().replace(/^(\d+)\.0+$/, '$1'); }
export function invoiceStatus(r) {
  if (r.stage === 'Paid') return 'Paid';
  if (r.stage === 'Void') return 'Void';
  if (r.stage === 'Draft') return 'Draft';
  if (r.stage === 'Requested') return 'Review / requested';
  if (r.stage === 'Sent') return r.overdue > 0 ? 'Past due' : 'Awaiting due';
  return 'Review / requested';
}
const numberOrNull = v => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null;
const validDay = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value + 'T12:00:00Z').toISOString().slice(0, 10) === value;
export function cashMovements(data, invoices) {
  const explicit = Array.isArray(data.cashMovements);
  const candidates = explicit ? data.cashMovements : invoices.filter(r => r.eligible !== false && r.stage === 'Paid').map(r => ({
    id: 'settlement-' + r.id, invoiceId: r.id, invoice: r.invoice, job: r.job, date: r.paidDate,
    amount: r.paidAmount ?? r.amount, direction: r.direction, sample: r.sample, url: r.url,
    basis: r.paidAmount == null ? 'Paid invoice proxy' : 'Recorded payment'
  }));
  const unique = [...new Map(candidates.map(r => [r.id, r])).values()];
  const rows = unique.filter(r => validDay(r.date) && r.date <= data.asOf && ['AR', 'AP'].includes(r.direction) && numberOrNull(r.amount) !== null && Number(r.amount) > 0)
    .map(r => ({ ...r, amount: Number(r.amount), basis: r.basis || 'Recorded payment' }));
  const end = new Date(data.asOf + 'T12:00:00Z');
  const months = Array.from({ length: 6 }, (_, i) => new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - 5 + i, 1)).toISOString().slice(0, 7));
  const periods = months.map(month => { const records = rows.filter(r => r.date.startsWith(month)); const inflow = total(records.filter(r => r.direction === 'AR')), outflow = total(records.filter(r => r.direction === 'AP')); return { month, inflow, outflow, net: round(inflow - outflow), count: records.length }; });
  return { rows, periods, excluded: unique.length - rows.length, proxy: rows.some(r => r.basis === 'Paid invoice proxy'),
    inflow: round(periods.reduce((s, p) => s + p.inflow, 0)), outflow: round(periods.reduce((s, p) => s + p.outflow, 0)), sample: rows.some(r => r.sample) };
}
export function projectMargins(data, jobs) {
  const financials = data.projectFinancials || [];
  return jobs.map(j => {
    const matches = financials.filter(f => f.job === j.id), f = matches.length === 1 ? matches[0] : null;
    const revenue = numberOrNull(f?.revenue), directCost = numberOrNull(f?.directCost), target = numberOrNull(f?.targetMargin);
    const complete = revenue !== null && revenue >= 0 && directCost !== null && directCost >= 0;
    const grossProfit = complete ? round(revenue - directCost) : null;
    const margin = complete && revenue > 0 ? round(grossProfit / revenue * 100) : null;
    return { id: f?.id || 'margin-' + j.id, job: j.id, name: f?.name || j.name, revenue, directCost, grossProfit, margin, target,
      variance: margin !== null && target !== null ? round(margin - target) : null, sample: Boolean(f?.sample),
      basis: f?.sample ? 'Sample estimate' : complete ? 'Recorded project fields' : matches.length > 1 ? 'Conflicting baselines' : 'Inputs not supplied', url: f?.url || null,
      costBasis: f?.costBasis || 'Direct delivery costs; excludes overhead and tax' };
  });
}
export function summarize(data) {
  const asOf = data.asOf || today();
  const assets = [...new Map(data.assets.map(a => [a.id, a])).values()];
  const invoices = [...new Map(data.invoices.map(r => [r.id, r])).values()].map(r => ({
    ...r, amount: r.amount == null ? null : Number(r.amount),
    overdue: r.stage === 'Sent' && r.due && r.due < asOf ? Math.max(0, Math.floor((Date.parse(asOf) - Date.parse(r.due)) / 86400000)) : 0
  }));
  const eligible = invoices.filter(r => r.eligible !== false && r.amount != null && Number.isFinite(r.amount));
  const ar = eligible.filter(r => r.direction === 'AR' && r.stage === 'Sent');
  const ap = eligible.filter(r => r.direction === 'AP' && !['Paid', 'Void'].includes(r.stage));
  const overdue = ar.filter(r => r.overdue > 0);
  const states = { Available: 0, 'Rented Out': 0, 'Under Maintenance': 0, Retired: 0, 'Review required': 0 };
  for (const a of assets) states[a.state] = (states[a.state] || 0) + 1;
  const codes = new Set([...invoices.map(r => r.job), ...assets.flatMap(a => a.jobs), ...(data.contracts || []).map(c => c.job), ...(data.projectFinancials || []).map(f => f.job), ...(data.workflow || []).map(t => t.job)].filter(Boolean));
  const jobs = [...codes].map(id => {
    const inv = eligible.filter(r => r.job === id), ast = assets.filter(a => a.jobs.includes(id));
    const contract = (data.contracts || []).find(c => c.job === id);
    return {
      id, name: contract?.name || inv.find(r => r.direction === 'AR' && r.stage === 'Sent')?.name || inv[0]?.name || `Job ${id}`,
      ar: total(inv.filter(r => r.direction === 'AR' && r.stage === 'Sent')),
      overdue: total(inv.filter(r => r.direction === 'AR' && r.overdue > 0)),
      ap: total(inv.filter(r => r.direction === 'AP' && !['Paid', 'Void'].includes(r.stage))),
      assetCount: ast.length, assetCost: round(ast.reduce((s, a) => s + a.cost, 0)),
      invoiceCount: inv.length, contract, sample: inv.some(r => r.sample)
    };
  }).sort((a, b) => b.overdue - a.overdue || b.ar - a.ar);
  const statusCounts = Object.fromEntries(['Paid', 'Past due', 'Awaiting due', 'Draft', 'Review / requested', 'Void'].map(status => [status, { AR: 0, AP: 0, total: 0 }]));
  for (const r of invoices.filter(r => r.eligible !== false && ['AR', 'AP'].includes(r.direction))) { const bucket = statusCounts[invoiceStatus(r)]; bucket[r.direction]++; bucket.total++; }
  const margins = projectMargins(data, jobs), cash = cashMovements({ ...data, asOf }, invoices);
  const stats = {
    invoiceRows: invoices.length, openAR: total(ar), openARCount: ar.length,
    overdueAR: total(overdue), overdueARCount: overdue.length, pendingAP: total(ap), pendingAPCount: ap.length,
    draftAR: total(eligible.filter(r => r.direction === 'AR' && ['Draft', 'Requested'].includes(r.stage))),
    paid: total(eligible.filter(r => r.stage === 'Paid')), uniqueAssets: assets.length, assetStates: states,
    assetCost: round(assets.reduce((s, a) => s + a.cost, 0)), lowCostAssets: assets.filter(a => a.cost <= 5).length,
    missingAmounts: invoices.filter(r => r.amount == null).length,
    paidMissingDates: invoices.filter(r => r.stage === 'Paid' && !r.paidDate).length,
    matchedJobs: jobs.filter(j => j.assetCount && j.invoiceCount).length,
    contracts: (data.contracts || []).length,
    contractValue: round((data.contracts || []).reduce((s, c) => s + Number(c.value || 0), 0)),
    workflowOpen: (data.workflow || []).filter(t => !t.completed).length,
    invoiceStatusCounts: statusCounts,
    cashInflow: cash.inflow, cashOutflow: cash.outflow, cashNet: round(cash.inflow - cash.outflow),
    marginProjects: margins.filter(m => m.margin !== null && !m.sample).length
  };
  const taskMap = new Map((data.workflow || []).map(t => [t.id, t]));
  const workflow = (data.workflow || []).map(t => ({ ...t, blockedBy: (t.dependencies || []).filter(id => taskMap.has(id) && !taskMap.get(id).completed) }));
  return { ...data, asOf, invoices, assets, jobs, stats, workflow, cash, margins };
}
export function evidenceFor(data, question) {
  const words = question.toLowerCase().split(/\W+/).filter(w => w.length > 2);
  const code = question.match(/\b\d{3,5}\b/)?.[0];
  const score = r => (code && (r.job === code || r.jobs?.includes(code)) ? 100 : 0) + words.filter(w => JSON.stringify(r).toLowerCase().includes(w)).length;
  const select = (rows, type, limit) => rows.map(r => ({ r, n: score(r) })).sort((a, b) => b.n - a.n).slice(0, limit).map(({ r }) => ({ ...r, evidenceType: type }));
  return [...select(data.invoices, 'invoice', 10), ...select(data.assets, 'asset', 5), ...select(data.workflow || [], 'workflow', 8), ...select(data.contracts || [], 'contract', 5), ...select(data.margins || [], 'margin', 6), ...select(data.cash?.rows || [], 'payment', 6)];
}
