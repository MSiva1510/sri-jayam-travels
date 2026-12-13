// Pins the customer view shape the UI reads: the new Self-Driving boolean
// (snake_case column → camelCase field, null-safe), the legacy `type` value
// that stays readable for old rows, and the corporate/agent auto-VIP boost
// that is deliberately preserved now the type selector is gone.

import test from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizeCustomer, isSelfDrivingCustomer, computeAutoFlags,
} from '../src/data/customerData.js'

test('normalizeCustomer maps the is_self_driving column to isSelfDriving', () => {
  assert.equal(normalizeCustomer({ is_self_driving: true }).isSelfDriving, true)
  assert.equal(normalizeCustomer({ is_self_driving: false }).isSelfDriving, false)
})

test('normalizeCustomer treats a null / missing Self-Driving value as false', () => {
  assert.equal(normalizeCustomer({ is_self_driving: null }).isSelfDriving, false)
  assert.equal(normalizeCustomer({}).isSelfDriving, false)
})

test('normalizeCustomer keeps the camelCase value from local-storage rows', () => {
  assert.equal(normalizeCustomer({ isSelfDriving: true }).isSelfDriving, true)
  assert.equal(normalizeCustomer({ isSelfDriving: false, is_self_driving: true }).isSelfDriving, false)
})

test('normalizeCustomer defaults type to individual and keeps legacy values', () => {
  assert.equal(normalizeCustomer({}).type, 'individual')
  assert.equal(normalizeCustomer({ type: 'agency' }).type, 'agency')
  assert.equal(normalizeCustomer({ type: 'corporate' }).type, 'corporate')
})

test('normalizeCustomer maps extended contact fields', () => {
  const c = normalizeCustomer({
    state: 'Tamil Nadu',
    billing_address: '200 Billing Rd',
    emergency_name: 'Sita',
    emergency_contact: '9876543210',
  })
  assert.equal(c.state, 'Tamil Nadu')
  assert.equal(c.billingAddress, '200 Billing Rd')
  assert.equal(c.emergencyName, 'Sita')
  assert.equal(c.emergencyContact, '9876543210')
})

test('normalizeCustomer falls back billingAddress to address for legacy rows', () => {
  const c = normalizeCustomer({ address: '10 Main St' })
  assert.equal(c.address, '10 Main St')
  assert.equal(c.billingAddress, '10 Main St')
})

test('normalizeCustomer defaults missing contact fields to empty string', () => {
  const c = normalizeCustomer({})
  assert.equal(c.state, '')
  assert.equal(c.billingAddress, '')
  assert.equal(c.emergencyName, '')
  assert.equal(c.emergencyContact, '')
})

test('isSelfDrivingCustomer only accepts a real boolean true', () => {
  assert.equal(isSelfDrivingCustomer({ isSelfDriving: true }), true)
  for (const value of [undefined, null, 'true', 1, false, {}]) {
    assert.equal(isSelfDrivingCustomer({ isSelfDriving: value }), false, `accepted ${String(value)}`)
  }
  assert.equal(isSelfDrivingCustomer(null), false)
  assert.equal(isSelfDrivingCustomer(undefined), false)
})

const booking = (fare) => ({
  customer: 'Jayam Tours',
  customer_name: 'Jayam Tours',
  status: 'completed',
  fare,
  createdAt: '2026-11-01T10:00:00.000Z',
})

test('computeAutoFlags keeps the legacy corporate/agent VIP boost', () => {
  const bookings = [1, 2, 3, 4, 5].map(() => booking(1000)) // ₹5,000, below vipRevenue
  for (const type of ['corporate', 'agent']) {
    const flags = computeAutoFlags({ id: 'c1', name: 'Jayam Tours', type }, bookings)
    assert.equal(flags.autoIsFrequentTraveller, true)
    assert.equal(flags.autoIsVip, true, `${type} lost the legacy boost`)
    assert.ok(flags.reasons.includes('Frequent corporate/agent customer'))
  }

  const individual = computeAutoFlags({ id: 'c2', name: 'Jayam Tours', type: 'individual' }, bookings)
  assert.equal(individual.autoIsFrequentTraveller, true)
  assert.equal(individual.autoIsVip, false)
})

test('computeAutoFlags still derives VIP from lifetime spend alone', () => {
  const flags = computeAutoFlags(
    { id: 'c3', name: 'Jayam Tours', type: 'individual' },
    [booking(12000)],
  )
  assert.equal(flags.autoIsFrequentTraveller, false)
  assert.equal(flags.autoIsVip, true)
  assert.ok(flags.reasons.includes('₹12,000 lifetime spend'))
})
