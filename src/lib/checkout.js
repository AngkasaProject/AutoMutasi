const crypto = require('node:crypto');
const { db, getConfig } = require('./runtime-context');
const { hash, now } = require('../middleware');

class CheckoutInputError extends Error {
  constructor(message) {
    super(message);
    this.name = 'CheckoutInputError';
    this.status = 400;
  }
}

class CheckoutConfigurationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'CheckoutConfigurationError';
    this.status = 503;
  }
}

function isLoopback(hostname) {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
}

function parseWebUrl(value, environment, label) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new CheckoutInputError(`${label} tidak valid`);
  }
  if (url.username || url.password || !['https:', 'http:'].includes(url.protocol)) {
    throw new CheckoutInputError(`${label} harus memakai HTTPS`);
  }
  if (url.protocol !== 'https:' && !(environment === 'sandbox' && isLoopback(url.hostname))) {
    throw new CheckoutInputError(`${label} harus memakai HTTPS`);
  }
  return url;
}

async function validateReturnUrl(value, environment) {
  if (typeof value !== 'string' || value.length < 1 || value.length > 2048) {
    throw new CheckoutInputError('return_url wajib berupa URL yang valid');
  }
  const url = parseWebUrl(value, environment, 'return_url');
  const allowed = await db.prepare('SELECT 1 FROM checkout_return_origins WHERE environment=? AND origin=?')
    .get(environment, url.origin);
  if (!allowed) throw new CheckoutInputError('Origin return_url belum diizinkan pada environment ini');
  return url.toString();
}

function validateReturnOrigin(value, environment) {
  if (typeof value !== 'string' || value.length > 2048) {
    throw new CheckoutInputError('Origin tidak valid');
  }
  const url = parseWebUrl(value, environment, 'Origin');
  if (url.pathname !== '/' || url.search || url.hash) {
    throw new CheckoutInputError('Masukkan origin saja, misalnya https://toko.example');
  }
  return url.origin;
}

function getPublicBaseUrl(environment) {
  const value = getConfig('PUBLIC_BASE_URL');
  if (typeof value !== 'string' || !value.trim()) {
    throw new CheckoutConfigurationError('PUBLIC_BASE_URL wajib dikonfigurasi untuk checkout hosted');
  }
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new CheckoutConfigurationError('PUBLIC_BASE_URL harus berupa origin URL yang valid');
  }
  if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new CheckoutConfigurationError('PUBLIC_BASE_URL hanya boleh berisi origin, tanpa path atau query');
  }
  const nodeEnvironment = getConfig('NODE_ENV');
  const secureEnvironment = environment === 'production' || nodeEnvironment === 'production';
  const developmentLoopback = environment === 'sandbox' && nodeEnvironment !== 'production'
    && url.protocol === 'http:' && isLoopback(url.hostname);
  if (!['https:', 'http:'].includes(url.protocol)
    || (secureEnvironment && url.protocol !== 'https:')
    || (url.protocol === 'http:' && !developmentLoopback)) {
    throw new CheckoutConfigurationError('PUBLIC_BASE_URL produksi wajib memakai HTTPS');
  }
  return url.origin;
}

function prepareCheckoutLink(orderId, environment, expiresAt, timestamp = now()) {
  const baseUrl = getPublicBaseUrl(environment);
  const token = crypto.randomBytes(32).toString('hex');
  return {
    url: `${baseUrl}/#/pay/${token}`,
    statement: {
      sql: `INSERT INTO checkout_links(id,order_id,environment,token_hash,expires_at,created_at)
        VALUES(?,?,?,?,?,?)`,
      values: [crypto.randomUUID(), orderId, environment, hash(token), expiresAt, timestamp]
    }
  };
}

function prepareCheckoutSession(session) {
  const baseUrl = getPublicBaseUrl(session.environment);
  const token = crypto.randomBytes(32).toString('hex');
  return {
    token,
    url: `${baseUrl}/#/pay/${token}`,
    statement: {
      sql: `INSERT INTO checkout_sessions
        (id,invoice_id,amount,description,environment,source,status,token_hash,expires_at,created_at,
         return_url,account_id,qris_id)
        SELECT ?,?,?,?,?,?,'PENDING',?,?,?,?,?,?
        WHERE NOT EXISTS (
          SELECT 1 FROM orders WHERE environment=? AND invoice_id=?
        )`,
      values: [
        session.id || crypto.randomUUID(), session.invoice_id, session.amount, session.description || null,
        session.environment, session.source, hash(token), session.expires_at, session.created_at || now(),
        session.return_url || null, session.account_id || null, session.qris_id || null,
        session.environment, session.invoice_id
      ]
    }
  };
}

async function createCheckoutLink(orderId, environment, expiresAt) {
  const timestamp = now();
  const link = prepareCheckoutLink(orderId, environment, expiresAt, timestamp);
  await db.prepare(link.statement.sql).run(...link.statement.values);
  return link.url;
}

async function rotateCheckoutLink(order) {
  const timestamp = now();
  const link = prepareCheckoutLink(order.id, order.environment, order.expires_at, timestamp);
  await db.batch([
    {
      sql: `UPDATE checkout_links SET revoked_at=?
        WHERE order_id=? AND environment=? AND revoked_at IS NULL`,
      values: [timestamp, order.id, order.environment]
    },
    link.statement
  ]);
  return link.url;
}

module.exports = {
  CheckoutInputError,
  CheckoutConfigurationError,
  validateReturnUrl,
  validateReturnOrigin,
  getPublicBaseUrl,
  prepareCheckoutLink,
  prepareCheckoutSession,
  createCheckoutLink,
  rotateCheckoutLink
};
