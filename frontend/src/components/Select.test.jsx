import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import Select from './Select'

function Harness({ count = 3 }) {
  const [value, setValue] = useState('b')
  const names = ['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon', 'Zeta', 'Eta', 'Theta', 'Iota', 'Kappa', 'Lambda']
  return (
    <Select aria-label="Letter" value={value} onChange={(e) => setValue(e.target.value)}>
      {names.slice(0, count).map((n, i) => (
        <option key={n} value={'abcdefghijk'[i]}>{n}</option>
      ))}
    </Select>
  )
}

const combo = () => screen.getByRole('combobox', { name: 'Letter' })

describe('Select', () => {
  it('is a combobox showing the chosen option', () => {
    render(<Harness />)
    expect(combo()).toHaveTextContent('Beta')
    expect(combo()).toHaveAttribute('aria-expanded', 'false')
  })

  it('opens on Enter, moves with the arrows, selects with Enter and gives focus back', () => {
    render(<Harness />)
    combo().focus()
    fireEvent.keyDown(combo(), { key: 'Enter' })
    expect(combo()).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('listbox')).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Beta' })).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(combo(), { key: 'ArrowDown' })
    fireEvent.keyDown(combo(), { key: 'Enter' })
    expect(combo()).toHaveTextContent('Gamma')
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(document.activeElement).toBe(combo())
  })

  it('closes on Esc without changing the value', () => {
    render(<Harness />)
    fireEvent.keyDown(combo(), { key: ' ' })
    fireEvent.keyDown(combo(), { key: 'ArrowDown' })
    fireEvent.keyDown(combo(), { key: 'Escape' })
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(combo()).toHaveTextContent('Beta')
  })

  it('jumps by typing while closed', () => {
    render(<Harness />)
    fireEvent.keyDown(combo(), { key: 'g' })
    expect(combo()).toHaveTextContent('Gamma')
  })

  it('adds a search box above ten options', () => {
    render(<Harness count={11} />)
    fireEvent.click(combo())
    const search = screen.getByRole('searchbox', { name: 'Search options' })
    fireEvent.change(search, { target: { value: 'lam' } })
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Lambda'])
  })

  // UEP-40 B: a select near the bottom of a card opens upwards.
  const placeAt = (top) => {
    combo().getBoundingClientRect = () => ({ top, bottom: top + 32, left: 0, right: 200, width: 200, height: 32 })
  }
  const wrapper = () => combo().closest('.uep-select')

  it('opens upwards when there is no room below, and Esc gives focus back', () => {
    render(<Harness count={5} />)
    placeAt(window.innerHeight - 60)
    combo().focus()
    fireEvent.keyDown(combo(), { key: 'Enter' })
    expect(wrapper()).toHaveClass('is-open', 'is-up')
    fireEvent.keyDown(combo(), { key: 'Escape' })
    expect(wrapper()).not.toHaveClass('is-up')
    expect(document.activeElement).toBe(combo())
  })

  it('opens downwards when the menu fits below', () => {
    render(<Harness count={5} />)
    placeAt(40)
    fireEvent.click(combo())
    expect(wrapper()).toHaveClass('is-open')
    expect(wrapper()).not.toHaveClass('is-up')
  })
})

describe('menu placement helpers', () => {
  it('sizes the menu by its options, capped, with the search box', async () => {
    const { menuHeight } = await import('./Select')
    expect(menuHeight(3, false)).toBe(3 * 32 + 14)
    expect(menuHeight(40, true)).toBe(280 + 36 + 14)
  })

  it('opens up only when below is short and above is roomier', async () => {
    const { opensUp } = await import('./Select')
    const at = (top) => ({ getBoundingClientRect: () => ({ top, bottom: top + 32 }) })
    expect(opensUp(at(window.innerHeight - 50), 200)).toBe(true)
    expect(opensUp(at(10), 200)).toBe(false)
    expect(opensUp(null, 200)).toBe(false)
  })
})
