// ─────────────────────────────────────────────────────────────────────
// CUSTOMER REPOSITORY
// Handles customer data operations with Supabase and localStorage
// ─────────────────────────────────────────────────────────────────────

import { BaseRepository } from './baseRepository.js'
import supabase from '../lib/supabase.js'
import { getDatabaseProvider, DATABASE_PROVIDERS } from '../config/database.js'
import { dataService } from '../services/dataService.js'
import { isMissingColumnError } from '../utils/vehicleUtils.js'
import { AppError } from '../data/errorUtils.js'

const CUSTOMERS_STORAGE_KEY = 'sjt_customers'
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const SELF_DRIVING_COLUMN = 'is_self_driving'
const SELF_DRIVING_MIGRATION = 'supabase/migrations/20261203_customer_self_driving.sql'
const CONTACT_COLUMNS = ['state', 'billing_address', 'emergency_name', 'emergency_contact']
const CONTACT_MIGRATION = 'supabase/migrations/20261213_customer_contact_fields.sql'
const WRITE_COLUMNS = [SELF_DRIVING_COLUMN, ...CONTACT_COLUMNS]
const MISSING_COLUMN_WARNING = `[customerRepository] customers.${WRITE_COLUMNS.join(', ')} are missing; retrying with the legacy columns. Apply ${SELF_DRIVING_MIGRATION} and ${CONTACT_MIGRATION}.`
const SELF_DRIVING_MIGRATION_MESSAGE = `The Self-Driving upgrade has not been applied to this database. Apply ${SELF_DRIVING_MIGRATION} and try again.`

// Every customer read (Customers, Dashboard, Documents, Invoices, Reports,
// GlobalSearch, booking autocomplete) shares these lists. LEGACY is the
// pre-20261203 shape so reads keep working before those migrations are applied.
export const LEGACY_CUSTOMER_SELECT_COLUMNS = 'id, customer_id, name, type, status, primary_mobile, alternate_mobile, email, city, address, company_name, contact_person, gstin, notes, is_active, is_vip, is_frequent_traveller, is_blacklisted, created_at, updated_at'
export const CUSTOMER_SELECT_COLUMNS = LEGACY_CUSTOMER_SELECT_COLUMNS.replace(
  ', created_at,',
  `, ${SELF_DRIVING_COLUMN}, ${CONTACT_COLUMNS.join(', ')}, created_at,`
)

export function toDbCustomer(data = {}) {
  // Only a real boolean may reach the NOT NULL column: `null`, a stale string
  // or a number is omitted so partial updates never clear the flag.
  const selfDriving = data[SELF_DRIVING_COLUMN] ?? data.isSelfDriving
  const payload = {
    customer_id: data.customer_id || (!UUID_RE.test(String(data.id || '')) ? data.id : undefined),
    name: data.name,
    type: data.type === 'agent' ? 'agency' : data.type,
    status: data.status,
    phone: data.phone ?? data.mobile,
    primary_mobile: data.primary_mobile ?? data.mobile,
    alternate_mobile: data.alternate_mobile ?? data.altMobile,
    email: data.email,
    city: data.city,
    address: data.address,
    billing_address: data.billingAddress,
    state: data.state,
    company_name: data.company_name ?? data.companyName,
    contact_person: data.contact_person ?? data.contactPerson,
    gstin: data.gstin ?? data.gst,
    notes: data.notes,
    emergency_name: data.emergencyName,
    emergency_contact: data.emergencyContact,
    is_vip: data.isVip,
    is_frequent_traveller: data.isFrequentTraveller,
    is_blacklisted: data.isBlacklisted,
    is_active: data.is_active ?? (data.status ? data.status !== 'inactive' : undefined),
    // `typeof` keeps an explicit false (the DB default) while leaving anything
    // else out of the payload so partial updates never clear unrelated columns.
    is_self_driving: typeof selfDriving === 'boolean' ? selfDriving : undefined,
  }
  return Object.fromEntries(Object.entries(payload).filter(([, value]) => value !== undefined))
}

// Pure payload builders so the create/update invariants stay unit-testable
// without a Supabase client. `type` is legacy and NOT NULL on the table.
export function buildCreatePayload(data = {}) {
  const payload = toDbCustomer(data)
  payload.type = payload.type || 'individual'
  return payload
}

export function buildUpdatePayload(data = {}) {
  const payload = toDbCustomer(data)
  // `type` is NOT NULL and legacy rows hold corporate/agency. Omitting it
  // keeps those values byte-identical on edit.
  delete payload.type
  return payload
}

// Drop the write columns added by recent migrations so a write can still
// succeed on a database where they have not been applied yet.
//   * is_self_driving (NOT NULL DEFAULT false): losing an explicit `true` is
//     data loss → caller must throw selfDrivingMigrationError() before this.
//   * state / billing_address / emergency_name / emergency_contact (all
//     nullable text): losing them is lossless (NULL default), safe to drop.
function withoutWriteColumns(payload = {}) {
  const next = { ...payload }
  WRITE_COLUMNS.forEach(col => delete next[col])
  return next
}

// Retrying without the column is lossless for `false` (the DB default) but
// silently discards an explicit `true`, so that case must fail loudly instead.
function selfDrivingMigrationError() {
  return new AppError({
    message: SELF_DRIVING_MIGRATION_MESSAGE,
    code: 'MIGRATION_REQUIRED',
    suggestion: `Apply ${SELF_DRIVING_MIGRATION} in the Supabase SQL editor, then save the customer again.`,
  })
}

/**
 * CustomerRepository - Manages customer data
 */
export class CustomerRepository extends BaseRepository {
  constructor() {
    super('customers', 'id')
  }

  /**
   * Get all customers
   * @returns {Promise<Array>}
   */
  async getAll() {
    const provider = getDatabaseProvider()

    if (provider === DATABASE_PROVIDERS.SUPABASE) {
      return this._getAllFromSupabase()
    }

    return this._getAllFromLocal()
  }

  /**
   * Get customer by ID
   * @param {string} id
   * @returns {Promise<Object|null>}
   */
  async getById(id) {
    const provider = getDatabaseProvider()

    if (provider === DATABASE_PROVIDERS.SUPABASE) {
      return this._getByIdFromSupabase(id)
    }

    return this._getByIdFromLocal(id)
  }

  /**
   * Search customers by mobile number
   * @param {string} mobile
   * @returns {Promise<Array>}
   */
  async searchByMobile(mobile) {
    const provider = getDatabaseProvider()

    if (provider === DATABASE_PROVIDERS.SUPABASE) {
      try {
        const { data, error } = await supabase
          .from('customers')
          .select('*')
          .or(`primary_mobile.ilike.%${mobile}%,alternate_mobile.ilike.%${mobile}%`)

        if (error) throw error
        return data || []
      } catch (error) {
        console.error('Search by mobile failed:', error)
        throw error
      }
    }

    return this._searchByMobileLocal(mobile)
  }

  /**
   * Search customers by name
   * @param {string} name
   * @returns {Promise<Array>}
   */
  async searchByName(name) {
    const provider = getDatabaseProvider()

    if (provider === DATABASE_PROVIDERS.SUPABASE) {
      try {
        const { data, error } = await supabase
          .from('customers')
          .select('*')
          .ilike('name', `%${name}%`)

        if (error) throw error
        return data || []
      } catch (error) {
        console.error('Search by name failed:', error)
        throw error
      }
    }

    return this._searchByNameLocal(name)
  }

  /**
   * Create customer
   * @param {Object} data
   * @returns {Promise<Object>}
   */
  async create(data) {
    const provider = getDatabaseProvider()

    if (provider === DATABASE_PROVIDERS.SUPABASE) {
      return this._createInSupabase(data)
    }

    return this._createInLocal(data)
  }

  /**
   * Update customer
   * @param {string} id
   * @param {Object} data
   * @returns {Promise<Object>}
   */
  async update(id, data) {
    const provider = getDatabaseProvider()

    if (provider === DATABASE_PROVIDERS.SUPABASE) {
      return this._updateInSupabase(id, data)
    }

    return this._updateInLocal(id, data)
  }

  /**
   * Delete customer
   * @param {string} id
   * @returns {Promise<boolean>}
   */
  async delete(id) {
    const provider = getDatabaseProvider()

    if (provider === DATABASE_PROVIDERS.SUPABASE) {
      return this._deleteFromSupabase(id)
    }

    return this._deleteFromLocal(id)
  }

  /**
   * Upsert customer (create or update)
   * @param {Object} data
   * @returns {Promise<Object>}
   */
  async upsert(data) {
    const existing = await this.getById(data.id)
    if (existing) {
      return this.update(data.id, data)
    }
    return this.create(data)
  }

  /**
   * Soft delete customer (mark inactive)
   * @param {string} id
   * @returns {Promise<Object>}
   */
  async softDelete(id) {
    return this.update(id, { is_active: false })
  }

  /**
   * Get mobile uniqueness status
   * @param {string} mobile
   * @param {string} excludeId - Customer ID to exclude from check
   * @returns {Promise<boolean>} True if mobile is unique
   */
  async isMobileUnique(mobile, excludeId = null) {
    const customers = await this.getAll()
    return !customers.some(c =>
      (c.primary_mobile === mobile || c.alternate_mobile === mobile) &&
      c.id !== excludeId
    )
  }

  // ── LOCAL METHODS ──────────────────────────────────────────────

  _getAllFromLocal() {
    const items = dataService.get(CUSTOMERS_STORAGE_KEY, [])
    return Promise.resolve(items)
  }

  _getByIdFromLocal(id) {
    const items = dataService.get(CUSTOMERS_STORAGE_KEY, [])
    const item = items.find(c => c.id === id)
    return Promise.resolve(item || null)
  }

  _createInLocal(data) {
    const items = dataService.get(CUSTOMERS_STORAGE_KEY, [])
    const customer = {
      ...data,
      // Mirrors the Supabase insert: `type` is legacy-only but NOT NULL there,
      // so local rows default the same way while keeping an explicit value.
      type: data.type || 'individual',
      id: data.id || `CUS-${Date.now().toString().slice(-6)}`,
      created_at: data.created_at || new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }
    items.push(customer)
    dataService.set(CUSTOMERS_STORAGE_KEY, items)
    return Promise.resolve(customer)
  }

  _updateInLocal(id, data) {
    const items = dataService.get(CUSTOMERS_STORAGE_KEY, [])
    const index = items.findIndex(c => c.id === id)
    if (index === -1) {
      return Promise.reject(new Error(`Customer ${id} not found`))
    }
    // `type` is legacy-only: the patch never rewrites it, matching the Supabase
    // update path, and the merged row keeps whatever it already stored.
    const { type, ...patch } = data
    const updated = {
      ...items[index],
      ...patch,
      updated_at: new Date().toISOString(),
    }
    items[index] = updated
    dataService.set(CUSTOMERS_STORAGE_KEY, items)
    return Promise.resolve(updated)
  }

  _deleteFromLocal(id) {
    const items = dataService.get(CUSTOMERS_STORAGE_KEY, [])
    const filtered = items.filter(c => c.id !== id)
    dataService.set(CUSTOMERS_STORAGE_KEY, filtered)
    return Promise.resolve(true)
  }

  _searchByMobileLocal(mobile) {
    const items = dataService.get(CUSTOMERS_STORAGE_KEY, [])
    return Promise.resolve(
      items.filter(c =>
        c.primary_mobile?.includes(mobile) ||
        c.alternate_mobile?.includes(mobile)
      )
    )
  }

  _searchByNameLocal(name) {
    const items = dataService.get(CUSTOMERS_STORAGE_KEY, [])
    const lowerName = name.toLowerCase()
    return Promise.resolve(
      items.filter(c => c.name?.toLowerCase().includes(lowerName))
    )
  }

  // ── SUPABASE METHODS ──────────────────────────────────────────

  async _getAllFromSupabase() {
    try {
      const load = columns => supabase
        .from('customers')
        .select(columns)
        .order('created_at', { ascending: false })

      let result = await load(CUSTOMER_SELECT_COLUMNS)
      if (isMissingColumnError(result.error)) {
        console.warn(MISSING_COLUMN_WARNING)
        result = await load(LEGACY_CUSTOMER_SELECT_COLUMNS)
      }
      const { data, error } = result

      if (error) throw error
      return data || []
    } catch (error) {
      console.error('Error fetching customers from Supabase:', error)
      throw error
    }
  }

  async _getByIdFromSupabase(id) {
    try {
      const matchColumn = UUID_RE.test(String(id)) ? 'id' : 'customer_id'
      const load = columns => supabase
        .from('customers')
        .select(columns)
        .eq(matchColumn, id)
        .single()

      let result = await load(CUSTOMER_SELECT_COLUMNS)
      if (isMissingColumnError(result.error)) {
        console.warn(MISSING_COLUMN_WARNING)
        result = await load(LEGACY_CUSTOMER_SELECT_COLUMNS)
      }
      const { data, error } = result

      if (error && error.code === 'PGRST116') {
        return null
      }

      if (error) throw error
      return data || null
    } catch (error) {
      console.error('Error fetching customer from Supabase:', error)
      throw error
    }
  }

  async _createInSupabase(data) {
    try {
      // `type` is NOT NULL even though the selector is gone from the UI; seed
      // the legacy value instead of letting the insert fail.
      const payload = buildCreatePayload(data)

      const customer = {
        ...payload,
        customer_id: data.customer_id || (!UUID_RE.test(String(data.id || '')) ? data.id : null) || `CUS-${Date.now().toString().slice(-6)}`,
        created_at: data.created_at || new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }

      const insert = row => supabase
        .from('customers')
        .insert([row])
        .select()
        .single()

      let result = await insert(customer)
      if (isMissingColumnError(result.error)) {
        if (customer[SELF_DRIVING_COLUMN] === true) throw selfDrivingMigrationError()
        console.warn(MISSING_COLUMN_WARNING)
        result = await insert(withoutWriteColumns(customer))
      }
      const { data: created, error } = result

      if (error) throw error
      return created
    } catch (error) {
      console.error('Error creating customer in Supabase:', error)
      throw error
    }
  }

  async _updateInSupabase(id, data) {
    try {
      const changes = {
        ...buildUpdatePayload(data),
        updated_at: new Date().toISOString(),
      }

      const update = payload => supabase
        .from('customers')
        .update(payload)
        .eq(UUID_RE.test(String(id)) ? 'id' : 'customer_id', id)
        .select()
        .single()

      let result = await update(changes)
      if (isMissingColumnError(result.error)) {
        if (changes[SELF_DRIVING_COLUMN] === true) throw selfDrivingMigrationError()
        console.warn(MISSING_COLUMN_WARNING)
        result = await update(withoutWriteColumns(changes))
      }
      const { data: updated, error } = result

      if (error) throw error
      return updated
    } catch (error) {
      console.error('Error updating customer in Supabase:', error)
      throw error
    }
  }

  async _deleteFromSupabase(id) {
    try {
      const { error } = await supabase
        .from('customers')
        .delete()
        .eq(UUID_RE.test(String(id)) ? 'id' : 'customer_id', id)

      if (error) throw error
      return true
    } catch (error) {
      console.error('Error deleting customer from Supabase:', error)
      throw error
    }
  }
}

export const customerRepository = new CustomerRepository()
export default CustomerRepository
