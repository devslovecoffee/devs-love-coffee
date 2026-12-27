// The demos of the film grain post, and of the infrared one after it. Each <figure class="film-demo" data-demo="name"> on the page gets the demo of
// that name once it scrolls near the view. They share one photo, one film stock and the controls below.
import * as E from './engine'

const SRC = '/blog/film-grain-is-not-noise/photo.jpg'
const SMALL = innerWidth < 640
const ST = E.stock(0.048, 0.4) // the photo's film: about 300 crystals in a pixel
const COARSE = E.stock(0.068, 0.4) // the fit's: about 150, so its grain shows on a small picture

// ---- small things
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => { const e = document.createElement(tag); e.className = cls; e.textContent = text; return e }
const signed = (v: number, unit: string) => (v ? (v > 0 ? '+' : '−') + Math.abs(v).toFixed(Math.abs(v) % 1 ? 1 : 0) + ' ' + unit + (Math.abs(v) === 1 ? '' : 's') : 'Normal')
const pause = () => new Promise<void>(r => setTimeout(r))
const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim()
const ink = () => ({ fg: css('--color-primary') || '#000', dim: css('--color-secondary') || '#667', hi: css('--color-highlight') || '#f96f62' })

// ---- the photo, as the light it was
type Photo = { w: number; h: number; light: Float32Array; grey: Float32Array }
let image: Promise<HTMLImageElement> | null = null
const photos = new Map<number, Promise<Photo>>()
function photo(w = SMALL ? 320 : 480): Promise<Photo> {
  image ??= new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => no(new Error('The photo for the demos did not load: ' + SRC)); im.src = SRC })
  if (!photos.has(w)) photos.set(w, image.then(im => {
    const h = Math.round(w * im.height / im.width / 2) * 2, c = el('canvas'), x = c.getContext('2d', { willReadFrequently: true })!
    c.width = w; c.height = h; x.drawImage(im, 0, 0, w, h)
    const light = E.toLight(x.getImageData(0, 0, w, h).data)
    return { w, h, light, grey: Float32Array.from(light, v => E.encode(v / 1.05)) }
  }))
  return photos.get(w)!
}

// ---- pictures of the simulation's size, drawn scaled into the figure
type Bitmap = { cv: HTMLCanvasElement; ctx: CanvasRenderingContext2D; img: ImageData }
function bitmap(w: number, h: number): Bitmap { const cv = el('canvas'); cv.width = w; cv.height = h; const ctx = cv.getContext('2d')!; return { cv, ctx, img: ctx.createImageData(w, h) } }
function film(b: Bitmap, d: Float32Array, full: number, negative = false) { E.toPixels(d, full, b.img.data, negative); b.ctx.putImageData(b.img, 0, 0); return b.cv }
function greys(b: Bitmap, v: ArrayLike<number>) { const p = b.img.data; for (let i = 0; i < v.length; i++) { p[i * 4] = p[i * 4 + 1] = p[i * 4 + 2] = v[i]; p[i * 4 + 3] = 255 } b.ctx.putImageData(b.img, 0, 0); return b.cv }

// ---- a figure's canvas and its controls
function canvas(fig: HTMLElement, aspect: number) {
  const cv = el('canvas')
  cv.style.aspectRatio = String(aspect)
  fig.querySelector('.film-demo__stage')!.append(cv)
  return cv
}
function sized(cv: HTMLCanvasElement) {
  const dpr = Math.min(2, devicePixelRatio || 1), w = Math.max(1, Math.round(cv.clientWidth * dpr)), h = Math.max(1, Math.round(cv.clientHeight * dpr))
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h }
  const ctx = cv.getContext('2d')!
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.imageSmoothingQuality = 'high'
  return { ctx, w, h, dpr }
}
type Control =
  | { slider: string; label: string; min: number; max: number; step: number; value: number; say: (v: number) => string }
  | { choice: string; label: string; options: [string, string][]; value: string }
  | { button: string; label: string; press: () => void }
function controls(fig: HTMLElement, list: Control[], changed: (id: string) => void) {
  const box = fig.querySelector('.film-demo__controls')!, v: Record<string, number> = {}, c: Record<string, string> = {}, set: Record<string, (x: number) => void> = {}
  const buttons = el('div', 'film-demo__buttons')
  for (const k of list) {
    if ('slider' in k) {
      const row = el('label', 'film-demo__row'), name = el('span', 'film-demo__name', k.label), out = el('output', 'film-demo__value', k.say(k.value)), input = el('input')
      Object.assign(input, { type: 'range', min: String(k.min), max: String(k.max), step: String(k.step), value: String(k.value) })
      v[k.slider] = k.value
      set[k.slider] = x => { v[k.slider] = x; input.value = String(x); out.textContent = k.say(x) }
      input.addEventListener('input', () => { v[k.slider] = +input.value; out.textContent = k.say(+input.value); changed(k.slider) })
      row.append(name, out, input); box.append(row)
    } else if ('choice' in k) {
      const row = el('div', 'film-demo__row'), name = el('span', 'film-demo__name', k.label), seg = el('div', 'film-demo__seg')
      seg.setAttribute('role', 'radiogroup'); seg.setAttribute('aria-label', k.label)
      c[k.choice] = k.value
      for (const [value, text] of k.options) {
        const b = el('button', '', text)
        b.type = 'button'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(value === k.value))
        b.addEventListener('click', () => { c[k.choice] = value; seg.querySelectorAll('button').forEach(o => o.setAttribute('aria-checked', String(o === b))); changed(k.choice) })
        seg.append(b)
      }
      row.append(name, seg); box.append(row)
    } else {
      const b = el('button', 'film-demo__button', k.label)
      b.type = 'button'; b.addEventListener('click', k.press); buttons.append(b)
    }
  }
  if (buttons.children.length) box.append(buttons)
  return { v, c, set }
}
// drawn again when the figure changes size or the page its theme, and at most once a frame
const all = new Set<() => void>()
function live(fig: HTMLElement, draw: () => void) {
  let queued = false
  const again = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; draw() }) } }
  new ResizeObserver(again).observe(fig.querySelector('.film-demo__stage')!)
  all.add(again)
  return again
}
// a label on a picture
function tag(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, dpr: number, right = false) {
  ctx.font = `600 ${11.5 * dpr}px 'DM Sans', system-ui, sans-serif`
  const w = ctx.measureText(text).width + 14 * dpr, h = 20 * dpr, l = right ? x - w : x
  ctx.fillStyle = 'rgba(0,0,0,.62)'; ctx.beginPath(); ctx.roundRect(l, y, w, h, h / 2); ctx.fill()
  ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillText(text, l + 7 * dpr, y + h / 2 + 0.5 * dpr)
}
// two pictures and a line between them to drag
function splitter(cv: HTMLCanvasElement, again: () => void) {
  let at = 0.5, held = false
  const to = (e: PointerEvent) => { const r = cv.getBoundingClientRect(); at = Math.min(0.98, Math.max(0.02, (e.clientX - r.left) / r.width)); again() }
  cv.style.touchAction = 'pan-y'; cv.style.cursor = 'ew-resize'
  cv.addEventListener('pointerdown', e => { held = true; cv.setPointerCapture(e.pointerId); to(e) })
  cv.addEventListener('pointermove', e => { if (held) to(e) })
  cv.addEventListener('pointerup', () => { held = false }); cv.addEventListener('pointercancel', () => { held = false })
  return (ctx: CanvasRenderingContext2D, w: number, h: number, dpr: number, left: CanvasImageSource, right: CanvasImageSource, names: [string, string]) => {
    const x = Math.round(at * w)
    ctx.drawImage(left, 0, 0, w, h)
    ctx.save(); ctx.beginPath(); ctx.rect(x, 0, w - x, h); ctx.clip(); ctx.drawImage(right, 0, 0, w, h); ctx.restore()
    ctx.fillStyle = '#fff'; ctx.fillRect(x - dpr, 0, 2 * dpr, h)
    ctx.beginPath(); ctx.arc(x, h / 2, 13 * dpr, 0, 7); ctx.fill()
    ctx.fillStyle = 'rgba(0,0,0,.6)'
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(x + s * 9 * dpr, h / 2); ctx.lineTo(x + s * 3.5 * dpr, h / 2 - 5 * dpr); ctx.lineTo(x + s * 3.5 * dpr, h / 2 + 5 * dpr); ctx.fill() }
    if (x > 110 * dpr) tag(ctx, names[0], 10 * dpr, 10 * dpr, dpr)
    if (w - x > 110 * dpr) tag(ctx, names[1], w - 10 * dpr, 10 * dpr, dpr, true)
  }
}
// a plot's frame: where a value lands, and its axes' names
function plot(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, dpr: number, xr: [number, number], yr: [number, number], xname: string, yname: string) {
  const c = ink()
  ctx.strokeStyle = c.dim; ctx.globalAlpha = 0.5; ctx.lineWidth = dpr; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + h); ctx.lineTo(x + w, y + h); ctx.stroke(); ctx.globalAlpha = 1
  ctx.fillStyle = c.dim; ctx.font = `${11.5 * dpr}px 'DM Sans', system-ui, sans-serif`; ctx.textBaseline = 'top'; ctx.textAlign = 'right'; ctx.fillText(xname, x + w, y + h + 6 * dpr)
  ctx.save(); ctx.translate(x - 8 * dpr, y); ctx.rotate(-Math.PI / 2); ctx.textBaseline = 'bottom'; ctx.fillText(yname, 0, 0); ctx.restore()
  return { X: (v: number) => x + (v - xr[0]) / (xr[1] - xr[0]) * w, Y: (v: number) => y + h - (v - yr[0]) / (yr[1] - yr[0]) * h, c }
}
function legend(ctx: CanvasRenderingContext2D, items: [string, string][], x: number, y: number, dpr: number) {
  ctx.font = `${11.5 * dpr}px 'DM Sans', system-ui, sans-serif`; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'
  for (const [color, text] of items) {
    ctx.fillStyle = color; ctx.fillRect(x, y - 1.5 * dpr, 14 * dpr, 3 * dpr)
    ctx.fillStyle = ink().fg; ctx.fillText(text, x + 20 * dpr, y)
    y += 17 * dpr
  }
}

// noise as a grain plate would hold it: one grey value per pixel around the middle, a little soft
const plates = new Map<string, Float32Array>()
function plate(w: number, h: number) {
  const key = w + 'x' + h
  if (!plates.has(key)) {
    const r = E.rng(11), a = Float32Array.from({ length: w * h }, () => E.invNorm(r())), b = new Float32Array(w * h)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; b[i] = (a[x ? i - 1 : i] + 2 * a[i] + a[x + 1 < w ? i + 1 : i] + a[y ? i - w : i] + 2 * a[i] + a[y + 1 < h ? i + w : i]) / 8 }
    plates.set(key, b.map(v => v * 0.9)) // back to a spread of about a half
  }
  return plates.get(key)!
}
const BLEND: Record<string, (a: number, b: number) => number> = {
  overlay: (a, b) => (a < 0.5 ? 2 * a * b : 1 - 2 * (1 - a) * (1 - b)),
  soft: (a, b) => (1 - 2 * b) * a * a + 2 * b * a,
  normal: (a, b) => a + b - 0.5,
}
// the film's tones without its grain: what its crystals average to
const clean = (st: E.Stock, time: number, light: Float32Array, w: number, h: number, gain: number) => {
  const t = E.table(st, time)
  return E.soften(E.sample({ mu: t.mu, sd: new Float32Array(t.sd.length) }, light, w, h, gain, 1), w, h)
}
// noise laid over those tones with a blend mode, as print levels
function overlaid(st: E.Stock, time: number, light: Float32Array, w: number, h: number, gain: number, amount: number, mode: string) {
  const d = clean(st, time, light, w, h, gain), n = plate(w, h), mix = BLEND[mode]
  return Float32Array.from(d, (v, i) => 255 * Math.min(1, Math.max(0, mix(E.level(v, st.full) / 255, 0.5 + 0.25 * amount * Math.max(-2, Math.min(2, n[i]))))))
}
const sampled = (st: E.Stock, time: number, light: Float32Array, w: number, h: number, gain: number, seed = 1, share = true, edges = true) =>
  E.soften(E.sample(E.table(st, time), light, w, h, gain, seed, share, edges), w, h)
const minutes = (push: number) => (8 * 1.5 ** push).toFixed(1) + ' min'

// ---- the infrared post: a photo in colour, as linear light, with the infrared guessed from it
type Color = { w: number; h: number; src: HTMLCanvasElement; r: Float32Array; g: Float32Array; b: Float32Array; ir: Float32Array }
function colored(im: CanvasImageSource, iw: number, ih: number, w = SMALL ? 320 : 480): Color {
  const h = Math.round(w * ih / iw / 2) * 2, src = el('canvas'), x = src.getContext('2d', { willReadFrequently: true })!
  src.width = w; src.height = h; x.drawImage(im, 0, 0, w, h)
  const px = x.getImageData(0, 0, w, h).data, n = w * h, c: Color = { w, h, src, r: new Float32Array(n), g: new Float32Array(n), b: new Float32Array(n), ir: new Float32Array(n) }
  for (let i = 0; i < n; i++) { const r = c.r[i] = E.LIN[px[i * 4]], g = c.g[i] = E.LIN[px[i * 4 + 1]], b = c.b[i] = E.LIN[px[i * 4 + 2]]; c.ir[i] = E.nir(r, g, b) }
  return c
}
const DIR = '/blog/infrared-film-without-infrared/'
const picture = (src: string) => new Promise<HTMLImageElement>((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => no(new Error('A picture for the demos did not load: ' + src)); im.src = src })
let tree: Promise<Color> | null = null
const treePhoto = () => (tree ??= picture(DIR + 'tree.jpg').then(im => colored(im, im.naturalWidth, im.naturalHeight)))
// Four photos with green things that are no plants. Beside each lie two grey pictures from the app, which does
// not run on this page: what its network took for plants, and that with its borders put where the photo's
// materials end, and a colored one with its water in green and its sky in blue. vetoed: the infrared by the two
// rules, leaves only where the network saw plants. measured: by the rules fitted to real infrared, on the sharper
// map. withSky: by those with sky and water told apart.
type Shot = Color & { grows: Float32Array; edges: Float32Array; vetoed: Float32Array; measured: Float32Array; withSky: Float32Array }
const SHOTS: [string, string][] = [['car', 'Car'], ['beetle', 'Beetle'], ['jacket', 'Jacket'], ['door', 'Door']]
const shots = new Map<string, Promise<Shot>>()
function shot(name: string) {
  if (!shots.has(name)) shots.set(name, Promise.all(['.jpg', '-plants.png', '-edges.png', '-sky.png'].map(end => picture(DIR + name + end))).then(([im, coarse, fine, kinds]) => {
    const c = colored(im, im.naturalWidth, im.naturalHeight), m = el('canvas'), x = m.getContext('2d', { willReadFrequently: true })!
    m.width = c.w; m.height = c.h; x.imageSmoothingQuality = 'high'
    const map = (of: HTMLImageElement, channel = 0) => { x.drawImage(of, 0, 0, c.w, c.h); const px = x.getImageData(0, 0, c.w, c.h).data; return Float32Array.from({ length: c.w * c.h }, (_, i) => px[i * 4 + channel] / 255) }
    const grows = map(coarse), edges = map(fine), water = map(kinds, 1), sky = map(kinds, 2)
    return { ...c, grows, edges, vetoed: Float32Array.from(grows, (g, i) => E.nir(c.r[i], c.g[i], c.b[i], g)), measured: Float32Array.from(edges, (g, i) => E.measured(c.r[i], c.g[i], c.b[i], g)), withSky: Float32Array.from(edges, (g, i) => E.withSky(c.r[i], c.g[i], c.b[i], g, sky[i], water[i])) }
  }))
  return shots.get(name)!
}
// Two views of one of the four photos with a line between them: the photo dark where a map says no plant (or the
// photo itself, for no map) ...
async function maps(fig: HTMLElement, labels: [string, string], left: ((p: Shot) => Float32Array) | null, right: (p: Shot) => Float32Array) {
  let p = await shot('car')
  const cv = canvas(fig, p.w / p.h), a = bitmap(p.w, p.h), b = bitmap(p.w, p.h)
  const ui = controls(fig, [{ choice: 'photo', label: 'Photo', options: SHOTS, value: 'car' }], () => shot(ui.c.photo).then(s => { p = s; again() }, e => stop(fig, e)))
  const drawSplit = splitter(cv, () => again())
  const dimmed = (map: Float32Array, bm: Bitmap) => {
    const px = bm.img.data, src = p.src.getContext('2d')!.getImageData(0, 0, p.w, p.h).data
    for (let i = 0; i < map.length; i++) { const k = 0.12 + 0.88 * map[i]; px[i * 4] = src[i * 4] * k; px[i * 4 + 1] = src[i * 4 + 1] * k; px[i * 4 + 2] = src[i * 4 + 2] * k; px[i * 4 + 3] = 255 }
    bm.ctx.putImageData(bm.img, 0, 0)
    return bm.cv
  }
  const draw = () => { const { ctx, w, h, dpr } = sized(cv); drawSplit(ctx, w, h, dpr, left ? dimmed(left(p), a) : p.src, dimmed(right(p), b), labels) }
  const again = live(fig, draw)
  draw()
}
// ... and two infrared films of it
async function films(fig: HTMLElement, labels: [string, string], left: (p: Shot, film: string, bm: Bitmap) => void, right: (p: Shot, film: string, bm: Bitmap) => void, first = 'car') {
  let p = await shot(first), made: Shot | null = null, film = ''
  const cv = canvas(fig, p.w / p.h), a = bitmap(p.w, p.h), b = bitmap(p.w, p.h)
  const ui = controls(fig, [
    { choice: 'photo', label: 'Photo', options: SHOTS, value: first },
    { choice: 'film', label: 'Film', options: [['aero', 'Aerochrome'], ['hie', 'Black and white']], value: 'aero' },
  ], id => (id === 'photo' ? shot(ui.c.photo).then(s => { p = s; again() }, e => stop(fig, e)) : again()))
  const drawSplit = splitter(cv, () => again())
  const draw = () => {
    const { ctx, w, h, dpr } = sized(cv)
    if (p !== made || ui.c.film !== film) { made = p; film = ui.c.film; left(p, film, a); right(p, film, b) } // dragging the line needs no new pictures
    drawSplit(ctx, w, h, dpr, a.cv, b.cv, labels)
  }
  const again = live(fig, draw)
  draw()
}
// What each film layer takes of red, green, blue and infrared. Black and white infrared film sits behind a deep
// red filter; the colour one's layers each see the band one longer than their own, and print as red, green, blue.
const FINE = E.stock(0.03, 0.4) // three layers of grain on a small picture: finer film than the first post's
const HIE = [0.18, 0.02, 0, 0.8], AERO = [[0.11, 0.03, 0, 0.86], [0.84, 0.08, 0, 0.08], [0.12, 0.86, 0.02, 0]]
function onInfrared(c: Color, kind: string, bm: Bitmap, rated = 1) { // rated: the black and white film's speed
  const n = c.w * c.h, px = bm.img.data
  const layer = (m: number[], k: number, seed: number) => sampled(FINE, 1, Float32Array.from({ length: n }, (_, i) => (m[0] * c.r[i] + m[1] * c.g[i] + m[2] * c.b[i] + m[3] * c.ir[i]) * k), c.w, c.h, 1, seed)
  if (kind === 'hie') return film(bm, layer(HIE, 1.05 * rated, 1), FINE.full)
  AERO.forEach((m, l) => { const d = layer(m, 1, l + 1); for (let i = 0; i < n; i++) px[i * 4 + l] = E.level(d[i], FINE.full) })
  for (let i = 0; i < n; i++) px[i * 4 + 3] = 255
  bm.ctx.putImageData(bm.img, 0, 0)
  return bm.cv
}
// How much light a thing sends back from 400 to 900 nm. Sketched from typical curves, not measured; the leaf and
// the paint are the same up to 690 nm on purpose.
type Curve = [number, number][]
const MATERIALS: [string, string, Curve][] = [
  ['leaf', 'Leaf', [[400, 0.05], [500, 0.06], [550, 0.15], [600, 0.09], [670, 0.05], [690, 0.05], [740, 0.48], [900, 0.5]]],
  ['paint', 'Green paint', [[400, 0.05], [500, 0.06], [550, 0.15], [600, 0.09], [670, 0.05], [690, 0.05], [900, 0.07]]],
  ['sky', 'Sky', Array.from({ length: 11 }, (_, i): [number, number] => [400 + 50 * i, 0.9 * (400 / (400 + 50 * i)) ** 4])], // air scatters by the fourth power of the wavelength
  ['cloud', 'Cloud', [[400, 0.86], [900, 0.84]]],
  ['skin', 'Skin', [[400, 0.2], [500, 0.3], [550, 0.31], [580, 0.32], [610, 0.47], [700, 0.6], [800, 0.63], [900, 0.6]]],
]
const at = (m: Curve, nm: number) => { const j = Math.max(1, m.findIndex(p => p[0] >= nm)), [x0, y0] = m[j - 1], [x1, y1] = m[j]; return y0 + (y1 - y0) * (nm - x0) / (x1 - x0) }
// what the camera's three channels and an infrared film take of a curve, and the swatches they make of it
function seen(m: Curve) {
  const band = (lo: number, hi: number) => { let s = 0, n = 0; for (let nm = lo; nm <= hi; nm += 10) { s += at(m, nm); n++ } return s / n }
  const b = band(400, 490), g = band(500, 590), r = band(600, 690), ir = band(700, 900), grey = (v: number) => [v, v, v]
  const css = (c: number[], k: number) => 'rgb(' + c.map(v => Math.round(E.encode(k * v))) + ')'
  // the photo exposed so a leaf is not near black, the infrared films so it is not blown out
  return { photo: css([r, g, b], 2.5), film: css(grey(HIE[0] * r + HIE[1] * g + HIE[3] * ir), 1.5), aero: css([ir, r, g], 1.5), guess: css(grey(HIE[0] * r + HIE[1] * g + HIE[3] * E.nir(r, g, b)), 1.5) }
}
function swatch(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, w: number, h: number, dpr: number, name = '') {
  ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(x, y, w, h, 8 * dpr); ctx.fill()
  if (name) tag(ctx, name, x + 6 * dpr, y + 6 * dpr, dpr)
}

// a demo that cannot go on says so under its controls
function stop(fig: HTMLElement, e: unknown): never {
  fig.querySelector('.film-demo__controls')!.append(el('p', 'film-demo__note film-demo__note--error', 'This demo stopped: ' + (e instanceof Error ? e.message : e)))
  throw e
}

// ---- the demos
const demos: Record<string, (fig: HTMLElement) => Promise<void>> = {
  // the photo coming up in the developer
  async develop(fig) {
    const p = await photo(), cv = canvas(fig, p.w / p.h), bm = bitmap(p.w, p.h)
    let playing = 0
    const play = () => {
      const t0 = playing = performance.now()
      const step = () => { if (playing !== t0) return; const t = Math.min(1, (performance.now() - t0) / 7000); ui.set.time(Math.round(t * 200) / 200); draw(); if (t < 1) requestAnimationFrame(step) }
      step()
    }
    const ui = controls(fig, [
      { slider: 'time', label: 'Time in the developer', min: 0, max: 1, step: 0.005, value: 1, say: v => (v * 8).toFixed(1) + ' min' },
      { choice: 'view', label: 'View', options: [['print', 'Print'], ['neg', 'Negative']], value: 'print' },
      { button: 'play', label: 'Develop again', press: play },
    ], id => { if (id === 'time') playing = 0; again() })
    const draw = () => {
      const { ctx, w, h } = sized(cv)
      ctx.drawImage(film(bm, sampled(ST, ui.v.time, p.light, p.w, p.h, 1), ST.full, ui.c.view === 'neg'), 0, 0, w, h)
    }
    const again = live(fig, draw)
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) draw(); else play()
  },

  // a slice of emulsion under the microscope: light, then the developer
  async crystals(fig) {
    const PW = 36, PH = 18, cv = canvas(fig, PW / PH)
    let f: E.Film, shape: Float32Array
    const coat = () => {
      f = E.coat(PW, PH, E.stock(ui.v.size, 0.35, 0.45), 7, 0.12)
      const r = E.rng(5); shape = Float32Array.from({ length: f.count * 8 }, r) // each crystal's own turn, and its grain's ragged outline
    }
    const ui = controls(fig, [
      { slider: 'light', label: 'Light', min: -8, max: 0, step: 0.1, value: -5.2, say: v => { const n = E.GAIN * 2 ** v; return (n < 10 ? n.toFixed(1) : Math.round(n)) + ' photons per crystal' } },
      { slider: 'time', label: 'Time in the developer', min: 0, max: 2, step: 0.01, value: 0, say: v => (v * 8).toFixed(1) + ' min' },
      { slider: 'size', label: 'Crystal size', min: 0.25, max: 0.7, step: 0.01, value: 0.4, say: v => (v * 2.6).toFixed(1) + ' µm' },
    ], id => { if (id === 'size') coat(); again() })
    coat()
    const draw = () => {
      const { ctx, w, h, dpr } = sized(cv), s = w / PW, gain = 2 ** ui.v.light
      ctx.fillStyle = '#d6d0c2'; ctx.fillRect(0, 0, w, h)
      for (let k = 0; k < f.count; k++) {
        const lam = gain * E.GAIN * f.see[k], x = f.x[k] * s, y = f.y[k] * s, r = f.r[k] * s, turn = shape[k * 8] * 7
        // the photons it caught: the same luck whatever the light, so they only ever add up
        let n = 0
        for (let p = Math.exp(-lam), c = p; f.uq[k] >= c && n < 6; c += p) p *= lam / ++n
        const ph = Math.min(3, n), part = E.grown(ui.v.time - f.ud[k] * E.TAU[ph])
        ctx.beginPath()
        for (let i = 0; i < 6; i++) ctx.lineTo(x + r * Math.cos(turn + i * Math.PI / 3), y + r * Math.sin(turn + i * Math.PI / 3))
        ctx.closePath()
        ctx.fillStyle = `rgba(252,246,214,${0.75 * (1 - part)})`; ctx.fill()
        ctx.strokeStyle = ph === 3 && !part ? 'rgba(214,84,22,.9)' : `rgba(110,98,60,${0.55 * (1 - part)})`; ctx.lineWidth = (ph === 3 && !part ? 1.6 : 1) * dpr; ctx.stroke()
        if (part) { // the grain: silver, grown from the crystal and a little past it
          const g = f.r[k] * 1.18 * Math.sqrt(part) * s
          ctx.beginPath()
          for (let i = 0; i < 7; i++) { const a = turn + i * 2 * Math.PI / 7, q = g * (0.78 + 0.4 * shape[k * 8 + 1 + i]); ctx.lineTo(x + q * Math.cos(a), y + q * Math.sin(a)) }
          ctx.closePath(); ctx.fillStyle = 'rgba(26,22,30,.93)'; ctx.fill()
        } else {
          ctx.fillStyle = '#d65416'
          for (let i = 0; i < n; i++) { const a = turn + i * 2.4, q = r * (0.25 + 0.09 * i); ctx.beginPath(); ctx.arc(x + q * Math.cos(a), y + q * Math.sin(a), 1.7 * dpr, 0, 7); ctx.fill() }
        }
      }
    }
    const again = live(fig, draw)
    draw()
  },

  // a step wedge: the same crystals under more and more light, and the curve their silver draws
  async curve(fig) {
    const STEPS = 37, CW = 3, RH = 40, W = STEPS * CW, cv = canvas(fig, SMALL ? 1 : 16 / 10), bm = bitmap(W, RH)
    const stops = (i: number) => -10 + i / 3, light = Float32Array.from({ length: W * RH }, (_, i) => 2 ** stops(((i % W) / CW) | 0))
    let f: E.Film
    const coat = () => { f = E.coat(W, RH, E.stock(0.155, ui.v.spread), 3) } // about 40 crystals in a pixel
    const ui = controls(fig, [
      { slider: 'push', label: 'Development', min: -2, max: 3, step: 0.25, value: 0, say: minutes },
      { slider: 'spread', label: 'Spread of crystal sizes', min: 0.05, max: 0.8, step: 0.05, value: 0.4, say: v => (v < 0.25 ? 'All alike' : v < 0.55 ? 'Mixed' : 'Very mixed') },
    ], id => { if (id === 'spread') coat(); again() })
    coat()
    const draw = () => {
      const { ctx, w, h, dpr } = sized(cv), time = 1.5 ** ui.v.push, d = E.develop(f, light, 1, time), t = E.table(f.st, time), m = [0, 0]
      ctx.clearRect(0, 0, w, h)
      const L = 34 * dpr, R = 10 * dpr, sh = 46 * dpr, pw = w - L - R
      ctx.imageSmoothingEnabled = false; ctx.drawImage(film(bm, d, f.st.full, true), L, 0, pw, sh); ctx.imageSmoothingEnabled = true
      const g = plot(ctx, L, sh + 16 * dpr, pw, h - sh - 42 * dpr, dpr, [-10 - 1 / 6, 2 + 1 / 6], [0, 1.25], 'more light →', 'density →')
      ctx.strokeStyle = g.c.hi; ctx.lineWidth = 2 * dpr; ctx.beginPath()
      for (let s = -10; s <= 2.01; s += 0.1) ctx.lineTo(g.X(s), g.Y(E.look(t, 2 ** s, m)[0] / f.st.full))
      ctx.stroke()
      ctx.fillStyle = g.c.fg
      for (let i = 0; i < STEPS; i++) { // each step's own silver, counted from its middle column
        let sum = 0
        for (let y = 2; y < RH - 2; y++) sum += d[y * W + i * CW + 1]
        ctx.beginPath(); ctx.arc(g.X(stops(i)), g.Y(sum / (RH - 4) / f.st.full), 2.6 * dpr, 0, 7); ctx.fill()
      }
      legend(ctx, [[g.c.fg, 'counted on the strip'], [g.c.hi, 'crystal model']], L + 14 * dpr, sh + 30 * dpr, dpr)
    }
    const again = live(fig, draw)
    draw()
  },

  // the photo, and under a loupe the crystals it is made of
  async loupe(fig) {
    const p = await photo(), cv = canvas(fig, p.w / p.h), bm = bitmap(p.w, p.h), stage = cv.parentElement!, lens = el('canvas', 'film-demo__lens')
    lens.hidden = true; stage.append(lens)
    const picture = film(bm, sampled(ST, 1, p.light, p.w, p.h, 1), ST.full)
    let at = [0.46, 0.42]
    const ui = controls(fig, [
      { slider: 'field', label: 'Loupe', min: 2, max: 8, step: 0.5, value: 4, say: v => v + ' px' },
      { choice: 'view', label: 'Show', options: [['cry', 'Crystals'], ['dev', 'Developed film']], value: 'dev' },
    ], () => again())
    const move = (e: PointerEvent) => {
      const r = cv.getBoundingClientRect()
      at = [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))]
      lens.hidden = false; lens.classList.toggle('film-demo__lens--touch', e.pointerType === 'touch') // a finger would cover it
      again()
    }
    cv.style.touchAction = 'pan-y'; cv.style.cursor = 'crosshair'
    cv.addEventListener('pointermove', move); cv.addEventListener('pointerdown', move)
    // it stays while the mouse is on the controls, so they can be seen to work; a finger has nowhere to leave to
    fig.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') { lens.hidden = true } })
    const draw = () => {
      const { ctx, w, h } = sized(cv)
      ctx.drawImage(picture, 0, 0, w, h)
      if (lens.hidden) return
      lens.style.left = at[0] * 100 + '%'; lens.style.top = at[1] * 100 + '%'
      const l = sized(lens), F = ui.v.field, s = l.w / F, cx = at[0] * p.w, cy = at[1] * p.h, dev = ui.c.view === 'dev'
      const x0 = Math.max(0, Math.floor(cx - F / 2 - 1)), y0 = Math.max(0, Math.floor(cy - F / 2 - 1)), x1 = Math.min(p.w, Math.ceil(cx + F / 2 + 1)), y1 = Math.min(p.h, Math.ceil(cy + F / 2 + 1))
      const f = E.coat(p.w, p.h, ST, 1, 1, [x0, y0, x1, y1]), X = (x: number) => (x - cx + F / 2) * s, Y = (y: number) => (y - cy + F / 2) * s
      l.ctx.fillStyle = dev ? '#ebe8de' : '#cdc7b8'; l.ctx.fillRect(0, 0, l.w, l.h)
      for (let k = 0; k < f.count; k++) {
        const c = E.crystal(f, k, p.light, 1, 1)
        if (dev && !c.grain) continue
        l.ctx.beginPath(); l.ctx.arc(X(f.x[k]), Y(f.y[k]), Math.max(0.6, (dev ? c.grain : f.r[k]) * s), 0, 7)
        l.ctx.fillStyle = dev ? 'rgba(24,20,28,.5)' : c.ph === 3 ? 'rgba(214,84,22,.5)' : 'rgba(252,246,214,.4)'
        l.ctx.fill()
      }
      l.ctx.strokeStyle = 'rgba(40,90,200,.45)'; l.ctx.lineWidth = l.dpr
      for (let x = x0; x <= x1; x++) { l.ctx.beginPath(); l.ctx.moveTo(X(x), 0); l.ctx.lineTo(X(x), l.h); l.ctx.stroke() }
      for (let y = y0; y <= y1; y++) { l.ctx.beginPath(); l.ctx.moveTo(0, Y(y)); l.ctx.lineTo(l.w, Y(y)); l.ctx.stroke() }
    }
    const again = live(fig, draw)
    draw()
  },

  // noise laid over the picture, against the picture's own grain
  async overlay(fig) {
    const p = await photo(), cv = canvas(fig, p.w / p.h), a = bitmap(p.w, p.h), b = bitmap(p.w, p.h)
    const ui = controls(fig, [
      { slider: 'ev', label: 'Exposure', min: -3, max: 3, step: 0.1, value: 0, say: v => signed(v, 'stop') },
      { slider: 'push', label: 'Development', min: -2, max: 3, step: 0.25, value: 0, say: minutes },
      { slider: 'amount', label: 'Noise layer', min: 0, max: 1, step: 0.01, value: 0.45, say: v => Math.round(v * 100) + '%' },
      { choice: 'mode', label: 'Blend mode', options: [['overlay', 'Overlay'], ['soft', 'Soft light'], ['normal', 'Normal']], value: 'overlay' },
    ], () => again())
    const drawSplit = splitter(cv, () => again())
    let key = ''
    const draw = () => {
      const { ctx, w, h, dpr } = sized(cv), time = 1.5 ** ui.v.push, gain = 2 ** ui.v.ev, now = JSON.stringify([ui.v, ui.c])
      if (now !== key) { // dragging the line needs no new pictures
        key = now
        greys(a, overlaid(ST, time, p.light, p.w, p.h, gain, ui.v.amount, ui.c.mode))
        film(b, sampled(ST, time, p.light, p.w, p.h, gain), ST.full)
      }
      drawSplit(ctx, w, h, dpr, a.cv, b.cv, ['Noise on top', 'Crystals'])
    }
    const again = live(fig, draw)
    draw()
  },

  // how strong the grain is in each tone, both ways
  async ramp(fig) {
    const W = SMALL ? 320 : 480, RH = 96, cv = canvas(fig, SMALL ? 0.95 : 16 / 11), a = bitmap(W, RH), b = bitmap(W, RH)
    const light = Float32Array.from({ length: W * RH }, (_, i) => 2 ** (-6 + 8 * (i % W) / W))
    const ui = controls(fig, [
      { slider: 'push', label: 'Development', min: -2, max: 3, step: 0.25, value: 0, say: minutes },
      { slider: 'amount', label: 'Noise layer', min: 0, max: 1, step: 0.01, value: 0.45, say: v => Math.round(v * 100) + '%' },
      { choice: 'mode', label: 'Blend mode', options: [['overlay', 'Overlay'], ['soft', 'Soft light'], ['normal', 'Normal']], value: 'overlay' },
    ], () => again())
    // the grain's strength down each column: the spread of its print levels, evened out over its neighbours
    const strength = (v: ArrayLike<number>) => {
      const s = new Float32Array(W)
      for (let x = 0; x < W; x++) { let m = 0, q = 0; for (let y = 2; y < RH - 2; y++) { const t = v[y * W + x]; m += t; q += t * t } m /= RH - 4; s[x] = Math.sqrt(Math.max(0, q / (RH - 4) - m * m)) }
      return s.map((_, x) => { let t = 0, n = 0; for (let i = Math.max(0, x - 10); i <= Math.min(W - 1, x + 10); i++) { t += s[i]; n++ } return t / n })
    }
    const draw = () => {
      const { ctx, w, h, dpr } = sized(cv), time = 1.5 ** ui.v.push
      const over = overlaid(ST, time, light, W, RH, 1, ui.v.amount, ui.c.mode), d = sampled(ST, time, light, W, RH, 1), cry = Float32Array.from(d, v => E.level(v, ST.full))
      ctx.clearRect(0, 0, w, h)
      const L = 34 * dpr, R = 10 * dpr, pw = w - L - R, sh = Math.round(pw * 0.11)
      ctx.drawImage(greys(a, over), 0, 20, W, 40, L, 0, pw, sh); ctx.drawImage(greys(b, cry), 0, 20, W, 40, L, sh + 6 * dpr, pw, sh)
      tag(ctx, 'Noise on top', L + 8 * dpr, 8 * dpr, dpr); tag(ctx, 'Crystals', L + 8 * dpr, sh + 14 * dpr, dpr)
      const so = strength(over), sc = strength(cry), top = Math.max(8, ...so, ...sc) * 1.15, y0 = 2 * sh + 24 * dpr
      const g = plot(ctx, L, y0, pw, h - y0 - 26 * dpr, dpr, [0, W - 1], [0, top], 'dark to light →', 'grain →')
      for (const [s, color] of [[so, g.c.dim], [sc, g.c.hi]] as [Float32Array, string][]) {
        ctx.strokeStyle = color; ctx.lineWidth = 2 * dpr; ctx.beginPath()
        for (let x = 2; x < W - 2; x++) ctx.lineTo(g.X(x), g.Y(s[x]))
        ctx.stroke()
      }
      legend(ctx, [[g.c.dim, 'noise on top'], [g.c.hi, 'crystals']], L + 14 * dpr, y0 + 12 * dpr, dpr)
    }
    const again = live(fig, draw)
    draw()
  },

  // the fit: pass by pass, the light that makes crystals print as the photo
  async fit(fig) {
    const p = await photo(160), cv = canvas(fig, p.w / p.h), bm = bitmap(p.w, p.h)
    const ui = controls(fig, [
      { slider: 'pass', label: 'Pass', min: 0, max: PASSES, step: 1, value: 0, say: v => (v ? v + ' of ' + PASSES : 'First guess') },
      { button: 'again', label: 'Fit again', press: () => run(p, fitted.seed + 1) },
    ], () => again())
    const draw = () => {
      const { ctx, w, h, dpr } = sized(cv), got = fitted.passes[Math.min(ui.v.pass, fitted.passes.length - 1)], tw = w / 2, th = h / 2
      ctx.clearRect(0, 0, w, h)
      if (!got) return
      const prints = Float32Array.from(got.d, v => E.level(v, COARSE.full)), px = bm.img.data
      ctx.drawImage(greys(bm, p.grey), 0, 0, tw - dpr, th - dpr)
      ctx.drawImage(greys(bm, got.light.map(v => E.encode(v / 1.05))), tw + dpr, 0, tw - dpr, th - dpr)
      ctx.drawImage(greys(bm, prints), 0, th + dpr, tw - dpr, th - dpr)
      for (let i = 0; i < prints.length; i++) { // black is exact; red, orange, then white at 40 levels off
        const v = Math.min(1, Math.abs(prints[i] - p.grey[i]) / 40)
        px[i * 4] = 255 * Math.min(1, v * 3); px[i * 4 + 1] = 255 * Math.min(1, Math.max(0, v * 3 - 1)); px[i * 4 + 2] = 255 * Math.max(0, v * 3 - 2)
      }
      bm.ctx.putImageData(bm.img, 0, 0); ctx.drawImage(bm.cv, tw + dpr, th + dpr, tw - dpr, th - dpr)
      const names = ['Photo', 'Light', 'Print', `Difference: ${got.err.toFixed(1)} levels`]
      names.forEach((n, i) => tag(ctx, n, (i % 2) * (tw + dpr) + 8 * dpr, (i >> 1) * (th + dpr) + 8 * dpr, dpr))
    }
    const again = live(fig, draw)
    fitted.seen.add(() => { ui.set.pass(fitted.passes.length - 1); again() })
    draw()
    if (!fitted.running) run(p, 1)
  },

  // the fitted light, exposed and developed again
  async reexpose(fig) {
    const p = await photo(160), cv = canvas(fig, p.w / p.h), bm = bitmap(p.w, p.h)
    const ui = controls(fig, [
      { slider: 'ev', label: 'Exposure', min: -3, max: 3, step: 0.25, value: 0, say: v => signed(v, 'stop') },
      { slider: 'push', label: 'Development', min: -2, max: 3, step: 0.25, value: 0, say: minutes },
      { choice: 'film', label: 'Film', options: [['same', 'Fitted crystals'], ['fresh', 'Fresh crystals']], value: 'same' },
    ], () => again())
    let busy = false, wanted = false, shown: Float32Array | null = null
    const again = live(fig, async () => {
      const { ctx, w, h, dpr } = sized(cv)
      if (shown) ctx.drawImage(film(bm, shown, COARSE.full), 0, 0, w, h); else ctx.clearRect(0, 0, w, h)
      if (fitted.passes.length <= PASSES) return tag(ctx, 'Fitting…', 10 * dpr, 10 * dpr, dpr)
      if (busy) { wanted = true; return }
      busy = true
      // fresh crystals get the light without its crystal by crystal corrections: those were for the others
      const fresh = ui.c.film === 'fresh'
      const made = await E.place(p.w, p.h, COARSE, fitted.seed + (fresh ? 1000 : 0), fitted.passes[fresh ? 0 : PASSES].light, 2 ** ui.v.ev, 1.5 ** ui.v.push)
      shown = E.soften(made.d, p.w, p.h); busy = false
      ctx.drawImage(film(bm, shown, COARSE.full), 0, 0, w, h)
      if (wanted) { wanted = false; again() }
    })
    fitted.seen.add(again)
    again()
    if (!fitted.running && !fitted.passes.length) run(p, 1)
  },

  // one pixel's crystals add up to one number: how those numbers fall, placed and drawn
  async pixel(fig) {
    const W = 72, H = 48, cv = canvas(fig, SMALL ? 0.95 : 3 / 2), a = bitmap(W, H), b = bitmap(W, H)
    let f: E.Film
    const coat = () => { f = E.coat(W, H, E.stock(ui.v.size, 0.4), 4) }
    const ui = controls(fig, [
      { slider: 'ev', label: 'Light', min: -8, max: 0, step: 0.1, value: -3, say: v => signed(Math.round((v + 2.5) * 10) / 10, 'stop').replace('Normal', 'Middle gray') },
      { slider: 'size', label: 'Crystal size', min: 0.06, max: 0.3, step: 0.005, value: 0.1, say: v => Math.round(E.stock(v, 0.4).n) + ' per pixel' },
    ], id => { if (id === 'size') coat(); again() })
    coat()
    const draw = () => {
      const { ctx, w, h, dpr } = sized(cv), st = f.st, light = new Float32Array(W * H).fill(2 ** ui.v.ev), t = E.table(st, 1)
      const placed = E.develop(f, light, 1, 1), drawn = E.sample(t, light, W, H, 1, 9), th = Math.round(w / 2 * H / W)
      ctx.clearRect(0, 0, w, h); ctx.imageSmoothingEnabled = false
      ctx.drawImage(film(a, placed, st.full, true), 0, 0, w / 2 - dpr, th); ctx.drawImage(film(b, drawn, st.full, true), w / 2 + dpr, 0, w / 2 - dpr, th)
      ctx.imageSmoothingEnabled = true
      tag(ctx, 'Every crystal', 8 * dpr, 8 * dpr, dpr); tag(ctx, 'Statistics', w / 2 + 9 * dpr, 8 * dpr, dpr)
      // the pixels' sums, away from the frame's edge
      const inner = (d: Float32Array) => { const v = []; for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) v.push(d[y * W + x]); return v }
      const ms = (v: number[]) => { const m = v.reduce((s, x) => s + x, 0) / v.length; return [m, Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / v.length)] }
      const pa = inner(placed), pb = inner(drawn), [ma, sa] = ms(pa), lo = Math.max(0, ma - 4.5 * sa), hi = ma + 4.5 * sa || 1, BINS = 40
      const bins = (v: number[]) => { const c = new Float32Array(BINS); for (const x of v) { const i = ((x - lo) / (hi - lo) * BINS) | 0; if (i >= 0 && i < BINS) c[i]++ } return c }
      const ha = bins(pa), hb = bins(pb), peak = Math.max(1, ...ha, ...hb), L = 34 * dpr, y0 = th + 18 * dpr
      const g = plot(ctx, L, y0, w - L - 10 * dpr, h - y0 - 26 * dpr, dpr, [0, BINS], [0, peak * 1.08], 'silver in a pixel →', 'pixels →')
      ctx.fillStyle = g.c.dim; ctx.globalAlpha = 0.45
      for (let i = 0; i < BINS; i++) ctx.fillRect(g.X(i) + dpr, g.Y(ha[i]), g.X(i + 1) - g.X(i) - 2 * dpr, g.Y(0) - g.Y(ha[i]))
      ctx.globalAlpha = 1; ctx.strokeStyle = g.c.hi; ctx.lineWidth = 2 * dpr; ctx.beginPath()
      for (let i = 0; i < BINS; i++) { ctx.lineTo(g.X(i), g.Y(hb[i])); ctx.lineTo(g.X(i + 1), g.Y(hb[i])) }
      ctx.stroke()
      legend(ctx, [[g.c.dim, 'every crystal'], [g.c.hi, 'statistics']], L + 14 * dpr, y0 + 10 * dpr, dpr)
    }
    const again = live(fig, draw)
    draw()
  },

  // across an edge: the tone curve of the light in between is not the tone curves' values in between
  async edge(fig) {
    const W = 64, H = 48, cv = canvas(fig, SMALL ? 1 : 16 / 9), bm = bitmap(W, H), f = E.coat(W, H, ST, 6)
    const ui = controls(fig, [{ slider: 'ev', label: 'Exposure', min: -3, max: 2, step: 0.1, value: 0, say: v => signed(v, 'stop') }], () => again())
    const fold = (d: Float32Array) => Array.from({ length: 8 }, (_, c) => { let s = 0, n = 0; for (let y = 2; y < H - 2; y++) for (let x = 8 + c; x < W - 8; x += 8) { s += d[y * W + x]; n++ } return s / n })
    const light = Float32Array.from({ length: W * H }, (_, i) => (((i % W) >> 2) % 2 ? 0.7 : 0.02))
    const draw = () => {
      const { ctx, w, h, dpr } = sized(cv), gain = 2 ** ui.v.ev, t = E.table(ST, 1), flat = { mu: t.mu, sd: new Float32Array(t.sd.length) }
      const placed = E.develop(f, light, gain, 1), real = fold(placed), naive = fold(E.sample(flat, light, W, H, gain, 1, true, false)), fixed = fold(E.sample(flat, light, W, H, gain, 1))
      ctx.clearRect(0, 0, w, h)
      const L = 34 * dpr, pw = w - L - 10 * dpr, sh = 40 * dpr, N = 16
      ctx.imageSmoothingEnabled = false; ctx.drawImage(film(bm, placed, ST.full, true), 8, 4, N, 6, L, 0, pw, sh); ctx.imageSmoothingEnabled = true
      const g = plot(ctx, L, sh + 14 * dpr, pw, h - sh - 40 * dpr, dpr, [0, N], [0, Math.max(...real) * 1.45], 'pixels →', 'silver →')
      ctx.fillStyle = g.c.dim; ctx.globalAlpha = 0.4
      for (let i = 0; i < N; i++) ctx.fillRect(g.X(i) + 2 * dpr, g.Y(real[i % 8]), g.X(i + 1) - g.X(i) - 4 * dpr, g.Y(0) - g.Y(real[i % 8]))
      ctx.globalAlpha = 1
      for (const [v, color, dash] of [[naive, g.c.fg, [5 * dpr, 4 * dpr]], [fixed, g.c.hi, []]] as [number[], string, number[]][]) {
        ctx.strokeStyle = ctx.fillStyle = color; ctx.lineWidth = 2 * dpr; ctx.setLineDash(dash); ctx.beginPath()
        for (let i = 0; i < N; i++) ctx.lineTo(g.X(i + 0.5), g.Y(v[i % 8]))
        ctx.stroke(); ctx.setLineDash([])
        for (let i = 0; i < N; i++) { ctx.beginPath(); ctx.arc(g.X(i + 0.5), g.Y(v[i % 8]), 3 * dpr, 0, 7); ctx.fill() }
      }
      legend(ctx, [[g.c.dim, 'every crystal'], [g.c.fg, 'curve at pixel centers'], [g.c.hi, 'curve of the light in between']], L + 14 * dpr, sh + 26 * dpr, dpr)
    }
    const again = live(fig, draw)
    draw()
  },

  // every crystal placed against the frame drawn from statistics
  async fast(fig) {
    const p = await photo(), cv = canvas(fig, p.w / p.h), a = bitmap(p.w, p.h), b = bitmap(p.w, p.h)
    const ui = controls(fig, [
      { choice: 'how', label: 'Fast frame', options: [['none', 'Independent pixels'], ['share', 'Shared with neighbors'], ['full', 'Light in between']], value: 'full' },
    ], () => again())
    const drawSplit = splitter(cv, () => again())
    let placed = '', done = 0
    const draw = () => {
      const { ctx, w, h, dpr } = sized(cv), t0 = performance.now()
      const fast = sampled(ST, 1, p.light, p.w, p.h, 1, 2, ui.c.how !== 'none', ui.c.how === 'full'), ms = performance.now() - t0
      film(b, fast, ST.full)
      if (!placed) { film(a, fast, ST.full); a.ctx.fillStyle = 'rgba(0,0,0,.55)'; a.ctx.fillRect(0, 0, p.w, p.h) }
      drawSplit(ctx, w, h, dpr, a.cv, b.cv, [placed || `Placing crystals… ${Math.round(done * 100)}%`, `Statistics: ${ms.toFixed(0)} ms`])
    }
    const again = live(fig, draw)
    draw()
    const t0 = performance.now(), made = await E.place(p.w, p.h, ST, 1, p.light, 1, 1, async v => { done = v; again(); await pause() })
    film(a, E.soften(made.d, p.w, p.h), ST.full); placed = `Every crystal: ${((performance.now() - t0) / 1000).toFixed(1)} s`; again()
  },

  // a photo on infrared film, the reader's own if they like
  async infrared(fig) {
    let p = await treePhoto(), bm = bitmap(p.w, p.h), key = ''
    const cv = canvas(fig, p.w / p.h), pick = el('input')
    Object.assign(pick, { type: 'file', accept: 'image/*', hidden: true }); fig.append(pick)
    pick.addEventListener('change', async () => {
      const f = pick.files?.[0]
      if (!f) return
      try { const im = await createImageBitmap(f, { imageOrientation: 'from-image' }); p = colored(im, im.width, im.height) } catch (e) { stop(fig, e) }
      bm = bitmap(p.w, p.h); cv.style.aspectRatio = String(p.w / p.h); key = ''; again()
    })
    const ui = controls(fig, [
      { choice: 'film', label: 'Film', options: [['aero', 'Aerochrome'], ['hie', 'Black and white']], value: 'aero' },
      { button: 'open', label: 'Open a photo', press: () => pick.click() },
    ], () => again())
    const drawSplit = splitter(cv, () => again())
    const draw = () => {
      const { ctx, w, h, dpr } = sized(cv)
      if (key !== ui.c.film) { key = ui.c.film; onInfrared(p, key, bm) } // dragging the line needs no new picture
      drawSplit(ctx, w, h, dpr, p.src, bm.cv, ['Photo', key === 'aero' ? 'Aerochrome' : 'Infrared film'])
    }
    const again = live(fig, draw)
    draw()
  },

  // what a thing sends back at each wavelength, and what a photo and the two infrared films make of it
  async spectra(fig) {
    const cv = canvas(fig, SMALL ? 0.95 : 16 / 10)
    const ui = controls(fig, [{ choice: 'what', label: 'Material', options: MATERIALS.map(([id, name]): [string, string] => [id, name]), value: 'leaf' }], () => again())
    const draw = () => {
      const { ctx, w, h, dpr } = sized(cv), m = MATERIALS.find(x => x[0] === ui.c.what)![2], L = 34 * dpr, pw = w - L - 10 * dpr, top = 10 * dpr, sh = 56 * dpr, ph = h - sh - top - 40 * dpr
      ctx.clearRect(0, 0, w, h)
      const g = plot(ctx, L, top, pw, ph, dpr, [400, 900], [0, 1], 'wavelength →', 'sent back →')
      for (const [lo, hi, color, name] of [[400, 500, '#3b6cf6', 'blue'], [500, 600, '#2fa84f', 'green'], [600, 700, '#e5484d', 'red'], [700, 900, g.c.dim, 'infrared']] as [number, number, string, string][]) {
        ctx.fillStyle = color; ctx.globalAlpha = 0.13; ctx.fillRect(g.X(lo) + dpr, top, g.X(hi) - g.X(lo) - 2 * dpr, ph); ctx.globalAlpha = 1
        ctx.font = `${11.5 * dpr}px 'DM Sans', system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillText(name, (g.X(lo) + g.X(hi)) / 2, top + 6 * dpr)
      }
      const curve = (c: Curve, color: string, dash: number[]) => {
        ctx.strokeStyle = color; ctx.lineWidth = 2.5 * dpr; ctx.lineJoin = 'round'; ctx.setLineDash(dash); ctx.beginPath()
        for (let nm = 400; nm <= 900; nm += 5) ctx.lineTo(g.X(nm), g.Y(at(c, nm)))
        ctx.stroke(); ctx.setLineDash([])
      }
      if (ui.c.what !== 'leaf') curve(MATERIALS[0][2], g.c.dim, [5 * dpr, 4 * dpr]) // the leaf, to hold the others against
      curve(m, g.c.hi, [])
      const s = seen(m), sw = (pw - 16 * dpr) / 3, y = h - sh
      ;[[s.photo, 'Photo'], [s.film, 'Infrared film'], [s.aero, 'Aerochrome']].forEach(([color, name], i) => swatch(ctx, color, L + i * (sw + 8 * dpr), y, sw, sh, dpr, name))
    }
    const again = live(fig, draw)
    draw()
  },

  // the guessed infrared of the photo, one rule at a time
  async guess(fig) {
    const p = await treePhoto(), cv = canvas(fig, p.w / p.h), bm = bitmap(p.w, p.h)
    const ui = controls(fig, [{ choice: 'rule', label: 'Rule', options: [['slope', 'Slope'], ['leaf', 'Leaves'], ['both', 'Both']], value: 'slope' }], () => again())
    const drawSplit = splitter(cv, () => again())
    const draw = () => {
      const { ctx, w, h, dpr } = sized(cv), rule = ui.c.rule
      greys(bm, Float32Array.from(p.ir, (v, i) => (rule === 'both' ? E.encode(v) : rule === 'leaf' ? 255 * E.leaf(p.r[i], p.g[i], p.b[i]) : E.encode(E.slope(p.r[i], p.g[i])))))
      drawSplit(ctx, w, h, dpr, p.src, bm.cv, ['Photo', rule === 'both' ? 'Guessed infrared' : rule === 'leaf' ? 'Called a leaf' : 'Slope carried on'])
    }
    const again = live(fig, draw)
    draw()
  },

  // each material as the photo shows it, as infrared film would, and as the guess makes it
  async verdict(fig) {
    const cv = canvas(fig, SMALL ? 1 : 16 / 9)
    const draw = () => {
      const { ctx, w, h, dpr } = sized(cv), L = 92 * dpr, top = 24 * dpr, gap = 6 * dpr, cw = (w - L - 2 * gap) / 3, rh = (h - top - (MATERIALS.length - 1) * gap) / MATERIALS.length
      ctx.clearRect(0, 0, w, h)
      ctx.font = `${11.5 * dpr}px 'DM Sans', system-ui, sans-serif`; ctx.fillStyle = ink().dim; ctx.textBaseline = 'middle'; ctx.textAlign = 'center'
      ;['Photo', 'Infrared film', 'Guess'].forEach((name, i) => ctx.fillText(name, L + i * (cw + gap) + cw / 2, top / 2))
      MATERIALS.forEach(([, name, m], j) => {
        const s = seen(m), y = top + j * (rh + gap)
        ctx.fillStyle = ink().fg; ctx.textAlign = 'left'; ctx.fillText(name, 0, y + rh / 2)
        ;[s.photo, s.film, s.guess].forEach((color, i) => swatch(ctx, color, L + i * (cw + gap), y, cw, rh, dpr))
      })
    }
    live(fig, draw)
    draw()
  },

  // a photo, and what is left of it where the network sees plants
  async plants(fig) { await maps(fig, ['Photo', 'Plants'], null, p => p.grows) },

  // what the network sees as plants, and that with its borders moved to where the photo's materials end
  async edges(fig) { await maps(fig, ['Network', 'With the photo'], p => p.grows, p => p.edges) },

  // infrared film by the color rule alone, against the rule kept to what the network calls a plant
  async veto(fig) { await films(fig, ['Color rule', 'With the network'], (p, film, bm) => onInfrared(p, film, bm), (p, film, bm) => onInfrared({ ...p, ir: p.vetoed }, film, bm)) },

  // the two rules I made up, against the two fitted to real infrared
  async measured(fig) { await films(fig, ['Guessed', 'Measured'], (p, film, bm) => onInfrared({ ...p, ir: p.vetoed }, film, bm), (p, film, bm) => onInfrared({ ...p, ir: p.measured }, film, bm, 0.71)) },

  // the two measured rules, against those with sky and water told apart
  async sky(fig) { await films(fig, ['Two rules', 'With sky and water'], (p, film, bm) => onInfrared({ ...p, ir: p.measured }, film, bm, 0.82), (p, film, bm) => onInfrared({ ...p, ir: p.withSky }, film, bm, 0.82), 'beetle') },

  // every colour, and the infrared the guess gives it
  async colors(fig) {
    const W = 360, H = 90, cv = canvas(fig, SMALL ? 1.6 : 2), a = bitmap(W, H), b = bitmap(W, H)
    const ui = controls(fig, [{ slider: 'sat', label: 'Saturation', min: 0, max: 1, step: 0.01, value: 0.7, say: v => Math.round(v * 100) + '%' }], () => again())
    const draw = () => {
      const { ctx, w, h, dpr } = sized(cv), px = a.img.data, ir = new Float32Array(W * H)
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { // hue across, light at the top to dark at the bottom
        const l = 0.9 - 0.8 * y / (H - 1), c = (1 - Math.abs(2 * l - 1)) * ui.v.sat, hp = x / 60, k = c * (1 - Math.abs(hp % 2 - 1)), i = y * W + x
        const [r, g, bl] = [[c, k, 0], [k, c, 0], [0, c, k], [0, k, c], [k, 0, c], [c, 0, k]][Math.min(5, hp | 0)].map(v => Math.round(255 * (v + l - c / 2)))
        px[i * 4] = r; px[i * 4 + 1] = g; px[i * 4 + 2] = bl; px[i * 4 + 3] = 255
        ir[i] = E.encode(E.nir(E.LIN[r], E.LIN[g], E.LIN[bl]))
      }
      a.ctx.putImageData(a.img, 0, 0)
      ctx.clearRect(0, 0, w, h)
      const th = (h - 6 * dpr) / 2
      ctx.drawImage(a.cv, 0, 0, w, th); ctx.drawImage(greys(b, ir), 0, th + 6 * dpr, w, th)
      tag(ctx, 'Colors', 8 * dpr, 8 * dpr, dpr); tag(ctx, 'Guessed infrared', 8 * dpr, th + 14 * dpr, dpr)
    }
    const again = live(fig, draw)
    draw()
  },
}

// ---- the fit, shared by its own figure and the one that exposes its seed again
const PASSES = 6
const fitted = { seed: 0, running: false, passes: [] as E.Pass[], seen: new Set<() => void>() }
async function run(p: Photo, seed: number) {
  if (fitted.running) return
  Object.assign(fitted, { seed, running: true, passes: [] })
  fitted.seen.forEach(f => f())
  await E.fit(p.w, p.h, COARSE, seed, p.grey, PASSES, async pass => { fitted.passes.push(pass); fitted.seen.forEach(f => f()); await pause() })
  fitted.running = false
  fitted.seen.forEach(f => f())
}

// ---- start: each figure when it comes near the view
const near = new IntersectionObserver(seen => {
  for (const s of seen) {
    if (!s.isIntersecting) continue
    near.unobserve(s.target)
    const fig = s.target as HTMLElement, demo = demos[fig.dataset.demo!]
    if (!demo) stop(fig, new Error('no demo is called ' + fig.dataset.demo))
    demo(fig).catch(e => stop(fig, e))
  }
}, { rootMargin: '400px' })
document.querySelectorAll('.film-demo[data-demo]').forEach(f => near.observe(f))
new MutationObserver(() => all.forEach(f => f())).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
