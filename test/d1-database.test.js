const assert = require('node:assert/strict');
const test = require('node:test');
const { createD1Database } = require('../src/lib/d1-database');

test('D1 adapter binds query values and normalizes query and batch results', async () => {
  const calls = [];
  const binding = {
    prepare(sql) {
      return {
        bind(...values) {
          calls.push({ sql, values });
          return {
            first: async () => ({ id: 'row-1' }),
            all: async () => ({ results: [{ id: 'row-1' }] }),
            run: async () => ({ meta: { changes: 1, last_row_id: 7 } })
          };
        }
      };
    },
    async batch(statements) {
      calls.push({ batch: statements });
      return [{ meta: { changes: 1 } }, { meta: { changes: 0 } }];
    }
  };
  const db = createD1Database(binding);

  assert.deepEqual(await db.prepare('SELECT * FROM rows WHERE id=?').get('row-1'), { id: 'row-1' });
  assert.deepEqual(await db.prepare('SELECT * FROM rows').all(), [{ id: 'row-1' }]);
  assert.deepEqual(await db.prepare('UPDATE rows SET name=?').run('name'), { changes: 1, lastInsertRowid: 7 });
  assert.deepEqual(await db.batch([{ sql: 'DELETE FROM rows WHERE id=?', values: ['row-1'] }, { sql: 'SELECT 1' }]), [
    { changes: 1 },
    { changes: 0 }
  ]);
  assert.deepEqual(calls.slice(0, 3).map(({ sql, values }) => ({ sql, values })), [
    { sql: 'SELECT * FROM rows WHERE id=?', values: ['row-1'] },
    { sql: 'SELECT * FROM rows', values: [] },
    { sql: 'UPDATE rows SET name=?', values: ['name'] }
  ]);
});

test('D1 unique constraint errors use the SQLite-compatible duplicate code', async () => {
  const binding = {
    prepare() {
      return {
        bind() {
          return { run: async () => { throw new Error('UNIQUE constraint failed: orders.invoice_id'); } };
        }
      };
    },
    async batch() {
      throw new Error('UNIQUE constraint failed: orders.invoice_id');
    }
  };
  const db = createD1Database(binding);

  await assert.rejects(db.prepare('INSERT INTO orders').run(), { code: 'SQLITE_CONSTRAINT_UNIQUE' });
  await assert.rejects(db.batch([{ sql: 'INSERT INTO orders' }]), { code: 'SQLITE_CONSTRAINT_UNIQUE' });
});
