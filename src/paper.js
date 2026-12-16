const KERNEL = 92
const CEIL = 168
const COLS = 176
const GAIN = 1.125
const REST = 0.08

export function mountPaper() {
  const flag = new URLSearchParams(window.location.search).get('paper')
  if (flag === '0' || flag === 'off') return () => {}
  if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return () => {}

  arm()
  return () => {
    disarm()
  }
}

let canvas
let view
let field
let fieldCtx
let exp
let peak
let image
let cols
let rows
let kernel
let grain
let pattern
let raf = 0
let last = 0
let pointer = { x: 0, y: 0, on: false }
let lastMove = 0
let stamped = { x: 0, y: 0, ready: false }
let resizeObserver

function arm() {
  const stage = document.querySelector('.stage')
  if (!stage) return
  document.documentElement.classList.add('is-paper')
  kernel = makeKernel(KERNEL)
  grain = makeGrain(4096)

  canvas = document.createElement('canvas')
  canvas.className = 'paper'
  canvas.setAttribute('aria-hidden', 'true')
  stage.prepend(canvas)
  view = canvas.getContext('2d', { alpha: true, desynchronized: true })

  field = document.createElement('canvas')
  fieldCtx = field.getContext('2d', { alpha: true })

  const tile = grainTile(grain)
  pattern = view.createPattern(tile, 'repeat')

  fit()
  window.addEventListener('pointermove', onMove, { passive: true })
  document.addEventListener('pointerout', onLeave)
  window.addEventListener('resize', fit)
  resizeObserver = new ResizeObserver(fit)
  resizeObserver.observe(stage)
}

function disarm() {
  if (raf) cancelAnimationFrame(raf)
  raf = 0
  window.removeEventListener('pointermove', onMove)
  document.removeEventListener('pointerout', onLeave)
  window.removeEventListener('resize', fit)
  resizeObserver?.disconnect()
  canvas?.remove()
  document.documentElement.classList.remove('is-paper')
  canvas = null
}

function fit() {
  if (!canvas || !view) return
  const rect = canvas.parentElement.getBoundingClientRect()
  const width = Math.max(1, Math.round(rect.width))
  const height = Math.max(1, Math.round(rect.height))
  const viewW = Math.min(760, Math.max(320, Math.round(width * 0.46)))
  const viewH = Math.max(1, Math.round(viewW * (height / width)))
  if (canvas.width !== viewW || canvas.height !== viewH) {
    canvas.width = viewW
    canvas.height = viewH
    pattern = view.createPattern(grainTile(grain), 'repeat')
  }
  const nextCols = COLS
  const nextRows = Math.max(48, Math.round(nextCols * (height / width)))
  if (nextCols !== cols || nextRows !== rows) {
    cols = nextCols
    rows = nextRows
    exp = new Float32Array(cols * rows)
    peak = new Float32Array(cols * rows)
    field.width = cols
    field.height = rows
    image = fieldCtx.createImageData(cols, rows)
    stamped.ready = false
  }
}

function onMove(event) {
  if (!canvas || (event.pointerType && event.pointerType !== 'mouse' && event.pointerType !== 'pen')) return
  const rect = canvas.getBoundingClientRect()
  pointer.x = ((event.clientX - rect.left) / rect.width) * cols
  pointer.y = ((event.clientY - rect.top) / rect.height) * rows
  pointer.on = true
  lastMove = performance.now()
  wake()
}

function onLeave(event) {
  if (event.relatedTarget) return
  pointer.on = false
  stamped.ready = false
}

function wake() {
  if (raf || !canvas) return
  last = performance.now()
  raf = requestAnimationFrame(tick)
}

function tick() {
  if (!canvas || !exp) {
    raf = 0
    return
  }
  if (document.hidden) {
    raf = 0
    return
  }
  const now = performance.now()
  const dt = Math.min(48, Math.max(0, now - last))
  last = now

  const held = pointer.on && now - lastMove < 80
  if (held) expose(pointer.x, pointer.y, dt)

  let fading = false
  const decay = Math.exp(-dt / 2100)
  const linger = Math.exp(-dt / 3200)
  for (let i = 0; i < exp.length; i += 1) {
    const v = exp[i]
    const base = peak[i] * REST
    if (v <= base) continue
    const rate = grain[i & 4095] > 168 ? linger : decay
    let next = base + (v - base) * rate
    if (next - base < 0.45) next = base
    else fading = true
    exp[i] = next
  }

  paint()
  raf = fading || held ? requestAnimationFrame(tick) : 0
}

function expose(x, y, dt) {
  const amount = 7.5 * (dt / 16)
  if (!stamped.ready) {
    stamp(x, y, amount)
    stamped.x = x
    stamped.y = y
    stamped.ready = true
    return
  }
  const dx = x - stamped.x
  const dy = y - stamped.y
  const dist = Math.hypot(dx, dy)
  const steps = Math.max(1, Math.ceil(dist / 2.2))
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps
    const drift = Math.sin((stamped.x + stamped.y + i) * 0.7) * 0.35
    stamp(stamped.x + dx * t + drift, stamped.y + dy * t - drift * 0.6, amount * Math.min(1, 4 / steps))
  }
  stamped.x = x
  stamped.y = y
}

function stamp(x, y, amount) {
  const half = KERNEL >> 1
  const x0 = Math.round(x) - half
  const y0 = Math.round(y) - half
  for (let ky = 0; ky < KERNEL; ky += 1) {
    const py = y0 + ky
    if (py < 0 || py >= rows) continue
    const row = py * cols
    const krow = ky * KERNEL
    for (let kx = 0; kx < KERNEL; kx += 1) {
      const px = x0 + kx
      if (px < 0 || px >= cols) continue
      const add = kernel[krow + kx] * amount
      if (add < 0.15) continue
      const i = row + px
      const next = exp[i] + add
      const capped = next > CEIL ? CEIL : next
      exp[i] = capped
      if (capped > peak[i]) peak[i] = capped
    }
  }
}

function paint() {
  const data = image.data
  for (let i = 0; i < exp.length; i += 1) {
    const e = exp[i]
    const p = i * 4
    if (e < 0.8) {
      data[p + 3] = 0
      continue
    }
    const speck = grain[(i * 17) & 4095] / 255
    const mix = (0.92 + speck * 0.14) * GAIN
    const toneOf = (value) => Math.min(1, (value / CEIL) * mix)
    const toneLive = toneOf(e)
    let tone = toneLive
    let alpha = Math.min(232, 58 + toneLive * 156)
    const top = peak[i]
    if (top > e + 0.2) {
      const toneFull = toneOf(top)
      const alphaFull = Math.min(232, 58 + toneFull * 156)
      const span = top * (1 - REST)
      const fade = span > 0 ? Math.min(1, Math.max(0, (e - top * REST) / span)) : 0
      const wake = fade * fade * fade
      tone = toneFull + (toneLive - toneFull) * wake
      alpha = alphaFull * REST + (alpha - alphaFull * REST) * wake
    }
    data[p] = 36 + tone * 74
    data[p + 1] = 32 + tone * 62
    data[p + 2] = 26 + tone * 46
    data[p + 3] = alpha
  }
  fieldCtx.putImageData(image, 0, 0)
  view.clearRect(0, 0, canvas.width, canvas.height)
  view.imageSmoothingEnabled = true
  view.drawImage(field, 0, 0, canvas.width, canvas.height)
  if (pattern) {
    view.globalCompositeOperation = 'source-atop'
    view.globalAlpha = 0.46
    view.fillStyle = pattern
    view.fillRect(0, 0, canvas.width, canvas.height)
    view.globalAlpha = 1
    view.globalCompositeOperation = 'source-over'
  }
}

function makeKernel(size) {
  const k = new Float32Array(size * size)
  const c = (size - 1) / 2
  let peak = 0
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = (x - c) / c
      const dy = (y - c) / c
      const broad = Math.exp(-(dx * dx * 0.85 + dy * dy * 1.15) * 1.28)
      const lobe = Math.exp(-((dx - 0.16) ** 2 * 1.3 + (dy + 0.1) ** 2) * 3.4) * 0.42
      const wisp = Math.exp(-((dx + 0.2) ** 2 + (dy - 0.14) ** 2 * 1.6) * 2.6) * 0.22
      const edge = Math.max(0, 1 - Math.hypot(dx, dy))
      const n = 0.78 + hash(x, y) * 0.34
      const v = (broad + lobe + wisp) * edge * edge * n
      k[y * size + x] = v
      if (v > peak) peak = v
    }
  }
  if (peak > 0) {
    for (let i = 0; i < k.length; i += 1) k[i] /= peak
  }
  return k
}

function makeGrain(length) {
  const data = new Uint8Array(length)
  let seed = 0x6d2b79f5
  for (let i = 0; i < length; i += 1) {
    seed = (seed * 1664525 + 1013904223) >>> 0
    data[i] = seed >>> 24
  }
  return data
}

function grainTile(source) {
  const tile = document.createElement('canvas')
  tile.width = 128
  tile.height = 128
  const ctx = tile.getContext('2d')
  const pixels = ctx.createImageData(128, 128)
  const data = pixels.data
  for (let i = 0; i < 128 * 128; i += 1) {
    const n = source[i & (source.length - 1)]
    const p = i * 4
    const light = n > 150
    data[p] = light ? 214 : 24
    data[p + 1] = light ? 204 : 20
    data[p + 2] = light ? 184 : 16
    data[p + 3] = 34 + (n & 55)
  }
  ctx.putImageData(pixels, 0, 0)
  return tile
}

function hash(x, y) {
  const n = (x * 374761393 + y * 668265263) >>> 0
  return ((n ^ (n >>> 13)) >>> 0) % 1000 / 1000
}
