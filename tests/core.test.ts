import assert from 'node:assert/strict'
import * as S from '../src/sky.ts'

const now = new Date('2026-12-31T18:00:00Z')
const m = S.moon(now, 51.5, -0.13)
assert.ok(m.lit >= 0 && m.lit <= 100 && m.name)
assert.equal(S.planets(now, 51.5, -0.13).length, 5)
assert.ok(S.sun(now, 51.5, -0.13).rise! > now.getTime())
assert.equal(S.compass(0), 'N'); assert.equal(S.compass(359), 'N'); assert.equal(S.compass(90), 'E')
// A real ISS element set: every pass must be above the threshold, in order and short.
const tle = `ISS (ZARYA)
1 25544U 98067A   24001.50000000  .00016717  00000-0  30270-3 0  9994
2 25544  51.6416 247.4627 0006703 130.5360 325.0288 15.49815000 30004`
const p = S.passes(tle, new Date('2024-01-01T12:00:00Z'), 51.5, -0.13, 10)
assert.ok(p.length > 0, 'expected a visible pass in ten days')
for (const x of p) assert.ok(x.maxAlt >= 10 && x.end >= x.start && x.end - x.start < 15 * 60e3)
console.log(`PASS sky (${p.length} passes)`)
