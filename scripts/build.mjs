import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
for (const dir of ['api', 'lib', 'public']) {
  for (const file of readdirSync(dir).filter(f => /\.(js|mjs)$/.test(f))) execFileSync(process.execPath, ['--check', `${dir}/${file}`], { stdio: 'inherit' });
}
for (const file of ['public/index.html', 'public/app.js', 'public/styles.css', 'server-data/export-snapshot.enc']) if (!existsSync(file)) throw new Error(`Missing build input: ${file}`);
for (const file of readdirSync('public')) {
  const content = readFileSync('public/' + file, 'utf8');
  if (/APP_SESSION_SECRET=|"invoices":\[|"assets":\[/.test(content)) throw new Error('Private configuration or embedded source records found in public assets.');
}
console.log('Build verified: client assets, server functions and encrypted snapshot.');
