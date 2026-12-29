import { usePageCrumb } from '../../shell/crumbs'
import Glyph from './Glyph'
import InsightsPage from './InsightsPage'
import '../../styles/framed-message.css'

/** One message in the frame every page has: no access, or a page that failed. */
export default function FramedMessage({ title, icon, heading, line, children, foot }) {
  usePageCrumb(title)
  return (
    <InsightsPage title={title}>
      <section className="ik-card fm-card" role="alert">
        <span className="fm-tile"><Glyph name={icon} size={24} /></span>
        <h2>{heading}</h2>
        {line && <p>{line}</p>}
        <div className="fm-acts">{children}</div>
        {foot}
      </section>
    </InsightsPage>
  )
}
