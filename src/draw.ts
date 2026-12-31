// Drawing helpers for the 576x288 display. White on black; the glasses show it green.
export type C = CanvasRenderingContext2D
export type View = { plain: string; draw: (c: C) => void }
export const HI = '#fff', MID = '#aaa', LOW = '#333'
const FONT = 'sans-serif'

export function fit(c: C, s: string, max: number): string {
  if (c.measureText(s).width <= max) return s
  while (s && c.measureText(`${s}..`).width > max) s = s.slice(0, -1)
  return `${s.trimEnd()}..`
}
export function text(c: C, s: string, x: number, y: number, size: number, colour = HI, align: CanvasTextAlign = 'left', max = 560, weight = 600) {
  c.font = `${weight} ${size}px ${FONT}`; c.fillStyle = colour; c.textAlign = align; c.textBaseline = 'middle'
  c.fillText(fit(c, s, max), x, y)
}
export function line(c: C, x1: number, y1: number, x2: number, y2: number, colour = LOW, width = 2) {
  c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.lineWidth = width; c.strokeStyle = colour; c.stroke()
}
export function circle(c: C, x: number, y: number, r: number, colour: string, width = 3, from = 0, to = Math.PI * 2) {
  c.beginPath(); c.arc(x, y, r, from, to); c.lineWidth = width; c.strokeStyle = colour; c.stroke()
}
export function disc(c: C, x: number, y: number, r: number, colour = HI) { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fillStyle = colour; c.fill() }
export function box(c: C, x: number, y: number, w: number, h: number, colour = HI) { c.fillStyle = colour; c.fillRect(x, y, w, h) }

/** Title bar with page dots, shared by every screen. */
export function header(c: C, title: string, right: string, index: number, pages: number) {
  text(c, title, 10, 18, 24, HI, 'left', 300, 800)
  text(c, right, 566, 18, 19, MID, 'right', 250)
  line(c, 8, 36, 568, 36)
  for (let i = 0; i < pages; i++) disc(c, 288 + (i - (pages - 1) / 2) * 16, 279, i === index ? 5 : 3, i === index ? HI : LOW)
}
export function paint(c: C, draw: (c: C) => void) {
  c.save(); c.fillStyle = '#000'; c.fillRect(0, 0, 576, 288); draw(c); c.restore()
}
export function quantise(c: C, w: number, h: number) {
  const img = c.getImageData(0, 0, w, h), d = img.data
  for (let i = 0; i < d.length; i += 4) { const g = Math.round(d[i] / 17) * 17; d[i] = d[i + 1] = d[i + 2] = g; d[i + 3] = 255 }
  c.putImageData(img, 0, 0)
}
