const crypto = require('node:crypto');
const { db, getRuntime } = require('./runtime-context');
const { now } = require('../middleware');

async function deliver(event, url, secret, environment) {
  const body = JSON.stringify(event);
  const signature = crypto.createHmac('sha256', secret).update(body).digest('hex');
  const deliveryId = crypto.randomUUID();
  let status;
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-event-id': event.id, 'x-signature': signature },
      body,
      signal: AbortSignal.timeout(8000)
    });
    status = response.ok ? 'DELIVERED' : `HTTP_${response.status}`;
  } catch {
    status = 'FAILED';
  }
  await db.prepare('INSERT INTO webhook_deliveries (id,event_id,url,status,attempted_at,environment) VALUES(?,?,?,?,?,?)')
    .run(deliveryId, event.id, url, status, now(), environment);
}

async function dispatchWebhooks(event, environment) {
  const webhooks = await db.prepare('SELECT url,secret FROM webhook_configs WHERE active=1 AND environment=?').all(environment);
  const pending = Promise.all(webhooks.map(webhook => deliver(event, webhook.url, webhook.secret, environment)));
  const executionContext = getRuntime().executionContext;
  if (executionContext?.waitUntil) executionContext.waitUntil(pending);
  else void pending.catch(error => console.error('Gagal mencatat pengiriman webhook', error));
}

module.exports = { deliver, dispatchWebhooks };
