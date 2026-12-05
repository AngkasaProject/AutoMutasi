const express = require('express');
const { db } = require('../db');
const { requireApiKey } = require('../middleware');

const router = express.Router();

router.get('/', requireApiKey, (req, res) => {
  const accounts = db.prepare(`SELECT id,name,bank,account_number_masked FROM accounts
    WHERE environment=? AND active=1 AND account_number IS NOT NULL AND TRIM(account_number)<>''
    ORDER BY created_at`).all(req.environment);
  res.json(accounts);
});

module.exports = router;
