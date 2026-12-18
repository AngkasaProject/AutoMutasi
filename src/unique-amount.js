const crypto = require('node:crypto');

class UniqueAmountAllocationError extends Error {
  constructor(status, message, code = null) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function chooseUniqueCode(baseAmount, usedAmounts, customCode, randomInt = crypto.randomInt) {
  if (!Number.isSafeInteger(baseAmount) || baseAmount < 1 || baseAmount > Number.MAX_SAFE_INTEGER - 999) {
    throw new UniqueAmountAllocationError(400, 'Nominal dasar tidak valid untuk penambahan kode unik');
  }

  const used = usedAmounts instanceof Set ? usedAmounts : new Set(usedAmounts);
  if (customCode !== undefined) {
    if (!Number.isSafeInteger(customCode) || customCode < 1 || customCode > 999) {
      throw new UniqueAmountAllocationError(400, 'unique_code harus berupa bilangan bulat dari 1 sampai 999');
    }
    if (used.has(baseAmount + customCode)) {
      throw new UniqueAmountAllocationError(
        409,
        'Nominal akhir sudah dipakai order pending lain di environment ini',
        'UNIQUE_AMOUNT_CONFLICT',
      );
    }
    return customCode;
  }

  const start = randomInt(0, 999);
  for (let offset = 0; offset < 999; offset += 1) {
    const candidate = 1 + ((start + offset) % 999);
    if (!used.has(baseAmount + candidate)) return candidate;
  }
  throw new UniqueAmountAllocationError(
    409,
    'Semua kode unik 1 sampai 999 sedang dipakai; coba lagi setelah order lain selesai',
    'UNIQUE_AMOUNT_CONFLICT',
  );
}

module.exports = { UniqueAmountAllocationError, chooseUniqueCode };
