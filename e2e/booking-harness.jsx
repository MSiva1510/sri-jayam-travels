// Offline harness for the BookingModal date/time pickers.
// Renders the real BookingModal with mock AuthContext/AppContext so Playwright
// can exercise the custom date + 12-hour time pickers without Supabase.
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import '../src/index.css'
import { AuthContext } from '../src/context/AuthContext.jsx'
import { AppContext } from '../src/context/AppContext.jsx'
import BookingModal from '../src/components/booking/BookingModal'

const params = new URLSearchParams(window.location.search)
const editing = params.get('mode') === 'edit'
const dark = params.get('theme') === 'dark'

document.documentElement.classList.toggle('dark', dark)
document.documentElement.style.colorScheme = dark ? 'dark' : 'light'

const harness = {
  modal: 'booking',
  dark,
  editing,
  saves: [],
  saveMeta: [],
  closes: [],
}
window.__bookingHarness = harness

const auth = {
  user: { id: 'user-admin', name: 'Admin', email: 'admin@example.test', role: 'admin' },
  initialized: true,
  authLoading: false,
  loginError: '',
  setLoginError: () => {},
  login: async () => {},
  logout: async () => {},
  sendPasswordReset: async () => {},
  updateProfile: async () => {},
  changePassword: async () => {},
  can: () => true,
  canDo: () => true,
  isAdmin: true,
  isManager: false,
  isDriver: false,
}

const app = {
  darkMode: dark,
  setDarkMode: () => {},
}

// Edit-mode booking: uses DB snake_case aliases for date/time to prove the
// modal reads both camelCase and snake_case fields.
const booking = editing ? {
  bookingNo: 'SJT-2612-0001',
  customer: 'Ravi Kumar',
  contact: '9876543210',
  pickup: 'Chennai',
  drop: 'Bangalore',
  type: 'round_trip',
  status: 'draft',
  startDate: '2026-12-15',
  startTime: '09:30',
  returnDate: '2026-12-17',
  returnTime: '14:45',
  fare: '2500',
  notes: 'Existing booking',
  // snake_case aliases (as loaded from Supabase)
  start_date: '2026-12-15',
  start_time: '09:30',
  end_date: '2026-12-17',
  end_time: '14:45',
} : null

function Harness() {
  const handleClose = () => {
    harness.closes.push({ at: Date.now() })
  }

  const handleSave = async (payload) => {
    harness.saves.push(JSON.parse(JSON.stringify(payload)))
  }

  return (
    <div style={{ minHeight: '100vh', background: 'var(--ap-bg)', color: 'var(--ap-text-1)', padding: 24 }}>
      <p id="harness-status">Harness ready: booking{editing ? ' / edit' : ''}{dark ? ' / dark' : ''}</p>
      <BookingModal
        booking={booking}
        onClose={handleClose}
        onSave={handleSave}
        userName="Harness Admin"
      />
    </div>
  )
}

createRoot(document.getElementById('root')).render(
  <AuthContext.Provider value={auth}>
    <AppContext.Provider value={app}>
      <Harness />
    </AppContext.Provider>
  </AuthContext.Provider>
)
