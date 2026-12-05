const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const Database = require('better-sqlite3');

const WRANGLER = path.resolve(__dirname, '..', 'node_modules', 'wrangler', 'bin', 'wrangler.js');
const KEY_PATTERN = /^(?:qris|branding)\/(?:sandbox|production)\/[a-f0-9-]{36}\.(?:png|jpg|webp)$/;
const CONTENT_TYPES = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };

function getAssetKeys(database) {
  return database.prepare(`SELECT source_image_key AS key FROM qris_profiles WHERE source_image_key IS NOT NULL
    UNION SELECT logo_key AS key FROM checkout_brand_profiles WHERE logo_key IS NOT NULL
    ORDER BY key`).all().map(row => row.key);
}

function syncAssets(direction, databasePath, assetsPath, bucketName) {
  if (!['upload', 'download'].includes(direction) || !databasePath || !assetsPath || !bucketName) {
    throw new Error('Usage: node scripts/sync-assets.js <upload|download> <sqlite-file> <assets-directory> <r2-bucket>');
  }
  const database = new Database(path.resolve(databasePath), { readonly: true, fileMustExist: true });
  let keys;
  try {
    keys = getAssetKeys(database);
  } finally {
    database.close();
  }

  const root = path.resolve(assetsPath);
  for (const key of keys) {
    if (!KEY_PATTERN.test(key)) throw new Error(`Refusing unexpected storage key: ${key}`);
    const localPath = path.resolve(root, key);
    if (!localPath.startsWith(`${root}${path.sep}`)) throw new Error(`Invalid asset path: ${key}`);
    const extension = path.extname(key).slice(1);
    const args = direction === 'upload'
      ? ['r2', 'object', 'put', `${bucketName}/${key}`, '--remote', '--file', localPath, '--content-type', CONTENT_TYPES[extension], '--force']
      : ['r2', 'object', 'get', `${bucketName}/${key}`, '--remote', '--file', localPath];
    if (direction === 'upload' && !fs.existsSync(localPath)) {
      throw new Error(`Local asset is missing: ${localPath}`);
    }
    if (direction === 'download') {
      if (fs.existsSync(localPath)) throw new Error(`Refusing to overwrite local asset: ${localPath}`);
      fs.mkdirSync(path.dirname(localPath), { recursive: true });
    }
    const result = spawnSync(process.execPath, [WRANGLER, ...args], { stdio: 'inherit' });
    if (result.error || result.status !== 0) {
      if (direction === 'download') {
        try { fs.unlinkSync(localPath); } catch (error) {
          if (error.code !== 'ENOENT') console.error('Could not remove incomplete R2 download', error);
        }
      }
      if (result.error) throw result.error;
      throw new Error(`Wrangler failed to ${direction} R2 asset: ${key}`);
    }
    console.log(`${direction}: ${key}`);
  }
  console.log(`Synchronized ${keys.length} asset(s) ${direction === 'upload' ? 'to' : 'from'} R2.`);
}

if (require.main === module) {
  try {
    syncAssets(process.argv[2], process.argv[3], process.argv[4], process.argv[5]);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { getAssetKeys, syncAssets };
