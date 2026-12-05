const crypto = require('node:crypto');
const { createRouter } = require('../lib/express-router');
const { db } = require('../lib/runtime-context');
const { admin, now } = require('../middleware');
const { validateReturnOrigin } = require('../lib/checkout');

const router = createRouter();

router.get('/', admin, async (req, res) => res.json(
  await db.prepare(`SELECT id,origin,created_at FROM checkout_return_origins
    WHERE environment=? ORDER BY created_at DESC`).all(req.environment)
));

router.post('/', admin, async (req, res) => {
  const origin = validateReturnOrigin(req.body?.origin, req.environment);
  const id = crypto.randomUUID();
  try {
    await db.prepare(`INSERT INTO checkout_return_origins(id,environment,origin,created_at)
      VALUES(?,?,?,?)`).run(id, req.environment, origin, now());
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return res.status(409).json({ error: 'Origin ini sudah diizinkan pada environment tersebut' });
    }
    throw error;
  }
  res.status(201).json({ id, origin });
});

router.delete('/:id', admin, async (req, res) => {
  const result = await db.prepare('DELETE FROM checkout_return_origins WHERE id=? AND environment=?')
    .run(req.params.id, req.environment);
  if (!result.changes) return res.status(404).json({ error: 'Origin tidak ditemukan' });
  res.status(204).end();
});

module.exports = router;
