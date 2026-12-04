import { summarize, today } from './domain.mjs';
export function sampleData() {
  const asOf = today(), dates = days => new Date(Date.parse(asOf) + days * 86400000).toISOString().slice(0, 10);
  const names = ['Northline Residences', 'Alder House', 'Cedar Court', 'Harbour Place'];
  const invoices = Array.from({ length: 20 }, (_, i) => ({
    id: `sample-invoice-${i}`, name: names[i % 4], invoice: `DEMO-${1000 + i}`, job: `D${101 + i % 4}`,
    direction: i % 4 === 3 ? 'AP' : 'AR', stage: i > 14 ? 'Paid' : i < 3 ? 'Draft' : 'Sent',
    amount: [68500, 42000, 18750, 4800, 9600, 27350][i % 6], due: dates(i % 2 ? -14 - i : 7 + i),
    paidDate: i > 14 ? dates(-i) : '', geo: ['NY Metro', 'West Coast'][i % 2], eligible: true, sample: true, source: 'Illustrative demo'
  }));
  const states = ['Available', 'Available', 'Rented Out', 'Rented Out', 'Under Maintenance', 'Retired'];
  const assets = Array.from({ length: 96 }, (_, i) => ({ id: `DEMO-ASSET-${i + 1}`, name: ['Linen sofa', 'Oak console', 'Wool rug', 'Accent chair', 'Floor lamp', 'Dining table'][i % 6],
    state: states[i % 6], cost: [1250, 680, 220, 540, 165, 1100][i % 6], jobs: [`D${101 + i % 4}`], orders: ['Illustrative assignment'], sample: true, rows: 1 }));
  const stepNames = ['Signed contract and job setup', 'Validate billing and customer invoice', 'Finance readiness approval', 'Design and stock validation', 'Reserve and dispatch', 'Install and handover', 'Reconcile payments and asset return'];
  const workflow = stepNames.map((name, i) => ({ id: `sample-step-${i}`, name, job: 'D101', completed: i < 2,
    approval: i === 2 ? 'pending' : null, due: dates(i + 1), owner: ['Project Manager', 'Finance Lead', 'Finance Approver', 'Inventory Lead'][i % 4],
    section: i < 1 ? '01 | Contract and job setup' : i < 3 ? '02 | Billing and finance clearance' : i < 5 ? '03 | Design, stock and dispatch' : '04 | Installation and closeout',
    dependencies: i === 4 ? ['sample-step-2', 'sample-step-3'] : i > 0 ? [`sample-step-${i - 1}`] : [], sample: true }));
  return summarize({ mode: 'sample', asOf, syncedAt: new Date().toISOString(), invoices, assets, workflow,
    contracts: names.slice(0, 3).map((name, i) => ({ id: `sample-contract-${i}`, name, job: `D${101 + i}`, value: [72000, 55000, 89000][i], stage: ['05 | Signed — delivery handoff', '02 | Qualification and scope', '03 | Contract review'][i], completed: i === 0, sample: true })),
    cashMovements: invoices.filter(r => r.stage === 'Paid').flatMap((r, i) => [0.4, 0.6].map((share, n) => ({ id: `demo-payment-${i}-${n}`, invoiceId: r.id, invoice: r.invoice, job: r.job, date: dates(-15 - i * 27 - n * 12), amount: Math.round(r.amount * share * 100) / 100, direction: r.direction, sample: true }))),
    projectFinancials: names.map((name, i) => ({ id: `demo-margin-${i}`, job: `D${101 + i}`, name, revenue: [72000, 55000, 89000, 64000][i], directCost: [50400, 45100, 93450, 41600][i], targetMargin: 25, sample: true, costBasis: 'Sample labor, freight, installation, rental allocation and project supplies' })),
    projects: [], warnings: ['All records in this mode are invented examples. Connect Asana to read the actual demo workspace.'],
    sample: { cashOnHand: 1280000, escrow: 342000, monthlyRevenue: 386000, monthlyExpenses: 294000, depreciation: 18400 },
    provenance: 'Illustrative demo data • no client records' });
}
