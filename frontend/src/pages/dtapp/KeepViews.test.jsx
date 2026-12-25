import { act, render, screen } from '@testing-library/react'
import { useContext } from 'react'
import { describe, expect, it } from 'vitest'
import KeepViews from './KeepViews'
import { ViewReadyContext } from './viewReady'

let ready = {}
function View({ name }) {
  ready[name] = useContext(ViewReadyContext)
  return <p>{name}</p>
}

describe('KeepViews', () => {
  it('keeps the view that is there until the next one is ready', () => {
    const view = (id) => <KeepViews id={id}><View key={id} name={id} /></KeepViews>
    const { rerender } = render(view('one'))
    const first = screen.getByText('one')
    rerender(view('two'))
    expect(screen.getByText('one')).toBe(first)
    expect(first).toBeVisible()
    expect(screen.getByText('two')).not.toBeVisible()
    act(() => ready.two())
    expect(screen.queryByText('one')).toBeNull()
    expect(screen.getByText('two')).toBeVisible()
  })
})
