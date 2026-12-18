const test = require('node:test');
const assert = require('node:assert/strict');
const { UniqueAmountAllocationError, chooseUniqueCode } = require('../src/unique-amount');

test('automatic unique code chooses a random available value from 1 through 999', () => {
  const code = chooseUniqueCode(50000, new Set([50001, 50999]), undefined, () => 0);
  assert.equal(code, 2);
});

test('custom unique code is accepted when the final amount is available', () => {
  assert.equal(chooseUniqueCode(50000, new Set(), 17), 17);
});

test('custom unique code rejects out-of-range values and amount collisions', () => {
  assert.throws(() => chooseUniqueCode(50000, new Set(), 0), UniqueAmountAllocationError);
  assert.throws(
    () => chooseUniqueCode(50000, new Set([50017]), 17),
    error => error.status === 409 && error.code === 'UNIQUE_AMOUNT_CONFLICT',
  );
});

test('automatic allocation rejects when all 999 final amounts are reserved', () => {
  const used = new Set(Array.from({ length: 999 }, (_, index) => 50001 + index));
  assert.throws(
    () => chooseUniqueCode(50000, used, undefined, () => 0),
    error => error.status === 409 && error.code === 'UNIQUE_AMOUNT_CONFLICT',
  );
});

test('base amount cannot overflow when a unique code is added', () => {
  assert.throws(() => chooseUniqueCode(Number.MAX_SAFE_INTEGER, new Set()), error => error.status === 400);
});
