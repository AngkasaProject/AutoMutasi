function normalizeDatabaseError(error) {
  if (/UNIQUE constraint failed/i.test(error?.message || '')) {
    const normalized = new Error(error.message);
    normalized.code = 'SQLITE_CONSTRAINT_UNIQUE';
    normalized.cause = error;
    throw normalized;
  }
  throw error;
}

function createD1Database(binding) {
  if (!binding || typeof binding.prepare !== 'function' || typeof binding.batch !== 'function') {
    throw new Error('D1 database binding tidak tersedia');
  }
  return {
    prepare(sql) {
      return {
        async get(...values) {
          try {
            return await binding.prepare(sql).bind(...values).first();
          } catch (error) {
            normalizeDatabaseError(error);
          }
        },
        async all(...values) {
          try {
            const result = await binding.prepare(sql).bind(...values).all();
            return result.results || [];
          } catch (error) {
            normalizeDatabaseError(error);
          }
        },
        async run(...values) {
          try {
            const result = await binding.prepare(sql).bind(...values).run();
            return {
              changes: result.meta?.changes || 0,
              lastInsertRowid: result.meta?.last_row_id
            };
          } catch (error) {
            normalizeDatabaseError(error);
          }
        }
      };
    },
    async batch(statements) {
      try {
        const results = await binding.batch(statements.map(({ sql, values = [] }) => binding.prepare(sql).bind(...values)));
        return results.map(result => ({ changes: result.meta?.changes || 0 }));
      } catch (error) {
        normalizeDatabaseError(error);
      }
    }
  };
}

module.exports = { createD1Database };
