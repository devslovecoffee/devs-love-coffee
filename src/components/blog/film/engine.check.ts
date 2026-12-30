// Self-check of the demo engine: `node src/components/blog/film/engine.check.ts`. The fast frame must have the
// statistics of placed crystals, flat and across edges, and the fit must bring the print to the photo.
import assert from 'node:assert/strict'
import { LIN, coat, develop, fit, level, measured, nir, place, sample, stock, table, withSky } from './engine.ts'

const st = stock(0.048, 0.4), t = table(st, 1), W = 240, H = 120 // about 300 crystals in a pixel
const stats = (d: Float32Array, w: number, h: number) => {
  let n = 0, m = 0
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 3; x++) { m += d[y * w + x]; n++ }
  m /= n
  let v = 0, c = 0
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 3; x++) { const a = d[y * w + x] - m; v += a * a; c += a * (d[y * w + x + 1] - m) }
  return [m, Math.sqrt(v / n), c / v]
}
for (const e of [0.02, 0.1, 0.5]) {
  const light = new Float32Array(W * H).fill(e)
  const a = stats(develop(coat(W, H, st, 3), light, 1, 1), W, H), b = stats(sample(t, light, W, H, 1, 5), W, H)
  console.log(`light ${e}: placed mean ${a[0].toFixed(4)} sd ${a[1].toFixed(4)} corr ${a[2].toFixed(3)} | sampled ${b[0].toFixed(4)} ${b[1].toFixed(4)} ${b[2].toFixed(3)}`)
  assert(Math.abs(b[0] / a[0] - 1) < 0.02, 'mean'); assert(Math.abs(b[1] / a[1] - 1) < 0.06, 'spread'); assert(Math.abs(b[2] - a[2]) < 0.04, 'neighbours')
}
// stripes four pixels wide: the column next to an edge
const stripes = Float32Array.from({ length: W * H }, (_, i) => ((i % W) >> 2) % 2 ? 0.7 : 0.02)
const cols = (d: Float32Array) => Array.from({ length: 8 }, (_, c) => { let s = 0, n = 0; for (let y = 2; y < H - 2; y++) for (let x = 8 + c; x < W - 8; x += 8) { s += d[y * W + x]; n++ } return s / n })
const real = cols(develop(coat(W, H, st, 3), stripes, 1, 1)), fixed = cols(sample(t, stripes, W, H, 1, 5)), naive = cols(sample(t, stripes, W, H, 1, 5, true, false))
console.log('edge columns  placed', real.map(v => v.toFixed(3)).join(' '), '\n              fixed ', fixed.map(v => v.toFixed(3)).join(' '), '\n              naive ', naive.map(v => v.toFixed(3)).join(' '))
real.forEach((v, c) => assert(Math.abs(fixed[c] / v - 1) < 0.03, 'edge column ' + c))
assert(Math.abs(naive[0] / real[0] - 1) > 0.1, 'without the light in between, the edge column is off')
// a frame placed strip by strip holds the crystals of one coated whole
const whole = develop(coat(W, 24, st, 3), stripes.subarray(0, W * 24), 1, 1), strips = await place(W, 24, st, 3, stripes.subarray(0, W * 24), 1, 1)
assert(whole.every((v, i) => Math.abs(v - strips.d[i]) < 1e-4), 'strips')
// the fit: a ramp, printed by crystals
const want = Float32Array.from({ length: W * H }, (_, i) => 40 + (i % W) * 170 / W), t0 = performance.now(), r = await fit(W, H, st, 3, want, 6)
console.log('fit: mean difference by pass', r.map(p => p.err.toFixed(2)).join(' '), `(${(performance.now() - t0).toFixed(0)} ms)`)
assert(r[6].err < r[0].err * 0.3 && r[6].err < 3, 'the fit closes in on the photo')
assert(Math.abs(level(r[6].d[W * 60 + 120], st.full) - want[W * 60 + 120]) < 10)
const t1 = performance.now(), big = await place(480, 270, st, 1, new Float32Array(480 * 270).fill(0.18), 1, 1)
console.log(`a 480 by 270 frame: ${(big.crystals / 1e6).toFixed(1)} million crystals in ${(performance.now() - t1).toFixed(0)} ms`)

// the infrared guess: a leaf's green lights up, a blue sky goes dark, grey stays what it is
const guess = (c: number[]) => nir(LIN[c[0]], LIN[c[1]], LIN[c[2]])
assert(guess([90, 140, 50]) > 3 * LIN[140], 'leaf'); assert(guess([100, 150, 230]) < LIN[100] / 3, 'sky'); assert(Math.abs(guess([128, 128, 128]) - LIN[128]) < 1e-3, 'grey')
assert(nir(LIN[90], LIN[140], LIN[50], 0) < LIN[90], 'green that does not grow stays dark')
{
  const leafGreen = [LIN[90], LIN[140], LIN[50]] as const
  assert(Math.abs(measured(LIN[128], LIN[128], LIN[128], 0) - LIN[128]) < 1e-6, 'measured: grey stays grey')
  assert(measured(...leafGreen, 1) > 4 * leafGreen[1], 'measured: a leaf sends over four times its green')
  assert(measured(...leafGreen, 0) < measured(...leafGreen, 1) / 4, 'measured: paint of that green does not')
  const blue: [number, number, number] = [LIN[70], LIN[130], LIN[220]]
  assert(Math.abs(withSky(LIN[128], LIN[128], LIN[128], 0, 0, 0) - LIN[128]) < 1e-6, 'withSky: grey that is no sky stays grey')
  assert(withSky(...blue, 0, 1, 0) < 0.6 * withSky(...blue, 0, 0, 0) && withSky(...blue, 0, 0, 1) < 0.6 * withSky(...blue, 0, 0, 0), 'withSky: sky and water are darker than a wall of their blue')
  assert(withSky(...leafGreen, 1, 0, 0) > 3 * leafGreen[1], 'withSky: a leaf still glows')
}
console.log('ok')
