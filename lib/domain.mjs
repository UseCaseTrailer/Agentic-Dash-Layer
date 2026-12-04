export const round = n => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
export const total = rows => round(rows.reduce((s, r) => s + Number(r.amount || 0), 0));
export function today() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Edmonton', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
export function jobCode(v) { return String(v ?? '').trim().replace(/^(\d+)\.0+$/, '$1'); }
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
  const codes = new Set([...invoices.map(r => r.job), ...assets.flatMap(a => a.jobs), ...(data.contracts || []).map(c => c.job)].filter(Boolean));
  const jobs = [...codes].map(id => {
    const inv = eligible.filter(r => r.job === id), ast = assets.filter(a => a.jobs.includes(id));
    const contract = (data.contracts || []).find(c => c.job === id);
    return {
      id, name: contract?.name || inv.find(r => r.direction === 'AR' && r.stage === 'Sent')?.name || inv[0]?.name || `Job ${id}`,
      ar: total(inv.filter(r => r.direction === 'AR' && r.stage === 'Sent')),
      overdue: total(inv.filter(r => r.direction === 'AR' && r.overdue > 0)),
      ap: total(inv.filter(r => r.direction === 'AP' && r.stage !== 'Paid')),
      assetCount: ast.length, assetCost: round(ast.reduce((s, a) => s + a.cost, 0)),
      invoiceCount: inv.length, contract, sample: inv.some(r => r.sample)
    };
  }).sort((a, b) => b.overdue - a.overdue || b.ar - a.ar);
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
    workflowOpen: (data.workflow || []).filter(t => !t.completed).length
  };
  const taskMap = new Map((data.workflow || []).map(t => [t.id, t]));
  const workflow = (data.workflow || []).map(t => ({ ...t, blockedBy: (t.dependencies || []).filter(id => taskMap.has(id) && !taskMap.get(id).completed) }));
  return { ...data, asOf, invoices, assets, jobs, stats, workflow };
}
export function evidenceFor(data, question) {
  const words = question.toLowerCase().split(/\W+/).filter(w => w.length > 2);
  const code = question.match(/\b\d{3,5}\b/)?.[0];
  const score = r => (code && (r.job === code || r.jobs?.includes(code)) ? 100 : 0) + words.filter(w => JSON.stringify(r).toLowerCase().includes(w)).length;
  const select = (rows, type, limit) => rows.map(r => ({ r, n: score(r) })).sort((a, b) => b.n - a.n).slice(0, limit).map(({ r }) => ({ ...r, evidenceType: type }));
  return [...select(data.invoices, 'invoice', 10), ...select(data.assets, 'asset', 5), ...select(data.workflow || [], 'workflow', 8), ...select(data.contracts || [], 'contract', 5)];
}
