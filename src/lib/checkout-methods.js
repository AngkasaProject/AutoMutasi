const { db } = require('./runtime-context');
const { decryptSensitive } = require('./sensitive-data');

async function getCheckoutMethods(environment, constraints = {}) {
  let profiles;
  if (constraints.qris_id) {
    const profile = await db.prepare(`SELECT * FROM qris_profiles
      WHERE active=1 AND environment=? AND (qris_id=? OR id=?)`)
      .get(environment, constraints.qris_id, constraints.qris_id);
    profiles = profile ? [profile] : [];
  } else {
    profiles = await db.prepare(`SELECT * FROM qris_profiles
      WHERE active=1 AND environment=? ORDER BY created_at DESC`).all(environment);
  }

  const accountQuery = constraints.account_id
    ? `SELECT id,name,bank,account_number,account_number_masked FROM accounts
       WHERE environment=? AND active=1 AND id=?`
    : `SELECT id,name,bank,account_number,account_number_masked FROM accounts
       WHERE environment=? AND active=1 ORDER BY created_at DESC`;
  const accountRows = constraints.account_id
    ? await db.prepare(accountQuery).all(environment, constraints.account_id)
    : await db.prepare(accountQuery).all(environment);
  const accounts = accountRows.filter(account => Boolean(decryptSensitive(account.account_number)?.trim()));

  return {
    qrisProfile: profiles.length === 1 && profiles[0].payload ? profiles[0] : null,
    qrisAvailable: profiles.some(profile => Boolean(profile.payload)),
    accounts
  };
}

module.exports = { getCheckoutMethods };
