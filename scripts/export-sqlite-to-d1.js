const fs = require('node:fs');
const path = require('node:path');
const { once } = require('node:events');
const Database = require('better-sqlite3');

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

function quoteIdentifier(value) {
  return `"${value.replace(/"/g, '""')}"`;
}

function quoteValue(value) {
  if (value === null) return 'NULL';
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
    return `X'${Buffer.from(value).toString('hex')}'`;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('Database contains a non-finite numeric value');
    return String(value);
  }
  if (typeof value === 'bigint') return value.toString();
  return `'${String(value).replace(/'/g, "''")}'`;
}

async function writeLine(stream, line) {
  if (!stream.write(`${line}\n`)) await once(stream, 'drain');
}

async function exportDatabase(databasePath, outputPath) {
  if (!databasePath || !outputPath) {
    throw new Error('Usage: node scripts/export-sqlite-to-d1.js <sqlite-file> <output.sql>');
  }
  const source = path.resolve(databasePath);
  const destination = path.resolve(outputPath);
  const database = new Database(source, { readonly: true, fileMustExist: true });
  const tables = new Set(database.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(row => row.name));
  const missing = TABLES.filter(table => !tables.has(table));
  if (missing.length) {
    database.close();
    throw new Error(`SQLite database schema is incomplete. Start the latest VPS version first; missing: ${missing.join(', ')}`);
  }

  fs.mkdirSync(path.dirname(destination), { recursive: true });
  const output = fs.createWriteStream(destination, { flags: 'wx', mode: 0o600 });
  let created = false;
  try {
    await once(output, 'open');
    created = true;
    await writeLine(output, '-- Import this data into a freshly migrated D1 database.');
    await writeLine(output, '-- Includes credentials, webhook secrets, and payment/account records; protect this file.');
    await writeLine(output, 'PRAGMA foreign_keys=OFF;');
    await writeLine(output, 'BEGIN TRANSACTION;');
    for (const table of TABLES) {
      const columns = database.pragma(`table_info(${quoteIdentifier(table)})`).map(column => column.name);
      if (!columns.length) throw new Error(`SQLite table has no columns: ${table}`);
      const columnList = columns.map(quoteIdentifier).join(',');
      const insert = database.prepare(`SELECT * FROM ${quoteIdentifier(table)} ORDER BY rowid`);
      for (const row of insert.iterate()) {
        const values = columns.map(column => quoteValue(row[column])).join(',');
        await writeLine(output, `INSERT INTO ${quoteIdentifier(table)} (${columnList}) VALUES (${values});`);
      }
    }
    await writeLine(output, 'COMMIT;');
    const finished = once(output, 'finish');
    output.end();
    await finished;
  } catch (error) {
    output.destroy();
    if (created) {
      try { fs.unlinkSync(destination); } catch (cleanupError) {
        if (cleanupError.code !== 'ENOENT') console.error('Could not remove incomplete export file', cleanupError);
      }
    }
    throw error;
  } finally {
    database.close();
  }
}

if (require.main === module) {
  exportDatabase(process.argv[2], process.argv[3])
    .then(() => console.log(`SQLite data export written to ${path.resolve(process.argv[3])}`))
    .catch(error => {
      console.error(error.message);
      process.exitCode = 1;
    });
}

module.exports = { exportDatabase, quoteValue };
