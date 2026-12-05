const createApp = require('./app');
const { serve } = require('@hono/node-server');

const port = Number(process.env.PORT) || 3000;
createApp()
  .then(app => serve({ fetch: app.fetch, port }, info => console.log(`QRIS gateway berjalan di http://localhost:${info.port}`)))
  .catch(error => {
    console.error('Gagal menyiapkan QRIS gateway', error);
    process.exitCode = 1;
  });
