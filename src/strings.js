const COUNT = 8
const REACH = 42
const BEND = 22
const FOLLOW = 220
const WAVE = 6.4
const DAMP = 8.2
const COUPLE = WAVE / (1 / COUNT) ** 2

const book = new Map()
const pointer = { x: -1e5, y: -1e5, on: false }
let raf = 0
let last = 0
let listening = false

export function bindLeaders(svg) {
  if (!svg) return
  book.clear()
  svg.querySelectorAll('path[data-anchor]').forEach((path) => {
    const u = new Float64Array(COUNT + 1)
    const v = new Float64Array(COUNT + 1)
    const target = new Float64Array(COUNT + 1)
    const pts = Array.from({ length: COUNT + 1 }, () => ({ x: 0, y: 0 }))
    book.set(path.dataset.anchor, {
      path,
      ax: 0,
      ay: 0,
      bx: 0,
      by: 0,
      has: false,
      u,
      v,
      target,
      pts,
      prevSign: 0,
      d: '',
    })
  })
  if (!listening) {
    listening = true
    window.addEventListener('pointermove', onMove, { passive: true })
    document.addEventListener('pointerout', onLeave)
  }
}

export function releaseLeaders() {
  if (raf) cancelAnimationFrame(raf)
  raf = 0
  if (listening) {
    listening = false
    window.removeEventListener('pointermove', onMove)
    document.removeEventListener('pointerout', onLeave)
  }
  book.clear()
}

export function moveLeader(name, x1, y1, x2, y2) {
  const string = book.get(name)
  if (!string) return
  const moved = !string.has
    || Math.abs(string.ax - x1) > 0.2
    || Math.abs(string.ay - y1) > 0.2
    || Math.abs(string.bx - x2) > 0.2
    || Math.abs(string.by - y2) > 0.2
  string.ax = x1
  string.ay = y1
  string.bx = x2
  string.by = y2
  string.has = true
  if (moved) wake()
}

function onMove(event) {
  if (event.pointerType && event.pointerType !== 'mouse' && event.pointerType !== 'pen') return
  pointer.x = event.clientX
  pointer.y = event.clientY
  pointer.on = true
  if (nearAny() || disturbed()) wake()
}

function onLeave(event) {
  if (event.relatedTarget) return
  pointer.on = false
  pointer.x = -1e5
  pointer.y = -1e5
  if (disturbed()) wake()
}

function wake() {
  if (raf) return
  last = performance.now()
  raf = requestAnimationFrame(tick)
}

function tick() {
  const now = performance.now()
  const dt = Math.min(0.032, Math.max(0, (now - last) / 1000))
  last = now
  const steps = Math.max(1, Math.ceil(dt / 0.008))
  const h = dt / steps
  let again = false
  book.forEach((string) => {
    if (!string.has || string.path.getAttribute('visibility') === 'hidden') return
    influence(string)
    for (let step = 0; step < steps; step += 1) integrate(string, h)
    draw(string)
    if (disturbedString(string)) again = true
  })
  raf = again ? requestAnimationFrame(tick) : 0
}

function influence(string) {
  const target = string.target
  target.fill(0)
  if (!pointer.on) {
    string.prevSign = 0
    return
  }
  const dx = string.bx - string.ax
  const dy = string.by - string.ay
  const len = Math.hypot(dx, dy) || 1
  const tx = dx / len
  const ty = dy / len
  const nx = -ty
  const ny = tx
  const along = ((pointer.x - string.ax) * tx + (pointer.y - string.ay) * ty) / len
  if (along < 0.03 || along > 0.97) {
    string.prevSign = 0
    return
  }
  const cx = string.ax + tx * along * len
  const cy = string.ay + ty * along * len
  const signed = (pointer.x - cx) * nx + (pointer.y - cy) * ny
  const gap = Math.abs(signed)
  if (gap > REACH) {
    string.prevSign = 0
    return
  }
  const falloff = Math.cos((gap / REACH) * Math.PI * 0.5)
  const sign = Math.sign(signed) || string.prevSign || 1
  const amp = -sign * falloff * BEND
  if (string.prevSign && sign !== string.prevSign) {
    const kick = -sign * Math.min(26, 14 + gap * 0.3)
    for (let i = 1; i < COUNT; i += 1) {
      const weight = kernel(i / COUNT, along)
      string.v[i] += kick * weight
    }
  }
  string.prevSign = sign
  for (let i = 1; i < COUNT; i += 1) target[i] = amp * kernel(i / COUNT, along)
}

function kernel(point, center) {
  const d = point - center
  return Math.exp(-(d * d) / 0.07)
}

function integrate(string, h) {
  const { u, v, target } = string
  for (let i = 1; i < COUNT; i += 1) {
    const bend = u[i - 1] - 2 * u[i] + u[i + 1]
    const acc = bend * COUPLE + (target[i] - u[i]) * FOLLOW - v[i] * DAMP
    v[i] += acc * h
    u[i] += v[i] * h
    if (u[i] > 24) u[i] = 24
    else if (u[i] < -24) u[i] = -24
  }
  u[0] = 0
  u[COUNT] = 0
  v[0] = 0
  v[COUNT] = 0
}

function draw(string) {
  let peak = 0
  for (let i = 1; i < COUNT; i += 1) {
    peak = Math.max(peak, Math.abs(string.u[i]), Math.abs(string.v[i]) * 0.05)
  }
  if (peak < 0.35) {
    write(string, `M${string.ax.toFixed(1)} ${string.ay.toFixed(1)}L${string.bx.toFixed(1)} ${string.by.toFixed(1)}`)
    return
  }
  const dx = string.bx - string.ax
  const dy = string.by - string.ay
  const len = Math.hypot(dx, dy) || 1
  const nx = -dy / len
  const ny = dx / len
  const pts = string.pts
  for (let i = 0; i <= COUNT; i += 1) {
    const t = i / COUNT
    pts[i].x = string.ax + dx * t + nx * string.u[i]
    pts[i].y = string.ay + dy * t + ny * string.u[i]
  }
  let d = `M${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`
  for (let i = 0; i < COUNT; i += 1) {
    const p0 = pts[Math.max(0, i - 1)]
    const p1 = pts[i]
    const p2 = pts[i + 1]
    const p3 = pts[Math.min(COUNT, i + 2)]
    const c1x = p1.x + (p2.x - p0.x) / 6
    const c1y = p1.y + (p2.y - p0.y) / 6
    const c2x = p2.x - (p3.x - p1.x) / 6
    const c2y = p2.y - (p3.y - p1.y) / 6
    d += `C${c1x.toFixed(1)} ${c1y.toFixed(1)} ${c2x.toFixed(1)} ${c2y.toFixed(1)} ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`
  }
  write(string, d)
}

function write(string, d) {
  if (d === string.d) return
  string.d = d
  string.path.setAttribute('d', d)
}

function disturbedString(string) {
  for (let i = 1; i < COUNT; i += 1) {
    if (Math.abs(string.u[i]) > 0.3 || Math.abs(string.v[i]) > 0.3 || Math.abs(string.target[i]) > 0.2) return true
  }
  return false
}

function disturbed() {
  for (const string of book.values()) {
    if (disturbedString(string)) return true
  }
  return false
}

function nearAny() {
  for (const string of book.values()) {
    if (!string.has) continue
    if (gapTo(string) < REACH + 10) return true
  }
  return false
}

function gapTo(string) {
  const dx = string.bx - string.ax
  const dy = string.by - string.ay
  const len = Math.hypot(dx, dy) || 1
  const tx = dx / len
  const ty = dy / len
  let along = ((pointer.x - string.ax) * tx + (pointer.y - string.ay) * ty) / len
  along = Math.max(0, Math.min(1, along))
  const cx = string.ax + tx * along * len
  const cy = string.ay + ty * along * len
  return Math.hypot(pointer.x - cx, pointer.y - cy)
}
