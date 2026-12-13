// ─── BookingTimeField — Apple-style time picker ─────────────────
// Custom time popover (desktop) / bottom sheet (mobile) for the booking
// schedule's time fields. Value contract stays canonical 'HH:MM'
// (empty string = unset/optional); friendly text via formatBookingTime is
// display-only. AM/PM via SegmentedControl, hour/minute via WheelPicker.
//
// Props:
//   id       — trigger id, e.g. `bk-startTime`
//   value    — canonical 'HH:MM' or ''
//   onChange — (next) => void — commits the selected 'HH:MM' (or '')
//   error    — string | undefined — wires aria-invalid + optional error copy
//   required — bool — visual required flag (parent owns the label)
//   ariaLabel — accessible name for the trigger
//   open     — controlled open state (parent owns which picker is open)
//   onOpenChange — (open) => void
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Clock, ChevronDown } from 'lucide-react'
import { fieldCls } from '../ui/Field'
import Button from '../ui/Button'
import SegmentedControl from '../ui/SegmentedControl'
import WheelPicker from '../ui/WheelPicker'
import { formatBookingTime, timePartsFromValue, toCanonicalTime } from '../../utils/bookingForm'

const HOUR_VALUES = Array.from({ length: 12 }, (_, i) => i + 1)
const MINUTE_VALUES = Array.from({ length: 60 }, (_, i) => i)
const POPOVER_WIDTH = 300

export default function BookingTimeField({
  id, value, onChange, error, errorId, required = false, ariaLabel, open, onOpenChange,
}) {
  const [isMobile, setIsMobile] = useState(false)
  const [pos, setPos] = useState(null)
  // Time parts or null when the optional time has not been chosen yet.
  const [draft, setDraft] = useState(() => timePartsFromValue(value) || null)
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
    const finalTop = top + 360 > window.innerHeight - 8 ? Math.max(8, r.top - 368 - 8) : top
    const left = Math.max(8, Math.min(r.left + r.width / 2 - POPOVER_WIDTH / 2, window.innerWidth - POPOVER_WIDTH - 8))
    setPos({ top: finalTop, left })
  }, [])

  useEffect(() => {
    if (!open) return
    updatePosition()
    window.addEventListener('resize', updatePosition)
    return () => window.removeEventListener('resize', updatePosition)
  }, [open, updatePosition])

  useEffect(() => {
    if (open) setDraft(timePartsFromValue(value) || null)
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

  const handleDone = () => {
    onChange?.(draft ? toCanonicalTime(draft.hour, draft.minute, draft.meridiem) : '')
    close()
  }

  const handleClear = () => {
    onChange?.('')
    setDraft(null)
    close()
  }

  const selectedTime = draft ? toCanonicalTime(draft.hour, draft.minute, draft.meridiem) : ''
  const preview = selectedTime ? formatBookingTime(selectedTime) : ''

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
        {value ? formatBookingTime(value) : 'Select time'}
      </span>
      <Clock size={16} strokeWidth={2.5} className="text-[var(--ap-text-3)] shrink-0" aria-hidden="true" />
    </button>
  )

  const content = (
    <div className="px-5 pt-2 pb-4">
      <div className="rounded-[14px] bg-[var(--ap-surface-2)] px-4 py-3 text-center">
        <p className="text-[10px] font-bold uppercase tracking-widest text-[var(--ap-text-3)]">Selected time</p>
        <p aria-live="polite" className="mt-1 text-2xl font-semibold tabular-nums text-[var(--ap-text-1)]">
          {preview}
        </p>
      </div>

      <div className="mt-4">
        <SegmentedControl
          options={[{ key: 'AM', label: 'AM' }, { key: 'PM', label: 'PM' }]}
          value={draft?.meridiem ?? 'AM'}
          onChange={meridiem => setDraft(d => ({ hour: d?.hour ?? 12, minute: d?.minute ?? 0, meridiem }))}
          ariaLabel="Time of day"
          className="w-full"
        />
      </div>

      <div className="mt-4">
        <WheelPicker
          columns={[
            { key: 'hour', values: HOUR_VALUES, value: draft?.hour ?? 12, onChange: hour => setDraft(d => ({ hour, minute: d?.minute ?? 0, meridiem: d?.meridiem ?? 'AM' })) },
            { key: 'minute', values: MINUTE_VALUES, value: draft?.minute ?? 0, onChange: minute => setDraft(d => ({ hour: d?.hour ?? 12, minute, meridiem: d?.meridiem ?? 'AM' })) },
          ]}
        />
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2">
        <Button variant="outline" size="md" onClick={handleClear} className="w-full">Clear</Button>
        <Button variant="primary" size="md" onClick={handleDone} className="w-full">Done</Button>
      </div>
    </div>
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
              <div className="overflow-y-auto" style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}>
                {content}
              </div>
            </div>
          ) : (
            <div
              id={panelId}
              className="fixed z-[120] ap-surface ap-hairline rounded-[18px] shadow-2xl overflow-y-auto animate-fade-up"
              style={{ position: 'fixed', top: pos?.top, left: pos?.left, width: POPOVER_WIDTH, maxHeight: 'calc(100dvh - 24px)' }}
              onKeyDown={handleKeyDown}
            >
              {content}
            </div>
          )}
        </>,
        document.body,
      )}
    </>
  )
}
