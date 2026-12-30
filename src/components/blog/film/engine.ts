// A small version of the Film Developer engine, for the demos of the film grain post. The app's engine is Rust and
// a GPU compute shader and develops billions of crystals; this one is the same crystal model on a frame of film
// about a millimetre wide, which a browser can follow crystal by crystal. Black and white film only.

export const COVER = 3 // summed crystal area per unit area of film, all depths together
export const GAIN = 60 // photons a median crystal at the surface expects from full light
export const ATT = 4.2 // light lost with depth in the emulsion
export const TAU = [300, 30, 3, 0.3] // mean wait before a crystal starts developing, by photons caught (0, 1, 2, 3 or more)
export const TAU_G = 0.35 // time for a started grain to convert most of its silver
const END = 1.0754, SWELL = 1.1 * END, DG = 0.75 // a grain ends a little larger than its crystal; density per covered area
const LO = -14, HI = 6, TN = 256 // the tone table's range, in stops of exposure

// ---- random numbers: every cell of the film has its own stream, so a film is its seed
const hash = (a: number) => { a = Math.imul(a ^ (a >>> 16), 0x85ebca6b); a = Math.imul(a ^ (a >>> 13), 0xc2b2ae35); return (a ^ (a >>> 16)) >>> 0 }
export function rng(seed: number) {
  let s = hash(seed) || 1
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}
// the standard normal's quantile (Acklam's approximation)
const A = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239]
const B = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1]
const C = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783]
const D = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416]
export function invNorm(p: number) {
  p = Math.min(1 - 1e-9, Math.max(1e-9, p))
  if (p < 0.02425 || p > 1 - 0.02425) {
    const q = Math.sqrt(-2 * Math.log(p < 0.5 ? p : 1 - p))
    const x = (((((C[0] * q + C[1]) * q + C[2]) * q + C[3]) * q + C[4]) * q + C[5]) / ((((D[0] * q + D[1]) * q + D[2]) * q + D[3]) * q + 1)
    return p < 0.5 ? x : -x
  }
  const q = p - 0.5, r = q * q
  return ((((((A[0] * r + A[1]) * r + A[2]) * r + A[3]) * r + A[4]) * r + A[5]) * q) / (((((B[0] * r + B[1]) * r + B[2]) * r + B[3]) * r + B[4]) * r + 1)
}
function poisson(mean: number, r: () => number) {
  if (mean > 40) return Math.max(0, Math.round(mean + Math.sqrt(mean) * invNorm(r())))
  let k = 0, p = Math.exp(-mean), c = p
  for (const u = r(); u >= c && k < 400; c += p) p *= mean / ++k
  return k
}

// ---- a film stock: crystals of a median radius (in pixels of the frame) and a spread of sizes
export type Stock = { rm: number; sig: number; n: number; full: number }
export function stock(rm: number, sig: number, cover = COVER): Stock {
  // n crystals per pixel cover `cover` times its area; `full` is the density when every one of them has developed
  return { rm, sig, n: cover / (Math.PI * rm * rm * Math.exp(2 * sig * sig)), full: DG * cover * 1.1 * 1.1 }
}

// ---- coating: where every crystal lies, how big it is, and its luck, drawn once. A film is its seed: each pixel
// of the frame has a random stream of its own, so any part of it can be coated alone and holds the same crystals.
export type Film = {
  w: number; h: number; st: Stock; count: number // the frame's size, whatever part of it is coated
  x: Float32Array; y: Float32Array
  r: Float32Array // radius, in pixels
  see: Float32Array // how much of the light it catches: its area, less what the emulsion above it took
  uq: Float32Array // its luck with photons: the same quantile whatever the light, so more light never means fewer photons
  ud: Float32Array // its luck in the developer: how many mean waits it waits
}
const NQ = 4096, sizes = new Map<number, Float32Array>()
// `deep`: how much of the emulsion's depth is coated. `part`: the pixels x0 to x1, y0 to y1 of the frame.
export function coat(w: number, h: number, st: Stock, seed: number, deep = 1, part = [0, 0, w, h]): Film {
  const [x0, y0, x1, y1] = part, pw = x1 - x0, cells = pw * (y1 - y0), counts = new Uint32Array(cells)
  let rel = sizes.get(st.sig)
  if (!rel) sizes.set(st.sig, (rel = Float32Array.from({ length: NQ }, (_, i) => Math.exp(st.sig * invNorm((i + 0.5) / NQ)))))
  let count = 0
  for (let c = 0; c < cells; c++) count += counts[c] = poisson(st.n, rng(seed * 7919 + (y0 + ((c / pw) | 0)) * w + x0 + (c % pw)))
  const f: Film = { w, h, st, count, x: new Float32Array(count), y: new Float32Array(count), r: new Float32Array(count), see: new Float32Array(count), uq: new Float32Array(count), ud: new Float32Array(count) }
  for (let c = 0, k = 0; c < cells; c++) {
    const cx = x0 + (c % pw), cy = y0 + ((c / pw) | 0), r = rng(seed * 7919 + cy * w + cx + 0x9e3779b9)
    for (let n = counts[c]; n > 0; n--, k++) {
      const q = rel[(r() * NQ) | 0]
      f.x[k] = cx + r(); f.y[k] = cy + r(); f.r[k] = st.rm * q
      f.see[k] = q * q * Math.exp(-ATT * deep * r())
      f.uq[k] = r(); f.ud[k] = -Math.log(1 - r())
    }
  }
  return f
}

// how many photons a crystal caught, up to the three that make its latent image stable
export function photons(lam: number, uq: number) {
  if (lam > 30) return 3
  const p0 = Math.exp(-lam), p1 = p0 + p0 * lam, p2 = p1 + p0 * lam * lam / 2
  return +(uq >= p0) + +(uq >= p1) + +(uq >= p2)
}
// how much of its silver a grain has, `since` after it started
export const grown = (since: number) => (since > 0 ? 1 - Math.exp(-since / TAU_G) : 0)
// the light where a crystal lies: between the pixels' centres
function lightAt(light: Float32Array, w: number, h: number, x: number, y: number) {
  const fx = x - 0.5, fy = y - 0.5, x0 = Math.floor(fx), y0 = Math.floor(fy), ax = fx - x0, ay = fy - y0
  const xa = x0 < 0 ? 0 : x0, xb = x0 + 1 >= w ? w - 1 : x0 + 1, ya = (y0 < 0 ? 0 : y0) * w, yb = (y0 + 1 >= h ? h - 1 : y0 + 1) * w
  return (light[ya + xa] * (1 - ax) + light[ya + xb] * ax) * (1 - ay) + (light[yb + xa] * (1 - ax) + light[yb + xb] * ax) * ay
}
// One crystal's story: photons caught, when it starts developing, and its grain's radius at `time`.
export function crystal(f: Film, k: number, light: Float32Array, gain: number, time: number) {
  const ph = photons(lightAt(light, f.w, f.h, f.x[k], f.y[k]) * gain * GAIN * f.see[k], f.uq[k]), start = f.ud[k] * TAU[ph]
  return { ph, start, grain: f.r[k] * SWELL * Math.sqrt(grown(time - start)) }
}

// ---- expose and develop every crystal, and add its silver to the pixels it lies between
export function develop(f: Film, light: Float32Array, gain: number, time: number, d = new Float32Array(f.w * f.h)): Float32Array {
  const { w, h, x, y, r, see, uq, ud } = f, g = gain * GAIN, area = DG * Math.PI * SWELL * SWELL
  for (let k = 0; k < f.count; k++) {
    const fx = x[k] - 0.5, fy = y[k] - 0.5, x0 = Math.floor(fx), y0 = Math.floor(fy), ax = fx - x0, ay = fy - y0
    const xa = x0 < 0 ? 0 : x0, xb = x0 + 1 >= w ? w - 1 : x0 + 1, ya = (y0 < 0 ? 0 : y0) * w, yb = (y0 + 1 >= h ? h - 1 : y0 + 1) * w
    const lam = ((light[ya + xa] * (1 - ax) + light[ya + xb] * ax) * (1 - ay) + (light[yb + xa] * (1 - ax) + light[yb + xb] * ax) * ay) * g * see[k]
    let ph = 3
    if (lam <= 30) { const p0 = Math.exp(-lam), p1 = p0 + p0 * lam, u = uq[k]; ph = +(u >= p0) + +(u >= p1) + +(u >= p1 + p0 * lam * lam / 2) }
    const since = time - ud[k] * TAU[ph]
    if (since <= 0) continue
    const a = area * r[k] * r[k] * (1 - Math.exp(-since / TAU_G))
    // silver past the frame's edge falls off the film
    if (y0 >= 0) { if (x0 >= 0) d[ya + xa] += a * (1 - ax) * (1 - ay); if (x0 + 1 < w) d[ya + xb] += a * ax * (1 - ay) }
    if (y0 + 1 < h) { if (x0 >= 0) d[yb + xa] += a * (1 - ax) * ay; if (x0 + 1 < w) d[yb + xb] += a * ax * ay }
  }
  return d
}

// A whole frame of crystals is more than a browser cares to hold: it is coated, exposed and developed a few rows
// at a time, and only the silver is kept. `pause` is awaited between the strips, so the page stays alive.
export async function place(w: number, h: number, st: Stock, seed: number, light: Float32Array, gain: number, time: number, pause?: (done: number) => Promise<void>) {
  const d = new Float32Array(w * h), rows = Math.max(1, Math.round(4e5 / (st.n * w)))
  let crystals = 0
  for (let y = 0; y < h; y += rows) {
    const f = coat(w, h, st, seed, 1, [0, y, w, Math.min(h, y + rows)])
    develop(f, light, gain, time, d); crystals += f.count
    if (pause) await pause(Math.min(1, (y + rows) / h))
  }
  return { d, crystals }
}

// ---- the tone table: a pixel's mean density and its spread, against exposure, worked out from the crystal model
export type Table = { mu: Float32Array; sd: Float32Array }
const tables = new Map<string, Table>()
export function table(st: Stock, time: number): Table {
  const key = [st.rm, st.sig, st.n, time].join()
  let t = tables.get(key)
  if (t) return t
  t = { mu: new Float32Array(TN), sd: new Float32Array(TN) }
  // what a crystal that caught k photons has grown to by now, on average, and the average of its square: the wait
  // is exponential with mean TAU[k], and the growth after it is 1 - exp(-since / TAU_G)
  const m1 = [0, 0, 0, 0], m2 = [0, 0, 0, 0]
  for (let k = 0; k < 4; k++) {
    const tau = TAU[k], e = Math.exp(-time / tau), i1 = (e - Math.exp(-time / TAU_G)) / (tau * (1 / TAU_G - 1 / tau)), i2 = (e - Math.exp(-2 * time / TAU_G)) / (tau * (2 / TAU_G - 1 / tau))
    m1[k] = 1 - e - i1; m2[k] = 1 - e - 2 * i1 + i2
  }
  // sizes: the lognormal's bell, walked in even steps, which gets its long tail of large crystals right
  const NR = 41, ND = 12, area = DG * Math.PI * SWELL * SWELL * st.rm * st.rm
  for (let j = 0; j < TN; j++) {
    const ex = 2 ** (LO + (HI - LO) * j / (TN - 1)) * GAIN
    let mu = 0, v = 0
    for (let a = 0; a < NR; a++) {
      const zz = -5 + a * 0.25, wt = Math.exp(-zz * zz / 2) / Math.sqrt(2 * Math.PI) * 0.25 / ND, rel = Math.exp(2 * st.sig * zz) // relative area
      for (let b = 0; b < ND; b++) {
        const lam = ex * rel * Math.exp(-ATT * (b + 0.5) / ND), p0 = Math.exp(-lam), p = [p0, p0 * lam, p0 * lam * lam / 2, 0]
        p[3] = Math.max(0, 1 - p[0] - p[1] - p[2])
        for (let k = 0; k < 4; k++) { mu += wt * p[k] * m1[k] * rel; v += wt * p[k] * m2[k] * rel * rel }
      }
    }
    // a pixel's crystals are a Poisson number of independent ones: the variance of their sum is n times the mean square
    t.mu[j] = st.n * area * mu; t.sd[j] = Math.sqrt(st.n * v) * area
  }
  if (tables.size > 80) tables.clear() // a timeline asks for a table per moment
  tables.set(key, t)
  return t
}
export function look(t: Table, e: number, out: number[]) {
  const s = e > 0 ? Math.min(TN - 1.001, Math.max(0, (Math.log2(e) - LO) / (HI - LO) * (TN - 1))) : 0, j = s | 0, f = s - j
  out[0] = t.mu[j] + (t.mu[j + 1] - t.mu[j]) * f; out[1] = t.sd[j] + (t.sd[j + 1] - t.sd[j]) * f
  return out
}
// the light that gives a mean density: the table read backwards
export function lightFor(t: Table, mean: number) {
  let lo = 0, hi = TN - 1
  if (mean <= t.mu[0]) return 2 ** LO
  if (mean >= t.mu[hi]) return 2 ** HI
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (t.mu[m] < mean) lo = m; else hi = m }
  return 2 ** (LO + (HI - LO) * (lo + (mean - t.mu[lo]) / (t.mu[hi] - t.mu[lo])) / (TN - 1))
}

// ---- the fast frame: no crystal is placed. Each pixel's sum is drawn from the statistics of the crystals it would hold.
// `share`: a crystal's silver is shared by the pixels it lies between, so neighbours move together.
// `edges`: the mean is that of the light where the crystals lie, between the pixels' centres, not at the centres.
const noise = new Map<string, Float32Array[]>()
const gamma = (k: number, z: number, u: number) => { const s = k < 1 ? k + 1 : k, c = 1 / (9 * s), v = Math.max(0, 1 - c + z * Math.sqrt(c)); return s * v * v * v * (k < 1 ? Math.pow(u, 1 / k) : 1) }
const POINTS = [[0.112701665, 5 / 18], [0.5, 8 / 18], [0.887298335, 5 / 18]] // Gauss-Legendre
export function sample(t: Table, light: Float32Array, w: number, h: number, gain: number, seed: number, share = true, edges = true): Float32Array {
  const key = [w, h, seed].join()
  let zu = noise.get(key)
  if (!zu) { const r = rng(seed); zu = [Float32Array.from({ length: w * h }, () => invNorm(r())), Float32Array.from({ length: w * h }, r)]; noise.set(key, zu) }
  const [z, u] = zu, mean = new Float32Array(w * h), off = new Float32Array(w * h), out = new Float32Array(w * h), ms = [0, 0]
  for (let i = 0; i < w * h; i++) {
    const [m, s] = look(t, light[i] * gain, ms)
    mean[i] = m; off[i] = m > 0 && s > 0 ? gamma(m * m / (s * s), z[i], u[i]) * s * s / m - m : 0
  }
  // the square between four pixel centres gives each of them a share of what its crystals develop to
  for (let j = 0; j <= h; j++) for (let i = 0; i <= w; i++) {
    const xa = i ? i - 1 : 0, xb = i < w ? i : w - 1, ya = (j ? j - 1 : 0) * w, yb = (j < h ? j : h - 1) * w, at = [ya + xa, ya + xb, yb + xa, yb + xb]
    const sh = [0, 0, 0, 0], lo = Math.min(light[at[0]], light[at[1]], light[at[2]], light[at[3]]), hi = Math.max(light[at[0]], light[at[1]], light[at[2]], light[at[3]])
    // where the four corners are within a third of a stop the two ways agree, and the cheap one will do
    if (edges && hi > lo * 1.26) {
      for (const [b, wb] of POINTS) for (const [a, wa] of POINTS) {
        const tt = [(1 - a) * (1 - b), a * (1 - b), (1 - a) * b, a * b]
        const m = look(t, (light[at[0]] * tt[0] + light[at[1]] * tt[1] + light[at[2]] * tt[2] + light[at[3]] * tt[3]) * gain, ms)[0] * wa * wb
        for (let c = 0; c < 4; c++) sh[c] += m * tt[c]
      }
    } else {
      // the means themselves, spread as a crystal's silver is: right in flat tones, wrong across an edge
      const near = [1 / 9, 1 / 18, 1 / 18, 1 / 36]
      for (let c = 0; c < 4; c++) for (let k = 0; k < 4; k++) sh[c] += mean[at[k]] * near[c ^ k]
    }
    if (j > 0 && i > 0) out[at[0]] += sh[0]
    if (j > 0 && i < w) out[at[1]] += sh[1]
    if (j < h && i > 0) out[at[2]] += sh[2]
    if (j < h && i < w) out[at[3]] += sh[3]
  }
  // two taps each way: their overlap between neighbours is that of a crystal's shared silver
  const S = [0.7886751, 0.2113249]
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, x1 = x + 1 < w ? 1 : 0, y1 = y + 1 < h ? w : 0
    out[i] += share ? S[0] * S[0] * off[i] + S[1] * S[0] * off[i + x1] + S[0] * S[1] * off[i + y1] + S[1] * S[1] * off[i + x1 + y1] : off[i] * 2 / 3
    const edge = (x === 0 || x === w - 1 ? 0.875 : 1) * (y === 0 || y === h - 1 ? 0.875 : 1)
    out[i] = Math.max(0, out[i]) * edge
  }
  return out
}

// ---- the scanner's lens: a slight softening
export function soften(a: Float32Array, w: number, h: number) {
  const t = new Float32Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; t[i] = (a[x ? i - 1 : i] + 6 * a[i] + a[x + 1 < w ? i + 1 : i]) / 8 }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; a[i] = (t[y ? i - w : i] + 6 * t[i] + t[y + 1 < h ? i + w : i]) / 8 }
  return a
}

// ---- the print: the negative's density through paper of a contrast grade
const GRADE = 2.5, K = 3 + GRADE * 1.15, sig = (t: number) => 1 / (1 + Math.exp(-K * (t - 0.5))), S0 = sig(0), S1 = sig(1)
// density, as a share of the film's fullest, to a print level of 0 to 255: a dense negative prints light
export const paper = (rel: number) => 255 * (0.03 + 0.95 * Math.min(1, Math.max(0, (sig((rel - 0.06) / 0.86) - S0) / (S1 - S0))))
// and the density that prints as a level
export function densityFor(level: number, full: number) {
  const sv = S0 + Math.min(0.998, Math.max(0.002, (level / 255 - 0.03) / 0.95)) * (S1 - S0)
  return Math.max(0, ((0.5 - Math.log(1 / sv - 1) / K) * 0.86 + 0.06) * full)
}
const LUT = Uint8Array.from({ length: 1024 }, (_, i) => Math.round(paper(i / 1023 * 1.3)))
// the negative on a light table: dense is dark
const NEG = Uint8Array.from({ length: 1024 }, (_, i) => Math.round(255 * Math.exp(-2.3026 * (i / 1023 * 1.3) * 1.9) ** (1 / 2.2)))
export function toPixels(d: Float32Array, full: number, px: Uint8ClampedArray, negative = false) {
  const lut = negative ? NEG : LUT, k = 1023 / 1.3 / full
  for (let i = 0; i < d.length; i++) {
    const v = lut[Math.min(1023, (d[i] * k) | 0)]
    px[i * 4] = negative ? v * 0.92 + 8 : v; px[i * 4 + 1] = negative ? v * 0.93 + 8 : v; px[i * 4 + 2] = negative ? v * 0.9 + 9 : v * 0.985; px[i * 4 + 3] = 255
  }
}
export const level = (d: number, full: number) => LUT[Math.min(1023, (d * 1023 / 1.3 / full) | 0)]

// ---- the fit: the light that makes these crystals print as the photo. Each pass develops every crystal, compares
// with the photo, and moves the mean density asked of each pixel by the difference. `seen` gets every pass.
export type Pass = { light: Float32Array; d: Float32Array; err: number }
export async function fit(w: number, h: number, st: Stock, seed: number, want: ArrayLike<number>, passes: number, seen?: (p: Pass, i: number) => Promise<void>): Promise<Pass[]> {
  const n = w * h, t = table(st, 1), goal = Float32Array.from({ length: n }, (_, i) => densityFor(want[i], st.full)), mean = goal.slice(), out: Pass[] = []
  for (let p = 0; p <= passes; p++) {
    const light = Float32Array.from(mean, m => lightFor(t, m)), d = soften((await place(w, h, st, seed, light, 1, 1)).d, w, h)
    let err = 0
    for (let i = 0; i < n; i++) err += Math.abs(level(d[i], st.full) - want[i])
    out.push({ light, d, err: err / n })
    if (seen) await seen(out[p], p)
    if (p < passes) for (let i = 0; i < n; i++) mean[i] = Math.min(t.mu[TN - 1], Math.max(t.mu[0], mean[i] + goal[i] - d[i]))
  }
  return out
}

// ---- infrared: a photo holds none, so it is guessed from the colour (linear red, green, blue)
// most things carry on as their spectrum runs from green to red: a blue sky falls to nearly nothing
export const slope = (r: number, g: number) => r * Math.min(1.4, Math.max(0.05, ((r + 0.01) / (g + 0.01)) ** 3))
// how much a colour is a leaf's: green standing over both red and blue
export const leaf = (r: number, g: number, b: number) => Math.min(1, Math.max(0, ((g - Math.max(r, b)) / (r + g + b + 1e-4) - 0.03) / 0.12))
// a leaf reflects about four times its green just past red; `grows` is how much of the pixel is a plant at all
export function nir(r: number, g: number, b: number, grows = 1) { const on = slope(r, g); return on + leaf(r, g, b) * grows * (4 * g - on) }
// The guess once it was measured against real infrared: two rules, in stops over the pixel's green, one for plants
// and one for everything else. `grows` says how much of the pixel is a plant.
const over = (c: number, g: number) => Math.min(2, Math.max(-2, Math.log2((c + 0.01) / (g + 0.01))))
export function measured(r: number, g: number, b: number, grows: number) {
  const red = over(r, g), blue = over(b, g)
  const other = 0.89 * red - 0.3 * blue, plant = 1.92 + 0.15 * red - 0.32 * blue + 0.34 * leaf(r, g, b)
  return Math.max(0, (g + 0.01) * 2 ** (other + grows * (plant - other)) - 0.01)
}
// The app's guess now: sky and water send close to a stop less than their colour says, and the other numbers are
// fitted again beside them.
export function withSky(r: number, g: number, b: number, grows: number, sky: number, water: number) {
  const red = over(r, g), blue = over(b, g)
  const other = 0.69 * red - 0.1 * blue - 0.92 * sky - 0.82 * water * (1 - sky), plant = 1.59 + 0.09 * red - 0.23 * blue + 0.42 * leaf(r, g, b)
  return Math.max(0, (g + 0.01) * 2 ** (other + grows * (plant - other)) - 0.01)
}
export const LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 })

// ---- the photo as light: linear, as black and white film sees colours
export function toLight(px: Uint8ClampedArray) {
  return Float32Array.from({ length: px.length / 4 }, (_, i) => (0.24 * LIN[px[i * 4]] + 0.46 * LIN[px[i * 4 + 1]] + 0.3 * LIN[px[i * 4 + 2]]) * 1.05)
}
export const encode = (c: number) => 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.min(1, c) ** (1 / 2.4) - 0.055)
