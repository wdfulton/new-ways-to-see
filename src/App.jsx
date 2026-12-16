import { useLayoutEffect, useRef } from 'react'
import { playOpening } from './opening.js'
import { mountLetters } from './letters.js'
import { mountPaper } from './paper.js'
import { mountMobileType } from './mobileType.js'

function Mark() {
  const rays = []
  for (let i = 0; i < 8; i += 1) {
    const angle = (i / 8) * Math.PI * 2
    rays.push(
      <line
        key={i}
        x1={12 + Math.cos(angle) * 6.1}
        y1={12 + Math.sin(angle) * 6.1}
        x2={12 + Math.cos(angle) * 9.4}
        y2={12 + Math.sin(angle) * 9.4}
      />,
    )
  }
  return (
    <svg className="mark" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="3.15" />
      <g>{rays}</g>
    </svg>
  )
}

function Dial() {
  const ticks = []
  for (let i = 0; i < 24; i += 1) {
    const cardinal = i % 6 === 0
    ticks.push(
      <line
        key={i}
        x1="50"
        y1={cardinal ? 14 : 16}
        x2="50"
        y2={cardinal ? 20 : 19}
        transform={`rotate(${i * 15} 50 50)`}
      />,
    )
  }
  return (
    <svg className="dial" viewBox="0 0 100 100" aria-hidden="true">
      <circle className="dial-ring" cx="50" cy="50" r="38" />
      <g className="ticks">{ticks}</g>
      <g className="needle" data-needle>
        <line x1="50" y1="50" x2="50" y2="18" />
        <line className="needle-tail" x1="50" y1="54" x2="50" y2="64" />
        <circle cx="50" cy="50" r="1.7" />
      </g>
    </svg>
  )
}

function hasWebGL2() {
  try {
    const canvas = document.createElement('canvas')
    const gl = canvas.getContext('webgl2')
    if (!gl) return false
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return true
  } catch {
    return false
  }
}

export default function App() {
  const canvasRef = useRef(null)
  const leadersRef = useRef(null)
  const headingRef = useRef(null)
  const pitchRef = useRef(null)
  const statusRef = useRef(null)

  useLayoutEffect(() => {
    const cancelType = mountMobileType()
    const cancelOpening = playOpening()
    const cancelLetters = mountLetters()
    const cancelPaper = mountPaper()
    const root = document.documentElement
    let dispose = () => {}
    let cancelled = false
    let safety = 0
    const abort = new AbortController()

    const fadeSurface = (element) => {
      if (!element) return
      element.style.transition = 'none'
      element.style.opacity = '0'
      const started = performance.now()
      const step = (now) => {
        const progress = Math.min(1, (now - started) / 900)
        const eased = 1 - (1 - progress) ** 3
        element.style.opacity = String(eased)
        if (progress < 1) requestAnimationFrame(step)
      }
      requestAnimationFrame(step)
    }

    const watch = new MutationObserver(() => {
      if (root.dataset.view !== 'live') return
      watch.disconnect()
      fadeSurface(canvasRef.current)
      fadeSurface(leadersRef.current)
    })
    watch.observe(root, { attributes: true, attributeFilter: ['data-view'] })

    const startSculpture = () => {
      if (cancelled || startSculpture.ran) return
      startSculpture.ran = true
      window.clearTimeout(safety)
      if (!hasWebGL2()) {
        root.dataset.view = 'fallback'
        if (statusRef.current) statusRef.current.textContent = 'This cast needs WebGL'
        return
      }
      root.dataset.view = 'loading'
      ;(async () => {
        const { mountSculpture } = await import('./three/sculpture.js')
        if (cancelled) return
        const needle = document.querySelector('[data-needle]')
        const api = mountSculpture({
          canvas: canvasRef.current,
          heading: headingRef.current,
          pitch: pitchRef.current,
          needle,
          leaders: leadersRef.current,
          status: statusRef.current,
          facets: null,
          light: null,
          latency: null,
          signal: abort.signal,
        })
        dispose = () => api.dispose()
      })()
    }

    if (window.__helioOpenDone || !root.classList.contains('is-opening')) {
      startSculpture()
    } else {
      window.addEventListener('helio-open-done', startSculpture, { once: true })
      safety = window.setTimeout(startSculpture, 11500)
    }

    return () => {
      cancelType()
      cancelOpening()
      cancelLetters()
      cancelPaper()
      cancelled = true
      watch.disconnect()
      window.removeEventListener('helio-open-done', startSculpture)
      window.clearTimeout(safety)
      abort.abort()
      dispose()
    }
  }, [])

  return (
    <main className="stage" id="top">
      <p className="sr-only">
        Heliograph. A halftone cast of Aphrodite turns to follow the pointer.
      </p>

      <header className="nav">
        <a className="brand" href="#top" onClick={(event) => event.preventDefault()}>
          <Mark />
          Heliograph
        </a>
        <nav className="nav-links" aria-label="Studio" onClick={(event) => {
          if (event.target.closest('a')) event.preventDefault()
        }}>
          <a href="#work">Work</a>
          <a href="#archive">Archive</a>
          <a href="#practice">Practice</a>
          <a href="#colophon">Colophon</a>
        </nav>
      </header>

      <h1 className="headline" aria-label="New ways to see. We solve the practical problems of visual culture">
        <span className="headline-left">
          <span className="line">New</span>
          <span className="line">ways</span>
          <span className="line">to see</span>
          <span className="headline-right">
            <span className="line">We solve the</span>
            <span className="line">practical problems</span>
            <span className="line">of visual culture</span>
          </span>
        </span>
      </h1>

      <canvas ref={canvasRef} aria-hidden="true" />

      <p className="status" ref={statusRef}>Opening the archive</p>

      <svg className="leaders" ref={leadersRef} aria-hidden="true">
        <path data-anchor="temple" fill="none" />
        <path data-anchor="chest" fill="none" />
        <path data-anchor="shoulder" fill="none" />
      </svg>

      <aside className="note note-latency" data-anchor="temple">
        <i className="sq" />
        <div>
          <strong>Design</strong>
        </div>
      </aside>

      <aside className="note note-facets" data-anchor="chest">
        <i className="sq" />
        <div>
          <strong>Digital experiences</strong>
        </div>
      </aside>

      <aside className="note note-light" data-anchor="shoulder">
        <i className="sq" />
        <div>
          <strong>Photography</strong>
        </div>
      </aside>

      <section className="intro">
        <p>
          An independent creative studio working at<br />
          the intersection of art, design and<br />
          technology.
        </p>
        <p className="disciplines">Photography / Design / Digital experiences</p>
        <div className="actions">
          <button className="cta" type="button">
            Contact us <span className="arrow">→</span>
          </button>
        </div>
      </section>

      <footer className="colophon">
        <div className="compass" aria-hidden="true">
          <Dial />
          <p className="bearing" ref={headingRef}>HEADING 180° S</p>
          <p className="bearing bearing-pitch" ref={pitchRef}>PITCH +0.0°</p>
        </div>
      </footer>
    </main>
  )
}
