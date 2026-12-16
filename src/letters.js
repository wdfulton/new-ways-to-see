const REACH = 156
const YAW = 16
const PITCH = 12
const DEPTH = 14
const LIMIT = 16
const EASE = 150

export function mountLetters() {
  const root = document.documentElement
  let disposed = false
  let armed = false
  let waited = false
  let letters = []
  let lines = []
  let raf = 0
  let last = 0
  const pointer = { x: -1e5, y: -1e5 }

  const finish = () => {
    if (disposed || armed) return
    if (!waited && document.fonts && !document.fonts.check('500 16px "Fraunces Variable"')) {
      waited = true
      document.fonts.ready.then(finish)
      return
    }
    armed = true
    build()
    window.addEventListener('pointermove', onMove, { passive: true })
    document.addEventListener('pointerout', onLeave)
    window.addEventListener('resize', onResize)
    document.fonts?.addEventListener('loadingdone', onFonts)
  }

  if (window.__helioOpenDone || !root.classList.contains('is-opening')) finish()
  else window.addEventListener('helio-open-done', finish, { once: true })

  function build() {
    if (disposed || letters.length) return
    document.querySelectorAll('.headline-left > .line').forEach((line) => {
      if (!line.querySelector('.line-sizer')) {
        const text = line.textContent
        line.classList.add('is-split')
        line.replaceChildren()
        const sizer = document.createElement('span')
        sizer.className = 'line-sizer'
        sizer.textContent = text
        line.appendChild(sizer)
        for (const ch of text) {
          if (ch === ' ') continue
          const el = document.createElement('span')
          el.className = 'glyph'
          el.textContent = ch
          el.setAttribute('aria-hidden', 'true')
          line.appendChild(el)
        }
      }
      line.querySelectorAll('.glyph').forEach((el) => {
        letters.push({ el, line, x: 0, y: 0, yaw: 0, pitch: 0, depth: 0 })
      })
      lines.push(line)
    })
    layout()
  }

  function layout() {
    if (!lines.length) return
    const range = document.createRange()
    letters.forEach((letter) => { letter.el.style.transform = '' })
    lines.forEach((line) => line.classList.remove('is-tilting'))
    lines.forEach((line) => {
      const node = line.querySelector('.line-sizer')?.firstChild
      const text = node ? node.textContent : ''
      const glyphs = letters.filter((letter) => letter.line === line)
      if (!node || glyphs.length === 0) return
      const host = line.getBoundingClientRect()
      let index = 0
      for (let i = 0; i < text.length; i += 1) {
        if (text[i] === ' ') continue
        range.setStart(node, i)
        range.setEnd(node, i)
        const pen = range.getBoundingClientRect().left - host.left
        glyphs[index].el.style.left = `${pen}px`
        glyphs[index].el.style.top = '0px'
        index += 1
      }
      index = 0
      for (let i = 0; i < text.length; i += 1) {
        if (text[i] === ' ') continue
        const letter = glyphs[index]
        range.setStart(node, i)
        range.setEnd(node, i + 1)
        const ink = range.getBoundingClientRect()
        range.selectNodeContents(letter.el)
        const got = range.getBoundingClientRect()
        const left = parseFloat(letter.el.style.left) - (got.left - ink.left)
        const top = parseFloat(letter.el.style.top) - (got.top - ink.top)
        letter.el.style.left = `${left}px`
        letter.el.style.top = `${top}px`
        index += 1
      }
      const placed = line.getBoundingClientRect()
      const originY = placed.height * 0.46
      glyphs.forEach((letter) => {
        range.selectNodeContents(letter.el)
        const ink = range.getBoundingClientRect()
        const box = letter.el.getBoundingClientRect()
        const ox = ink.left + ink.width / 2 - box.left
        const oy = placed.top + originY - box.top
        letter.el.style.transformOrigin = `${ox}px ${oy}px`
        letter.x = ink.left + ink.width / 2
        letter.y = placed.top + originY
      })
    })
  }

  function onMove(event) {
    if (event.pointerType && event.pointerType !== 'mouse' && event.pointerType !== 'pen') return
    pointer.x = event.clientX
    pointer.y = event.clientY
    wake()
  }

  function onLeave(event) {
    if (event.relatedTarget) return
    pointer.x = -1e5
    pointer.y = -1e5
    wake()
  }

  function onResize() {
    layout()
    wake()
  }

  function onFonts() {
    layout()
  }

  function wake() {
    if (raf || disposed) return
    last = performance.now()
    raf = requestAnimationFrame(tick)
  }

  function tick() {
    if (disposed) return
    const now = performance.now()
    const dt = Math.min(48, Math.max(0, now - last))
    last = now
    const ease = 1 - Math.exp(-dt / EASE)
    const active = new Set()
    let alive = false
    for (let i = 0; i < letters.length; i += 1) {
      const letter = letters[i]
      const dx = pointer.x - letter.x
      const dy = pointer.y - letter.y
      const dist = Math.hypot(dx, dy)
      const influence = Math.exp(-(dist * dist) / (2 * REACH * REACH))
      let yaw = 0
      let pitch = 0
      let depth = 0
      if (influence > 0.02) {
        yaw = clamp(dx / 40, -1, 1) * YAW * influence
        pitch = clamp(dy / 52, -1, 1) * PITCH * influence
        depth = influence * DEPTH
        yaw = clamp(yaw, -LIMIT, LIMIT)
        pitch = clamp(pitch, -LIMIT, LIMIT)
      }
      letter.yaw += (yaw - letter.yaw) * ease
      letter.pitch += (pitch - letter.pitch) * ease
      letter.depth += (depth - letter.depth) * ease
      if (influence > 0.02) alive = true
      const moving = Math.abs(letter.yaw) > 0.04 || Math.abs(letter.pitch) > 0.04 || letter.depth > 0.12
      if (moving) {
        letter.el.style.transform = `translateZ(${letter.depth.toFixed(2)}px) rotateX(${letter.pitch.toFixed(2)}deg) rotateY(${letter.yaw.toFixed(2)}deg)`
        active.add(letter.line)
        alive = true
      } else if (letter.el.style.transform) {
        letter.el.style.transform = ''
        letter.yaw = 0
        letter.pitch = 0
        letter.depth = 0
      }
    }
    lines.forEach((line) => line.classList.toggle('is-tilting', active.has(line)))
    raf = alive ? requestAnimationFrame(tick) : 0
  }

  return () => {
    disposed = true
    if (raf) cancelAnimationFrame(raf)
    window.removeEventListener('helio-open-done', finish)
    window.removeEventListener('pointermove', onMove)
    document.removeEventListener('pointerout', onLeave)
    window.removeEventListener('resize', onResize)
    document.fonts?.removeEventListener('loadingdone', onFonts)
  }
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value))
}
