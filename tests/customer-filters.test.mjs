// Pins the Customers directory driving axis: binary semantics (only a real
// boolean `true` is self-driving), KPI counts that always reconcile, and the
// single KPI card that owns the highlighted ring.

import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DRIVE_FILTERS,
  matchesDriveFilter,
  computeDriveCounts,
  resolveActiveKpi,
} from '../src/utils/customerFilters.js'

const STORED_VALUES = [true, false, null, undefined, 'true']

test('DRIVE_FILTERS only exposes the binary driving axis', () => {
  assert.deepEqual(DRIVE_FILTERS, ['all', 'self', 'regular'])
})

test('matchesDriveFilter("all") accepts every stored value', () => {
  for (const value of STORED_VALUES) {
    assert.equal(matchesDriveFilter({ isSelfDriving: value }, 'all'), true, `rejected ${String(value)}`)
  }
  assert.equal(matchesDriveFilter(null, 'all'), true)
  assert.equal(matchesDriveFilter(undefined, 'all'), true)
  assert.equal(matchesDriveFilter({}, 'all'), true)
})

test('matchesDriveFilter("self") only accepts a real boolean true', () => {
  assert.equal(matchesDriveFilter({ isSelfDriving: true }, 'self'), true)
  for (const value of [false, null, undefined, 'true', 1, {}]) {
    assert.equal(matchesDriveFilter({ isSelfDriving: value }, 'self'), false, `accepted ${String(value)}`)
  }
  assert.equal(matchesDriveFilter(null, 'self'), false)
  assert.equal(matchesDriveFilter(undefined, 'self'), false)
})

test('matchesDriveFilter("regular") is the exact complement of "self"', () => {
  for (const value of STORED_VALUES) {
    const customer = { isSelfDriving: value }
    assert.equal(
      matchesDriveFilter(customer, 'regular'),
      !matchesDriveFilter(customer, 'self'),
      `mismatch for ${String(value)}`,
    )
  }
  assert.equal(matchesDriveFilter(null, 'regular'), true)
  assert.equal(matchesDriveFilter(undefined, 'regular'), true)
  assert.equal(matchesDriveFilter({}, 'regular'), true)
})

test('matchesDriveFilter treats a missing filter as "all"', () => {
  assert.equal(matchesDriveFilter({ isSelfDriving: false }), true)
  assert.equal(matchesDriveFilter({ isSelfDriving: true }, null), true)
  assert.equal(matchesDriveFilter({ isSelfDriving: true }, 'anything'), true)
})

test('computeDriveCounts reconciles self + regular === total', () => {
  const customers = [
    { id: 'c1', isSelfDriving: true },
    { id: 'c2', isSelfDriving: false },
    { id: 'c3', isSelfDriving: null },
    { id: 'c4' },
    { id: 'c5', isSelfDriving: 'true' },
  ]
  const counts = computeDriveCounts(customers)
  assert.deepEqual(counts, { total: 5, self: 1, regular: 4 })
  assert.equal(counts.self + counts.regular, counts.total)
})

test('computeDriveCounts survives empty and non-array input', () => {
  assert.deepEqual(computeDriveCounts([]), { total: 0, self: 0, regular: 0 })
  assert.deepEqual(computeDriveCounts(undefined), { total: 0, self: 0, regular: 0 })
  assert.deepEqual(computeDriveCounts(null), { total: 0, self: 0, regular: 0 })
})

test('resolveActiveKpi prefers New This Month, then the flag axis, then driving', () => {
  assert.equal(resolveActiveKpi({ driveFilter: 'self', flagFilter: 'vip', newThisMonthFilter: true }), 'new')
  assert.equal(resolveActiveKpi({ driveFilter: 'self', flagFilter: 'vip', newThisMonthFilter: false }), 'vip')
  assert.equal(resolveActiveKpi({ driveFilter: 'regular', flagFilter: 'all', newThisMonthFilter: false }), 'regular')
})

test('resolveActiveKpi falls back to Total when every axis is cleared', () => {
  assert.equal(resolveActiveKpi({ driveFilter: 'all', flagFilter: 'all', newThisMonthFilter: false }), 'all')
  assert.equal(resolveActiveKpi({}), 'all')
  assert.equal(resolveActiveKpi(), 'all')
})
