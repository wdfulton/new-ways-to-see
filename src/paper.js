const KERNEL = 73
const TOUCH_KERNEL = 91
const PHONE_TOUCH_KERNEL = 105
const CEIL = 168
const INV_CEIL = 1 / CEIL
const COLS = 140
const GAIN = 1.125
const REST = 0.1
const FADE = 6300
const LINGER = 9600
const LAG = 120

export function mountPaper() {
  const flag = new URLSearchParams(window.location.search).get('paper')
  if (flag === '0' || flag === 'off') return () => {}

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
let mix
let image
let cols
let rows
let kernel
let touchKernel
let phoneTouchKernel
let useTouch = false
let phone = false
let grain
let tile
let pattern
let active
let mark
let count = 0
let raf = 0
let last = 0
let touchId = -1
let bounds = { left: 0, top: 0, width: 1, height: 1 }
let pointer = { x: 0, y: 0, live: false }
let brush = { x: 0, y: 0, ready: false, join: false, snap: false }
let resizeObserver

function arm() {
  const stage = document.querySelector('.stage')
  if (!stage) return
  document.documentElement.classList.add('is-paper')
  kernel = makeKernel(KERNEL)
  touchKernel = scaleKernel(kernel, KERNEL, TOUCH_KERNEL)
  phoneTouchKernel = scaleKernel(kernel, KERNEL, PHONE_TOUCH_KERNEL)
  grain = makeGrain(4096)
  tile = grainTile(grain)

  canvas = document.createElement('canvas')
  canvas.className = 'paper'
  canvas.setAttribute('aria-hidden', 'true')
  stage.prepend(canvas)
  view = canvas.getContext('2d', { alpha: true, desynchronized: true })

  field = document.createElement('canvas')
  fieldCtx = field.getContext('2d', { alpha: true })

  fit()
  window.addEventListener('pointerdown', onDown, { passive: true })
  window.addEventListener('pointermove', onMove, { passive: true })
  window.addEventListener('pointerup', onUp, { passive: true })
  window.addEventListener('pointercancel', onUp, { passive: true })
  document.addEventListener('pointerout', onLeave)
  window.addEventListener('resize', fit)
  resizeObserver = new ResizeObserver(fit)
  resizeObserver.observe(stage)
}

function disarm() {
  if (raf) cancelAnimationFrame(raf)
  raf = 0
  window.removeEventListener('pointerdown', onDown)
  window.removeEventListener('pointermove', onMove)
  window.removeEventListener('pointerup', onUp)
  window.removeEventListener('pointercancel', onUp)
  document.removeEventListener('pointerout', onLeave)
  window.removeEventListener('resize', fit)
  resizeObserver?.disconnect()
  canvas?.remove()
  document.documentElement.classList.remove('is-paper')
  canvas = null
  count = 0
  touchId = -1
}

function fit() {
  if (!canvas || !view) return
  const visual = window.visualViewport?.width
  const layout = document.documentElement.clientWidth
  const viewport = Math.min(window.innerWidth || Infinity, visual || Infinity, layout || Infinity)
  phone = viewport <= 760 || window.matchMedia('(max-width: 760px)').matches
  const rect = canvas.parentElement.getBoundingClientRect()
  bounds = rect
  const width = Math.max(1, Math.round(rect.width))
  const height = Math.max(1, Math.round(rect.height))
  const viewW = Math.min(760, Math.max(320, Math.round(width * 0.46)))
  const viewH = Math.max(1, Math.round(viewW * (height / width)))
  if (canvas.width !== viewW || canvas.height !== viewH) {
    canvas.width = viewW
    canvas.height = viewH
    view.imageSmoothingEnabled = true
    pattern = view.createPattern(tile, 'repeat')
  }
  const nextCols = COLS
  const nextRows = Math.max(40, Math.round(nextCols * (height / width)))
  if (nextCols !== cols || nextRows !== rows) {
    cols = nextCols
    rows = nextRows
    const cells = cols * rows
    exp = new Float32Array(cells)
    peak = new Float32Array(cells)
    mix = new Float32Array(cells)
    active = new Int32Array(cells)
    mark = new Uint8Array(cells)
    count = 0
    for (let i = 0; i < cells; i += 1) {
      const speck = grain[(i * 17) & 4095] / 255
      mix[i] = (0.92 + speck * 0.14) * GAIN
    }
    field.width = cols
    field.height = rows
    image = fieldCtx.createImageData(cols, rows)
    brush.ready = false
    brush.join = false
    brush.snap = false
  }
}

function interactive(target) {
  return !!(target && target.closest && target.closest('a, button, input, textarea, select, label, summary'))
}

function place(event, snap) {
  const width = bounds.width || 1
  const height = bounds.height || 1
  pointer.x = ((event.clientX - bounds.left) / width) * cols
  pointer.y = ((event.clientY - bounds.top) / height) * rows
  pointer.live = true
  if (snap || !brush.ready) {
    brush.x = pointer.x
    brush.y = pointer.y
    brush.ready = true
    brush.snap = true
  }
}

function onDown(event) {
  if (!canvas || event.pointerType !== 'touch') return
  if (touchId !== -1) return
  if (interactive(event.target)) return
  touchId = event.pointerId
  useTouch = true
  place(event, true)
  brush.join = true
  wake()
}

function onMove(event) {
  if (!canvas) return
  const type = event.pointerType
  if (type === 'touch') {
    if (event.pointerId !== touchId) return
    useTouch = true
  } else if (type && type !== 'mouse' && type !== 'pen') {
    return
  } else {
    useTouch = false
  }
  place(event, !brush.join)
  brush.join = true
  wake()
}

function onUp(event) {
  if (event.pointerType !== 'touch' || event.pointerId !== touchId) return
  touchId = -1
  brush.join = false
}

function onLeave(event) {
  if (event.relatedTarget) return
  brush.join = false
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

  const moving = follow(dt)
  const decay = Math.exp(-dt / FADE)
  const linger = Math.exp(-dt / LINGER)
  let fading = false
  let n = count
  let minX = cols
  let minY = rows
  let maxX = -1
  let maxY = -1
  const data = image.data

  for (let a = 0; a < n; ) {
    const i = active[a]
    const top = peak[i]
    const base = top * REST
    let value = exp[i]
    if (value > base) {
      const rate = grain[i & 4095] > 168 ? linger : decay
      let next = base + (value - base) * rate
      if (next - base < 0.35) next = base
      else fading = true
      value = next
      exp[i] = value
    }
    write(data, i, value, top)
    const x = i - ((i / cols) | 0) * cols
    const y = (i / cols) | 0
    if (x < minX) minX = x
    if (y < minY) minY = y
    if (x > maxX) maxX = x
    if (y > maxY) maxY = y
    if (value <= base) {
      n -= 1
      active[a] = active[n]
      mark[i] = 0
    } else {
      a += 1
    }
  }
  count = n

  if (maxX >= minX) {
    fieldCtx.putImageData(image, 0, 0, minX, minY, maxX - minX + 1, maxY - minY + 1)
    blit()
  }
  raf = moving || fading ? requestAnimationFrame(tick) : 0
}

function follow(dt) {
  if (!pointer.live || !brush.ready) return false
  if (brush.snap) {
    brush.snap = false
    stamp(brush.x, brush.y, 7.5 * (dt / 16))
    return true
  }
  const dx = pointer.x - brush.x
  const dy = pointer.y - brush.y
  const dist = Math.hypot(dx, dy)
  if (dist < 0.18) return false
  const t = 1 - Math.exp(-dt / LAG)
  const x = brush.x + dx * t
  const y = brush.y + dy * t
  stroke(brush.x, brush.y, x, y, dt)
  brush.x = x
  brush.y = y
  return true
}

function stroke(x0, y0, x1, y1, dt) {
  const dx = x1 - x0
  const dy = y1 - y0
  const dist = Math.hypot(dx, dy)
  const steps = Math.max(1, Math.ceil(dist / 2.2))
  const share = 7.5 * (dt / 16) * Math.min(1, 4 / steps)
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps
    const drift = Math.sin((x0 + y0 + i) * 0.7) * 0.35
    stamp(x0 + dx * t + drift, y0 + dy * t - drift * 0.6, share)
  }
}

function stamp(x, y, amount) {
  let source = kernel
  let size = KERNEL
  if (useTouch) {
    if (phone) {
      source = phoneTouchKernel
      size = PHONE_TOUCH_KERNEL
    } else {
      source = touchKernel
      size = TOUCH_KERNEL
    }
  }
  const half = size >> 1
  const x0 = Math.round(x) - half
  const y0 = Math.round(y) - half
  for (let ky = 0; ky < size; ky += 1) {
    const py = y0 + ky
    if (py < 0 || py >= rows) continue
    const row = py * cols
    const krow = ky * size
    for (let kx = 0; kx < size; kx += 1) {
      const px = x0 + kx
      if (px < 0 || px >= cols) continue
      const add = source[krow + kx] * amount
      if (add < 0.15) continue
      const i = row + px
      const next = exp[i] + add
      const capped = next > CEIL ? CEIL : next
      exp[i] = capped
      if (capped > peak[i]) peak[i] = capped
      if (mark[i] === 0) {
        mark[i] = 1
        active[count] = i
        count += 1
      }
    }
  }
}

function write(data, i, value, top) {
  const p = i * 4
  if (value < 0.8) {
    data[p + 3] = 0
    return
  }
  const scale = mix[i]
  const liveRaw = value * scale * INV_CEIL
  const toneLive = liveRaw > 1 ? 1 : liveRaw
  let tone = toneLive
  let alpha = 58 + toneLive * 156
  if (alpha > 232) alpha = 232
  if (top > value + 0.2) {
    const fullRaw = top * scale * INV_CEIL
    const toneFull = fullRaw > 1 ? 1 : fullRaw
    let alphaFull = 58 + toneFull * 156
    if (alphaFull > 232) alphaFull = 232
    const span = top * (1 - REST)
    let fade = span > 0 ? (value - top * REST) / span : 0
    if (fade < 0) fade = 0
    else if (fade > 1) fade = 1
    tone = toneFull + (toneLive - toneFull) * fade
    alpha = alphaFull * REST + (alpha - alphaFull * REST) * fade
  }
  alpha *= 0.85
  if (phone && useTouch) alpha *= 1.05
  data[p] = 176 - tone * 28
  data[p + 1] = 166 - tone * 30
  data[p + 2] = 150 - tone * 32
  data[p + 3] = alpha
}

function blit() {
  view.clearRect(0, 0, canvas.width, canvas.height)
  view.imageSmoothingEnabled = true
  view.drawImage(field, 0, 0, canvas.width, canvas.height)
  if (!pattern) return
  view.globalCompositeOperation = 'source-atop'
  view.globalAlpha = 0.46
  view.fillStyle = pattern
  view.fillRect(0, 0, canvas.width, canvas.height)
  view.globalAlpha = 1
  view.globalCompositeOperation = 'source-over'
}

function scaleKernel(source, from, to) {
  const out = new Float32Array(to * to)
  const span = (from - 1) / (to - 1)
  for (let y = 0; y < to; y += 1) {
    const sy = y * span
    const y0 = sy | 0
    const y1 = y0 + 1 < from ? y0 + 1 : y0
    const fy = sy - y0
    for (let x = 0; x < to; x += 1) {
      const sx = x * span
      const x0 = sx | 0
      const x1 = x0 + 1 < from ? x0 + 1 : x0
      const fx = sx - x0
      const row0 = y0 * from
      const row1 = y1 * from
      out[y * to + x] =
        source[row0 + x0] * (1 - fx) * (1 - fy) +
        source[row0 + x1] * fx * (1 - fy) +
        source[row1 + x0] * (1 - fx) * fy +
        source[row1 + x1] * fx * fy
    }
  }
  return out
}

function makeKernel(size) {
  const k = new Float32Array(size * size)
  const c = (size - 1) / 2
  let peakValue = 0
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
      if (v > peakValue) peakValue = v
    }
  }
  if (peakValue > 0) {
    for (let i = 0; i < k.length; i += 1) k[i] /= peakValue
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
  const grainCanvas = document.createElement('canvas')
  grainCanvas.width = 128
  grainCanvas.height = 128
  const ctx = grainCanvas.getContext('2d')
  const pixels = ctx.createImageData(128, 128)
  const data = pixels.data
  for (let i = 0; i < 128 * 128; i += 1) {
    const n = source[i & (source.length - 1)]
    const p = i * 4
    const light = n > 150
    data[p] = light ? 228 : 96
    data[p + 1] = light ? 216 : 86
    data[p + 2] = light ? 196 : 72
    data[p + 3] = 34 + (n & 55)
  }
  ctx.putImageData(pixels, 0, 0)
  return grainCanvas
}

function hash(x, y) {
  const n = (x * 374761393 + y * 668265263) >>> 0
  return ((n ^ (n >>> 13)) >>> 0) % 1000 / 1000
}
