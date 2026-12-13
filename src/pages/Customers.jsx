import { useState, useEffect, useCallback, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Plus, Phone, MapPin, Edit2, Trash2,
  ChevronDown, ChevronUp, Building2, CarFront,
  FileText, Star, Repeat, Ban, Calendar,
  AlertTriangle, User, Users, Search,
} from 'lucide-react'
import PageHeader from '../components/ui/PageHeader'
import Avatar     from '../components/ui/Avatar'
import Button     from '../components/ui/Button'
import MetricCard from '../components/ui/MetricCard'
import Callout    from '../components/ui/Callout'
import EmptyState from '../components/ui/EmptyState'
import { Select as FieldSelect } from '../components/ui/Field'
import { useToast } from '../components/ui/Toast'
import { useAuth } from '../context/AuthContext'
import {
  loadCustomers, saveCustomer, deleteCustomer,
  getCustomerStats, computeAutoFlags, effectiveFlags,
  isSelfDrivingCustomer,
} from '../data/customerData'
import { loadBookings } from '../data/tripTypes'
import CustomerModal from '../components/customers/CustomerModal'
import { addAuditEvent } from '../data/auditLogData'
import { pageSizeFor } from '../utils/zoomPageSize'
import { matchesDriveFilter, computeDriveCounts, resolveActiveKpi } from '../utils/customerFilters'

// ─────────────────────────────────────────────────────────────
//  Self-driving badge — fixed teal so it stays distinct from the
//  VIP amber / Frequent blue / Blacklisted red flags and legible on
//  a pale custom accent.
// ─────────────────────────────────────────────────────────────
function SelfDrivingBadge({ className = '' }) {
  return (
    <span className={`inline-flex flex-shrink-0 items-center gap-1 rounded-full bg-teal-500/10 px-2 py-0.5 text-[10px] font-bold text-teal-700 dark:text-teal-300 ${className}`}>
      <CarFront size={11} strokeWidth={2.25} aria-hidden="true" />
      Self-drive
    </span>
  )
}

// ─────────────────────────────────────────────────────────────
//  Customer Profile (expanded details)
// ─────────────────────────────────────────────────────────────
function CustomerProfile({ customer, bookings, auto, onEdit, onDelete, onBooking, onFlag, canEdit, canDelete }) {
  const stats = getCustomerStats(customer.id, customer.name, bookings)
  const eff = effectiveFlags(customer, auto || { autoIsVip: false, autoIsFrequentTraveller: false, reasons: [] })

  const renderField = (label, value, icon = null, href = null) => (
    value ? (
      <div className="flex items-start gap-2.5">
        {icon && <span className="text-slate-500 dark:text-slate-400 flex-shrink-0 mt-0.5">{icon}</span>}
        <div className="flex-1 min-w-0">
          <p className="text-[10px] text-slate-500 dark:text-slate-400 font-bold uppercase">{label}</p>
          {href ? (
            <a href={href} className="text-blue-600 dark:text-blue-400 text-sm font-semibold break-words hover:underline">{value}</a>
          ) : (
            <p className="text-slate-800 dark:text-slate-100 text-sm break-words">{value}</p>
          )}
        </div>
      </div>
    ) : null
  )

  const flags = [
    { key: 'isVip',               label: 'VIP',      Icon: Star,   on: 'border-amber-400 bg-amber-50 dark:bg-amber-900/15 text-amber-700 dark:text-amber-300'  },
    { key: 'isFrequentTraveller', label: 'Frequent', Icon: Repeat, on: 'border-blue-400 bg-blue-50 dark:bg-blue-900/15 text-blue-700 dark:text-blue-300'      },
    { key: 'isBlacklisted',       label: 'Listed',   Icon: Ban,    on: 'border-red-400 bg-red-50 dark:bg-red-900/15 text-red-700 dark:text-red-300'            },
  ]

  return (
    <div className="border-t border-[var(--ap-border)] bg-[var(--ap-surface-2)] px-4 py-4 space-y-4">

      {/* VIP / Blacklist badges */}
      {(eff.isVip || customer.isBlacklisted || eff.isFrequentTraveller) && (
        <div className="flex gap-2 flex-wrap">
          {eff.isVip && (
            <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-1 rounded-full ${
              auto?.autoIsVip && !customer.isVip ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300' : 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300'
            }`}>
              ⭐ VIP{customer.isVip && !auto?.autoIsVip ? ' (manual)' : auto?.autoIsVip && !customer.isVip ? ' (auto)' : ''}
            </span>
          )}
          {eff.isFrequentTraveller && (
            <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-1 rounded-full ${
              auto?.autoIsFrequentTraveller && !customer.isFrequentTraveller ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300' : 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300'
            }`}>
              🔁 Frequent{customer.isFrequentTraveller && !auto?.autoIsFrequentTraveller ? ' (manual)' : auto?.autoIsFrequentTraveller && !customer.isFrequentTraveller ? ' (auto)' : ''}
            </span>
          )}
          {customer.isBlacklisted && (
            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-1 rounded-full bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300">🚫 Blacklisted (manual)</span>
          )}
        </div>
      )}

      {/* Basic Info */}
      <div className="grid grid-cols-2 gap-4">
        {renderField('Customer No.', customer.customer_id)}
        {renderField('Name', customer.name)}
        {renderField('Driving',
          isSelfDrivingCustomer(customer) ? <SelfDrivingBadge /> : <span className="text-[var(--ap-text-2)]">Regular</span>,
          <CarFront size={14} />)}
        {renderField('Mobile', customer.mobile, <Phone size={14} />, `tel:${customer.mobile}`)}
        {renderField('Alternate', customer.altMobile)}
        {renderField('Email', customer.email)}
        {renderField('Status', customer.status)}
      </div>

      {/* Address */}
      {(customer.address || customer.city || customer.state) && (
        <>
          <div className="border-t border-[var(--ap-border)] pt-3" />
          <div className="grid grid-cols-2 gap-4">
            {renderField('Address', customer.address, <MapPin size={14} />)}
            {renderField('City', customer.city)}
            {renderField('State', customer.state)}
          </div>
        </>
      )}

      {/* Business details — shown when the customer actually has them.
          `billingAddress` aliases `address` in normalizeCustomer, so it only
          counts when it differs (otherwise every row gets a duplicate block). */}
      {(customer.companyName || customer.contactPerson || customer.gst ||
        (customer.billingAddress && customer.billingAddress !== customer.address)) && (
        <>
          <div className="border-t border-[var(--ap-border)] pt-3" />
          <div className="grid grid-cols-2 gap-4">
            {renderField('Company', customer.companyName, <Building2 size={14} />)}
            {renderField('Contact', customer.contactPerson)}
            {renderField('GST', customer.gst)}
            {renderField('Billing Address', customer.billingAddress)}
          </div>
        </>
      )}

      {/* Notes */}
      {customer.notes && (
        <>
          <div className="border-t border-[var(--ap-border)] pt-3" />
          <div className="flex gap-2.5">
            <FileText size={14} className="text-slate-500 dark:text-slate-400 flex-shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <p className="text-[10px] text-slate-500 dark:text-slate-400 font-bold uppercase">Notes</p>
              <p className="text-slate-700 dark:text-slate-300 text-sm">{customer.notes}</p>
            </div>
          </div>
        </>
      )}

      {/* Emergency Contact */}
      {(customer.emergencyName || customer.emergencyContact) && (
        <>
          <div className="border-t border-[var(--ap-border)] pt-3" />
          <div className="grid grid-cols-2 gap-3">
            {customer.emergencyName    && renderField('Emergency Name',   customer.emergencyName)}
            {customer.emergencyContact && renderField('Emergency Mobile', customer.emergencyContact)}
          </div>
        </>
      )}

      {/* Stats */}
      {stats.totalTrips > 0 && (
        <>
          <div className="border-t border-[var(--ap-border)] pt-3" />
          <div className="grid grid-cols-4 gap-2 text-center text-xs">
            <div className="rounded-lg bg-[var(--ap-surface)] p-2">
              <p className="font-sf font-semibold text-slate-900 dark:text-white">{stats.totalTrips}</p>
              <p className="text-slate-500 dark:text-slate-400 text-[9px]">Total Trips</p>
            </div>
            <div className="rounded-lg bg-[var(--ap-surface)] p-2">
              <p className="font-bold text-emerald-600 dark:text-emerald-400">{stats.completedTrips}</p>
              <p className="text-slate-500 dark:text-slate-400 text-[9px]">Completed</p>
            </div>
            <div className="rounded-lg bg-[var(--ap-surface)] p-2">
              <p className="font-bold text-blue-600 dark:text-blue-400">{stats.activeTrips}</p>
              <p className="text-slate-500 dark:text-slate-400 text-[9px]">Active</p>
            </div>
            <div className="rounded-lg bg-[var(--ap-surface)] p-2">
              <p className="font-bold text-slate-800 dark:text-white">₹{stats.totalRevenue?.toLocaleString('en-IN')}</p>
              <p className="text-slate-500 dark:text-slate-400 text-[9px]">Revenue</p>
            </div>
          </div>
        </>
      )}

      {/* Auto-flag reasons — explains why the system flagged this customer */}
      {auto && auto.reasons.length > 0 && (
        <>
          <div className="border-t border-[var(--ap-border)] pt-3" />
          <div className="flex items-start gap-2">
            <Star size={12} className="text-amber-500 flex-shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <p className="text-[10px] text-slate-500 dark:text-slate-400 font-bold uppercase">Auto-flagged</p>
              <p className="text-slate-700 dark:text-slate-300 text-sm">{auto.reasons.join(' · ')}</p>
            </div>
          </div>
        </>
      )}

      {/* Quick flags — tap to flag/unflag without opening Edit */}
      {canEdit && (
        <div className="border-t border-[var(--ap-border)] pt-3 flex gap-2 flex-wrap">
          {flags.map(({ key, label, Icon, on }) => {
            const isOn = !!customer[key]
            return (
              <button key={key} onClick={() => onFlag && onFlag(customer, key)}
                aria-pressed={isOn}
                className={`flex items-center gap-1.5 px-3 min-h-[32px] rounded-lg border text-[11px] font-bold transition-all active:scale-95 ${
                  isOn ? on : 'border-[var(--ap-border)] text-slate-500 dark:text-slate-400 hover:bg-[var(--ap-surface-2)]'
                }`}>
                <Icon size={12} /> {label}
              </button>
            )
          })}
        </div>
      )}

      {/* Actions */}
      <div className="border-t border-[var(--ap-border)] pt-3 flex gap-2">
        {canEdit && (
          <button onClick={() => onEdit(customer)} aria-label={`Edit ${customer.name}`}
            className="flex items-center gap-2 px-3 py-2 min-h-[36px] rounded-lg bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 text-xs font-bold hover:bg-blue-200 dark:hover:bg-blue-900/50 transition-all flex-1">
            <Edit2 size={12} /> Edit
          </button>
        )}
        <button onClick={() => onBooking(customer)} aria-label={`Book trip for ${customer.name}`}
          className="flex items-center gap-2 px-3 py-2 min-h-[36px] rounded-lg bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 text-xs font-bold hover:bg-emerald-200 dark:hover:bg-emerald-900/50 transition-all flex-1">
          <Calendar size={12} /> Book Trip
        </button>
        {canDelete && (
          <button onClick={() => onDelete(customer.id)} aria-label={`Delete ${customer.name}`}
            className="flex items-center gap-2 px-3 py-2 min-h-[36px] rounded-lg bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300 text-xs font-bold hover:bg-red-200 dark:hover:bg-red-900/50 transition-all">
            <Trash2 size={12} />
          </button>
        )}
      </div>

      {/* Upcoming trips */}
      {stats.upcoming?.length > 0 && (
        <>
          <div className="border-t border-[var(--ap-border)] pt-3" />
          <div>
            <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-2">Upcoming Trips</p>
            <div className="space-y-1.5">
              {stats.upcoming.slice(0, 3).map(b => (
                <div key={b.id} className="flex items-center gap-2 text-[11px] px-2.5 py-1.5 rounded-lg bg-[var(--ap-surface)]">
                  <span className="flex-1">{b.tripType}</span>
                  <span className="text-slate-500 dark:text-slate-400 whitespace-nowrap">{b.startDate?.split('T')[0]}</span>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  )
}

// ─────────────────────────────────────────────────────────────
//  Main Customers List
// ─────────────────────────────────────────────────────────────export default function Customers() {
export default function Customers() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const { toast } = useToast()

  // ── Async state ────────────────────────────────────────────
  const [customers,    setCustomers]    = useState([])
  const [bookings,     setBookings]     = useState([])
  const [loading,      setLoading]      = useState(true)
  const [showAdd,      setShowAdd]      = useState(false)
  const [editCustomer, setEditCustomer] = useState(null)
  const [driveFilter,  setDriveFilter]  = useState('all')
  const [flagFilter,   setFlagFilter]   = useState('all')
  const [newThisMonthFilter, setNewThisMonthFilter] = useState(false)
  const [customerSearch, setCustomerSearch] = useState('')
  const [sortBy,       setSortBy]       = useState('name')
  const [expanded,     setExpanded]     = useState(null)
  const [loadError,    setLoadError]    = useState(null)

  // ── Pagination: zoom-adaptive rows per page + go-to-page ───
  // 90% → 6 · 100% → 5 · 110%+ → 4 (phones stay at 5).
  const [pageSize, setPageSize] = useState(() => pageSizeFor(5, 5))
  const [page, setPage] = useState(1)
  const [goPage, setGoPage] = useState('')
  useEffect(() => {
    const onResize = () => {
      setPageSize(prev => {
        const next = pageSizeFor(5, 5)
        if (next !== prev) setPage(1)
        return next
      })
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  // Book Trip goes straight to Trips with the customer prefilled (no confirm modal)
  const bookTripFor = (c) => navigate('/trips', { state: { prefill: { customer: c.name, contact: c.mobile || '' } } })

  const canAdd    = ['admin', 'manager'].includes(user?.role)
  const canEdit   = ['admin', 'manager'].includes(user?.role)
  const canDelete = user?.role === 'admin'

  // ── Load from Supabase on mount ────────────────────────────
  const reload = useCallback(async () => {
    try {
      const [c, b] = await Promise.all([loadCustomers(), loadBookings()])
      setCustomers(Array.isArray(c) ? c.filter(x => !x._deleted) : [])
      setBookings(Array.isArray(b) ? b : [])
      setLoadError(null)
    } catch (err) {
      console.error('[Customers] load failed:', err)
      setLoadError('Could not load customers. Try refreshing.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { reload() }, [reload])

  const showToast = (title) => toast?.({ type: 'success', title })

  const handleSave = async (customer) => {
    const isNew = !customers.find(c => c.id === customer.id)
    try {
      await saveCustomer(customer)
      if (isNew) {
        addAuditEvent('CUSTOMER_ADDED', { description: customer.name })
      }
      await reload()
      // The modal owns its exit animation and calls onClose when it finishes.
      showToast(`${isNew ? 'Added' : 'Updated'} ${customer.name}`)
    } catch (err) {
      // Re-throw structured errors so the modal can display them field-specifically.
      throw err
    }
  }

  const handleDelete = async (id) => {
    if (!confirm('Delete this customer? This cannot be undone.')) return
    try {
      await deleteCustomer(id)
      await reload()
      showToast('Customer deleted')
    } catch (err) {
      console.error('[Customers] delete failed:', err)
      toast?.({ type: 'error', title: 'Could not delete customer. Please try again.' })
    }
  }

  // Quick flag toggle (VIP / Frequent / Blacklisted) — saves immediately
  const handleFlag = async (customer, key) => {
    try {
      await saveCustomer({ ...customer, [key]: !customer[key], updatedAt: new Date().toISOString() })
      await reload()
      showToast(`${customer.name} ${!customer[key] ? 'flagged' : 'unflagged'}`)
    } catch (err) {
      console.error('[Customers] flag failed:', err)
      toast?.({ type: 'error', title: 'Could not update flag. Please try again.' })
    }
  }

  // Auto-derived flags per customer (recomputed whenever bookings change).
  const customerAuto = useMemo(() => {
    const map = {}
    for (const c of customers) {
      map[c.id] = computeAutoFlags(c, bookings)
    }
    return map
  }, [customers, bookings])

  const filtered = useMemo(() => {
    const now = new Date()
    return customers
      .filter(c => matchesDriveFilter(c, driveFilter))
      .filter(c => {
        const eff = effectiveFlags(c, customerAuto[c.id] || { autoIsVip: false, autoIsFrequentTraveller: false, reasons: [] })
        if (flagFilter === 'vip')         return eff.isVip
        if (flagFilter === 'frequent')    return eff.isFrequentTraveller
        if (flagFilter === 'blacklisted') return eff.isBlacklisted
        return true
      })
      .filter(c => {
        if (!newThisMonthFilter) return true
        const created = new Date(c.createdAt || 0)
        return created.getMonth() === now.getMonth() && created.getFullYear() === now.getFullYear()
      })
      .filter(c => {
        if (!customerSearch) return true
        const q = customerSearch.toLowerCase()
        return [c.name, c.mobile, c.customer_id].some(v => String(v ?? '').toLowerCase().includes(q))
      })
      .sort((a, b) =>
        sortBy === 'name'   ? (a.name ?? '').localeCompare(b.name ?? '') :
        sortBy === 'city'   ? (a.city || '').localeCompare(b.city || '') :
        sortBy === 'recent' ? (b.updatedAt || '').localeCompare(a.updatedAt || '') :
        0
      )
  }, [customers, driveFilter, flagFilter, sortBy, bookings, newThisMonthFilter, customerSearch])

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const safePage = Math.min(Math.max(1, page), totalPages)
  const pageRows = filtered.slice((safePage - 1) * pageSize, safePage * pageSize)
  useEffect(() => { setPage(1) }, [driveFilter, flagFilter, sortBy, customers.length, pageSize, newThisMonthFilter, customerSearch])

  const pageItems = (() => {
    if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1)
    const set = new Set([1, 2, safePage - 1, safePage, safePage + 1, totalPages - 1, totalPages])
    const nums = [...set].filter(n => n >= 1 && n <= totalPages).sort((a, b) => a - b)
    const out = []
    nums.forEach((n, i) => {
      if (i > 0 && n - nums[i - 1] > 1) out.push('…')
      out.push(n)
    })
    return out
  })()

  const goToPage = () => {
    const n = parseInt(goPage, 10)
    if (!Number.isNaN(n)) setPage(Math.min(Math.max(1, n), totalPages))
    setGoPage('')
  }

  const driveCounts = computeDriveCounts(customers)
  const newThisMonth = customers.filter(c => {
    const created = new Date(c.createdAt || 0)
    const now = new Date()
    return created.getMonth() === now.getMonth() && created.getFullYear() === now.getFullYear()
  }).length

  // Counts are only trustworthy once the load settled; until then the KPI row
  // shows "—" and the cards stop acting as filters.
  const statsReady = !loading && !loadError
  const activeKpi = resolveActiveKpi({ driveFilter, flagFilter, newThisMonthFilter })

  const vipCount = customers.filter(c => effectiveFlags(c, customerAuto[c.id] || {}).isVip).length
  const frequentCount = customers.filter(c => effectiveFlags(c, customerAuto[c.id] || {}).isFrequentTraveller).length

  // Flags and driving type are separate axes: picking one clears the other so
  // the visible rows always match the single highlighted card.
  const handleKpiClick = (key) => {
    if (key === 'all') {
      setDriveFilter('all'); setFlagFilter('all'); setNewThisMonthFilter(false); setSortBy('name')
    } else if (key === 'self' || key === 'regular') {
      setDriveFilter(prev => (prev === key ? 'all' : key))
      setFlagFilter('all'); setNewThisMonthFilter(false); setSortBy('name')
    } else if (key === 'vip' || key === 'frequent') {
      setFlagFilter(prev => (prev === key ? 'all' : key))
      setDriveFilter('all'); setNewThisMonthFilter(false); setSortBy('name')
    } else if (key === 'new') {
      setNewThisMonthFilter(prev => !prev)
      setDriveFilter('all'); setFlagFilter('all'); setSortBy('recent')
    }
    setPage(1)
  }

  const clearFilters = () => {
    setCustomerSearch('')
    setDriveFilter('all')
    setFlagFilter('all')
    setNewThisMonthFilter(false)
    setSortBy('name')
    setPage(1)
  }

  const kpiCards = [
    { key: 'all',      label: 'Total',          value: driveCounts.total,   icon: Users,    tone: 'gray',   ariaLabel: `Total Customers: ${driveCounts.total}` },
    { key: 'self',     label: 'Self-Driving',   value: driveCounts.self,    icon: CarFront, tone: 'teal',   ariaLabel: `Self-Driving: ${driveCounts.self}` },
    { key: 'regular',  label: 'Regular',        value: driveCounts.regular, icon: User,     tone: 'blue',   ariaLabel: `Regular Customers: ${driveCounts.regular}` },
    { key: 'vip',      label: 'VIP',            value: vipCount,            icon: Star,     tone: 'amber',  ariaLabel: `VIP customers: ${vipCount}` },
    { key: 'frequent', label: 'Frequent',       value: frequentCount,       icon: Repeat,   tone: 'violet', ariaLabel: `Frequent customers: ${frequentCount}` },
    { key: 'new',      label: 'New This Month', value: newThisMonth,        icon: Calendar, tone: 'green',  ariaLabel: `New this month: ${newThisMonth}` },
  ]

  if (user?.role === 'driver') {
    return (
      <div className="space-y-5 animate-fade-up">
        <PageHeader title="Customers" subtitle="Driver access view" />
        <div className="ap-surface rounded-2xl">
          <EmptyState icon={User} title="Customer management is not available for drivers." />
        </div>
      </div>
    )
  }

  // Compact density fits one screen at 100% zoom; the page flows
  // naturally (in-flow pagination) so 90–110% zoom never clips.
  return (
    <div className="space-y-3 md:space-y-2 animate-fade-up">
      <PageHeader compact
        title="Customers"
        subtitle={loading ? 'Loading customers…' : `${customers.length} customers in directory`}
        action={
          <div className="flex items-center gap-2">
            <input
              type="text"
              placeholder="Search customers…"
              aria-label="Search customers"
              value={customerSearch}
              onChange={e => setCustomerSearch(e.target.value)}
              className="px-3 py-2 rounded-xl border border-[var(--ap-border)] bg-[var(--ap-surface-2)] text-xs text-slate-700 dark:text-slate-200 placeholder-slate-400 focus:outline-none focus:border-blue-500 w-64"
            />
            {canAdd && (
              <Button icon={Plus} onClick={() => setShowAdd(true)}>Add Customer</Button>
            )}
          </div>
        }
      />

      {loadError && (
        <Callout tone="red" icon={AlertTriangle} title={loadError} actionLabel="Retry" onAction={reload} />
      )}

      {/* Widgets — six filter cards. Two per row on phones (the old
          grid-cols-6 squeezed them at 390px), one row from lg up. */}
      <div
        role="group"
        aria-label="Customer filters"
        aria-busy={loading}
        className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-1.5 lg:grid-cols-6 lg:gap-1"
      >
        {kpiCards.map(s => (
          <MetricCard
            key={s.key}
            icon={s.icon}
            tone={s.tone}
            label={s.label}
            value={statsReady ? s.value : '—'}
            onClick={statsReady ? () => handleKpiClick(s.key) : undefined}
            pressed={activeKpi === s.key}
            ariaLabel={s.ariaLabel}
            className={statsReady && activeKpi === s.key ? 'ring-2 ring-[color-mix(in_srgb,var(--ap-accent)_35%,transparent)]' : ''}
          />
        ))}
      </div>

      {/* Single slim filter row — no sliders */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
          {loading ? 'Loading…' : `${filtered.length} customer${filtered.length !== 1 ? 's' : ''}`}
        </p>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="w-[164px]">
            <FieldSelect value={driveFilter} onChange={e => {
              // Driving type and flags are separate axes; picking one clears the
              // other so the highlighted card always matches the visible rows.
              setDriveFilter(e.target.value)
              setFlagFilter('all')
              setNewThisMonthFilter(false)
              setPage(1)
            }} aria-label="Filter by driving type">
              <option value="all">All Customers</option>
              <option value="self">Self-Driving</option>
              <option value="regular">Regular Customers</option>
            </FieldSelect>
          </div>
          <div className="w-[130px]">
            <FieldSelect value={flagFilter} onChange={e => {
              setFlagFilter(e.target.value)
              setDriveFilter('all')
              setNewThisMonthFilter(false)
              setPage(1)
            }} aria-label="Filter by flag">
              <option value="all">All Flags</option>
              <option value="vip">VIP</option>
              <option value="frequent">Frequent</option>
              <option value="blacklisted">Listed</option>
            </FieldSelect>
          </div>
          <div className="w-[120px]">
            <FieldSelect value={sortBy} onChange={e => setSortBy(e.target.value)} aria-label="Sort customers">
              <option value="name">Name</option>
              <option value="city">City</option>
              <option value="recent">Recent</option>
            </FieldSelect>
          </div>
        </div>
      </div>

      {/* Customer list */}
      {loading ? (
        <div className="space-y-2" role="status" aria-busy="true" aria-label="Loading customers">
          <span className="sr-only">Loading customers…</span>
          {[1, 2, 3, 4, 5, 6].map(i => (
            <div key={i} className="ap-surface rounded-xl p-2.5 flex items-center gap-2.5" aria-hidden="true">
              <div className="skeleton w-9 h-9 rounded-full flex-shrink-0" />
              <div className="flex-1 space-y-1.5">
                <div className="skeleton h-3.5 w-1/3 rounded" />
                <div className="skeleton h-3 w-1/2 rounded" />
              </div>
              <div className="skeleton h-5 w-16 rounded-full flex-shrink-0" />
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        customers.length === 0 ? (
          <div className="ap-surface rounded-2xl">
            <EmptyState icon={User} title="No customers found"
              description="Add your first customer to get started."
              action={canAdd ? <Button icon={Plus} size="sm" onClick={() => setShowAdd(true)}>Add First Customer</Button> : undefined} />
          </div>
        ) : (
          <div className="ap-surface rounded-2xl">
            <EmptyState icon={Search} title="No customers match these filters"
              description="Try a different search or clear the active filters."
              action={<Button size="sm" onClick={clearFilters}>Clear filters</Button>} />
          </div>
        )
      ) : (
        <div className="space-y-2">
          {pageRows.map(c => {
            const isOpen  = expanded === c.id
            const stats   = getCustomerStats(c.id, c.name, bookings)
            const subParts = [
              c.mobile || null,
              c.city || null,
              stats.totalTrips > 0 ? `${stats.totalTrips} trip${stats.totalTrips !== 1 ? 's' : ''}` : null,
            ].filter(Boolean)

            return (
              <div key={c.id} className="ap-surface rounded-2xl overflow-hidden transition-all duration-200">
                {/* Row */}
                <div className="ap-focus flex items-center gap-2.5 px-3 py-2 cursor-pointer select-none rounded-2xl"
                     onClick={() => setExpanded(isOpen ? null : c.id)}>
                  <div className="relative flex-shrink-0">
                    <Avatar name={c.name} size={36} />
                    {c.notes && (
                      <span className="absolute -top-0.5 -right-0.5 w-3 h-3 rounded-full bg-amber-400 border-2 border-[var(--ap-surface)]" title="Has notes" />
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="font-sf font-semibold text-slate-900 dark:text-white text-[13px] truncate">{c.name}</p>
                      {(c.isVip || c.isBlacklisted) && (
                        c.isBlacklisted
                          ? <span title="Blacklisted" className="w-2 h-2 rounded-full bg-red-500 flex-shrink-0" />
                          : <Star size={11} className="text-amber-500 flex-shrink-0" aria-label="VIP customer" />
                      )}
                      {customerAuto[c.id] && (
                        <span
                          title={
                            customerAuto[c.id].reasons.length
                              ? 'Auto-flagged: ' + customerAuto[c.id].reasons.join(', ')
                              : 'Auto-flagged customer'
                          }
                          className={`w-2 h-2 rounded-full flex-shrink-0 border border-current ${
                            customerAuto[c.id].autoIsVip ? 'bg-amber-500 text-amber-500' : 'bg-blue-500 text-blue-500'
                          } ${c.isVip || c.isFrequentTraveller ? 'opacity-50' : 'opacity-100'}`} />
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate leading-tight mt-0.5 tabular-nums">
                      {subParts.length > 0 ? subParts.join(' · ') : 'No details yet'}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 flex-shrink-0">
                    {isSelfDrivingCustomer(c) && <SelfDrivingBadge />}
                    {isOpen ? <ChevronUp size={13} className="text-slate-500 dark:text-slate-400 flex-shrink-0" />
                             : <ChevronDown size={13} className="text-slate-500 dark:text-slate-400 flex-shrink-0" />}
                  </div>
                </div>

                {/* Expanded profile */}
                {isOpen && (
                  <CustomerProfile
                    customer={c}
                    bookings={bookings}
                    auto={customerAuto[c.id] || null}
                    onEdit={setEditCustomer}
                    onDelete={handleDelete}
                    onBooking={bookTripFor}
                    onFlag={handleFlag}
                    canEdit={canEdit}
                    canDelete={canDelete}
                  />
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Pagination — 5 per page (hidden while a profile is open).
          In normal flow (not sticky) so it never floats over rows. */}
      {!loading && filtered.length > 0 && !expanded && (
      <div className="ap-surface rounded-2xl px-3 py-2 mt-2 flex items-center justify-between gap-3">
        <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap flex-shrink-0">
          Page {safePage} of {totalPages} · {filtered.length} customer{filtered.length !== 1 ? 's' : ''}
        </p>
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar flex-shrink-0">
          <button onClick={() => setPage(safePage - 1)} disabled={safePage <= 1}
            aria-label="Previous page"
            className="ap-focus min-w-[36px] min-h-[36px] px-2.5 rounded-[12px] border border-[var(--ap-border)] text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-[var(--ap-surface-2)] active:scale-95 transition-all disabled:opacity-40 disabled:cursor-not-allowed">
            ←
          </button>
          {pageItems.map((n, i) => n === '…'
            ? <span key={`e${i}`} className="text-xs text-slate-400 px-1">…</span>
            : (
              <button key={n} onClick={() => setPage(n)}
                aria-label={`Go to page ${n}`}
                aria-current={n === safePage ? 'page' : undefined}
                className={`ap-focus min-w-[36px] min-h-[36px] px-2.5 rounded-[12px] text-xs font-bold tabular-nums active:scale-95 transition-all ${
                  n === safePage
                    ? 'bg-[var(--ap-accent)] text-white shadow'
                    : 'border border-[var(--ap-border)] text-slate-600 dark:text-slate-300 hover:bg-[var(--ap-surface-2)]'
                }`}>
                {n}
              </button>
            ))}
          <button onClick={() => setPage(safePage + 1)} disabled={safePage >= totalPages}
            aria-label="Next page"
            className="ap-focus min-w-[36px] min-h-[36px] px-2.5 rounded-[12px] border border-[var(--ap-border)] text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-[var(--ap-surface-2)] active:scale-95 transition-all disabled:opacity-40 disabled:cursor-not-allowed">
            →
          </button>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 ml-1 flex-shrink-0">Go to</span>
          <input
            value={goPage}
            onChange={e => setGoPage(e.target.value.replace(/[^0-9]/g, ''))}
            onKeyDown={e => { if (e.key === 'Enter') goToPage() }}
            onBlur={() => { if (goPage) goToPage() }}
            placeholder={String(totalPages)}
            inputMode="numeric"
            aria-label={`Go to page, 1 to ${totalPages}`}
            className="ap-field ap-focus w-14 h-9 flex-shrink-0 rounded-[12px] px-2 text-center text-xs font-semibold text-slate-700 dark:text-slate-200 outline-none focus:border-blue-500 tabular-nums"
          />
        </div>
      </div>
      )}

      {/* Modals */}
      {(showAdd || editCustomer) && (
        <CustomerModal
          customer={editCustomer}
          onClose={() => { setShowAdd(false); setEditCustomer(null) }}
          onSave={handleSave}
        />
      )}
    </div>
  )
}