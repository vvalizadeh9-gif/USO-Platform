// The Shamsi day of a letter: typed, or picked in the calendar by mouse and by
// keyboard, over month ends, leap years, and never in the future.
import { useState } from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
import axe from 'axe-core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ShamsiDateField from './ShamsiDateField'

beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-22T09:00:00Z') })) // 1405/10/01
afterEach(() => vi.useRealTimers())

function Host({ first = '', ...props }) {
  const [value, setValue] = useState(first)
  return <ShamsiDateField label="Letter date" value={value} onChange={setValue} {...props} />
}
const field = () => screen.getByRole('textbox', { name: 'Letter date' })
const openCalendar = (first) => {
  render(<Host first={first} />)
  fireEvent.click(screen.getByRole('button', { name: 'Letter date: open the calendar' }))
  return within(screen.getByRole('dialog', { name: 'Letter date' }))
}
const press = (key, more) => fireEvent.keyDown(document.activeElement, { key, ...more })
const focused = () => document.activeElement.getAttribute('aria-label')

describe('typing', () => {
  it('takes Persian digits and writes the slashes', () => {
    render(<Host />)
    fireEvent.change(field(), { target: { value: '۱۴۰۵/۰۹/۳۰' } })
    expect(field()).toHaveValue('1405/09/30')
  })

  it('says what is wrong only after the field is left', () => {
    render(<Host />)
    fireEvent.change(field(), { target: { value: '1405/10/02' } })
    expect(field()).not.toHaveAttribute('aria-invalid', 'true')
    fireEvent.blur(field())
    expect(field()).toHaveAttribute('aria-invalid', 'true')
    fireEvent.change(field(), { target: { value: '1405/10/01' } })
    expect(field()).not.toHaveAttribute('aria-invalid', 'true')
  })

  it.each(['1405/07/31', '1404/12/30', '1405/13/01'])('refuses %s, which is not a day', (value) => {
    render(<Host first={value} />)
    expect(field()).toHaveAttribute('aria-invalid', 'true')
  })

  it('accepts the last day of a leap year', () => {
    render(<Host first="1403/12/30" />)
    expect(field()).not.toHaveAttribute('aria-invalid', 'true')
  })

  it('shows what the server said about the day', () => {
    render(<Host first="1405/09/01" error="Before the drive test" />)
    expect(screen.getByText('Before the drive test')).toBeInTheDocument()
  })
})

describe('the calendar', () => {
  it('opens on the chosen day and takes another', () => {
    const calendar = openCalendar('1405/09/15')
    expect(focused()).toBe('15 Azar 1405')
    expect(calendar.getByRole('button', { name: '15 Azar 1405' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(calendar.getByRole('button', { name: '20 Azar 1405' }))
    expect(field()).toHaveValue('1405/09/20')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(focused()).toBe('Letter date: open the calendar')
  })

  it('opens on today when the field is empty or in the future, and closes the future', () => {
    const calendar = openCalendar('1405/11/01')
    expect(focused()).toBe('1 Dey 1405')
    expect(calendar.getByRole('button', { name: '1 Dey 1405' })).toHaveAttribute('aria-current', 'date')
    expect(calendar.getByRole('button', { name: '2 Dey 1405' })).toBeDisabled()
    expect(calendar.getByRole('button', { name: 'Month after' })).toBeDisabled()
  })

  it('takes today with one press', () => {
    const calendar = openCalendar('1405/05/05')
    fireEvent.click(calendar.getByRole('button', { name: 'Today, 1405/10/01' }))
    expect(field()).toHaveValue('1405/10/01')
  })

  it('walks over month ends and years by keyboard', () => {
    openCalendar()
    press('ArrowLeft')
    expect(focused()).toBe('30 Azar 1405')
    press('ArrowUp')
    expect(focused()).toBe('23 Azar 1405')
    press('PageUp')
    expect(focused()).toBe('23 Aban 1405')
    press('PageUp', { shiftKey: true })
    expect(focused()).toBe('23 Aban 1404')
  })

  it('stays inside a shorter month, and never goes past today', () => {
    openCalendar('1405/06/31')
    press('PageDown')
    expect(focused()).toBe('30 Mehr 1405')
    press('PageDown', { shiftKey: true })
    expect(focused()).toBe('1 Dey 1405')
    press('ArrowRight')
    expect(focused()).toBe('1 Dey 1405')
  })

  it('has 30 days in Esfand of a leap year only', () => {
    const calendar = openCalendar('1403/12/30')
    expect(calendar.getByRole('button', { name: '30 Esfand 1403' })).toBeInTheDocument()
    press('PageDown', { shiftKey: true })
    expect(focused()).toBe('29 Esfand 1404')
    expect(calendar.queryByRole('button', { name: '30 Esfand 1404' })).toBeNull()
  })

  it('opens with Alt and the arrow down, and Escape gives the focus back', () => {
    render(<Host />)
    fireEvent.keyDown(field(), { key: 'ArrowDown', altKey: true })
    expect(screen.getByRole('dialog', { name: 'Letter date' })).toBeInTheDocument()
    press('Escape')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(focused()).toBe('Letter date: open the calendar')
  })

  it('has no accessibility problems', async () => {
    openCalendar()
    const { violations } = await axe.run(document.body, { rules: { region: { enabled: false }, 'color-contrast': { enabled: false } } })
    expect(violations.map((v) => v.id)).toEqual([])
  })
})
