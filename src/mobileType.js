const PHONE = '(max-width: 720px)'
const CAST_WIDTH = 0.63946
const FILL = 0.86
const FOV = 30
const PHONE_SCALE = 0.65
const DEPTH_BULGE = 1.033
const BASE_GAP = 56
const CROWN_LIFT = 16
const SPAN = 2 * Math.tan(((FOV * Math.PI) / 180) / 2)

function bustHeight(width, height) {
  const aspect = width / Math.max(height, 1)
  const byHeight = 1 / FILL / SPAN
  const byWidth = CAST_WIDTH / FILL / (SPAN * aspect)
  const distance = Math.max(byHeight, byWidth)
  const plane = (PHONE_SCALE * height) / (distance * SPAN)
  return plane * DEPTH_BULGE
}

function clear(headline, italic) {
  headline.style.fontSize = ''
  headline.style.top = ''
  if (!italic) return
  italic.style.fontSize = ''
  italic.style.lineHeight = ''
  italic.style.marginTop = ''
  italic.style.letterSpacing = ''
  italic.style.left = ''
  italic.style.top = ''
  italic.style.width = ''
  italic.querySelectorAll('.line').forEach((line) => { line.style.width = '' })
}

function fit() {
  const headline = document.querySelector('.headline-left')
  if (!headline) return
  const italic = headline.querySelector('.headline-right')
  if (!window.matchMedia(PHONE).matches) {
    clear(headline, italic)
    return
  }
  const stage = headline.closest('.stage')
  const intro = document.querySelector('.intro')
  const brand = document.querySelector('.brand')
  if (!stage || !intro) return
  const stageBox = stage.getBoundingClientRect()
  const width = stageBox.width
  const height = stageBox.height
  if (width < 2 || height < 2) return
  const introTop = intro.getBoundingClientRect().top - stageBox.top
  const brandBottom = brand ? brand.getBoundingClientRect().bottom - stageBox.top : 0
  const heightPx = bustHeight(width, height)
  const bustBottom = introTop - BASE_GAP
  let fontSize = (heightPx + CROWN_LIFT) / (3 * 0.72)
  const lines = [...headline.querySelectorAll(':scope > .line')]
  headline.style.fontSize = `${fontSize}px`
  let widest = 0
  for (let i = 0; i < lines.length; i += 1) {
    widest = Math.max(widest, lines[i].getBoundingClientRect().width)
  }
  const room = width - 28
  if (widest > room && widest > 0) fontSize *= room / widest
  headline.style.fontSize = `${fontSize}px`
  const block = lines.length
    ? lines[lines.length - 1].getBoundingClientRect().bottom - lines[0].getBoundingClientRect().top
    : fontSize * 2.16
  let lineTop = bustBottom - block
  const minTop = brandBottom + 8
  if (lineTop < minTop) lineTop = minTop
  headline.style.top = `${lineTop}px`

  if (!italic) return
  const leading = 1.08
  const gap = introTop - (lineTop + block)
  let size = Math.min(18, Math.max(13, (gap - 12) / (3 * leading)))
  italic.style.left = '0'
  italic.style.top = ''
  italic.style.width = 'max-content'
  italic.style.marginTop = '4px'
  italic.style.letterSpacing = '-0.03em'
  italic.style.lineHeight = String(leading)
  italic.style.fontSize = `${size}px`
  const italicLines = [...italic.querySelectorAll('.line')]
  for (let i = 0; i < italicLines.length; i += 1) italicLines[i].style.width = 'max-content'
  for (let guard = 0; guard < 4; guard += 1) {
    let wide = 0
    for (let i = 0; i < italicLines.length; i += 1) {
      wide = Math.max(wide, italicLines[i].getBoundingClientRect().width)
    }
    const last = italicLines[italicLines.length - 1]
    const inkBottom = last ? last.getBoundingClientRect().bottom - stageBox.top : 0
    if (wide <= room && introTop - inkBottom >= 8) break
    size = Math.max(12, size * 0.92)
    italic.style.fontSize = `${size}px`
  }
}

export function mountMobileType() {
  window.__fitMobileType = fit
  fit()
  document.fonts?.ready.then(fit)
  const onResize = () => {
    if (document.documentElement.classList.contains('is-opening')) return
    fit()
  }
  window.addEventListener('resize', onResize)
  window.visualViewport?.addEventListener('resize', onResize)
  return () => {
    window.removeEventListener('resize', onResize)
    window.visualViewport?.removeEventListener('resize', onResize)
  }
}
