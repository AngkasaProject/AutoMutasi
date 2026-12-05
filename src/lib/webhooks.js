const crypto = require('node:crypto');
const { db } = require('../db');
const { now } = require('../middleware');

async function deliver(event, url, secret, environment) {
  const body = JSON.stringify(event);
  const signature = crypto.createHmac('sha256', secret).update(body).digest('hex');
  const deliveryId = crypto.randomUUID();
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-event-id': event.id, 'x-signature': signature },
      body,
      signal: AbortSignal.timeout(8000)
    });
    db.prepare('INSERT INTO webhook_deliveries (id,event_id,url,status,attempted_at,environment) VALUES(?,?,?,?,?,?)')
      .run(deliveryId, event.id, url, response.ok ? 'DELIVERED' : `HTTP_${response.status}`, now(), environment);
  } catch {
    db.prepare('INSERT INTO webhook_deliveries (id,event_id,url,status,attempted_at,environment) VALUES(?,?,?,?,?,?)')
      .run(deliveryId, event.id, url, 'FAILED', now(), environment);
  }
}

function dispatchWebhooks(event, environment) {
  const webhooks = db.prepare('SELECT url,secret FROM webhook_configs WHERE active=1 AND environment=?').all(environment);
  for (const webhook of webhooks) void deliver(event, webhook.url, webhook.secret, environment);
}

module.exports = { deliver, dispatchWebhooks };
