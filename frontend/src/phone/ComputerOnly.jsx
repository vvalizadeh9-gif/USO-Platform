import Notice from './kit/Notice'

/** Work is sent on the computer: this page has no phone version (UEP-93). */
export default function ComputerOnly() {
  return <Notice title="Open this on the computer" status="all">This page is for work that is sent or changed in UEP. On the phone you see and export.</Notice>
}
