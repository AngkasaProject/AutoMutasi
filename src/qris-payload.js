class QrisPayloadError extends Error {
  constructor(message) {
    super(message);
    this.name = 'QrisPayloadError';
  }
}

function parseEmvFields(payload) {
  if (typeof payload !== 'string' || !payload.length || /[^\x20-\x7e]/.test(payload)) {
    throw new QrisPayloadError('Payload QRIS harus berupa teks EMV yang valid');
  }

  const fields = [];
  let offset = 0;
  while (offset < payload.length) {
    const tag = payload.slice(offset, offset + 2);
    const lengthText = payload.slice(offset + 2, offset + 4);
    if (!/^\d{2}$/.test(tag) || !/^\d{2}$/.test(lengthText)) {
      throw new QrisPayloadError('Struktur tag payload QRIS tidak valid');
    }

    const length = Number(lengthText);
    const valueStart = offset + 4;
    const valueEnd = valueStart + length;
    if (valueEnd > payload.length) {
      throw new QrisPayloadError('Panjang tag payload QRIS tidak sesuai');
    }
    fields.push({ tag, value: payload.slice(valueStart, valueEnd) });
    offset = valueEnd;
  }
  return fields;
}

function encodeField({ tag, value }) {
  const length = Buffer.byteLength(value, 'ascii');
  if (!/^\d{2}$/.test(tag) || length > 99 || value.length !== length) {
    throw new QrisPayloadError('Nilai tag payload QRIS tidak dapat dikodekan');
  }
  return `${tag}${String(length).padStart(2, '0')}${value}`;
}

function calculateCrc16(payload) {
  let crc = 0xffff;
  for (let index = 0; index < payload.length; index += 1) {
    crc ^= payload.charCodeAt(index) << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1;
    }
  }
  return (crc & 0xffff).toString(16).toUpperCase().padStart(4, '0');
}

function buildDynamicQrisPayload(staticPayload, amount) {
  if (!Number.isSafeInteger(amount) || amount <= 0 || String(amount).length > 13) {
    throw new QrisPayloadError('Nominal QRIS harus berupa bilangan bulat positif hingga 13 digit');
  }

  const fields = parseEmvFields(staticPayload);
  const crcField = fields.pop();
  if (crcField?.tag !== '63' || !/^[0-9A-F]{4}$/i.test(crcField.value)) {
    throw new QrisPayloadError('Checksum payload QRIS tidak ditemukan');
  }
  if (calculateCrc16(staticPayload.slice(0, -4)) !== crcField.value.toUpperCase()) {
    throw new QrisPayloadError('Checksum payload QRIS tidak valid');
  }

  for (const tag of ['00', '01', '53', '58']) {
    if (fields.filter(field => field.tag === tag).length !== 1) {
      throw new QrisPayloadError(`Tag wajib QRIS ${tag} tidak valid`);
    }
  }

  const payloadFormat = fields.find(field => field.tag === '00');
  const initiationMethod = fields.find(field => field.tag === '01');
  const currency = fields.find(field => field.tag === '53');
  const country = fields.find(field => field.tag === '58');
  const currencyIndex = fields.indexOf(currency);
  const countryIndex = fields.indexOf(country);
  if (payloadFormat.value !== '01' || !['11', '12'].includes(initiationMethod.value)
    || currency.value !== '360' || country.value !== 'ID' || currencyIndex > countryIndex) {
    throw new QrisPayloadError('Payload bukan QRIS Indonesia yang dapat dibuat dinamis');
  }

  initiationMethod.value = '12';
  const outputFields = fields.filter(field => field.tag !== '54');
  const outputCurrencyIndex = outputFields.indexOf(currency);
  outputFields.splice(outputCurrencyIndex + 1, 0, { tag: '54', value: String(amount) });
  const crcInput = `${outputFields.map(encodeField).join('')}6304`;
  return `${crcInput}${calculateCrc16(crcInput)}`;
}

module.exports = { buildDynamicQrisPayload, QrisPayloadError };
