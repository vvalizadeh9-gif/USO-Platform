import { useShowTip } from './tip'

const PERSIAN = /[\u0600-\u06FF]/

/** Text in one line that may be cut: with the mouse on it, all of it is shown.
 * @param {{ text: string, className?: string, children?: React.ReactNode }} props  children: how the text is drawn. */
export default function FullText({ text, className = '', children }) {
  const show = useShowTip()
  const onEnter = (e) => {
    const box = e.currentTarget
    if (box.scrollWidth > box.clientWidth) show(box, { rows: [{ label: text }], under: true })
  }
  return <span className={`ik-full ${className}`.trim()} dir={PERSIAN.test(text) ? 'rtl' : 'ltr'} onMouseEnter={onEnter} onMouseLeave={() => show(null)}>{children ?? text}</span>
}
