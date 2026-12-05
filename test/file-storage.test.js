const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const {
  createR2Storage,
  decodeImageData,
  makeImageKey
} = require('../src/lib/file-storage');
const { createLocalStorage } = require('../src/lib/local-file-storage');

const TINY_PNG_DATA_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lS8AAAAASUVORK5CYII=';

test('image uploads validate declared format, bytes, and size before storage', () => {
  const image = decodeImageData(TINY_PNG_DATA_URL, 1024);
  assert.equal(image.contentType, 'image/png');
  assert.ok(image.bytes.length > 8);
  assert.throws(() => decodeImageData('data:image/png;base64,SGVsbG8=', 1024), /tidak cocok/);
  assert.throws(() => decodeImageData(TINY_PNG_DATA_URL, 8), /Ukuran gambar/);
  assert.throws(() => decodeImageData('data:image/svg+xml;base64,PHN2Zz4=', 1024), /Format gambar/);
});

test('local storage round-trips and deletes image assets without allowing path traversal', async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'qris-file-storage-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const storage = createLocalStorage(directory);
  const image = decodeImageData(TINY_PNG_DATA_URL, 1024);
  const key = makeImageKey('branding', 'sandbox', image.contentType);

  await storage.put(key, image.bytes, image.contentType);
  const stored = await storage.get(key);
  assert.equal(stored.contentType, 'image/png');
  assert.deepEqual(stored.bytes, image.bytes);
  await assert.rejects(storage.get('../outside.png'), /tidak valid/);
  await storage.delete(key);
  assert.equal(await storage.get(key), null);
});

test('R2 storage adapter preserves content type and supports deletion', async () => {
  const objects = new Map();
  const bucket = {
    async put(key, bytes, options) {
      objects.set(key, { bytes: Buffer.from(bytes), contentType: options.httpMetadata.contentType });
    },
    async get(key) {
      const object = objects.get(key);
      return object ? {
        arrayBuffer: async () => object.bytes.buffer.slice(object.bytes.byteOffset, object.bytes.byteOffset + object.bytes.byteLength),
        httpMetadata: { contentType: object.contentType }
      } : null;
    },
    async delete(key) {
      objects.delete(key);
    }
  };
  const storage = createR2Storage(bucket);
  const image = decodeImageData(TINY_PNG_DATA_URL, 1024);
  await storage.put('branding/sandbox/logo.png', image.bytes, image.contentType);
  const stored = await storage.get('branding/sandbox/logo.png');
  assert.equal(stored.contentType, 'image/png');
  assert.deepEqual(Buffer.from(stored.bytes), image.bytes);
  await storage.delete('branding/sandbox/logo.png');
  assert.equal(await storage.get('branding/sandbox/logo.png'), null);
});
