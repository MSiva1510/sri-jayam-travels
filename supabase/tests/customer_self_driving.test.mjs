// ─────────────────────────────────────────────────────────────────────────────
// customer_self_driving.test.mjs — SQL tests for
// migrations/20261203_customer_self_driving.sql. Runs the migration on PGlite
// over a scaffold shaped like the live customers table and checks that the new
// is_self_driving flag defaults to false, is NOT NULL, round-trips, and leaves
// the legacy `type` classification intact.
//
//   cd supabase/tests && npm install && npm test
// ─────────────────────────────────────────────────────────────────────────────
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const MIGRATION = readFileSync(
  new URL('../migrations/20261203_customer_self_driving.sql', import.meta.url),
  'utf8'
)

// `public.customers` is created outside this repo's migrations, so the test
// scaffolds the columns the app already relies on. `type` is the legacy
// individual/corporate/agency classification this migration must not disturb.
const SCAFFOLD = `
  CREATE TABLE public.customers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id text,
    name text NOT NULL,
    type text NOT NULL,
    status text DEFAULT 'active',
    primary_mobile text,
    alternate_mobile text,
    email text,
    city text,
    address text,
    company_name text,
    contact_person text,
    gstin text,
    notes text,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz DEFAULT now(),
    updated_at timestamptz DEFAULT now()
  );
  INSERT INTO public.customers (customer_id, name, type, city, company_name)
    VALUES ('CUS-1001', 'Ravi Kumar', 'corporate', 'Chennai', 'Ravi Logistics');
`

let passed = 0
async function test(name, fn) {
  try { await fn(); passed++; console.log('  ok  ', name) }
  catch (e) { console.log('  FAIL', name, '\n       ', e.message); process.exitCode = 1 }
}

const db = new PGlite()
const one = async (sql, params = []) => (await db.query(sql, params)).rows[0]

await db.exec(SCAFFOLD)

await test('migration applies', () => db.exec(MIGRATION))
await test('migration is re-runnable', () => db.exec(MIGRATION))

await test('is_self_driving is a NOT NULL boolean defaulting to false', async () => {
  const column = await one(`
    SELECT data_type, is_nullable, column_default
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'customers'
      AND column_name = 'is_self_driving'
  `)
  assert.ok(column, 'missing is_self_driving')
  assert.equal(column.data_type, 'boolean')
  assert.equal(column.is_nullable, 'NO')
  assert.equal(String(column.column_default).replace(/::boolean$/i, '').trim(), 'false')
})

await test('legacy type column is preserved untouched', async () => {
  const column = await one(`
    SELECT data_type, is_nullable
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'customers'
      AND column_name = 'type'
  `)
  assert.ok(column, 'legacy type column was dropped')
  assert.equal(column.data_type, 'text')
  assert.equal(column.is_nullable, 'NO')
})

await test('pre-existing row keeps its legacy type and reads is_self_driving = false', async () => {
  const row = await one(`
    SELECT customer_id, name, type, is_self_driving
    FROM public.customers
    WHERE customer_id = 'CUS-1001'
  `)
  assert.equal(row.customer_id, 'CUS-1001')
  assert.equal(row.name, 'Ravi Kumar')
  assert.equal(row.type, 'corporate')
  assert.equal(row.is_self_driving, false)
})

await test('insert that omits the column gets false', async () => {
  const row = await one(`
    INSERT INTO public.customers (customer_id, name, type)
    VALUES ('CUS-1002', 'Meena S', 'individual')
    RETURNING type, is_self_driving
  `)
  assert.equal(row.type, 'individual')
  assert.equal(row.is_self_driving, false)
})

await test('explicit true persists', async () => {
  const row = await one(`
    INSERT INTO public.customers (customer_id, name, type, is_self_driving)
    VALUES ('CUS-1003', 'Arun Prasad', 'agency', true)
    RETURNING is_self_driving
  `)
  assert.equal(row.is_self_driving, true)

  const stored = await one(`
    SELECT is_self_driving FROM public.customers WHERE customer_id = 'CUS-1003'
  `)
  assert.equal(stored.is_self_driving, true)
})

await test('inserting NULL is rejected', async () => {
  await assert.rejects(
    () => db.query(`
      INSERT INTO public.customers (customer_id, name, type, is_self_driving)
      VALUES ('CUS-1004', 'No Flag', 'individual', NULL)
    `),
    (error) => error.code === '23502' || /null value/i.test(error.message)
  )

  const { rows } = await db.query(`
    SELECT 1 FROM public.customers WHERE customer_id = 'CUS-1004'
  `)
  assert.equal(rows.length, 0, 'rejected row must not be stored')
})

await test('column comments record the self-driving and legacy-type decisions', async () => {
  const row = await one(`
    SELECT
      col_description('public.customers'::regclass, (
        SELECT attnum FROM pg_attribute
        WHERE attrelid = 'public.customers'::regclass AND attname = 'is_self_driving'
      )) AS self_driving,
      col_description('public.customers'::regclass, (
        SELECT attnum FROM pg_attribute
        WHERE attrelid = 'public.customers'::regclass AND attname = 'type'
      )) AS legacy_type
  `)
  assert.match(row.self_driving, /drives the vehicle themselves/i)
  assert.match(row.legacy_type, /Legacy classification/i)
})

// Defensive path: a partial/pre-existing nullable column must be normalised
// without losing TRUE values or rewriting the legacy type.
{
  const partial = new PGlite()
  await partial.exec(SCAFFOLD)
  await partial.exec(`
    ALTER TABLE public.customers ADD COLUMN is_self_driving boolean;
    INSERT INTO public.customers (customer_id, name, type, is_self_driving)
      VALUES ('CUS-2001', 'Legacy Null', 'agent', NULL),
             ('CUS-2002', 'Legacy True', 'individual', true);
  `)

  await test('partial nullable column is normalised, preserving true and type', async () => {
    await partial.exec(MIGRATION)

    const { rows } = await partial.query(`
      SELECT customer_id, type, is_self_driving
      FROM public.customers
      WHERE customer_id IN ('CUS-2001', 'CUS-2002')
      ORDER BY customer_id
    `)
    assert.equal(rows.length, 2)
    assert.equal(rows[0].type, 'agent')
    assert.equal(rows[0].is_self_driving, false)
    assert.equal(rows[1].type, 'individual')
    assert.equal(rows[1].is_self_driving, true)

    const column = (await partial.query(`
      SELECT is_nullable FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'customers'
        AND column_name = 'is_self_driving'
    `)).rows[0]
    assert.equal(column.is_nullable, 'NO')
  })

  await partial.close()
}

console.log(`\n${passed} customer self-driving SQL checks passed`)
