import * as THREE from 'three'

const STROKE = 1.02
const PERSPECTIVE = 920

const cover = document.createElement('canvas')
const ctx = cover.getContext('2d', { alpha: true })
let texture = null
let signature = ''

export function syncOutline(renderer, uniforms) {
  const view = renderer.domElement
  const box = view.getBoundingClientRect()
  const width = renderer.domElement.width
  const height = renderer.domElement.height
  if (width < 2 || height < 2 || box.width < 2 || box.height < 2) return

  const glyphs = document.querySelectorAll('h1.headline > .headline-left > .line .glyph')
  const host = document.querySelector('h1.headline > .headline-left')
  if (!glyphs.length || !host) return

  const hostBox = host.getBoundingClientRect()
  let mark = `${width}x${height}:${Math.round(hostBox.left)}:${Math.round(hostBox.top)}:${Math.round(hostBox.width)}:${glyphs.length}`
  glyphs.forEach((glyph) => {
    mark += `|${glyph.textContent}${glyph.style.left}${glyph.style.top}${glyph.style.transform}`
  })
  uniforms.uResolution.value.set(width, height)
  if (mark === signature && texture) return
  signature = mark

  const sample = getComputedStyle(glyphs[0])
  const fontSize = parseFloat(sample.fontSize) || 16
  const scaleX = width / box.width
  const scaleY = height / box.height
  const pad = fontSize * 0.55
  const x = Math.max(0, Math.floor((hostBox.left - box.left) * scaleX - pad * scaleX))
  const y = Math.max(0, Math.floor((hostBox.top - box.top) * scaleY - pad * scaleY))
  const w = Math.max(1, Math.min(width - x, Math.ceil(hostBox.width * scaleX + pad * scaleX * 2)))
  const h = Math.max(1, Math.min(height - y, Math.ceil(hostBox.height * scaleY + pad * scaleY * 2)))
  if (cover.width !== w || cover.height !== h) {
    cover.width = w
    cover.height = h
    texture = null
  }
  ctx.clearRect(0, 0, w, h)
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.miterLimit = 2
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.strokeStyle = '#f3ead7'

  glyphs.forEach((glyph) => {
    const style = getComputedStyle(glyph)
    ctx.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
    if ('fontVariationSettings' in ctx) ctx.fontVariationSettings = style.fontVariationSettings
    const lineWidth = STROKE * ((scaleX + scaleY) * 0.5)
    ctx.lineWidth = Math.max(0.75 * scaleX, Math.min(lineWidth, STROKE * scaleX))
    const line = glyph.parentElement
    const lineBox = line.getBoundingClientRect()
    const left = parseFloat(glyph.style.left) || 0
    const top = parseFloat(glyph.style.top) || 0
    const glyphBox = glyph.getBoundingClientRect()
    const localX = (glyph.style.transform ? (lineBox.left - box.left) * scaleX + left * scaleX : (glyphBox.left - box.left) * scaleX) - x
    const localY = (glyph.style.transform ? (lineBox.top - box.top) * scaleY + top * scaleY : (glyphBox.top - box.top) * scaleY) - y
    const baseline = baselineOf(style) * scaleY
    ctx.save()
    if (glyph.style.transform) {
      const origin = glyph.style.transformOrigin.split(' ')
      const ox = (parseFloat(origin[0]) || 0) * scaleX
      const oy = (parseFloat(origin[1]) || 0) * scaleY
      const matrix = new DOMMatrix(style.transform)
      const depth = /translateZ\(([-\d.]+)px\)/.exec(glyph.style.transform)
      const z = depth ? parseFloat(depth[1]) : 0
      const lift = PERSPECTIVE / (PERSPECTIVE - z)
      ctx.translate(localX + ox, localY + oy)
      ctx.scale(lift, lift)
      ctx.transform(matrix.a, matrix.b, matrix.c, matrix.d, 0, 0)
      ctx.translate(-ox, -oy)
      ctx.strokeText(glyph.textContent, 0, baseline)
    } else {
      ctx.strokeText(glyph.textContent, localX, localY + baseline)
    }
    ctx.restore()
  })

  if (!texture) {
    texture = new THREE.CanvasTexture(cover)
    texture.generateMipmaps = false
    texture.minFilter = THREE.LinearFilter
    texture.magFilter = THREE.LinearFilter
    texture.wrapS = THREE.ClampToEdgeWrapping
    texture.wrapT = THREE.ClampToEdgeWrapping
    texture.colorSpace = THREE.NoColorSpace
    texture.flipY = false
    texture.premultiplyAlpha = false
    uniforms.uCover.value = texture
  }
  texture.needsUpdate = true
  uniforms.uCoverRect.value.set(x, y, w, h)
}

export function releaseOutline(uniforms) {
  texture?.dispose()
  texture = null
  signature = ''
  if (uniforms) {
    uniforms.uCoverRect.value.set(0, 0, 0, 0)
  }
}

function baselineOf(style) {
  const lineHeight = parseFloat(style.lineHeight)
  if (lineHeight) return lineHeight
  return parseFloat(style.fontSize) || 0
}
