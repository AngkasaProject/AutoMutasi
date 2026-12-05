const app = require('./app');

const port = Number(process.env.PORT) || 3000;
app.listen(port, () => console.log(`QRIS gateway berjalan di http://localhost:${port}`));
