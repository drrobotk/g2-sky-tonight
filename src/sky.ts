import * as A from 'astronomy-engine'
import * as sat from 'satellite.js'

export type Planet = { name: string; up: boolean; best: number; alt: number; dir: string; mag: number }
export type Pass = { start: number; end: number; peak: number; maxAlt: number; from: string; to: string }
export const PLANETS = ['Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn'] as const
export const compass = (az: number) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round((((az % 360) + 360) % 360) / 45) % 8]

function position(body: A.Body, t: Date, obs: A.Observer) {
  const eq = A.Equator(body, t, obs, true, true)
  return A.Horizon(t, obs, eq.ra, eq.dec, 'normal')
}
const sunAlt = (t: Date, obs: A.Observer) => position(A.Body.Sun, t, obs).altitude

export function sun(now: Date, lat: number, lon: number) {
  const obs = new A.Observer(lat, lon, 0)
  const ev = (dir: number, angle?: number) => (angle === undefined ? A.SearchRiseSet(A.Body.Sun, obs, dir, now, 2) : A.SearchAltitude(A.Body.Sun, obs, dir, now, 2, angle))?.date.getTime() ?? null
  return { set: ev(-1), rise: ev(1), dark: ev(-1, -18), alt: sunAlt(now, obs) }
}
export function moon(now: Date, lat: number, lon: number) {
  const obs = new A.Observer(lat, lon, 0), angle = A.MoonPhase(now), pos = position(A.Body.Moon, now, obs)
  const names = ['New moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full moon', 'Waning gibbous', 'Last quarter', 'Waning crescent']
  const when = (d: A.AstroTime | null) => d?.date.getTime() ?? null
  return {
    angle, name: names[Math.round(angle / 45) % 8], lit: Math.round(A.Illumination(A.Body.Moon, now).phase_fraction * 100),
    alt: Math.round(pos.altitude), dir: compass(pos.azimuth),
    rise: when(A.SearchRiseSet(A.Body.Moon, obs, 1, now, 2)), set: when(A.SearchRiseSet(A.Body.Moon, obs, -1, now, 2)),
    full: when(A.SearchMoonPhase(180, now, 40)), fresh: when(A.SearchMoonPhase(0, now, 40)),
  }
}
/** Best time for each planet in the coming night: highest while the sun is 6 degrees or more below the horizon. */
export function planets(now: Date, lat: number, lon: number): Planet[] {
  const obs = new A.Observer(lat, lon, 0), times: Date[] = []
  for (let t = now.getTime(); t < now.getTime() + 24 * 3600e3; t += 15 * 60e3) {
    const d = new Date(t)
    if (sunAlt(d, obs) < -6) times.push(d)
    else if (times.length) break // only the first dark spell
  }
  return PLANETS.map((name) => {
    let best = { t: 0, alt: -90, az: 0 }
    for (const d of times) { const p = position(A.Body[name], d, obs); if (p.altitude > best.alt) best = { t: d.getTime(), alt: p.altitude, az: p.azimuth } }
    const up = best.alt >= 8 && A.AngleFromSun(A.Body[name], now) >= 10
    return { name, up, best: best.t, alt: Math.round(best.alt), dir: compass(best.az), mag: Math.round(A.Illumination(A.Body[name], now).mag * 10) / 10 }
  })
}
/** Visible space station passes: above 10 degrees, station in sunlight, observer in darkness. */
export function passes(tle: string, now: Date, lat: number, lon: number, days = 5, max = 4): Pass[] {
  const lines = tle.trim().split('\n').map((l) => l.trim())
  const rec = sat.twoline2satrec(lines[lines.length - 2], lines[lines.length - 1])
  const obs = new A.Observer(lat, lon, 0), gd = { latitude: sat.degreesToRadians(lat), longitude: sat.degreesToRadians(lon), height: 0 }
  const out: Pass[] = []
  let cur: Pass | null = null
  for (let t = now.getTime(); t < now.getTime() + days * 86400e3 && out.length < max; t += 20e3) {
    const d = new Date(t), pv = sat.propagate(rec, d)
    if (!pv || !pv.position || typeof pv.position === 'boolean') continue
    const look = sat.ecfToLookAngles(gd, sat.eciToEcf(pv.position, sat.gstime(d)))
    const alt = ((look.elevation * 180) / Math.PI), dir = compass(((look.azimuth * 180) / Math.PI))
    let seen = alt >= 10 && sunAlt(d, obs) < -6
    if (seen) {
      // Sunlit unless inside the cylinder of Earth's shadow.
      const s = A.GeoVector(A.Body.Sun, d, false), eq = A.RotateVector(A.Rotation_EQJ_EQD(d), s), n = Math.hypot(eq.x, eq.y, eq.z)
      const u = [eq.x / n, eq.y / n, eq.z / n], p = pv.position, along = p.x * u[0] + p.y * u[1] + p.z * u[2]
      seen = along > 0 || Math.hypot(p.x - along * u[0], p.y - along * u[1], p.z - along * u[2]) > 6378
    }
    if (seen) {
      if (!cur) cur = { start: t, end: t, peak: t, maxAlt: alt, from: dir, to: dir }
      cur.end = t; cur.to = dir
      if (alt > cur.maxAlt) { cur.maxAlt = alt; cur.peak = t }
    } else if (cur) { out.push({ ...cur, maxAlt: Math.round(cur.maxAlt) }); cur = null }
  }
  return out
}
