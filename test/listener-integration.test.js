const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const Database = require('better-sqlite3');
const test = require('node:test');

const TINY_PNG_DATA_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lS8AAAAASUVORK5CYII=';

function field(tag, value) {
  return `${tag}${String(Buffer.byteLength(value, 'ascii')).padStart(2, '0')}${value}`;
}

function crc16(payload) {
  let crc = 0xffff;
  for (let index = 0; index < payload.length; index += 1) {
    crc ^= payload.charCodeAt(index) << 8;
    for (let bit = 0; bit < 8; bit += 1) crc = crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1;
  }
  return (crc & 0xffff).toString(16).toUpperCase().padStart(4, '0');
}

function validStaticQris() {
  const merchantAccount = `${field('00', 'A000000677010111')}${field('01', '1234545678')}`;
  const body = [
    field('00', '01'), field('01', '11'), field('26', merchantAccount),
    field('52', '0000'), field('53', '360'), field('58', 'ID'),
    field('59', 'MERCHANT'), field('60', 'JAKARTA')
  ].join('');
  const crcInput = `${body}6304`;
  return `${crcInput}${crc16(crcInput)}`;
}

async function unusedPort() {
  const server = net.createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  return port;
}

test('listener keys, unique amount reservations and payment source work end-to-end', async t => {
  const root = path.resolve(__dirname, '..');
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qris-listener-test-'));
  const port = await unusedPort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const adminPassword = `integration-${crypto.randomBytes(18).toString('hex')}`;
  const child = spawn(process.execPath, ['src/server.js'], {
    cwd: root,
    env: {
      ...process.env,
      NODE_ENV: 'test',
      PORT: String(port),
      DATABASE_FILE: path.join(tempDir, 'gateway.sqlite'),
      UPLOADS_DIR: path.join(tempDir, 'uploads'),
      PUBLIC_BASE_URL: 'https://gateway.example.test',
      DATA_ENCRYPTION_KEY: crypto.randomBytes(32).toString('hex'),
      BOOTSTRAP_ADMIN_USERNAME: 'integration-admin',
      BOOTSTRAP_ADMIN_PASSWORD: adminPassword,
      STATIC_QRIS: '',
      LISTENER_API_KEY: '',
      LISTENER_API_KEY_SANDBOX: '',
      LISTENER_API_KEY_PRODUCTION: ''
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let serverOutput = '';
  child.stdout.on('data', chunk => { serverOutput += chunk.toString(); });
  child.stderr.on('data', chunk => { serverOutput += chunk.toString(); });
  let cookie;

  t.after(async () => {
    child.kill();
    await new Promise(resolve => {
      if (child.exitCode !== null) return resolve();
      child.once('exit', resolve);
      setTimeout(resolve, 3000).unref();
    });
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  let ready = false;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (child.exitCode !== null) break;
    try {
      const response = await fetch(`${baseUrl}/api/health`);
      if (response.ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.equal(ready, true, `server did not start: ${serverOutput}`);
  const dashboardPage = await fetch(baseUrl);
  assert.equal(dashboardPage.status, 200);
  const dashboardHtml = await dashboardPage.text();
  assert.match(dashboardHtml, /<div id="root">/);

  const login = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      username: 'integration-admin',
      password: adminPassword
    })
  });
  assert.equal(login.status, 200);
  cookie = login.headers.get('set-cookie')?.split(';')[0];
  assert.ok(cookie);
  assert.equal((await login.json()).must_change_password, true);
  const adminHeaders = environment => ({
    cookie,
    'content-type': 'application/json',
    'x-dashboard-environment': environment
  });

  const emptyStatsResponse = await fetch(`${baseUrl}/api/stats`, { headers: adminHeaders('sandbox') });
  assert.equal(emptyStatsResponse.status, 200);
  const emptyStats = await emptyStatsResponse.json();
  assert.deepEqual(
    { total: emptyStats.total, pending: emptyStats.pending, paid: emptyStats.paid, paid_amount: emptyStats.paid_amount },
    { total: 0, pending: 0, paid: 0, paid_amount: 0 }
  );

  const emptyDashboardResponse = await fetch(`${baseUrl}/api/dashboard`, { headers: adminHeaders('sandbox') });
  assert.equal(emptyDashboardResponse.status, 200);
  const emptyDashboard = await emptyDashboardResponse.json();
  assert.deepEqual(emptyDashboard.stats, { total: 0, pending: 0, paid: 0 });

  const weakPassword = await fetch(`${baseUrl}/api/auth/change-password`, {
    method: 'POST',
    headers: adminHeaders('sandbox'),
    body: JSON.stringify({ current_password: adminPassword, new_password: 'short' })
  });
  assert.equal(weakPassword.status, 400);

  const wrongCurrent = await fetch(`${baseUrl}/api/auth/change-password`, {
    method: 'POST',
    headers: adminHeaders('sandbox'),
    body: JSON.stringify({ current_password: 'salah-password-panjang', new_password: 'pass1234' })
  });
  assert.equal(wrongCurrent.status, 401);

  const changed = await fetch(`${baseUrl}/api/auth/change-password`, {
    method: 'POST',
    headers: adminHeaders('sandbox'),
    body: JSON.stringify({ current_password: adminPassword, new_password: 'pass1234' })
  });
  assert.equal(changed.status, 200);
  const meAfterChange = await (await fetch(`${baseUrl}/api/auth/me`, { headers: adminHeaders('sandbox') })).json();
  assert.equal(meAfterChange.must_change_password, false);
  const defaultBrand = await (await fetch(`${baseUrl}/api/checkout-branding`, { headers: adminHeaders('sandbox') })).json();
  assert.equal(defaultBrand.merchant_name, 'AutoMutasi');
  const savedBrand = await fetch(`${baseUrl}/api/checkout-branding`, {
    method: 'PUT',
    headers: adminHeaders('sandbox'),
    body: JSON.stringify({ merchant_name: 'Toko Contoh', accent_color: '#008055' })
  });
  assert.equal(savedBrand.status, 200);
  assert.equal((await savedBrand.json()).accent_color, '#008055');
  const invalidBrandColor = await fetch(`${baseUrl}/api/checkout-branding`, {
    method: 'PUT',
    headers: adminHeaders('sandbox'),
    body: JSON.stringify({ merchant_name: 'Toko Contoh', accent_color: 'red' })
  });
  assert.equal(invalidBrandColor.status, 400);
  const productionBrand = await (await fetch(`${baseUrl}/api/checkout-branding`, {
    headers: adminHeaders('production')
  })).json();
  assert.equal(productionBrand.merchant_name, 'AutoMutasi');
  assert.equal(productionBrand.accent_color, '#0f172a');
  const uploadedLogo = await fetch(`${baseUrl}/api/checkout-branding/logo`, {
    method: 'POST',
    headers: adminHeaders('sandbox'),
    body: JSON.stringify({ image_data_url: TINY_PNG_DATA_URL })
  });
  assert.equal(uploadedLogo.status, 200);
  const logoUrl = (await uploadedLogo.json()).logo_url;
  assert.match(logoUrl, /^\/api\/public\/checkout\/brand-logo\/sandbox\//);
  const logoResponse = await fetch(`${baseUrl}${logoUrl}`);
  assert.equal(logoResponse.status, 200);
  assert.equal(logoResponse.headers.get('content-type'), 'image/png');
  assert.match(logoResponse.headers.get('x-content-type-options') || '', /nosniff/);
  const invalidLogo = await fetch(`${baseUrl}/api/checkout-branding/logo`, {
    method: 'POST',
    headers: adminHeaders('sandbox'),
    body: JSON.stringify({ image_data_url: 'data:image/png;base64,SGVsbG8=' })
  });
  assert.equal(invalidLogo.status, 400);
  const sandboxHealthBeforeKey = await fetch(`${baseUrl}/api/listener/sandbox/health`);
  assert.equal(sandboxHealthBeforeKey.status, 503);

  const sandboxKeyResponse = await fetch(`${baseUrl}/api/listener-keys`, {
    method: 'POST',
    headers: adminHeaders('sandbox'),
    body: JSON.stringify({ name: 'Android test device' })
  });
  assert.equal(sandboxKeyResponse.status, 201);
  const sandboxKey = await sandboxKeyResponse.json();
  assert.match(sandboxKey.key, /^qlk_sandbox_/);
  assert.equal((await fetch(`${baseUrl}/api/listener/sandbox/health`, {
    headers: { authorization: `Bearer ${sandboxKey.key}` }
  })).status, 200);
  const pairingResponse = await fetch(`${baseUrl}/api/listener-pairings`, {
    method: 'POST',
    headers: adminHeaders('sandbox'),
    body: JSON.stringify({ name: 'Paired Android', server_url: 'https://gateway.example' })
  });
  assert.equal(pairingResponse.status, 201);
  const pairing = await pairingResponse.json();
  assert.match(pairing.qr_data_url, /^data:image\/png;base64,/);
  const pairingPayload = JSON.parse(pairing.pairing_payload);
  assert.equal(pairingPayload.environment, 'sandbox');
  assert.equal(pairingPayload.server_url, 'https://gateway.example');
  const pairingClaim = await fetch(`${baseUrl}/api/listener-pairings/claim`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ token: pairingPayload.token })
  });
  assert.equal(pairingClaim.status, 200);
  const pairedDevice = await pairingClaim.json();
  assert.match(pairedDevice.key, /^qlk_sandbox_/);
  assert.equal(pairedDevice.environment, 'sandbox');
  assert.equal((await fetch(`${baseUrl}/api/listener/sandbox/health`, {
    headers: { authorization: `Bearer ${pairedDevice.key}` }
  })).status, 200);
  assert.equal((await fetch(`${baseUrl}/api/listener-pairings/claim`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ token: pairingPayload.token })
  })).status, 410);
  assert.equal((await fetch(`${baseUrl}/api/listener-pairings`, {
    method: 'POST',
    headers: adminHeaders('sandbox'),
    body: JSON.stringify({ name: 'Invalid URL', server_url: 'http://gateway.example' })
  })).status, 400);

  const accountResponse = await fetch(`${baseUrl}/api/accounts`, {
    method: 'POST',
    headers: adminHeaders('sandbox'),
    body: JSON.stringify({
      name: 'BCA Operasional',
      bank: 'BCA',
      account_number: '1234567890'
    })
  });
  assert.equal(accountResponse.status, 201);
  const account = await accountResponse.json();
  assert.equal(account.active, true);
  assert.equal(account.account_number, '1234567890');
  assert.equal(account.account_number_masked, '****7890');
  const encryptedAccountDb = new Database(path.join(tempDir, 'gateway.sqlite'), { readonly: true });
  const storedAccountNumber = encryptedAccountDb.prepare('SELECT account_number FROM accounts WHERE id=?').get(account.id).account_number;
  assert.match(storedAccountNumber, /^enc:v1:/);
  encryptedAccountDb.close();

  const duplicateAccount = await fetch(`${baseUrl}/api/accounts`, {
    method: 'POST',
    headers: adminHeaders('sandbox'),
    body: JSON.stringify({ name: 'BCA Operasional' })
  });
  assert.equal(duplicateAccount.status, 409);

  const accountsList = await (await fetch(`${baseUrl}/api/accounts`, { headers: adminHeaders('sandbox') })).json();
  assert.equal(accountsList.length, 1);
  assert.equal(accountsList[0].account_number, '1234567890');
  assert.equal((await fetch(`${baseUrl}/api/accounts`, { headers: adminHeaders('production') }).then(r => r.json())).length, 0);
  const listenerAccountsResponse = await fetch(`${baseUrl}/api/listener/sandbox/accounts`, {
    headers: { authorization: `Bearer ${sandboxKey.key}` }
  });
  assert.equal(listenerAccountsResponse.status, 200);
  const listenerAccounts = await listenerAccountsResponse.json();
  assert.deepEqual(listenerAccounts.map(item => item.id), [account.id]);
  assert.equal(listenerAccounts[0].account_number_masked, '****7890');
  assert.equal('account_number' in listenerAccounts[0], false);
  assert.equal((await fetch(`${baseUrl}/api/listener/sandbox/accounts`)).status, 401);
  const inactiveAccountResponse = await fetch(`${baseUrl}/api/accounts`, {
    method: 'POST',
    headers: adminHeaders('sandbox'),
    body: JSON.stringify({ name: 'Rekening Nonaktif' })
  });
  assert.equal(inactiveAccountResponse.status, 201);
  const inactiveAccount = await inactiveAccountResponse.json();
  assert.equal((await fetch(`${baseUrl}/api/accounts/${inactiveAccount.id}`, {
    method: 'PATCH',
    headers: adminHeaders('sandbox'),
    body: JSON.stringify({ active: false, account_number: '1122334455' })
  })).status, 200);
  const updatedAccounts = await (await fetch(`${baseUrl}/api/accounts`, { headers: adminHeaders('sandbox') })).json();
  assert.equal(updatedAccounts.find(item => item.id === inactiveAccount.id).account_number_masked, '****4455');
  const activeListenerAccounts = await (await fetch(`${baseUrl}/api/listener/sandbox/accounts`, {
    headers: { authorization: `Bearer ${sandboxKey.key}` }
  })).json();
  assert.deepEqual(activeListenerAccounts.map(item => item.id), [account.id]);

  const unknownAccount = await fetch(`${baseUrl}/api/listener/sandbox/mutations`, {
    method: 'POST',
    headers: { authorization: `Bearer ${sandboxKey.key}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      reference: 'unknown-account-tx',
      amount: 12345,
      source: 'DANA',
      occurred_at: '2026-03-01T10:00:00.000Z',
      account_id: 'tidak-ada'
    })
  });
  assert.equal(unknownAccount.status, 400);

  const deviceId = '2a3c4d5e-6f70-4a8b-9c01-234567890abc';
  const listenerEventsResponse = await fetch(`${baseUrl}/api/listener/sandbox/events`, {
    method: 'POST',
    headers: { authorization: `Bearer ${sandboxKey.key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ device_id: deviceId, events: [
      { stage: 'notification_received', source: 'DANA', detail: 'id.listener.app · 120 chars' },
      { stage: 'parser_rejected', source: 'DANA', detail: 'success_keyword_missing' }
    ] })
  });
  assert.equal(listenerEventsResponse.status, 202);
  assert.equal((await listenerEventsResponse.json()).count, 2);
  assert.equal((await fetch(`${baseUrl}/api/listener-events?limit=10`, {
    headers: adminHeaders('sandbox')
  }).then(response => response.json())).data.length, 2);
  const protectedEventsResponse = await fetch(`${baseUrl}/api/listener/sandbox/events`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ device_id: deviceId, events: [{ stage: 'notification_received' }] })
  });
  assert.equal(protectedEventsResponse.status, 401);

  const profileResponse = await fetch(`${baseUrl}/api/qris-profiles`, {
    method: 'POST',
    headers: adminHeaders('sandbox'),
    body: JSON.stringify({
      name: 'Integration QRIS',
      payload: 'invalid-static-payload-for-reservation-test',
      image_data_url: TINY_PNG_DATA_URL
    })
  });
  assert.equal(profileResponse.status, 201);
  const profile = await profileResponse.json();
  assert.match(profile.image_url, new RegExp(`^/api/qris-profiles/${profile.qris_id}/image$`));
  const profileImage = await fetch(`${baseUrl}${profile.image_url}`, { headers: adminHeaders('sandbox') });
  assert.equal(profileImage.status, 200);
  assert.equal(profileImage.headers.get('content-type'), 'image/png');
  assert.equal((await fetch(`${baseUrl}${profile.image_url}`)).status, 401);
  const failedOrderResponse = await fetch(`${baseUrl}/api/orders`, {
    method: 'POST',
    headers: adminHeaders('sandbox'),
    body: JSON.stringify({ invoice_id: 'INV-BAD-QR', amount: 50000, unique_code: 137, qris_id: profile.qris_id })
  });
  assert.equal(failedOrderResponse.status, 422);

  const updateProfileResponse = await fetch(`${baseUrl}/api/qris-profiles/${profile.qris_id}`, {
    method: 'PATCH',
    headers: adminHeaders('sandbox'),
    body: JSON.stringify({ payload: validStaticQris() })
  });
  assert.equal(updateProfileResponse.status, 200);
  const orderResponse = await fetch(`${baseUrl}/api/orders`, {
    method: 'POST',
    headers: adminHeaders('sandbox'),
    body: JSON.stringify({ invoice_id: 'INV-LISTENER-1', amount: 50000, unique_code: 137, qris_id: profile.qris_id })
  });
  assert.equal(orderResponse.status, 201);
  const order = await orderResponse.json();
  assert.equal(order.base_amount, 50000);
  assert.equal(order.unique_code, 137);
  assert.equal(order.amount, 50137);

  const collidingOrder = await fetch(`${baseUrl}/api/orders`, {
    method: 'POST',
    headers: adminHeaders('sandbox'),
    body: JSON.stringify({ invoice_id: 'INV-LISTENER-COLLISION', amount: 50001, unique_code: 136, qris_id: profile.qris_id })
  });
  assert.equal(collidingOrder.status, 409);

  const mutationResponse = await fetch(`${baseUrl}/api/listener/sandbox/mutations`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${sandboxKey.key}`,
      'content-type': 'application/json'
    },
    body: JSON.stringify({
      reference: 'wallet-transaction-123',
      amount: order.amount,
      source: 'DANA',
      occurred_at: '2026-03-01T10:00:00.000Z',
      account_id: account.id
    })
  });
  assert.equal(mutationResponse.status, 202);
  const mutation = await mutationResponse.json();
  assert.equal(mutation.matched, true);
  assert.equal(mutation.payment_source, 'DANA');
  assert.equal(mutation.account_id, account.id);
  const duplicateMutation = await fetch(`${baseUrl}/api/listener/sandbox/mutations`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${sandboxKey.key}`,
      'content-type': 'application/json'
    },
    body: JSON.stringify({
      reference: 'wallet-transaction-123',
      amount: order.amount,
      source: 'DANA',
      occurred_at: '2026-03-01T10:00:00.000Z'
    })
  });
  assert.equal(duplicateMutation.status, 200);
  assert.equal((await duplicateMutation.json()).duplicate, true);

  const dashboardResponse = await fetch(`${baseUrl}/api/dashboard`, { headers: adminHeaders('sandbox') });
  const dashboard = await dashboardResponse.json();
  const paidOrder = dashboard.orders.find(item => item.invoice_id === order.invoice_id);
  assert.equal(paidOrder.status, 'PAID');
  assert.equal(paidOrder.payment_source, 'DANA');
  assert.equal(dashboard.listenerKeys.some(item => item.id === sandboxKey.id), true);
  assert.equal(dashboard.listenerEvents.length, 2);
  assert.deepEqual(dashboard.listenerEvents.map(event => event.stage), ['notification_received', 'parser_rejected']);
  assert.equal(dashboard.listenerEvents[0].device_id, deviceId);
  assert.equal((await fetch(`${baseUrl}/api/listener-events?limit=10`, {
    headers: adminHeaders('sandbox')
  }).then(response => response.json())).data.length, 2);

  const accountOrderResponse = await fetch(`${baseUrl}/api/orders`, {
    method: 'POST',
    headers: adminHeaders('sandbox'),
    body: JSON.stringify({
      invoice_id: 'INV-ACCOUNT-AUTO',
      amount: 65000,
      payment_method: 'account',
      account_id: account.id
    })
  });
  assert.equal(accountOrderResponse.status, 201);
  const accountOrder = await accountOrderResponse.json();
  assert.equal(accountOrder.payment_method, 'account');
  assert.equal(accountOrder.base_amount, 65000);
  assert.ok(accountOrder.unique_code >= 1 && accountOrder.unique_code <= 999);
  assert.equal(accountOrder.amount, 65000 + accountOrder.unique_code);
  assert.equal(accountOrder.qris_id, null);
  assert.equal(accountOrder.qr_data_url, null);
  assert.equal(accountOrder.account_number, '1234567890');

  const accountOrderDetailsResponse = await fetch(`${baseUrl}/api/orders/${accountOrder.invoice_id}`, {
    headers: adminHeaders('sandbox')
  });
  assert.equal(accountOrderDetailsResponse.status, 200);
  const accountOrderDetails = await accountOrderDetailsResponse.json();
  assert.equal(accountOrderDetails.account_number, '1234567890');
  assert.equal(accountOrderDetails.qr_data_url, null);
  assert.equal('qris_payload' in accountOrderDetails, false);
  const apiKeyResponse = await fetch(`${baseUrl}/api/keys`, {
    method: 'POST',
    headers: adminHeaders('sandbox'),
    body: JSON.stringify({ name: 'Integration API' })
  });
  assert.equal(apiKeyResponse.status, 201);
  const apiKey = await apiKeyResponse.json();
  const apiHeaders = { 'x-api-key': apiKey.key };
  const webhookResponse = await fetch(`${baseUrl}/api/webhooks`, {
    method: 'POST',
    headers: adminHeaders('sandbox'),
    body: JSON.stringify({
      url: 'https://hooks.example.com/payment',
      secret: 'webhook-secret-for-encryption-test'
    })
  });
  assert.equal(webhookResponse.status, 201);
  const webhook = await webhookResponse.json();
  const encryptedWebhookDb = new Database(path.join(tempDir, 'gateway.sqlite'), { readonly: true });
  const storedWebhookSecret = encryptedWebhookDb.prepare('SELECT secret FROM webhook_configs WHERE id=?')
    .get(webhook.id).secret;
  assert.match(storedWebhookSecret, /^enc:v1:/);
  encryptedWebhookDb.close();
  assert.equal((await fetch(`${baseUrl}/api/webhooks`, { headers: adminHeaders('sandbox') })
    .then(response => response.json()))[0].url, 'https://hooks.example.com/payment');
  assert.equal((await fetch(`${baseUrl}/api/webhooks`, {
    method: 'POST',
    headers: adminHeaders('sandbox'),
    body: JSON.stringify({ url: 'https://127.0.0.1/payment', secret: 's'.repeat(32) })
  })).status, 400);
  assert.equal((await fetch(`${baseUrl}/api/webhooks/${webhook.id}`, {
    method: 'PATCH',
    headers: adminHeaders('sandbox'),
    body: JSON.stringify({ active: true })
  })).status, 200);
  const returnOrigin = 'https://shop.example.test';
  const returnOriginResponse = await fetch(`${baseUrl}/api/checkout-return-origins`, {
    method: 'POST',
    headers: adminHeaders('sandbox'),
    body: JSON.stringify({ origin: returnOrigin })
  });
  assert.equal(returnOriginResponse.status, 201);
  assert.equal((await returnOriginResponse.json()).origin, returnOrigin);
  assert.equal((await fetch(`${baseUrl}/api/checkout-return-origins`, {
    method: 'POST',
    headers: adminHeaders('sandbox'),
    body: JSON.stringify({ origin: 'https://shop.example.test/path' })
  })).status, 400);
  assert.equal((await fetch(`${baseUrl}/api/checkout-return-origins`, {
    method: 'POST',
    headers: adminHeaders('sandbox'),
    body: JSON.stringify({ origin: returnOrigin })
  })).status, 409);
  assert.deepEqual(await (await fetch(`${baseUrl}/api/checkout-return-origins`, {
    headers: adminHeaders('production')
  })).json(), []);
  const incompleteAccountResponse = await fetch(`${baseUrl}/api/accounts`, {
    method: 'POST',
    headers: adminHeaders('sandbox'),
    body: JSON.stringify({ name: 'Rekening Belum Diatur' })
  });
  assert.equal(incompleteAccountResponse.status, 201);
  const incompleteAccount = await incompleteAccountResponse.json();
  assert.equal((await fetch(`${baseUrl}/api/v1/accounts`)).status, 401);
  const publicAccountsResponse = await fetch(`${baseUrl}/api/v1/accounts`, { headers: apiHeaders });
  assert.equal(publicAccountsResponse.status, 200);
  const publicAccounts = await publicAccountsResponse.json();
  assert.deepEqual(publicAccounts.map(item => item.id), [account.id]);
  assert.equal(publicAccounts[0].account_number_masked, '****7890');
  assert.equal('account_number' in publicAccounts[0], false);
  const incompletePublicAccountOrder = await fetch(`${baseUrl}/api/v1/orders`, {
    method: 'POST',
    headers: { ...apiHeaders, 'content-type': 'application/json' },
    body: JSON.stringify({
      invoice_id: 'INV-API-ACCOUNT-INCOMPLETE',
      amount: 71001,
      payment_method: 'account',
      account_id: incompleteAccount.id
    })
  });
  assert.equal(incompletePublicAccountOrder.status, 422);
  const productionApiKeyResponse = await fetch(`${baseUrl}/api/keys`, {
    method: 'POST',
    headers: adminHeaders('production'),
    body: JSON.stringify({ name: 'Production Integration API' })
  });
  assert.equal(productionApiKeyResponse.status, 201);
  const productionApiKey = await productionApiKeyResponse.json();
  const crossEnvironmentHostedOrder = await fetch(`${baseUrl}/api/v1/orders`, {
    method: 'POST',
    headers: { 'x-api-key': productionApiKey.key, 'content-type': 'application/json' },
    body: JSON.stringify({
      invoice_id: 'INV-CROSS-ENV-HOSTED',
      amount: 71001,
      payment_method: 'account',
      account_id: account.id,
      checkout_mode: 'hosted',
      return_url: `${returnOrigin}/checkout/complete`
    })
  });
  assert.equal(crossEnvironmentHostedOrder.status, 400);
  const productionAccounts = await fetch(`${baseUrl}/api/v1/accounts`, {
    headers: { 'x-api-key': productionApiKey.key }
  });
  assert.deepEqual(await productionAccounts.json(), []);

  const publicOrderDetails = await fetch(`${baseUrl}/api/v1/orders/${accountOrder.invoice_id}`, {
    headers: apiHeaders
  });
  assert.equal(publicOrderDetails.status, 200);
  const publicOrder = await publicOrderDetails.json();
  assert.equal(publicOrder.payment_method, 'account');
  assert.equal(publicOrder.account_number, '1234567890');
  assert.equal(publicOrder.account_name, 'BCA Operasional');

  const publicQrisOrderResponse = await fetch(`${baseUrl}/api/v1/orders`, {
    method: 'POST',
    headers: { ...apiHeaders, 'content-type': 'application/json' },
    body: JSON.stringify({
      invoice_id: 'INV-API-QRIS',
      amount: 50000,
      qris_id: profile.qris_id
    })
  });
  assert.equal(publicQrisOrderResponse.status, 201);
  const publicQrisOrder = await publicQrisOrderResponse.json();
  assert.equal(publicQrisOrder.payment_method, 'qris');
  assert.equal(publicQrisOrder.checkout_mode, 'embedded');
  assert.equal('checkout_url' in publicQrisOrder, false);
  assert.match(publicQrisOrder.qr_data_url, /^data:image\/png;base64,/);
  assert.equal('qris_payload' in publicQrisOrder, false);
  const publicQrisStatusResponse = await fetch(`${baseUrl}/api/v1/orders/${publicQrisOrder.invoice_id}`, {
    headers: apiHeaders
  });
  assert.equal(publicQrisStatusResponse.status, 200);
  assert.equal('qr_data_url' in await publicQrisStatusResponse.json(), false);

  const cancellableOrderResponse = await fetch(`${baseUrl}/api/v1/orders`, {
    method: 'POST',
    headers: { ...apiHeaders, 'content-type': 'application/json' },
    body: JSON.stringify({
      invoice_id: 'INV-API-CANCEL',
      amount: 879000,
      unique_code: 137,
      qris_id: profile.qris_id
    })
  });
  assert.equal(cancellableOrderResponse.status, 201);
  const cancellableOrder = await cancellableOrderResponse.json();
  assert.equal((await fetch(
    `${baseUrl}/api/v1/orders/${cancellableOrder.invoice_id}/cancel`,
    { method: 'POST' }
  )).status, 401);
  const cancelledOrderResponse = await fetch(
    `${baseUrl}/api/v1/orders/${cancellableOrder.invoice_id}/cancel`,
    { method: 'POST', headers: apiHeaders, body: '{}' }
  );
  assert.equal(cancelledOrderResponse.status, 200);
  assert.equal((await cancelledOrderResponse.json()).status, 'EXPIRED');
  const repeatedCancelResponse = await fetch(
    `${baseUrl}/api/v1/orders/${cancellableOrder.invoice_id}/cancel`,
    { method: 'POST', headers: apiHeaders, body: '{}' }
  );
  assert.equal(repeatedCancelResponse.status, 200);
  const replacementOrderResponse = await fetch(`${baseUrl}/api/v1/orders`, {
    method: 'POST',
    headers: { ...apiHeaders, 'content-type': 'application/json' },
    body: JSON.stringify({
      invoice_id: 'INV-API-CANCEL-REPLACEMENT',
      amount: 879000,
      unique_code: 137,
      qris_id: profile.qris_id
    })
  });
  assert.equal(replacementOrderResponse.status, 201);

  const publicAccountOrderResponse = await fetch(`${baseUrl}/api/v1/orders`, {
    method: 'POST',
    headers: { ...apiHeaders, 'content-type': 'application/json' },
    body: JSON.stringify({
      invoice_id: 'INV-API-ACCOUNT',
      amount: 71000,
      payment_method: 'account',
      account_id: account.id
    })
  });
  assert.equal(publicAccountOrderResponse.status, 201);
  const publicAccountOrder = await publicAccountOrderResponse.json();
  assert.equal(publicAccountOrder.payment_method, 'account');
  assert.equal(publicAccountOrder.account_number, '1234567890');
  assert.equal(publicAccountOrder.base_amount, 71000);
  assert.ok(publicAccountOrder.unique_code >= 1 && publicAccountOrder.unique_code <= 999);
  assert.equal(publicAccountOrder.amount, 71000 + publicAccountOrder.unique_code);
  assert.equal(publicAccountOrder.qr_data_url, null);
  const encryptedOrderDb = new Database(path.join(tempDir, 'gateway.sqlite'), { readonly: true });
  const storedOrderAccountNumber = encryptedOrderDb.prepare('SELECT account_number FROM orders WHERE id=?')
    .get(publicAccountOrder.id).account_number;
  assert.match(storedOrderAccountNumber, /^enc:v1:/);
  encryptedOrderDb.close();
  const customAccountOrderResponse = await fetch(`${baseUrl}/api/v1/orders`, {
    method: 'POST',
    headers: { ...apiHeaders, 'content-type': 'application/json' },
    body: JSON.stringify({
      invoice_id: 'INV-API-ACCOUNT-CUSTOM',
      amount: 901234,
      unique_code: 321,
      payment_method: 'account',
      account_id: account.id
    })
  });
  assert.equal(customAccountOrderResponse.status, 201);
  const customAccountOrder = await customAccountOrderResponse.json();
  assert.equal(customAccountOrder.base_amount, 901234);
  assert.equal(customAccountOrder.unique_code, 321);
  assert.equal(customAccountOrder.amount, 901555);
  const duplicateCustomAmount = await fetch(`${baseUrl}/api/v1/orders`, {
    method: 'POST',
    headers: { ...apiHeaders, 'content-type': 'application/json' },
    body: JSON.stringify({
      invoice_id: 'INV-API-ACCOUNT-CUSTOM-COLLISION',
      amount: 901234,
      unique_code: 321,
      payment_method: 'account',
      account_id: account.id
    })
  });
  assert.equal(duplicateCustomAmount.status, 409);
  assert.equal((await duplicateCustomAmount.json()).code, 'UNIQUE_AMOUNT_CONFLICT');
  const releasedCustomAmount = await fetch(
    `${baseUrl}/api/v1/orders/${customAccountOrder.invoice_id}/cancel`,
    { method: 'POST', headers: apiHeaders, body: '{}' }
  );
  assert.equal(releasedCustomAmount.status, 200);
  const reusedCustomAmount = await fetch(`${baseUrl}/api/v1/orders`, {
    method: 'POST',
    headers: { ...apiHeaders, 'content-type': 'application/json' },
    body: JSON.stringify({
      invoice_id: 'INV-API-ACCOUNT-CUSTOM-REUSED',
      amount: 901234,
      unique_code: 321,
      payment_method: 'account',
      account_id: account.id
    })
  });
  assert.equal(reusedCustomAmount.status, 201);
  const rejectedHostedOrder = await fetch(`${baseUrl}/api/v1/orders`, {
    method: 'POST',
    headers: { ...apiHeaders, 'content-type': 'application/json' },
    body: JSON.stringify({
      invoice_id: 'INV-HOSTED-REJECTED',
      amount: 72001,
      payment_method: 'account',
      account_id: account.id,
      checkout_mode: 'hosted',
      return_url: 'https://attacker.example/return'
    })
  });
  assert.equal(rejectedHostedOrder.status, 400);

  const hostedAccountOrderResponse = await fetch(`${baseUrl}/api/v1/orders`, {
    method: 'POST',
    headers: { ...apiHeaders, 'content-type': 'application/json' },
    body: JSON.stringify({
      invoice_id: 'INV-HOSTED-ACCOUNT',
      amount: 72000,
      payment_method: 'account',
      account_id: account.id,
      checkout_mode: 'hosted',
      return_url: `${returnOrigin}/checkout/complete?source=gateway`
    })
  });
  assert.equal(hostedAccountOrderResponse.status, 201);
  const hostedAccountOrder = await hostedAccountOrderResponse.json();
  assert.equal(hostedAccountOrder.checkout_mode, 'hosted');
  assert.equal(hostedAccountOrder.base_amount, 72000);
  assert.ok(hostedAccountOrder.unique_code >= 1 && hostedAccountOrder.unique_code <= 999);
  assert.equal(hostedAccountOrder.amount, 72000 + hostedAccountOrder.unique_code);
  assert.ok(hostedAccountOrder.checkout_url.startsWith('https://gateway.example.test/#/pay/'));
  const initialCheckoutToken = hostedAccountOrder.checkout_url.split('/').pop();
  assert.match(initialCheckoutToken, /^[a-f0-9]{64}$/);

  const checkoutDb = new Database(path.join(tempDir, 'gateway.sqlite'), { readonly: true });
  const storedCheckoutTokenHash = checkoutDb.prepare('SELECT token_hash FROM checkout_links WHERE order_id=?')
    .get(hostedAccountOrder.id).token_hash;
  assert.equal(storedCheckoutTokenHash.length, 64);
  assert.notEqual(storedCheckoutTokenHash, initialCheckoutToken);
  checkoutDb.close();

  const initialCheckoutPage = await fetch(`${baseUrl}/api/public/checkout/${initialCheckoutToken}`);
  assert.equal(initialCheckoutPage.status, 200);
  assert.match(initialCheckoutPage.headers.get('cache-control') || '', /no-store/);
  assert.equal(initialCheckoutPage.headers.get('referrer-policy'), 'no-referrer');
  const initialCheckoutDetails = await initialCheckoutPage.json();
  assert.equal(initialCheckoutDetails.status, 'PENDING');
  assert.equal(initialCheckoutDetails.amount, hostedAccountOrder.amount);
  assert.equal(initialCheckoutDetails.payment_method, 'account');
  assert.equal(initialCheckoutDetails.account_number, '1234567890');
  assert.equal(initialCheckoutDetails.brand.merchant_name, 'Toko Contoh');
  assert.equal(initialCheckoutDetails.brand.accent_color, '#008055');
  assert.equal(initialCheckoutDetails.brand.logo_url, logoUrl);
  assert.equal('return_url' in initialCheckoutDetails, false);
  assert.equal((await fetch(`${baseUrl}/api/public/checkout/${initialCheckoutToken}`)).status, 200);
  const deleteLogo = await fetch(`${baseUrl}/api/checkout-branding/logo`, {
    method: 'DELETE',
    headers: adminHeaders('sandbox')
  });
  assert.equal(deleteLogo.status, 200);
  assert.equal((await fetch(`${baseUrl}${logoUrl}`)).status, 404);

  const rotateCheckoutResponse = await fetch(
    `${baseUrl}/api/v1/orders/${hostedAccountOrder.invoice_id}/checkout-link`,
    { method: 'POST', headers: apiHeaders, body: '{}' }
  );
  assert.equal(rotateCheckoutResponse.status, 200);
  const rotatedCheckout = await rotateCheckoutResponse.json();
  const apiRotatedToken = rotatedCheckout.checkout_url.split('/').pop();
  assert.notEqual(apiRotatedToken, initialCheckoutToken);
  assert.equal((await fetch(`${baseUrl}/api/public/checkout/${initialCheckoutToken}`)).status, 404);
  const adminRotateResponse = await fetch(
    `${baseUrl}/api/orders/${hostedAccountOrder.invoice_id}/checkout-link`,
    { method: 'POST', headers: adminHeaders('sandbox') }
  );
  assert.equal(adminRotateResponse.status, 200);
  const adminRotatedToken = (await adminRotateResponse.json()).checkout_url.split('/').pop();
  assert.notEqual(adminRotatedToken, apiRotatedToken);
  assert.equal((await fetch(`${baseUrl}/api/public/checkout/${apiRotatedToken}`)).status, 404);
  assert.equal((await fetch(`${baseUrl}/api/public/checkout/${adminRotatedToken}`)).status, 200);

  const hostedAccountMutation = await fetch(`${baseUrl}/api/listener/sandbox/mutations`, {
    method: 'POST',
    headers: { authorization: `Bearer ${sandboxKey.key}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      reference: 'hosted-account-transfer-success',
      amount: hostedAccountOrder.amount,
      source: 'BCA',
      account_id: account.id
    })
  });
  assert.equal((await hostedAccountMutation.json()).matched, true);
  const paidHostedStatusResponse = await fetch(
    `${baseUrl}/api/public/checkout/${adminRotatedToken}/status`
  );
  assert.equal(paidHostedStatusResponse.status, 200);
  const paidHostedStatus = await paidHostedStatusResponse.json();
  assert.equal(paidHostedStatus.status, 'PAID');
  assert.equal(paidHostedStatus.return_url, `${returnOrigin}/checkout/complete?source=gateway`);

  const hostedQrisOrderResponse = await fetch(`${baseUrl}/api/v1/orders`, {
    method: 'POST',
    headers: { ...apiHeaders, 'content-type': 'application/json' },
    body: JSON.stringify({
      invoice_id: 'INV-HOSTED-QRIS',
      amount: 82000,
      payment_method: 'qris',
      qris_id: profile.qris_id,
      checkout_mode: 'hosted',
      return_url: `${returnOrigin}/checkout/complete`
    })
  });
  assert.equal(hostedQrisOrderResponse.status, 201);
  const hostedQrisOrder = await hostedQrisOrderResponse.json();
  assert.ok(hostedQrisOrder.checkout_url);
  const hostedQrisToken = hostedQrisOrder.checkout_url.split('/').pop();
  const hostedQrisPage = await fetch(`${baseUrl}/api/public/checkout/${hostedQrisToken}`);
  const hostedQrisDetails = await hostedQrisPage.json();
  assert.equal(hostedQrisPage.status, 200);
  assert.match(hostedQrisDetails.qr_data_url, /^data:image\/png;base64,/);

  const selectableHostedResponse = await fetch(`${baseUrl}/api/v1/orders`, {
    method: 'POST',
    headers: { ...apiHeaders, 'content-type': 'application/json' },
    body: JSON.stringify({
      invoice_id: 'INV-HOSTED-SELECT',
      amount: 83500,
      checkout_mode: 'hosted',
      return_url: `${returnOrigin}/checkout/complete`
    })
  });
  assert.equal(selectableHostedResponse.status, 201);
  const selectableHosted = await selectableHostedResponse.json();
  assert.equal(selectableHosted.payment_method, null);
  assert.equal(selectableHosted.amount, 83500);
  let selectableToken = selectableHosted.checkout_url.split('/').pop();
  const selectableRotateResponse = await fetch(
    `${baseUrl}/api/v1/orders/${selectableHosted.invoice_id}/checkout-link`,
    { method: 'POST', headers: apiHeaders, body: '{}' }
  );
  assert.equal(selectableRotateResponse.status, 200);
  selectableToken = (await selectableRotateResponse.json()).checkout_url.split('/').pop();
  assert.equal((await fetch(`${baseUrl}/api/public/checkout/${selectableHosted.checkout_url.split('/').pop()}`)).status, 404);
  const selectablePageResponse = await fetch(`${baseUrl}/api/public/checkout/${selectableToken}`);
  const selectablePage = await selectablePageResponse.json();
  assert.deepEqual(selectablePage.available_methods, ['qris', 'account']);
  assert.equal(selectablePage.account_options[0].id, account.id);
  const selectedTransferResponse = await fetch(`${baseUrl}/api/public/checkout/${selectableToken}/select-method`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ payment_method: 'account', account_id: account.id })
  });
  assert.equal(selectedTransferResponse.status, 200, `${await selectedTransferResponse.clone().text()} ${serverOutput}`);
  const selectedTransferPage = await (await fetch(`${baseUrl}/api/public/checkout/${selectableToken}`)).json();
  assert.equal(selectedTransferPage.payment_method, 'account');
  assert.equal(selectedTransferPage.base_amount, 83500);
  assert.ok(selectedTransferPage.unique_code >= 1 && selectedTransferPage.unique_code <= 999);
  assert.equal(selectedTransferPage.amount, 83500 + selectedTransferPage.unique_code);
  assert.equal(selectedTransferPage.account_number, '1234567890');
  const selectableOrderStatus = await (await fetch(`${baseUrl}/api/v1/orders/INV-HOSTED-SELECT`, {
    headers: apiHeaders
  })).json();
  assert.equal(selectableOrderStatus.payment_method, 'account');
  assert.equal(selectableOrderStatus.amount, selectedTransferPage.amount);
  assert.equal((await fetch(`${baseUrl}/api/public/checkout/${selectableToken}/select-method`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ payment_method: 'qris' })
  })).status, 409);

  const selectableQrisResponse = await fetch(`${baseUrl}/api/v1/orders`, {
    method: 'POST',
    headers: { ...apiHeaders, 'content-type': 'application/json' },
    body: JSON.stringify({
      invoice_id: 'INV-HOSTED-SELECT-QRIS',
      amount: 81600,
      checkout_mode: 'hosted',
      return_url: `${returnOrigin}/checkout/complete`
    })
  });
  assert.equal(selectableQrisResponse.status, 201);
  const selectableQris = await selectableQrisResponse.json();
  const selectableQrisToken = selectableQris.checkout_url.split('/').pop();
  const qrisSelectionResponse = await fetch(`${baseUrl}/api/public/checkout/${selectableQrisToken}/select-method`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ payment_method: 'qris' })
  });
  assert.equal(qrisSelectionResponse.status, 200);
  const selectedQrisCheckout = await (await fetch(`${baseUrl}/api/public/checkout/${selectableQrisToken}`)).json();
  assert.equal(selectedQrisCheckout.payment_method, 'qris');
  assert.ok(selectedQrisCheckout.amount > 81600);

  const paymentLinkResponse = await fetch(`${baseUrl}/api/payment-links`, {
    method: 'POST',
    headers: adminHeaders('sandbox'),
    body: JSON.stringify({ amount: 64731, description: 'Pesanan khusus' })
  });
  assert.equal(paymentLinkResponse.status, 201);
  const paymentLink = await paymentLinkResponse.json();
  assert.match(paymentLink.invoice_id, /^PL-/);
  assert.equal(paymentLink.amount, 64731);
  assert.equal(paymentLink.description, 'Pesanan khusus');
  const originalPaymentLinkToken = paymentLink.checkout_url.split('/').pop();
  const rotatedPaymentLinkResponse = await fetch(`${baseUrl}/api/payment-links/${paymentLink.id}/rotate`, {
    method: 'POST',
    headers: adminHeaders('sandbox'),
    body: '{}'
  });
  assert.equal(rotatedPaymentLinkResponse.status, 200);
  const rotatedPaymentLink = await rotatedPaymentLinkResponse.json();
  const paymentLinkToken = rotatedPaymentLink.checkout_url.split('/').pop();
  assert.equal((await fetch(`${baseUrl}/api/public/checkout/${originalPaymentLinkToken}`)).status, 404);
  const paymentLinkPage = await (await fetch(`${baseUrl}/api/public/checkout/${paymentLinkToken}`)).json();
  assert.deepEqual(paymentLinkPage.available_methods, ['qris', 'account']);
  assert.equal(paymentLinkPage.amount, 64731);
  const paymentLinkSelection = await fetch(`${baseUrl}/api/public/checkout/${paymentLinkToken}/select-method`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ payment_method: 'qris' })
  });
  assert.equal(paymentLinkSelection.status, 200);
  const paymentLinkCheckout = await (await fetch(`${baseUrl}/api/public/checkout/${paymentLinkToken}`)).json();
  assert.equal(paymentLinkCheckout.payment_method, 'qris');
  assert.equal(paymentLinkCheckout.amount, 64731);
  assert.match(paymentLinkCheckout.qr_data_url, /^data:image\/png;base64,/);
  const paymentLinkStatus = await (await fetch(`${baseUrl}/api/v1/orders/${paymentLink.invoice_id}`, {
    headers: apiHeaders
  })).json();
  assert.equal(paymentLinkStatus.unique_code, 0);
  assert.equal(paymentLinkStatus.amount, 64731);

  const accountPaymentLinkResponse = await fetch(`${baseUrl}/api/payment-links`, {
    method: 'POST',
    headers: adminHeaders('sandbox'),
    body: JSON.stringify({ amount: 64831, description: 'Transfer dengan nominal unik' })
  });
  assert.equal(accountPaymentLinkResponse.status, 201);
  const accountPaymentLink = await accountPaymentLinkResponse.json();
  const accountPaymentLinkToken = accountPaymentLink.checkout_url.split('/').pop();
  const accountPaymentLinkSelection = await fetch(
    `${baseUrl}/api/public/checkout/${accountPaymentLinkToken}/select-method`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ payment_method: 'account', account_id: account.id })
    }
  );
  assert.equal(accountPaymentLinkSelection.status, 200);
  const accountPaymentLinkCheckout = await (await fetch(
    `${baseUrl}/api/public/checkout/${accountPaymentLinkToken}`
  )).json();
  assert.equal(accountPaymentLinkCheckout.payment_method, 'account');
  assert.equal(accountPaymentLinkCheckout.amount, 64831 + accountPaymentLinkCheckout.unique_code);
  assert.ok(accountPaymentLinkCheckout.unique_code >= 1 && accountPaymentLinkCheckout.unique_code <= 999);
  const accountPaymentLinkStatus = await (await fetch(
    `${baseUrl}/api/v1/orders/${accountPaymentLink.invoice_id}`,
    { headers: apiHeaders }
  )).json();
  assert.equal(accountPaymentLinkStatus.unique_code, accountPaymentLinkCheckout.unique_code);
  assert.equal(accountPaymentLinkStatus.amount, accountPaymentLinkCheckout.amount);

  const paymentLinkList = await (await fetch(`${baseUrl}/api/payment-links`, {
    headers: adminHeaders('sandbox')
  })).json();
  assert.equal(paymentLinkList.data.find(item => item.id === paymentLink.id).status, 'PENDING');
  const revokePaymentLink = await fetch(`${baseUrl}/api/payment-links/${paymentLink.id}/revoke`, {
    method: 'POST',
    headers: adminHeaders('sandbox'),
    body: '{}'
  });
  assert.equal(revokePaymentLink.status, 200);
  assert.equal((await fetch(`${baseUrl}/api/public/checkout/${paymentLinkToken}`)).status, 404);
  assert.equal((await fetch(`${baseUrl}/api/v1/orders/${paymentLink.invoice_id}`, {
    headers: apiHeaders
  }).then(response => response.json())).status, 'EXPIRED');

  const expiringPaymentLinkResponse = await fetch(`${baseUrl}/api/payment-links`, {
    method: 'POST',
    headers: adminHeaders('sandbox'),
    body: JSON.stringify({ amount: 57319 })
  });
  const expiringPaymentLink = await expiringPaymentLinkResponse.json();
  const expiringPaymentToken = expiringPaymentLink.checkout_url.split('/').pop();
  const expiringSessionDb = new Database(path.join(tempDir, 'gateway.sqlite'));
  expiringSessionDb.prepare('UPDATE checkout_sessions SET expires_at=? WHERE id=?')
    .run(new Date(Date.now() - 1000).toISOString(), expiringPaymentLink.id);
  expiringSessionDb.close();
  const expiredSessionResponse = await fetch(`${baseUrl}/api/public/checkout/${expiringPaymentToken}`);
  assert.equal((await expiredSessionResponse.json()).status, 'EXPIRED');
  assert.equal((await fetch(`${baseUrl}/api/public/checkout/${expiringPaymentToken}/select-method`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ payment_method: 'qris' })
  })).status, 409);

  const expiredHostedOrderResponse = await fetch(`${baseUrl}/api/v1/orders`, {
    method: 'POST',
    headers: { ...apiHeaders, 'content-type': 'application/json' },
    body: JSON.stringify({
      invoice_id: 'INV-HOSTED-EXPIRED',
      amount: 73000,
      payment_method: 'account',
      account_id: account.id,
      checkout_mode: 'hosted',
      return_url: `${returnOrigin}/checkout/complete`
    })
  });
  assert.equal(expiredHostedOrderResponse.status, 201);
  const expiredHostedOrder = await expiredHostedOrderResponse.json();
  const expiredCheckoutToken = expiredHostedOrder.checkout_url.split('/').pop();
  const expiryDb = new Database(path.join(tempDir, 'gateway.sqlite'));
  expiryDb.prepare('UPDATE orders SET expires_at=? WHERE id=?')
    .run(new Date(Date.now() - 1000).toISOString(), expiredHostedOrder.id);
  expiryDb.close();
  const expiredCheckoutResponse = await fetch(`${baseUrl}/api/public/checkout/${expiredCheckoutToken}`);
  const expiredCheckout = await expiredCheckoutResponse.json();
  assert.equal(expiredCheckout.status, 'EXPIRED');
  assert.equal('account_number' in expiredCheckout, false);
  const expiredOrderStatus = await fetch(`${baseUrl}/api/v1/orders/${expiredHostedOrder.invoice_id}`, {
    headers: apiHeaders
  });
  assert.equal((await expiredOrderStatus.json()).status, 'EXPIRED');
  const expiredManualConfirmation = await fetch(`${baseUrl}/api/orders/${expiredHostedOrder.invoice_id}/mark-paid`, {
    method: 'POST',
    headers: adminHeaders('sandbox')
  });
  assert.equal(expiredManualConfirmation.status, 409);
  const expiredListenerMutation = await fetch(`${baseUrl}/api/listener/sandbox/mutations`, {
    method: 'POST',
    headers: { authorization: `Bearer ${sandboxKey.key}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      reference: 'late-expired-payment',
      amount: expiredHostedOrder.amount,
      source: 'BCA',
      account_id: account.id
    })
  });
  assert.equal((await expiredListenerMutation.json()).matched, false);
  assert.equal((await fetch(
    `${baseUrl}/api/v1/orders/${expiredHostedOrder.invoice_id}/checkout-link`,
    { method: 'POST', headers: apiHeaders, body: '{}' }
  )).status, 409);

  const publicAccountMutationResponse = await fetch(`${baseUrl}/api/listener/sandbox/mutations`, {
    method: 'POST',
    headers: { authorization: `Bearer ${sandboxKey.key}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      reference: 'api-account-transfer-success',
      amount: publicAccountOrder.amount,
      source: 'BCA',
      account_id: account.id
    })
  });
  assert.equal(publicAccountMutationResponse.status, 202);
  assert.equal((await publicAccountMutationResponse.json()).matched, true);
  const apiOrderSourceBeforeWebhook = new Database(path.join(tempDir, 'gateway.sqlite'), { readonly: true });
  assert.equal(apiOrderSourceBeforeWebhook.prepare('SELECT source FROM orders WHERE invoice_id=?').get(publicAccountOrder.invoice_id).source, 'api');
  apiOrderSourceBeforeWebhook.close();
  let apiWebhookDelivery = null;
  for (let attempt = 0; attempt < 100 && !apiWebhookDelivery; attempt += 1) {
    const deliveriesResponse = await fetch(`${baseUrl}/api/deliveries?limit=10`, { headers: adminHeaders('sandbox') });
    apiWebhookDelivery = (await deliveriesResponse.json()).data.find(delivery =>
      delivery.invoice_id === publicAccountOrder.invoice_id) || null;
    if (!apiWebhookDelivery) await new Promise(resolve => setTimeout(resolve, 50));
  }
  assert.ok(apiWebhookDelivery, `API-created paid invoice should create a webhook delivery record: ${serverOutput}`);
  const apiOrderSource = new Database(path.join(tempDir, 'gateway.sqlite'), { readonly: true });
  assert.equal(apiOrderSource.prepare('SELECT source FROM orders WHERE invoice_id=?').get(publicAccountOrder.invoice_id).source, 'api');
  apiOrderSource.close();
  const paidPublicAccountOrder = await fetch(`${baseUrl}/api/v1/orders/${publicAccountOrder.invoice_id}`, {
    headers: apiHeaders
  });
  assert.equal(paidPublicAccountOrder.status, 200);
  const paidPublicAccountDetails = await paidPublicAccountOrder.json();
  assert.equal(paidPublicAccountDetails.status, 'PAID');
  assert.equal(paidPublicAccountDetails.account_number, '1234567890');
  const cancelPaidOrderResponse = await fetch(
    `${baseUrl}/api/v1/orders/${publicAccountOrder.invoice_id}/cancel`,
    { method: 'POST', headers: apiHeaders, body: '{}' }
  );
  assert.equal(cancelPaidOrderResponse.status, 409);
  assert.equal((await fetch(`${baseUrl}/api/v1/orders`, {
    method: 'POST',
    headers: { ...apiHeaders, 'content-type': 'application/json' },
    body: JSON.stringify({
      invoice_id: 'INV-API-ACCOUNT-UNKNOWN',
      amount: 71001,
      payment_method: 'account',
      account_id: 'unknown-account'
    })
  })).status, 404);

  const secondaryAccountResponse = await fetch(`${baseUrl}/api/accounts`, {
    method: 'POST',
    headers: adminHeaders('sandbox'),
    body: JSON.stringify({
      name: 'Mandiri Operasional',
      bank: 'Mandiri',
      account_number: '9988776655'
    })
  });
  assert.equal(secondaryAccountResponse.status, 201);
  const secondaryAccount = await secondaryAccountResponse.json();
  assert.equal(secondaryAccount.account_number_masked, '****6655');
  const wrongAccountMutation = await fetch(`${baseUrl}/api/listener/sandbox/mutations`, {
    method: 'POST',
    headers: { authorization: `Bearer ${sandboxKey.key}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      reference: 'account-wrong-destination',
      amount: accountOrder.amount,
      source: 'BCA',
      account_id: secondaryAccount.id
    })
  });
  assert.equal(wrongAccountMutation.status, 202);
  assert.equal((await wrongAccountMutation.json()).matched, false);

  const accountMutation = await fetch(`${baseUrl}/api/listener/sandbox/mutations`, {
    method: 'POST',
    headers: { authorization: `Bearer ${sandboxKey.key}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      reference: 'account-transfer-success',
      amount: accountOrder.amount,
      source: 'BCA',
      account_id: account.id
    })
  });
  assert.equal(accountMutation.status, 202);
  assert.equal((await accountMutation.json()).matched, true);
  const accountOrderAfterMutation = await fetch(`${baseUrl}/api/orders/${accountOrder.invoice_id}`, {
    headers: adminHeaders('sandbox')
  });
  assert.equal((await accountOrderAfterMutation.json()).status, 'PAID');

  const ambiguousAccountOrderA = await fetch(`${baseUrl}/api/orders`, {
    method: 'POST',
    headers: adminHeaders('sandbox'),
    body: JSON.stringify({
      invoice_id: 'INV-ACCOUNT-MANUAL-A',
      amount: 78000,
      payment_method: 'account',
      account_id: account.id
    })
  });
  const ambiguousAccountOrderB = await fetch(`${baseUrl}/api/orders`, {
    method: 'POST',
    headers: adminHeaders('sandbox'),
    body: JSON.stringify({
      invoice_id: 'INV-ACCOUNT-MANUAL-B',
      amount: 78000,
      payment_method: 'account',
      account_id: account.id
    })
  });
  assert.equal(ambiguousAccountOrderA.status, 201);
  assert.equal(ambiguousAccountOrderB.status, 201);
  const ambiguousAccountOrder = await fetch(`${baseUrl}/api/listener/sandbox/mutations`, {
    method: 'POST',
    headers: { authorization: `Bearer ${sandboxKey.key}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      reference: 'account-transfer-ambiguous',
      amount: 78000,
      source: 'BCA',
      account_id: account.id
    })
  });
  assert.equal((await ambiguousAccountOrder.json()).matched, false);
  const manualAccountPayment = await fetch(`${baseUrl}/api/orders/INV-ACCOUNT-MANUAL-A/mark-paid`, {
    method: 'POST',
    headers: adminHeaders('sandbox')
  });
  assert.equal(manualAccountPayment.status, 200);
  const manualAccountDetails = await fetch(`${baseUrl}/api/orders/INV-ACCOUNT-MANUAL-A`, {
    headers: adminHeaders('sandbox')
  });
  const manualAccount = await manualAccountDetails.json();
  assert.equal(manualAccount.status, 'PAID');
  assert.equal(manualAccount.payment_source, 'admin_manual');
  const adminManualWebhookDeliveries = new Database(path.join(tempDir, 'gateway.sqlite'), { readonly: true });
  assert.equal(adminManualWebhookDeliveries.prepare(
    'SELECT COUNT(*) AS count FROM webhook_deliveries WHERE invoice_id=?'
  ).get('INV-ACCOUNT-MANUAL-A').count, 0);
  adminManualWebhookDeliveries.close();

  const reusedAmount = await fetch(`${baseUrl}/api/orders`, {
    method: 'POST',
    headers: adminHeaders('sandbox'),
    body: JSON.stringify({ invoice_id: 'INV-LISTENER-REUSE', amount: 50000, unique_code: 137, qris_id: profile.qris_id })
  });
  assert.equal(reusedAmount.status, 201);

  const duplicateInvoice = await fetch(`${baseUrl}/api/orders`, {
    method: 'POST',
    headers: adminHeaders('sandbox'),
    body: JSON.stringify({ invoice_id: order.invoice_id, amount: 61000, qris_id: profile.qris_id })
  });
  assert.equal(duplicateInvoice.status, 409);
  assert.match((await duplicateInvoice.json()).error, /invoice_id sudah dipakai/);

  const ambiguousAmount = await fetch(`${baseUrl}/api/orders`, {
    method: 'POST',
    headers: adminHeaders('sandbox'),
    body: JSON.stringify({ invoice_id: 'INV-AMBIGUOUS', amount: '50.000', qris_id: profile.qris_id })
  });
  assert.equal(ambiguousAmount.status, 400);

  const removedNotLisRoutes = await Promise.all([
    fetch(`${baseUrl}/api/notlis-listeners`, { method: 'POST', headers: adminHeaders('sandbox'), body: '{}' }),
    fetch(`${baseUrl}/user/api/v1/webhook/payment-notification`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}'
    })
  ]);
  for (const response of removedNotLisRoutes) assert.equal(response.status, 404);


  const secondProfile = await fetch(`${baseUrl}/api/qris-profiles`, {
    method: 'POST',
    headers: adminHeaders('sandbox'),
    body: JSON.stringify({ name: 'Second QRIS', payload: validStaticQris() })
  });
  assert.equal(secondProfile.status, 201);
  const second = await secondProfile.json();
  assert.equal(second.active, false);
  const activateSecond = await fetch(`${baseUrl}/api/qris-profiles/${second.qris_id}`, {
    method: 'PATCH',
    headers: adminHeaders('sandbox'),
    body: JSON.stringify({ active: true })
  });
  assert.equal(activateSecond.status, 200);
  const profilesAfterActivation = await (await fetch(`${baseUrl}/api/qris-profiles`, { headers: adminHeaders('sandbox') })).json();
  assert.deepEqual(profilesAfterActivation.filter(item => item.active).map(item => item.qris_id), [second.qris_id]);

  const secondProfileOrder = await fetch(`${baseUrl}/api/orders`, {
    method: 'POST',
    headers: adminHeaders('sandbox'),
    body: JSON.stringify({ invoice_id: 'INV-SECOND-QRIS', amount: 72000, qris_id: second.qris_id })
  });
  assert.equal(secondProfileOrder.status, 201);
  const blockedByPending = await fetch(`${baseUrl}/api/qris-profiles/${second.qris_id}`, {
    method: 'DELETE',
    headers: adminHeaders('sandbox')
  });
  assert.equal(blockedByPending.status, 409);
  assert.match((await blockedByPending.json()).error, /order pending/);

  const productionKeyResponse = await fetch(`${baseUrl}/api/listener-keys`, {
    method: 'POST',
    headers: adminHeaders('production'),
    body: JSON.stringify({ name: 'Android production device' })
  });
  assert.equal(productionKeyResponse.status, 201);
  const productionKey = await productionKeyResponse.json();
  const sandboxKeyOnProduction = await fetch(`${baseUrl}/api/listener/production/health`, {
    headers: { authorization: `Bearer ${sandboxKey.key}` }
  });
  assert.equal(sandboxKeyOnProduction.status, 401);
  assert.equal((await fetch(`${baseUrl}/api/listener/production/health`, {
    headers: { authorization: `Bearer ${productionKey.key}` }
  })).status, 200);
  const revokeResponse = await fetch(`${baseUrl}/api/listener-keys/${sandboxKey.id}`, {
    method: 'DELETE',
    headers: adminHeaders('sandbox')
  });
  assert.equal(revokeResponse.status, 204);
  assert.notEqual((await fetch(`${baseUrl}/api/listener/sandbox/health`, {
    headers: { authorization: `Bearer ${sandboxKey.key}` }
  })).status, 200);
});
