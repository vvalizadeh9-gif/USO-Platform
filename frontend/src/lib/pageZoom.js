/**
 * The page is drawn at 90% on a screen that Windows enlarges (uep-tokens.css,
 * "Page size"). The browser then tells places in window pixels, while a style
 * is written in page pixels. Whoever places a layer by hand measures here.
 */
const pageZoom = () => document.documentElement.currentCSSZoom || 1

/** Where an element stands, in the pixels its own style uses.
 * @param {{ getBoundingClientRect: () => object }} element */
export function boxOf(element) {
  const { left, right, top, bottom, width, height } = element.getBoundingClientRect()
  const zoom = pageZoom()
  return { left: left / zoom, right: right / zoom, top: top / zoom, bottom: bottom / zoom, width: width / zoom, height: height / zoom }
}

/** Where the pointer is. @param {{ clientX: number, clientY: number }} event */
export function pointOf({ clientX, clientY }) {
  const zoom = pageZoom()
  return { x: clientX / zoom, y: clientY / zoom }
}

/** How much page the window shows. */
export function windowSize() {
  const zoom = pageZoom()
  return { width: window.innerWidth / zoom, height: window.innerHeight / zoom }
}
