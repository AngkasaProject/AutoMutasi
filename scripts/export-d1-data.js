const path = require('node:path');
const { spawnSync } = require('node:child_process');

const WRANGLER = path.resolve(__dirname, '..', 'node_modules', 'wrangler', 'bin', 'wrangler.js');
const TABLES = [
  'admins',
  'accounts',
  'admin_sessions',
  'api_keys',
  'listener_api_keys',
  'listener_pairings',
  'qris_profiles',
  'webhook_configs',
  'webhook_deliveries',
  'orders',
  'amount_reservations',
  'mutations',
  'payment_status_audits',
  'checkout_return_origins',
  'checkout_links',
  'checkout_sessions',
  'checkout_brand_profiles'
];

function exportData(argumentsList) {
  if (!argumentsList.includes('--remote') && !argumentsList.includes('--local')) {
    throw new Error('Specify --remote or --local, and provide --output <file.sql>');
  }
  if (!argumentsList.includes('--output')) throw new Error('Provide --output <file.sql>');
  const args = [
    'd1', 'export', 'DB',
    ...argumentsList,
    '--no-schema',
    '--skip-confirmation',
    ...TABLES.flatMap(table => ['--table', table])
  ];
  const result = spawnSync(process.execPath, [WRANGLER, ...args], { stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error('Wrangler failed to export D1 application data');
}

if (require.main === module) {
  try {
    exportData(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { exportData };
