const fs = require('node:fs/promises');
const path = require('node:path');

function createLocalStorage(root = process.env.UPLOADS_DIR || './data/uploads') {
  const rootPath = path.resolve(root);
  const resolveKey = key => {
    if (typeof key !== 'string' || !/^[a-z0-9/_.-]+$/.test(key) || key.includes('..')) {
      throw new Error('Kunci file tidak valid');
    }
    const target = path.resolve(rootPath, key);
    if (!target.startsWith(`${rootPath}${path.sep}`)) throw new Error('Lokasi file tidak valid');
    return target;
  };
  return {
    async put(key, bytes, contentType) {
      const target = resolveKey(key);
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, bytes, { flag: 'wx', mode: 0o600 });
      return { key, contentType, size: bytes.length };
    },
    async get(key) {
      const target = resolveKey(key);
      try {
        const bytes = await fs.readFile(target);
        const contentType = key.endsWith('.png') ? 'image/png' : key.endsWith('.jpg') ? 'image/jpeg' : 'image/webp';
        return { bytes, contentType };
      } catch (error) {
        if (error.code === 'ENOENT') return null;
        throw error;
      }
    },
    async delete(key) {
      try {
        await fs.unlink(resolveKey(key));
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
    }
  };
}

module.exports = { createLocalStorage };
