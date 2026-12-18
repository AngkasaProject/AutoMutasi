const crypto = require('node:crypto');
const net = require('node:net');
const { db, getRuntime } = require('./runtime-context');
const { now } = require('../middleware');
const { decryptSensitive } = require('./sensitive-data');

function isPublicIpv4(address) {
  const octets = address.split('.').map(Number);
  if (octets.length !== 4 || octets.some(value => !Number.isInteger(value) || value < 0 || value > 255)) return false;
  const [first, second, third] = octets;
  return first !== 0 && first !== 10 && first !== 127 && first < 224
    && !(first === 100 && second >= 64 && second <= 127)
    && !(first === 169 && second === 254)
    && !(first === 172 && second >= 16 && second <= 31)
    && !(first === 192 && (second === 0 || second === 168))
    && !(first === 192 && second === 0 && third === 2)
    && !(first === 198 && (second === 18 || second === 19 || second === 51))
    && !(first === 203 && second === 0 && third === 113);
}

function isPublicIp(address) {
  const normalized = address.replace(/^\[|\]$/g, '').toLowerCase();
  const family = net.isIP(normalized);
  if (family === 4) return isPublicIpv4(normalized);
  if (family !== 6) return false;
  if (normalized.includes('%') || normalized.startsWith('2001:db8:') || normalized.startsWith('2002:')) return false;
  const firstGroup = Number.parseInt(normalized.split(':')[0] || '0', 16);
  return (firstGroup & 0xe000) === 0x2000;
}

function validateWebhookUrl(value) {
  let url;
  try {
    if (typeof value !== 'string') throw new Error('URL tidak valid');
    url = new URL(value);
  } catch {
    throw new Error('URL webhook tidak valid');
  }
  const hostname = url.hostname.toLowerCase().replace(/\.$/, '');
  const localHostname = hostname === 'localhost'
    || ['.localhost', '.local', '.internal', '.lan', '.home', '.home.arpa'].some(suffix => hostname.endsWith(suffix));
  const address = hostname.replace(/^\[|\]$/g, '');
  if (url.protocol !== 'https:' || url.username || url.password || url.hash
    || localHostname || (net.isIP(address) && !isPublicIp(address))) {
    throw new Error('Webhook harus memakai HTTPS; alamat lokal atau IP privat tidak diizinkan');
  }
  return url;
}

async function resolvePublicAddresses(hostname, lookup) {
  const resolvedHostname = hostname.replace(/^\[|\]$/g, '');
  const resolver = lookup || (await import('node:dns/promises')).lookup;
  const addresses = await resolver(resolvedHostname, { all: true, verbatim: true });
  if (!addresses.length || addresses.some(({ address }) => !isPublicIp(address))) {
    throw new Error('Tujuan webhook mengarah ke alamat IP lokal atau privat');
  }
  return addresses;
}

async function sendNodeWebhook(target, headers, body) {
  const addresses = await resolvePublicAddresses(target.hostname);
  const { request } = await import('node:https');
  return new Promise((resolve, reject) => {
    const requestOptions = {
      method: 'POST',
      headers,
      signal: AbortSignal.timeout(8000),
      lookup: (_hostname, options, callback) => {
        if (options?.all) callback(null, addresses);
        else callback(null, addresses[0].address, addresses[0].family);
      }
    };
    const outgoing = request(target, requestOptions, response => {
      response.resume();
      resolve({
        ok: response.statusCode >= 200 && response.statusCode < 300,
        status: response.statusCode,
        location: response.headers.location
      });
    });
    outgoing.on('error', reject);
    outgoing.end(body);
  });
}

async function deliver(event, url, secret, environment) {
  const body = JSON.stringify(event);
  const signature = crypto.createHmac('sha256', secret).update(body).digest('hex');
  const deliveryId = crypto.randomUUID();
  let status;
  let errorDetail = null;
  try {
    const target = validateWebhookUrl(url);
    const headers = { 'content-type': 'application/json', 'x-event-id': event.id, 'x-signature': signature };
    const response = getRuntime().environment?.DB
      ? await fetch(target, { method: 'POST', headers, body, redirect: 'manual', signal: AbortSignal.timeout(8000) })
      : await sendNodeWebhook(target, headers, body);
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      status = 'REJECTED_REDIRECT';
      if (response.location) {
        try {
          const redirect = new URL(response.location, target);
          errorDetail = `${redirect.origin}${redirect.pathname}`.slice(0, 300);
        } catch {}
      }
    } else {
      status = response.ok ? 'DELIVERED' : `HTTP_${response.status}`;
    }
  } catch (error) {
    const message = String(error.message || 'Pengiriman gagal');
    status = message.toLowerCase().includes('redirect') ? 'REJECTED_REDIRECT' : 'FAILED';
    errorDetail = message.slice(0, 300);
  }
  await db.prepare(`INSERT INTO webhook_deliveries
    (id,event_id,url,status,attempted_at,environment,invoice_id,error_detail) VALUES(?,?,?,?,?,?,?,?)`)
    .run(deliveryId, event.id, url, status, now(), environment, event.invoice_id || null, errorDetail);
}

async function dispatchWebhooks(event, environment) {
  const webhooks = await db.prepare('SELECT url,secret FROM webhook_configs WHERE active=1 AND environment=?').all(environment);
  const pending = Promise.all(webhooks.map(webhook =>
    deliver(event, webhook.url, decryptSensitive(webhook.secret), environment)
  ));
  const executionContext = getRuntime().executionContext;
  if (executionContext?.waitUntil) executionContext.waitUntil(pending);
  else await pending;
}

module.exports = { deliver, dispatchWebhooks, validateWebhookUrl, resolvePublicAddresses };
