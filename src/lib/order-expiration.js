const { db } = require('./runtime-context');
const { now } = require('../middleware');

async function expirePendingOrders(timestamp = now()) {
  await db.batch([
    {
      sql: "UPDATE orders SET status='EXPIRED' WHERE status='PENDING' AND expires_at<=?",
      values: [timestamp]
    },
    {
      sql: "UPDATE checkout_sessions SET status='EXPIRED' WHERE status='PENDING' AND expires_at<=?",
      values: [timestamp]
    },
    {
      sql: `DELETE FROM amount_reservations WHERE order_id IN (
        SELECT id FROM orders WHERE status='EXPIRED'
      ) OR expires_at<=?`,
      values: [timestamp]
    }
  ]);
}

module.exports = { expirePendingOrders };
