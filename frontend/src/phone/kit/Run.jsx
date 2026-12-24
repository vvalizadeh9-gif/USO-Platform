/** The one part of a page that scrolls; the keyboard reaches it too.
 * @param {{ label: string, isBusy?: boolean, className?: string, children: React.ReactNode }} props */
export default function Run({ label, isBusy, className = '', children }) {
  return <div className={`pn-run ${className}`.trim()} tabIndex={0} role="group" aria-label={label} aria-busy={isBusy}>{children}</div>
}
