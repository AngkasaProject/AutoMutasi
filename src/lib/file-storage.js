const crypto = require('node:crypto');
const { getRuntime, setDefaultRuntime } = require('./runtime-context');

const IMAGE_TYPES = new Map([
  ['image/png', bytes => bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))],
  ['image/jpeg', bytes => bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff],
  ['image/webp', bytes => bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP']
]);

function decodeImageData(dataUrl, maxBytes) {
  if (typeof dataUrl !== 'string') throw new Error('Data gambar wajib berupa data URL');
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
  if (!match) throw new Error('Format gambar harus PNG, JPG, atau WebP');
  const bytes = Buffer.from(match[2], 'base64');
  if (!bytes.length || bytes.length > maxBytes || bytes.toString('base64') !== match[2]) {
    throw new Error(`Ukuran gambar harus antara 1 byte dan ${Math.floor(maxBytes / (1024 * 1024))} MB`);
  }
  const validate = IMAGE_TYPES.get(match[1]);
  if (!validate(bytes)) throw new Error('Konten gambar tidak cocok dengan format yang dinyatakan');
  return { bytes, contentType: match[1] };
}

function createR2Storage(bucket) {
  if (!bucket || typeof bucket.put !== 'function' || typeof bucket.get !== 'function') {
    throw new Error('R2 bucket binding tidak tersedia');
  }
  return {
    async put(key, bytes, contentType) {
      await bucket.put(key, bytes, { httpMetadata: { contentType } });
      return { key, contentType, size: bytes.length };
    },
    async get(key) {
      const object = await bucket.get(key);
      if (!object) return null;
      return { bytes: await object.arrayBuffer(), contentType: object.httpMetadata?.contentType || 'application/octet-stream' };
    },
    async delete(key) {
      await bucket.delete(key);
    }
  };
}

function setFileStorage(storage) {
  setDefaultRuntime({ fileStorage: storage });
}

function getFileStorage() {
  const storage = getRuntime().fileStorage;
  if (!storage) throw new Error('File storage runtime belum dikonfigurasi');
  return storage;
}

function makeImageKey(scope, environment, contentType) {
  const extension = contentType === 'image/jpeg' ? 'jpg' : contentType.slice('image/'.length);
  return `${scope}/${environment}/${crypto.randomUUID()}.${extension}`;
}

module.exports = {
  createR2Storage,
  decodeImageData,
  getFileStorage,
  makeImageKey,
  setFileStorage
};
