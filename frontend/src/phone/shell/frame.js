// What the phone's frame gives its pages (UEP-93): the line a screen reader
// hears when the page changes, and the place where sheets are drawn, outside
// the page that is held still behind them.
import { createContext, useContext } from 'react'

/** @type {React.Context<{ speak: (text: string) => void, sheets: Element | null }>} */
export const FrameContext = createContext({ speak: () => {}, sheets: null })
export const useFrame = () => useContext(FrameContext)
