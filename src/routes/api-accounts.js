const { createRouter } = require('../lib/express-router');
const { db } = require('../lib/runtime-context');
const { requireApiKey } = require('../middleware');

const router = createRouter();

router.get('/', requireApiKey, async (req, res) => {
  const accounts = await db.prepare(`SELECT id,name,bank,account_number_masked FROM accounts
    WHERE environment=? AND active=1 AND account_number IS NOT NULL AND TRIM(account_number)<>''
    ORDER BY created_at`).all(req.environment);
  res.json(accounts);
});

module.exports = router;
