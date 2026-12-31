// The app shell: glasses gestures and menu, location, refresh, saved data and the phone page.
import { AppLocationAccuracy, OsEventTypeList as Ev, waitForEvenAppBridge, type EvenAppBridge } from '@evenrealities/even_hub_sdk'
import { box, header, HI, MID, text, type C } from './draw.ts'
import { createGlasses } from './glasses.ts'
import { timeout } from './host.ts'
import './style.css'

export type Place = { lat: number; lon: number; name: string; fallback: boolean }
export type Screen = { name: string; plain: string; draw: (c: C) => void }
export type AppSpec<D> = {
  id: string
  title: string
  about: string
  credits: string
  usesLocation: boolean
  refreshSeconds: number
  /** Fetch or compute everything the screens need. Throw if nothing useful came back. */
  load: (place: Place) => Promise<D>
  screens: (data: D, place: Place, now: Date) => Screen[]
}
const LONDON: Place = { lat: 51.5074, lon: -0.1278, name: 'London', fallback: true }
const clock = (d: Date) => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })

export async function run<D>(spec: AppSpec<D>) {
  const hosted = typeof (window as any).flutter_inappwebview?.callHandler === 'function'
  const bridge: EvenAppBridge | null = hosted ? await waitForEvenAppBridge() : null
  const key = `${spec.id}.state`
  const read = async () => (bridge ? await timeout(bridge.getLocalStorage(key), 3000, '') : localStorage.getItem(key)) || ''
  const write = (v: string) => void (bridge ? timeout(bridge.setLocalStorage(key, v), 3000, false) : localStorage.setItem(key, v))

  let data: D | null = null, place = LONDON, at = 0, problem = '', loading = false, index = 0, glasses: ReturnType<typeof createGlasses> | null = null
  const screens = (): Screen[] => (data ? spec.screens(data, place, new Date()) : [])

  const view = () => {
    const list = screens()
    if (!list.length) {
      const msg = loading ? 'Loading...' : problem || 'No data yet'
      return { plain: `${spec.title}\n${msg}`, draw: (c: C) => { header(c, spec.title, '', 0, 0); text(c, msg, 288, 135, 30, HI, 'center'); if (!loading) text(c, 'Tap to try again', 288, 180, 22, MID, 'center') } }
    }
    index = ((index % list.length) + list.length) % list.length
    const s = list[index]
    const status = problem ? `offline · ${clock(new Date(at))}` : spec.usesLocation ? `${place.name} · ${clock(new Date(at))}` : clock(new Date(at))
    return { plain: `${s.name}\n${s.plain}`, draw: (c: C) => { box(c, 0, 0, 576, 288, '#000'); header(c, s.name, status, index, list.length); s.draw(c) } }
  }
  const menu = () => [...screens().map((s) => s.name), 'Refresh']
  const update = () => { glasses?.flush(); phone() }

  async function locate() {
    if (!spec.usesLocation) return
    let found: { latitude: number; longitude: number } | null = null
    if (bridge) found = (await timeout(bridge.getAppLocation({ accuracy: AppLocationAccuracy.Medium, timeoutMs: 6000 }), 7000, null)) as any
    else found = await new Promise((res) => (navigator.geolocation ? navigator.geolocation.getCurrentPosition((p) => res(p.coords), () => res(null), { timeout: 4000 }) : res(null)))
    // Two decimals is about a kilometre, which is all the forecasts need.
    if (found && Number.isFinite(found.latitude) && (found.latitude || found.longitude)) place = { lat: Math.round(found.latitude * 100) / 100, lon: Math.round(found.longitude * 100) / 100, name: 'Here', fallback: false }
  }
  async function refresh() {
    if (loading) return
    loading = true; update()
    try {
      await locate()
      data = await spec.load(place); at = Date.now(); problem = ''
      write(JSON.stringify({ data, place, at }))
    } catch (e) { problem = 'No connection'; console.warn('load failed', String(e)) }
    loading = false; update()
  }

  const root = document.getElementById('app')!
  function phone() {
    const list = screens()
    const esc = (s: string) => s.replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[ch]!)
    root.innerHTML = `<h1>${esc(spec.title)}</h1><p>${esc(spec.about)}</p>
      <p class="status">${loading ? 'Loading...' : at ? `Updated ${clock(new Date(at))}${problem ? ' · offline, showing saved data' : ''}` : esc(problem || 'No data yet')}${spec.usesLocation ? (place.fallback ? ' · location off, showing London' : ' · your location') : ''}</p>
      <button id="go">Refresh</button>
      ${list.map((s) => `<section><h2>${esc(s.name)}</h2><pre>${esc(s.plain)}</pre></section>`).join('')}
      <h2>On the glasses</h2><p>Tap or swipe to change page. Double tap to exit. The menu jumps to any page.</p>
      <p class="credits">${esc(spec.credits)}</p>`
    document.getElementById('go')!.onclick = () => void refresh()
  }

  let last: number | undefined, lastAt = 0
  bridge?.onEvenHubEvent((e) => {
    const src = e.textEvent ?? e.sysEvent ?? e.listEvent
    if (e.menuItemClickEvent) { const i = (e.menuItemClickEvent.itemID ?? 0) - 1; if (i < screens().length) { index = i; update() } else void refresh(); return }
    if (!src) return
    const type = src.eventType ?? Ev.CLICK_EVENT // the SDK omits a zero value
    if (type === Ev.SYSTEM_EXIT_EVENT || type === Ev.ABNORMAL_EXIT_EVENT) { glasses?.stop(); return }
    if (type === last && Date.now() - lastAt < 150) return // one action can be reported twice
    last = type; lastAt = Date.now()
    if (type === Ev.CLICK_EVENT) { if (data) { index++; update() } else void refresh() }
    else if (type === Ev.SCROLL_BOTTOM_EVENT) { index++; update() }
    else if (type === Ev.SCROLL_TOP_EVENT) { index--; update() }
    else if (type === Ev.DOUBLE_CLICK_EVENT) void bridge.shutDownPageContainer(1)
    else if (type === Ev.FOREGROUND_ENTER_EVENT) { glasses?.again(); if (Date.now() - at > spec.refreshSeconds * 1000) void refresh() }
    else if (type === Ev.FOREGROUND_EXIT_EVENT) glasses?.redraw()
  })

  try { const saved = JSON.parse(await read()); data = saved.data; place = saved.place; at = saved.at } catch { /* first run */ }
  if (bridge) { glasses = createGlasses(bridge, () => ({ view: view(), menu: menu() })); void glasses.create() }
  else {
    // In a normal browser, show the glasses screen as a preview.
    const canvas = document.createElement('canvas'); canvas.width = 576; canvas.height = 288; canvas.id = 'preview'; document.body.append(canvas)
    canvas.onclick = () => { index++; update() }
    const c = canvas.getContext('2d')!
    setInterval(() => { c.save(); view().draw(c); c.restore() }, 300)
  }
  update(); void refresh()
  setInterval(() => { if (Date.now() - at > spec.refreshSeconds * 1000) void refresh(); else update() }, 30_000)
}
