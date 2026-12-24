/** What makes a mark of a chart a button. */
export const pressable = (on, label, press) => ({
  role: 'button', tabIndex: 0, 'aria-pressed': on, 'aria-label': label, onClick: press,
  onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); press() } },
})
