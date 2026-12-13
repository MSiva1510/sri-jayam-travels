// ─── BookingDateField — Apple-style date picker ─────────────────
// Custom calendar popover (desktop) / bottom sheet (mobile) for the
// booking schedule's date fields. Value contract stays 'YYYY-MM-DD'
// (empty string = unset); friendly text via formatBookingDate is display-only.
//
// Props:
//   id       — trigger id, e.g. `bk-startDate` (label htmlFor stays in sync)
//   value    — canonical 'YYYY-MM-DD' or ''
//   onChange — (next) => void — commits the selected 'YYYY-MM-DD'
//   error    — string | undefined — wires aria-invalid + optional error copy
//   required — bool — visual required flag (parent owns the label)
//   min      — 'YYYY-MM-DD' | undefined — disable earlier dates (returnDate)
//   ariaLabel — accessible name for the trigger
//   open     — controlled open state (parent owns which picker is open)
//   onOpenChange — (open) => void
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { fieldCls } from '../ui/Field'
import { formatBookingDate } from '../../utils/bookingForm'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const POPOVER_WIDTH = 300
const POPOVER_EST_HEIGHT = 340
const POPOVER_Z = 120
const BACKDROP_Z = 119
const pad2 = n => String(n).padStart(2, '0')
const startOfTodayKey = () => {
  const d = new Date()
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}
const monthIndexOf = key => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ''))
  if (!m) return 0
  return Number(m[1]) * 12 + (Number(m[2]) - 1)
}

export default function BookingDateField({
  id, value, onChange, error, errorId, required = false, min, ariaLabel, open, onOpenChange,
}) {
  const [isMobile, setIsMobile] = useState(false)
  const [pos, setPos] = useState(null)
  const [cursor, setCursor] = useState(() => {
    const d = new Date()
    return { y: d.getFullYear(), m: d.getMonth() }
  })
  const triggerRef = useRef(null)
  const panelId = `${id}-popover`

  // Bottom sheet vs anchored popover breakpoint (Tailwind sm = 640px).
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 639px)')
    const onMqChange = e => setIsMobile(e.matches)
    setIsMobile(mq.matches)
    mq.addEventListener('change', onMqChange)
    return () => mq.removeEventListener('change', onMqChange)
  }, [])

  const updatePosition = useCallback(() => {
    const el = triggerRef.current
    if (!el || typeof window === 'undefined') return
    const r = el.getBoundingClientRect()
    const top = r.bottom + 8
    const finalTop = top + POPOVER_EST_HEIGHT > window.innerHeight - 8
      ? Math.max(8, r.top - POPOVER_EST_HEIGHT - 8)
      : top
    const left = Math.max(8, Math.min(r.left + r.width / 2 - POPOVER_WIDTH / 2, window.innerWidth - POPOVER_WIDTH - 8))
    setPos({ top: finalTop, left })
  }, [])

  useEffect(() => {
    if (!open) return
    updatePosition()
    window.addEventListener('resize', updatePosition)
    return () => window.removeEventListener('resize', updatePosition)
  }, [open, updatePosition])

  // Jump the viewed month to the value's month when opened.
  useEffect(() => {
    if (!open) return
    const base = value || startOfTodayKey()
    const mi = monthIndexOf(base)
    const d = new Date(Math.floor(mi / 12), mi % 12, 1)
    setCursor({ y: d.getFullYear(), m: d.getMonth() })
  }, [open, value])

  const close = () => {
    onOpenChange?.(false)
    triggerRef.current?.focus()
  }

  const handleKeyDown = e => {
    if (e.key === 'Escape' && !e.defaultPrevented) {
      e.preventDefault()
      e.stopPropagation()
      close()
    }
  }

  const commit = dateKey => {
    onChange?.(dateKey)
    close()
  }

  const prevMonth = () => {
    const viewIdx = cursor.y * 12 + cursor.m
    const minIdx = monthIndexOf(min || startOfTodayKey())
    if (viewIdx <= minIdx) return
    setCursor(cursor.m === 0 ? { y: cursor.y - 1, m: 11 } : { y: cursor.y, m: cursor.m - 1 })
  }
  const nextMonth = () => {
    setCursor(cursor.m === 11 ? { y: cursor.y + 1, m: 0 } : { y: cursor.y, m: cursor.m + 1 })
  }

  const view = new Date(cursor.y, cursor.m, 1)
  const viewYear = view.getFullYear()
  const viewMonth = view.getMonth()
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate()
  const leadingBlanks = new Date(viewYear, viewMonth, 1).getDay()
  const today = startOfTodayKey()
  const minKey = min || today
  const canPrev = cursor.y * 12 + cursor.m > monthIndexOf(minKey)
  const monthLabel = view.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })

  const cells = []
  for (let i = 0; i < leadingBlanks; i++) cells.push(null)
  for (let d = 1; d <= daysInMonth; d++) cells.push(d)
  while (cells.length % 7 !== 0) cells.push(null)

  const weekdayHeader = (
    <div className="grid grid-cols-7 mb-1.5">
      {WEEKDAYS.map(w => (
        <span key={w} className="text-center text-[10px] font-bold uppercase tracking-widest text-[var(--ap-text-3)] py-1">
          {w}
        </span>
      ))}
    </div>
  )

  const nav = (
    <div className="flex items-center justify-between mb-2">
      <button
        type="button"
        aria-label="Previous month"
        disabled={!canPrev}
        onClick={prevMonth}
        className="w-9 h-9 rounded-full flex items-center justify-center ap-focus text-[var(--ap-text-2)] hover:bg-[var(--ap-surface-2)] disabled:opacity-40 disabled:cursor-not-allowed"
      >
        <ChevronLeft size={16} />
      </button>
      <p className="text-sm font-semibold text-[var(--ap-text-1)]">{monthLabel}</p>
      <button
        type="button"
        aria-label="Next month"
        onClick={nextMonth}
        className="w-9 h-9 rounded-full flex items-center justify-center ap-focus text-[var(--ap-text-2)] hover:bg-[var(--ap-surface-2)]"
      >
        <ChevronRight size={16} />
      </button>
    </div>
  )

  const rows = []
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7))

  const calendar = (
    <>
      {nav}
      {weekdayHeader}
      <div className="grid grid-cols-7">
        {rows.map((row, ri) => (
          <div key={`row-${ri}`} className="grid grid-cols-7">
            {row.map((d, di) => {
              if (d === null) return <span key={`e-${ri}-${di}`} aria-hidden="true" />
              const dateKey = `${viewYear}-${pad2(viewMonth + 1)}-${pad2(d)}`
              const isSelected = dateKey === value
              const isToday = dateKey === today
              const isDisabled = dateKey < minKey
              return (
                <button
                  key={dateKey}
                  type="button"
                  disabled={isDisabled}
                  onClick={() => commit(dateKey)}
                  aria-label={formatBookingDate(dateKey)}
                  aria-current={isToday ? 'date' : undefined}
                  className={`w-10 h-10 rounded-full text-sm font-medium tabular-nums flex items-center justify-center transition-colors ${
                    isDisabled
                      ? 'text-[var(--ap-text-3)]'
                      : isSelected
                        ? 'bg-[var(--ap-accent)] text-white font-semibold rounded-full shadow-sm'
                        : 'bg-transparent text-[var(--ap-text-1)] hover:bg-[var(--ap-surface-2)]'
                  }`}
                  style={isToday && !isSelected ? { boxShadow: '0 0 0 2px var(--ap-accent)' } : undefined}
                >
                  {d}
                </button>
              )
            })}
          </div>
        ))}
      </div>
    </>
  )

  const trigger = (
    <button
      ref={triggerRef}
      type="button"
      id={id}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-controls={open ? panelId : undefined}
      aria-invalid={!!error}
      aria-describedby={errorId}
      aria-label={ariaLabel}
      onClick={() => { if (open) close(); else onOpenChange?.(true) }}
      className={`${fieldCls} ios-press w-full h-12 rounded-[12px] px-3.5 text-sm font-medium outline-none cursor-pointer flex items-center justify-between gap-2 text-left`}
    >
      <span className={`tabular-nums truncate ${value ? 'text-[var(--ap-text-1)]' : 'text-[var(--ap-text-3)]'}`}>
        {value ? formatBookingDate(value) : 'Select date'}
      </span>
      <ChevronDown size={16} strokeWidth={2.5} className="text-[var(--ap-text-3)] shrink-0" aria-hidden="true" />
    </button>
  )

  // Trigger always stays mounted (it owns focus + aria wiring); the portaled
  // popover renders alongside it while open. This keeps focus return-to-trigger
  // valid and the label/input wiring stable.
  return (
    <>
      {trigger}
      {open && createPortal(
        <>
          <div className="fixed inset-0 z-[119] bg-black/40" onClick={close} aria-hidden="true" />
          {isMobile ? (
            <div
              id={panelId}
              className="fixed z-[120] ap-surface ap-hairline rounded-t-[28px] shadow-2xl overflow-hidden flex flex-col animate-fade-up"
              style={{ left: 0, right: 0, bottom: 0, maxHeight: 'min(78dvh, 660px)' }}
              onKeyDown={handleKeyDown}
            >
              <div className="pt-3 pb-2 flex justify-center" style={{ touchAction: 'manipulation' }}>
                <div className="w-10 h-1.5 rounded-full bg-slate-400/60" />
              </div>
              <div className="overflow-y-auto px-4" style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}>
                {calendar}
              </div>
            </div>
          ) : (
            <div
              id={panelId}
              className="fixed z-[120] ap-surface ap-hairline rounded-[18px] shadow-2xl overflow-hidden animate-fade-up"
              style={{ position: 'fixed', top: pos?.top, left: pos?.left, width: POPOVER_WIDTH, maxHeight: 'calc(100dvh - 24px)' }}
              onKeyDown={handleKeyDown}
            >
              <div className="overflow-y-auto px-4 pb-4 pt-3">
                {calendar}
              </div>
            </div>
          )}
        </>,
        document.body,
      )}
    </>
  )
}
