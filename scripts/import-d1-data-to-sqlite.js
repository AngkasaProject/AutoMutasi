const fs = require('node:fs');
const path = require('node:path');

function importData(databasePath, exportPath) {
  if (!databasePath || !exportPath) {
    throw new Error('Usage: node scripts/import-d1-data-to-sqlite.js <migrated-sqlite-file> <d1-data-export.sql>');
  }
  const databaseFile = path.resolve(databasePath);
  const sqlFile = path.resolve(exportPath);
  if (fs.existsSync(databaseFile)) throw new Error('Refusing to overwrite an existing SQLite file; choose a new target path');
  const sql = fs.readFileSync(sqlFile, 'utf8');
  if (!sql.trim()) throw new Error('D1 export file is empty');

  fs.mkdirSync(path.dirname(databaseFile), { recursive: true });
  process.env.DATABASE_FILE = databaseFile;
  delete require.cache[require.resolve('../src/db')];
  const { db, runMigrations, ensureIndexes } = require('../src/db');
  try {
    runMigrations();
    ensureIndexes();
    db.exec(sql);
  } finally {
    db.close();
  }
}

if (require.main === module) {
  try {
    importData(process.argv[2], process.argv[3]);
    console.log(`D1 data imported into ${path.resolve(process.argv[2])}`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { importData };
