export const WORKSPACE = '1212088393553097';
export const PROJECTS = [
  { id: '1221154824290578', role: 'intake', label: 'Contract & Job Intake' },
  { id: '1221153116316629', role: 'delivery', label: 'Staging Delivery' },
  { id: '1221153072090368', role: 'finance', label: 'Finance & Invoicing' },
  { id: '1221153182189409', role: 'inventory', label: 'Inventory Intelligence' },
  { id: '1221153071881781', role: 'executive', label: 'Executive Intelligence' }
];
export const FIELDS = {
  amount: '1221169225032313', direction: '1221169225032315', invoiceStatus: '1221169225032319',
  job: '1221169225032326', assetState: '1221153182396526', cost: '1221153182396532',
  exposure: '1221154637256891', contractValue: '1221154819435418'
};
export const PORTFOLIO = 'https://app.asana.com/0/portfolio/1221153369565149/list';
export const projectUrl = id => `https://app.asana.com/1/${WORKSPACE}/project/${id}/list`;
export const taskUrl = id => `https://app.asana.com/1/${WORKSPACE}/task/${id}`;
