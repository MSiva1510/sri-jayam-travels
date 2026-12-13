// ─── Customer directory filters ────────────────────────────────
// Pure helpers shared by the Customers page so the KPI row, the dropdown
// and the list can never disagree about what "self-driving" means.
//
// Driving type is binary: a customer is self-driving only when
// `isSelfDriving === true` (a real boolean). Every other value — false,
// null, undefined, a stale cache string — counts as regular.

export const DRIVE_FILTERS = ['all', 'self', 'regular']

export const matchesDriveFilter = (customer, filter = 'all') => {
  if (filter === 'self') return customer?.isSelfDriving === true
  if (filter === 'regular') return customer?.isSelfDriving !== true
  return true
}

// `regular` is derived by subtraction on purpose: the three KPIs must always
// reconcile on screen, even if a row arrives with an unexpected value.
export const computeDriveCounts = customers => {
  const list = Array.isArray(customers) ? customers : []
  const total = list.length
  const self = list.filter(customer => customer?.isSelfDriving === true).length
  return { total, self, regular: total - self }
}

// The KPI ring belongs to one card only. New This Month wins because it is a
// one-shot toggle; flags and driving type are the two persistent axes.
export const resolveActiveKpi = ({
  driveFilter = 'all',
  flagFilter = 'all',
  newThisMonthFilter = false,
} = {}) => {
  if (newThisMonthFilter) return 'new'
  if (flagFilter !== 'all') return flagFilter
  if (driveFilter !== 'all') return driveFilter
  return 'all'
}
