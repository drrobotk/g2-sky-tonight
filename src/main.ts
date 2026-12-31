import { circle, disc, HI, LOW, MID, text, box, line, type C } from './draw.ts'
import { getJson, getText } from './host.ts'
import { run, type Screen } from './shell.ts'
import * as S from './sky.ts'

type Data = { tle: string; kp: { t: string; kp: number }[] }
const hm = (t: number | null) => (t ? new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '--')
const date = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
const day = (t: number) => new Date(t).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })

/** The lit part of the moon: right side when waxing (northern hemisphere), mirrored south of the equator. */
function moonDisc(c: C, x: number, y: number, r: number, angle: number, south: boolean) {
  c.save(); c.translate(x, y); if (south) c.scale(-1, 1)
  disc(c, 0, 0, r, '#000')
  const k = Math.cos((angle * Math.PI) / 180), waxing = angle < 180
  if (!waxing) c.scale(-1, 1)
  c.beginPath(); c.arc(0, 0, r, -Math.PI / 2, Math.PI / 2)
  c.ellipse(0, 0, Math.abs(k) * r, r, 0, Math.PI / 2, -Math.PI / 2, k > 0)
  c.fillStyle = HI; c.fill()
  c.restore(); circle(c, x, y, r, LOW, 2)
}
function kpNow(kp: Data['kp'], now: Date) {
  const past = kp.filter((k) => Date.parse(k.t) <= now.getTime())
  return past.length ? past[past.length - 1].kp : null
}

let cache: { key: string; passes: S.Pass[] } = { key: '', passes: [] }

run<Data>({
  id: 'skytonight', title: 'Sky Tonight',
  about: 'Moon, planets, space station passes and aurora activity for where you are.',
  credits: 'Positions: astronomy-engine and satellite.js, computed on your phone. Station orbit: CelesTrak. Kp index: NOAA SWPC.',
  usesLocation: true, refreshSeconds: 3600,
  load: async () => {
    const [tle, kp] = await Promise.allSettled([
      getText('https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=tle'),
      getJson('https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json'),
    ])
    const rows: any[] = kp.status === 'fulfilled' ? kp.value : []
    // NOAA has served both arrays and objects here.
    const parsed = rows.map((r) => ({ t: String(r.time_tag ?? r[0]).replace(' ', 'T').replace(/Z?$/, 'Z'), kp: Number(r.kp ?? r[1]) })).filter((r) => Number.isFinite(r.kp) && !Number.isNaN(Date.parse(r.t)))
    // The sky itself needs no network, so a failed download only empties its own page.
    return { tle: tle.status === 'fulfilled' && tle.value.includes('\n2 ') ? tle.value : '', kp: parsed }
  },
  screens: (d, place, now): Screen[] => {
    const { lat, lon } = place
    const m = S.moon(now, lat, lon), s = S.sun(now, lat, lon), ps = S.planets(now, lat, lon)
    const key = `${d.tle}|${lat}|${lon}|${Math.floor(now.getTime() / 600e3)}`
    if (key !== cache.key) cache = { key, passes: d.tle ? S.passes(d.tle, now, lat, lon, 15) : [] }
    const iss = cache.passes.filter((p) => p.end > now.getTime())
    const up = ps.filter((p) => p.up)
    const issLine = !d.tle ? 'no orbit data' : iss.length ? `${date(iss[0].start)} ${hm(iss[0].start)}, ${iss[0].from} to ${iss[0].to}` : 'none in 15 days'
    const rows: [string, string][] = [
      ['Sunset', hm(s.set)], ['Fully dark', s.dark && s.set && s.dark - s.set < 6 * 3600e3 + 86400e3 ? hm(s.dark) : 'not tonight'],
      ['Planets', up.length ? up.map((p) => p.name).join(', ') : 'none well placed'], ['Station', issLine],
    ]
    const tonight: Screen = {
      name: 'Tonight', plain: [`Moon: ${m.name}, ${m.lit}% lit`, ...rows.map(([a, b]) => `${a}: ${b}`)].join('\n'),
      draw: (c) => {
        moonDisc(c, 72, 128, 52, m.angle, lat < 0); text(c, `${m.lit}%`, 72, 208, 30, HI, 'center'); text(c, m.name, 72, 240, 16, MID, 'center', 145)
        rows.forEach(([a, b], i) => { text(c, a, 160, 68 + i * 52, 19, MID); text(c, b, 160, 92 + i * 52, 25, HI, 'left', 405) })
      },
    }
    const moonRows = [`Rises ${hm(m.rise)}   sets ${hm(m.set)}`, m.alt > 0 ? `Now ${m.alt}° up, ${m.dir}` : 'Now below the horizon', `Full moon ${m.full ? day(m.full) : '--'}`, `New moon ${m.fresh ? day(m.fresh) : '--'}`]
    const moonPage: Screen = {
      name: 'Moon', plain: [`${m.name}, ${m.lit}% lit`, ...moonRows].join('\n'),
      draw: (c) => { moonDisc(c, 120, 156, 92, m.angle, lat < 0); text(c, m.name, 240, 76, 32, HI, 'left', 325, 800); text(c, `${m.lit}% lit`, 240, 112, 26, MID); moonRows.forEach((r, i) => text(c, r, 240, 154 + i * 32, 23, HI, 'left', 325)) },
    }
    const planetPage: Screen = {
      name: 'Planets', plain: ps.map((p) => (p.up ? `${p.name}: best ${hm(p.best)}, ${p.alt}° up in the ${p.dir}, mag ${p.mag}` : `${p.name}: not well placed`)).join('\n'),
      draw: (c) => {
        ;['', 'BEST', 'WHERE', 'HEIGHT'].forEach((h, i) => text(c, h, [16, 230, 350, 470][i], 56, 17, MID))
        ps.forEach((p, i) => {
          const y = 90 + i * 37, col = p.up ? HI : LOW
          disc(c, 24, y, p.up ? Math.max(3, 7 - p.mag) : 3, col); text(c, p.name, 46, y, 26, col)
          if (p.up) { text(c, hm(p.best), 230, y, 26, col); text(c, p.dir, 350, y, 26, col); text(c, `${p.alt}°`, 470, y, 26, col) } else text(c, 'not tonight', 230, y, 22, col)
        })
      },
    }
    const issPage: Screen = {
      name: 'Space station', plain: !d.tle ? 'No orbit data. Refresh when online.' : iss.length ? iss.map((p) => `${day(p.start)} ${hm(p.start)}-${hm(p.end)}: ${p.from} to ${p.to}, ${p.maxAlt}° high`).join('\n') : 'No visible passes in the next 15 days.',
      draw: (c) => {
        if (!iss.length) { text(c, d.tle ? 'No visible passes in 15 days' : 'No orbit data yet', 288, 150, 27, MID, 'center'); return }
        iss.slice(0, 4).forEach((p, i) => {
          const y = 66 + i * 50
          text(c, day(p.start), 12, y, 22, i ? MID : HI); text(c, hm(p.start), 182, y, 28, HI, 'left', 105, 800)
          text(c, `${p.from} to ${p.to}`, 292, y, 24, HI, 'left', 130); line(c, 430, y + 9, 510, y + 9, LOW, 2); box(c, 430, y - 7, (80 * p.maxAlt) / 90, 14, i ? MID : HI); text(c, `${p.maxAlt}°`, 564, y, 20, MID, 'right')
        })
      },
    }
    const nowKp = kpNow(d.kp, now)
    const ahead = d.kp.filter((k) => Date.parse(k.t) > now.getTime() - 3 * 3600e3).slice(0, 16)
    const peak = ahead.length ? Math.max(...ahead.map((k) => k.kp)) : null
    // Rough rule of thumb: the Kp needed falls as you go north or south from the equator.
    const need = Math.max(2, Math.min(9, Math.round((66 - Math.abs(lat)) / 2 + 1)))
    const verdict = peak === null ? 'No forecast data' : peak >= need ? 'Aurora possible if dark and clear' : 'Aurora unlikely here'
    const aurora: Screen = {
      name: 'Aurora', plain: `Kp now ${nowKp?.toFixed(1) ?? '--'}, peak ahead ${peak?.toFixed(1) ?? '--'}. ${verdict} (roughly Kp ${need} needed).`,
      draw: (c) => {
        text(c, `Kp ${nowKp?.toFixed(1) ?? '--'}`, 12, 66, 34, HI, 'left', 180, 800); text(c, verdict, 564, 66, 22, HI, 'right', 370)
        const base = 236, unit = 15
        line(c, 12, base - need * unit, 564, base - need * unit, MID, 1)
        ahead.forEach((k, i) => box(c, 16 + i * 34, base - Math.max(3, k.kp * unit), 26, Math.max(3, k.kp * unit), k.kp >= need ? HI : LOW))
        text(c, 'now', 16, 254, 17, MID); text(c, 'next 2 days, 3-hour steps', 564, 254, 17, MID, 'right')
      },
    }
    return [tonight, moonPage, planetPage, issPage, aurora]
  },
})
