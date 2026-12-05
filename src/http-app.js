const { Hono } = require('hono');
const { expirePendingOrders } = require('./lib/order-expiration');

function createHttpApp() {
  const app = new Hono();

  app.use('/api/*', async (_context, next) => {
    await expirePendingOrders();
    await next();
  });
  app.get('/api/health', context => context.json({ status: 'ok' }));
  app.route('/api/auth', require('./routes/auth'));
  app.route('/api/dashboard', require('./routes/dashboard'));
  app.route('/api/qris-profiles', require('./routes/qris-profiles'));
  app.route('/api/checkout-branding', require('./routes/checkout-branding'));
  app.route('/api', require('./routes/payment-links'));
  app.route('/api/webhooks', require('./routes/webhooks'));
  app.route('/api/keys', require('./routes/keys'));
  app.route('/api/accounts', require('./routes/accounts'));
  app.route('/api/listener-keys', require('./routes/listener-keys'));
  app.route('/api/listener-pairings', require('./routes/listener-pairings'));
  app.route('/api/listener', require('./routes/listeners'));
  app.route('/api/v1/accounts', require('./routes/api-accounts'));
  app.route('/api/checkout-return-origins', require('./routes/checkout-return-origins'));
  app.route('/api/public/checkout', require('./routes/public-checkout'));
  app.route('/api', require('./routes/stats'));
  app.route('/api', require('./routes/orders'));
  app.onError((error, context) => {
    const status = Number(error.status || error.statusCode);
    if (Number.isInteger(status) && status >= 400 && status < 500) {
      return context.json({ error: error.expose === false ? 'Permintaan gagal diproses' : (error.message || 'Permintaan gagal diproses') }, status);
    }
    console.error(error);
    return context.json({ error: 'Terjadi kesalahan pada server' }, 500);
  });
  app.notFound(async context => {
    if (context.req.path.startsWith('/api/')) return context.json({ error: 'Endpoint tidak ditemukan' }, 404);
    if (context.env?.ASSETS) return context.env.ASSETS.fetch(context.req.raw);
    return context.json({ error: 'Not found' }, 404);
  });

  return app;
}

module.exports = { createHttpApp };
