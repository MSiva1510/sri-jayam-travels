// Pins the customers table contract used by the repository: the Self-Driving
// column must reach the insert/update payload without dropping an explicit
// false, the two SELECT lists must differ only by that column so an
// un-migrated database can still be read, and the legacy `type` value is only
// rewritten where the old behaviour required it.

import test from 'node:test'
import assert from 'node:assert/strict'
import {
  toDbCustomer, buildCreatePayload, buildUpdatePayload,
  CUSTOMER_SELECT_COLUMNS, LEGACY_CUSTOMER_SELECT_COLUMNS, customerRepository,
} from '../src/repositories/customerRepository.js'
import { dataService } from '../src/services/dataService.js'

test('toDbCustomer maps isSelfDriving to the is_self_driving column', () => {
  const db = toDbCustomer({ name: 'Ravi', isSelfDriving: true })
  assert.equal(db.is_self_driving, true)
})

test('toDbCustomer keeps an explicit false for Self-Driving', () => {
  const db = toDbCustomer({ name: 'Ravi', isSelfDriving: false })
  assert.equal(db.is_self_driving, false)
  assert.equal('is_self_driving' in toDbCustomer({ name: 'Ravi', is_self_driving: false }), true)
})

test('toDbCustomer does not invent is_self_driving when the input omits it', () => {
  const db = toDbCustomer({ name: 'Ravi' })
  assert.equal('is_self_driving' in db, false)
  assert.equal('is_self_driving' in toDbCustomer({ name: 'Ravi', isSelfDriving: undefined }), false)
})

test('toDbCustomer omits a non-boolean Self-Driving value', () => {
  // The column is NOT NULL: null, a stale cache string or a number must never
  // be written, and omitting the key keeps partial updates from clearing it.
  assert.equal('is_self_driving' in toDbCustomer({ isSelfDriving: null }), false)
  assert.equal('is_self_driving' in toDbCustomer({ isSelfDriving: 'true' }), false)
  assert.equal('is_self_driving' in toDbCustomer({ isSelfDriving: 1 }), false)
})

test('toDbCustomer keeps an explicit boolean false for Self-Driving', () => {
  assert.equal(toDbCustomer({ isSelfDriving: false }).is_self_driving, false)
})

test('buildCreatePayload defaults the legacy type and omits Self-Driving', () => {
  const payload = buildCreatePayload({ name: 'X' })
  assert.equal(payload.type, 'individual')
  assert.equal('is_self_driving' in payload, false)
})

test('buildCreatePayload keeps an explicitly supplied legacy type', () => {
  assert.equal(buildCreatePayload({ name: 'X', type: 'corporate' }).type, 'corporate')
})

test('buildUpdatePayload drops the legacy type but keeps Self-Driving', () => {
  const payload = buildUpdatePayload({ type: 'corporate', isSelfDriving: true })
  assert.equal('type' in payload, false)
  assert.equal(payload.is_self_driving, true)
})

test('CUSTOMER_SELECT_COLUMNS adds is_self_driving and contact columns on top of the legacy list', () => {
  assert.ok(CUSTOMER_SELECT_COLUMNS.includes('is_self_driving'))
  assert.equal(LEGACY_CUSTOMER_SELECT_COLUMNS.includes('is_self_driving'), false)
  for (const col of ['state', 'billing_address', 'emergency_name', 'emergency_contact']) {
    assert.ok(CUSTOMER_SELECT_COLUMNS.includes(col), `missing ${col}`)
    assert.equal(LEGACY_CUSTOMER_SELECT_COLUMNS.includes(col), false)
  }

  const legacyColumns = LEGACY_CUSTOMER_SELECT_COLUMNS.split(',').map(c => c.trim())
  const extraColumns = ['is_self_driving', 'state', 'billing_address', 'emergency_name', 'emergency_contact']
  const columns = CUSTOMER_SELECT_COLUMNS.split(',').map(c => c.trim())
  assert.equal(columns.filter(c => extraColumns.includes(c)).length, extraColumns.length)
  assert.deepEqual(columns.filter(c => !extraColumns.includes(c)), legacyColumns)
})

test('toDbCustomer maps extended contact fields to snake_case', () => {
  const db = toDbCustomer({
    name: 'Ravi',
    state: 'Tamil Nadu',
    billingAddress: '100 Billing St',
    emergencyName: 'Sita',
    emergencyContact: '9876543210',
  })
  assert.equal(db.state, 'Tamil Nadu')
  assert.equal(db.billing_address, '100 Billing St')
  assert.equal(db.emergency_name, 'Sita')
  assert.equal(db.emergency_contact, '9876543210')
})

test('toDbCustomer keeps address and billing_address separate', () => {
  const db = toDbCustomer({
    name: 'Ravi',
    address: '10 Main St',
    billingAddress: '200 Billing Rd',
  })
  assert.equal(db.address, '10 Main St')
  assert.equal(db.billing_address, '200 Billing Rd')
  // address must NOT be polluted by billingAddress
  assert.notEqual(db.address, db.billing_address)
})

test('toDbCustomer only rewrites the legacy agent type to agency', () => {
  assert.equal(toDbCustomer({ type: 'agent' }).type, 'agency')
  assert.equal(toDbCustomer({ type: 'corporate' }).type, 'corporate')
  assert.equal(toDbCustomer({ type: 'individual' }).type, 'individual')
  assert.equal('type' in toDbCustomer({ name: 'Ravi' }), false)
})

// The local provider is the only one testable without Supabase; it must keep
// the stored legacy `type` exactly like the Supabase update path does.
if (!globalThis.localStorage) {
  const store = new Map()
  globalThis.localStorage = {
    getItem: key => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => { store.set(key, String(value)) },
    removeItem: key => { store.delete(key) },
    clear: () => store.clear(),
  }
}

test('local updates keep the stored legacy type when the patch omits it', async () => {
  dataService.set('sjt_customers', [
    { id: 'CUS-1', name: 'Legacy Corp', type: 'corporate' },
  ])

  const updated = await customerRepository.update('CUS-1', {
    name: 'Renamed Corp',
    type: 'individual', // stale selector value; must not overwrite the row
    isSelfDriving: true,
  })

  assert.equal(updated.name, 'Renamed Corp')
  assert.equal(updated.type, 'corporate')
  assert.equal(updated.isSelfDriving, true)
})
