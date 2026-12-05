const assert = require('node:assert/strict');
const test = require('node:test');
const QRCode = require('qrcode');
const jsQR = require('jsqr');
const { buildDynamicQrisPayload, QrisPayloadError } = require('../src/qris-payload');

function field(tag, value) {
  return `${tag}${String(Buffer.byteLength(value, 'ascii')).padStart(2, '0')}${value}`;
}

function crc16(payload) {
  let crc = 0xffff;
  for (let index = 0; index < payload.length; index += 1) {
    crc ^= payload.charCodeAt(index) << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1;
    }
  }
  return (crc & 0xffff).toString(16).toUpperCase().padStart(4, '0');
}

function parseFields(payload) {
  const fields = [];
  for (let offset = 0; offset < payload.length;) {
    const tag = payload.slice(offset, offset + 2);
    const length = Number(payload.slice(offset + 2, offset + 4));
    const start = offset + 4;
    fields.push({ tag, value: payload.slice(start, start + length) });
    offset = start + length;
  }
  return fields;
}

function staticQris() {
  const merchantAccount = `${field('00', 'A000000677010111')}${field('01', '1234545678')}`;
  const body = [
    field('00', '01'),
    field('01', '11'),
    field('26', merchantAccount),
    field('52', '0000'),
    field('53', '360'),
    field('58', 'ID'),
    field('59', 'MERCHANT'),
    field('60', 'JAKARTA')
  ].join('');
  const crcInput = `${body}6304`;
  return { payload: `${crcInput}${crc16(crcInput)}`, merchantAccount };
}

test('preserves numeric merchant account data and emits a valid dynamic QRIS payload', () => {
  const { payload: staticPayload, merchantAccount } = staticQris();
  const dynamicPayload = buildDynamicQrisPayload(staticPayload, 23555);
  const fields = parseFields(dynamicPayload);
  const byTag = tag => fields.find(item => item.tag === tag)?.value;

  assert.equal(byTag('01'), '12');
  assert.equal(byTag('26'), merchantAccount);
  assert.equal(byTag('53'), '360');
  assert.equal(byTag('54'), '23555');
  assert.equal(byTag('58'), 'ID');
  assert.equal(fields.at(-1).tag, '63');
  assert.equal(crc16(dynamicPayload.slice(0, -4)), byTag('63'));

  const qr = QRCode.create(dynamicPayload, { errorCorrectionLevel: 'M' });
  const scale = 6;
  const quietZone = 4;
  const dimension = (qr.modules.size + quietZone * 2) * scale;
  const image = new Uint8ClampedArray(dimension * dimension * 4);
  image.fill(255);
  for (let row = 0; row < qr.modules.size; row += 1) {
    for (let column = 0; column < qr.modules.size; column += 1) {
      if (!qr.modules.get(row, column)) continue;
      for (let y = 0; y < scale; y += 1) {
        for (let x = 0; x < scale; x += 1) {
          const pixel = (((row + quietZone) * scale + y) * dimension + (column + quietZone) * scale + x) * 4;
          image[pixel] = 0;
          image[pixel + 1] = 0;
          image[pixel + 2] = 0;
          image[pixel + 3] = 255;
        }
      }
    }
  }
  assert.equal(jsQR(image, dimension, dimension)?.data, dynamicPayload);
});

test('rejects malformed or checksum-invalid QRIS payloads', () => {
  const { payload } = staticQris();
  assert.throws(() => buildDynamicQrisPayload(`${payload.slice(0, -1)}0`, 10000), QrisPayloadError);
  assert.throws(() => buildDynamicQrisPayload('0002010102115802ID6304ABCD', 10000), QrisPayloadError);
});
