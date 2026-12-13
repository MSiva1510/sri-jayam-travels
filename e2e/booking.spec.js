// E2E tests for the BookingModal date/time pickers.
// Runs the real BookingModal via booking-harness.html (offline, no Supabase).
import { test, expect } from '@playwright/test'

const harnessURL = (query) => `/e2e/booking-harness.html${query ? `?${query}` : ''}`

test.describe('Booking date picker', () => {
  test('opens calendar popover and day buttons exist', async ({ page }) => {
    await page.goto(harnessURL())
    const dateTrigger = page.locator('#bk-startDate')
    await expect(dateTrigger).toHaveText('Select date')

    await dateTrigger.click()
    const popover = page.locator('#bk-startDate-popover')
    await expect(popover).toBeVisible()

    // Day buttons exist in the calendar grid
    await expect(page.locator('#bk-startDate-popover button').first()).toBeVisible()
  })

  test('navigates months via next/prev buttons', async ({ page }) => {
    await page.goto(harnessURL())
    await page.locator('#bk-startDate').click()

    const popover = page.locator('#bk-startDate-popover')
    await expect(popover).toBeVisible()

    // Click next month, then previous month
    await page.getByRole('button', { name: 'Next month' }).click()
    await expect(popover).toBeVisible()
    await page.getByRole('button', { name: 'Previous month' }).click()
    await expect(popover).toBeVisible()
  })

  test('works in dark theme', async ({ page }) => {
    await page.goto(harnessURL('theme=dark'))
    await page.locator('#bk-startDate').click()
    const popover = page.locator('#bk-startDate-popover')
    await expect(popover).toBeVisible()
    await expect(popover).toHaveClass(/ap-surface/)
  })
})

test.describe('Booking time picker', () => {
  test('opens time popover with empty preview', async ({ page }) => {
    await page.goto(harnessURL())
    const timeTrigger = page.locator('#bk-startTime')
    await expect(timeTrigger).toHaveText('Select time')

    await timeTrigger.click()
    const popover = page.locator('#bk-startTime-popover')
    await expect(popover).toBeVisible()
    await expect(popover.getByText('Selected time')).toBeVisible()
  })

  test('toggles AM/PM segmented control', async ({ page }) => {
    await page.goto(harnessURL())
    await page.locator('#bk-startTime').click()
    const popover = page.locator('#bk-startTime-popover')

    await expect(popover.getByRole('radio', { name: 'AM' })).toBeVisible()

    await popover.getByRole('radio', { name: 'PM' }).click()
    await expect(popover.getByRole('radio', { name: 'PM' })).toHaveAttribute('aria-checked', 'true')
  })

  test('Done with empty draft commits empty time', async ({ page }) => {
    await page.goto(harnessURL())
    await page.locator('#bk-startTime').click()
    const popover = page.locator('#bk-startTime-popover')
    await expect(popover).toBeVisible()

    // Done with no selection should commit empty string
    await popover.getByRole('button', { name: 'Done' }).click()
    await expect(page.locator('#bk-startTime')).toHaveText('Select time')
  })
})

test.describe('Booking modal integration', () => {
  test('renders Schedule section with both pickers', async ({ page }) => {
    await page.goto(harnessURL())

    await expect(page.getByRole('heading', { name: 'Schedule' })).toBeVisible()
    await expect(page.locator('#bk-startDate')).toBeVisible()
    await expect(page.locator('#bk-startTime')).toBeVisible()
  })

  test('edit mode loads existing date/time', async ({ page }) => {
    await page.goto(harnessURL('mode=edit'))

    await expect(page.locator('#bk-startDate')).toHaveText('Tue, 15 Dec 2026')
    await expect(page.locator('#bk-startTime')).toHaveText('09:30 AM')
  })
})
