const assert = require('node:assert/strict');
const test = require('node:test');
const { validateWebhookUrl, resolvePublicAddresses } = require('../src/lib/webhooks');

test('allows secure public webhook URLs', () => {
  assert.equal(validateWebhookUrl('https://hooks.example.com/payment').origin, 'https://hooks.example.com');
});

test('rejects a hostname that resolves to any private address', async () => {
  await assert.rejects(
    resolvePublicAddresses('hooks.example.com', async () => [
      { address: '203.0.113.50', family: 4 }
    ]),
    /lokal atau privat/
  );
  await assert.rejects(
    resolvePublicAddresses('hooks.example.com', async () => [
      { address: '8.8.8.8', family: 4 },
      { address: '192.168.1.10', family: 4 }
    ]),
    /lokal atau privat/
  );
  assert.deepEqual(
    await resolvePublicAddresses('hooks.example.com', async () => [
      { address: '8.8.8.8', family: 4 }
    ]),
    [{ address: '8.8.8.8', family: 4 }]
  );
});

test('rejects insecure, local, private-address, and credential-bearing webhook URLs', () => {
  for (const url of [
    'http://hooks.example.com/payment',
    'https://localhost/payment',
    'https://service.local/payment',
    'https://127.0.0.1/payment',
    'https://10.2.3.4/payment',
    'https://[::1]/payment',
    'https://user:pass@hooks.example.com/payment'
  ]) {
    assert.throws(() => validateWebhookUrl(url), /Webhook/);
  }
});
