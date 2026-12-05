const crypto = require('node:crypto');
const { db } = require('./runtime-context');
const { chooseUniqueCode } = require('../unique-amount');
const { now } = require('../middleware');

async function reserveUniqueAmount(environment, baseAmount, customCode, expiresAt) {
  const reservationId = crypto.randomUUID();
  const timestamp = now();
  await db.batch([
    { sql: 'DELETE FROM amount_reservations WHERE expires_at<=?', values: [timestamp] },
    {
      sql: `DELETE FROM amount_reservations
        WHERE order_id IS NOT NULL AND order_id NOT IN (
          SELECT id FROM orders WHERE status='PENDING' AND expires_at>?
        )`,
      values: [timestamp]
    }
  ]);
  const pendingAmounts = await db.prepare(`SELECT amount FROM orders
    WHERE environment=? AND status='PENDING' AND expires_at>?`).all(environment, timestamp);
  const reservedAmounts = await db.prepare(`SELECT amount FROM amount_reservations
    WHERE environment=? AND expires_at>?`).all(environment, timestamp);
  const usedAmounts = new Set([...pendingAmounts, ...reservedAmounts].map(row => row.amount));
  const code = chooseUniqueCode(baseAmount, usedAmounts, customCode);
  const amount = baseAmount + code;
  await db.prepare('INSERT INTO amount_reservations (id,environment,amount,expires_at) VALUES(?,?,?,?)')
    .run(reservationId, environment, amount, expiresAt);
  return { id: reservationId, amount, code };
}

module.exports = { reserveUniqueAmount };
