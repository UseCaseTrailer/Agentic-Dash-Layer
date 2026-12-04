import { createHash } from 'node:crypto';
import { FIELDS, PROJECTS, taskUrl, projectUrl } from './config.mjs';
import { summarize, jobCode, today } from './domain.mjs';
const cache = new Map();
const taskFields = 'gid,name,notes,completed,approval_status,resource_subtype,due_on,start_on,modified_at,permalink_url,dependencies.gid,custom_fields.gid,custom_fields.name,custom_fields.number_value,custom_fields.text_value,custom_fields.enum_value.name,custom_fields.display_value,memberships.project.gid,memberships.section.name,assignee.name';
export async function asanaGet(token, path, fetcher = fetch) {
  const url = new URL('https://app.asana.com/api/1.0/' + path);
  const response = await fetcher(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20000) });
  if (!response.ok) {
    const error = new Error(response.status === 401 ? 'The Asana credential has expired or is invalid. Reconnect Asana.' : response.status === 403 ? 'This Asana account cannot access the requested demo project.' : response.status === 429 ? 'Asana is limiting requests. Try refreshing in a minute.' : 'Asana could not return the requested data.');
    error.status = response.status; throw error;
  }
  return response.json();
}
async function taskPages(token, project, fetcher) {
  let result = [], offset;
  for (let page = 0; page < 30; page++) {
    const q = new URLSearchParams({ limit: '100', opt_fields: taskFields, completed_since: '1970-01-01T00:00:00Z' });
    if (offset) q.set('offset', offset);
    const body = await asanaGet(token, `projects/${project}/tasks?${q}`, fetcher);
    result.push(...body.data); offset = body.next_page?.offset;
    if (!offset) return result;
  }
  throw new Error('This project exceeds the demo refresh limit; no partial totals were returned.');
}
function field(t, key) { const f = (t.custom_fields || []).find(f => f.gid === FIELDS[key]); return f?.number_value ?? f?.enum_value?.name ?? f?.text_value ?? f?.display_value ?? null; }
const note = (t, label) => t.notes?.match(new RegExp('(?:^|\\n)' + label + ':\\s*([^\\n]+)'))?.[1]?.trim() || '';
function namedField(t, name) { const f = (t.custom_fields || []).find(f => f.name === name); return f?.number_value ?? f?.text_value ?? null; }
export function normalizeAsana(projects, tasks, warnings = []) {
  const unique = [...new Map(tasks.map(t => [t.gid, t])).values()];
  const invoices = [], assets = [], contracts = [], workflow = [], projectFinancials = [];
  for (const t of unique) {
    const memberships = t.memberships || [], inProject = role => memberships.some(m => m.project?.gid === PROJECTS.find(p => p.role === role)?.id);
    const job = jobCode(field(t, 'job')), amount = field(t, 'amount'), direction = field(t, 'direction');
    const status = field(t, 'invoiceStatus'), assetState = field(t, 'assetState');
    const url = t.permalink_url || taskUrl(t.gid), sample = /\bSAMPLE\b|ILLUSTRATIVE/i.test(t.name);
    const isInvoice = inProject('finance') && amount != null && ['AR', 'AP'].includes(direction);
    const isAsset = inProject('inventory') && assetState != null;
    if (isInvoice) invoices.push({ id: t.gid, name: note(t, 'Title') || t.name, invoice: note(t, 'Invoice') || t.name.split(' | ')[0], job, direction,
      status: status || 'Review', stage: status === 'Paid' ? 'Paid' : ['Past due', 'Awaiting due'].includes(status) ? 'Sent' : status === 'Draft' ? 'Draft' : 'Requested',
      amount: Number(amount), due: t.due_on || '', forecast: note(t, 'Forecast due date').replace('Missing', ''), paidDate: namedField(t, 'Payment date') || note(t, 'Paid date').replace('Missing', ''), paidAmount: namedField(t, 'Payment amount (USD)'),
      geo: note(t, 'Geo') || 'Not supplied', business: note(t, 'Business'), eligible: true, sample, url, source: 'Asana demo fields' });
    if (isAsset) assets.push({ id: note(t, 'Asset ID') || t.gid, taskId: t.gid, name: note(t, 'Name') || t.name, state: assetState,
      cost: Number(field(t, 'cost') || 0), jobs: [...new Set([job, ...note(t, 'Historical job codes').split(',').map(jobCode)].filter(Boolean))],
      orders: note(t, 'Historical order labels').split(';').map(s => s.trim()).filter(Boolean), rows: Number(note(t, 'Consolidated source rows') || 1), url, sample, source: 'Asana demo fields' });
    if (job && inProject('delivery') && (namedField(t, 'Project revenue (USD)') !== null || namedField(t, 'Project direct cost (USD)') !== null)) projectFinancials.push({ id: t.gid, job, name: 'Job ' + job,
      revenue: namedField(t, 'Project revenue (USD)'), directCost: namedField(t, 'Project direct cost (USD)'), targetMargin: namedField(t, 'Margin target (%)'), sample, url });
    if (inProject('intake') && !/^START HERE/.test(t.name)) contracts.push({ id: t.gid, name: t.name, job,
      value: field(t, 'contractValue'), stage: memberships.find(m => m.project?.gid === PROJECTS[0].id)?.section?.name || 'Uncategorized', completed: t.completed, url, sample });
    if (!isInvoice && !isAsset && !/^START HERE/.test(t.name) && (inProject('delivery') || inProject('executive'))) workflow.push({
      id: t.gid, name: t.name, job, completed: t.completed, approval: t.approval_status || null, due: t.due_on || '', start: t.start_on || '',
      owner: t.assignee?.name || 'Unassigned', exposure: field(t, 'exposure'), direction, status,
      section: memberships.find(m => m.project?.gid === PROJECTS[1].id)?.section?.name || 'Executive decisions',
      dependencies: (t.dependencies || []).map(d => d.gid), url, sample: true
    });
  }
  const syncedAt = new Date().toISOString();
  if (!projectFinancials.some(f => f.job === '1706') && workflow.some(t => t.job === '1706')) projectFinancials.push({ id: 'sample-margin-1706', job: '1706', name: 'Westbrook Lofts — Staging Delivery', revenue: 72000, directCost: 55440, targetMargin: 25, sample: true, costBasis: 'Sample labor, freight, installation, rental allocation and project supplies' });
  return summarize({ mode: 'asana', asOf: today(), syncedAt, invoices, assets, contracts, workflow, projects, projectFinancials,
    warnings: [...warnings, 'Live reads cover the curated Asana demo projects, not the complete 1,143-invoice / 3,944-asset exports.', 'Asana fields are read-only here. Historical asset associations do not prove current site placement.'],
    sample: { cashOnHand: 1280000, escrow: 342000, monthlyRevenue: 386000, monthlyExpenses: 294000, depreciation: 18400 },
    provenance: 'Asana demo workspace • current field values • 60-second refresh' });
}
export async function loadAsana(token, { fetcher = fetch } = {}) {
  const key = createHash('sha256').update(token).digest('hex');
  const stored = cache.get(key); if (stored && Date.now() - stored.time < 55000) return stored.data;
  const projects = [], tasks = [], warnings = [];
  // Limited parallelism avoids a burst against Asana while retaining project-level access warnings.
  for (let i = 0; i < PROJECTS.length; i += 2) {
    await Promise.all(PROJECTS.slice(i, i + 2).map(async project => {
      try {
        const [info, rows] = await Promise.all([
          asanaGet(token, `projects/${project.id}?opt_fields=name,current_status.color,current_status.title,due_on,start_on`, fetcher), taskPages(token, project.id, fetcher)
        ]);
        projects.push({ ...project, name: info.data.name, status: info.data.current_status?.color || 'none', due: info.data.due_on, url: projectUrl(project.id), taskCount: rows.length }); tasks.push(...rows);
      } catch (error) {
        if (project.role === 'finance' || project.role === 'inventory') throw error;
        warnings.push(`${project.label}: ${error.message}`);
      }
    }));
  }
  const data = normalizeAsana(projects, tasks, warnings);
  if (cache.size >= 12) cache.delete(cache.keys().next().value);
  cache.set(key, { time: Date.now(), data }); return data;
}
export function clearCache(token) { cache.delete(createHash('sha256').update(token).digest('hex')); }
