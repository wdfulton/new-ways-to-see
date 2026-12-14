import { useEffect, useRef } from 'react'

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
  const facetsRef = useRef(null)
  const lightRef = useRef(null)
  const latencyRef = useRef(null)

  useEffect(() => {
    const root = document.documentElement
    if (!hasWebGL2()) {
      root.dataset.view = 'fallback'
      if (statusRef.current) statusRef.current.textContent = 'This cast needs WebGL'
      return undefined
    }

    root.dataset.view = 'loading'
    let dispose = () => {}
    let cancelled = false
    const abort = new AbortController()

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
        facets: facetsRef.current,
        light: lightRef.current,
        latency: latencyRef.current,
        signal: abort.signal,
      })
      dispose = () => api.dispose()
    })()

    return () => {
      cancelled = true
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

      <h1 className="headline">
        <span className="headline-left">
          <span className="line">New</span>
          <span className="line">ways</span>
          <span className="line">to see</span>
          <span className="headline-right">
            <span className="line">visual culture</span>
          </span>
        </span>
      </h1>

      <canvas ref={canvasRef} aria-hidden="true" />

      <p className="status" ref={statusRef}>Opening the archive</p>

      <svg className="leaders" ref={leadersRef} aria-hidden="true">
        <line data-anchor="temple" />
        <line data-anchor="chest" />
        <line data-anchor="shoulder" />
      </svg>

      <aside className="note note-latency" data-anchor="temple">
        <i className="sq" />
        <div>
          <strong ref={latencyRef}>0.4 s</strong>
          <span>Gaze latency</span>
        </div>
      </aside>

      <aside className="note note-facets" data-anchor="chest">
        <i className="sq" />
        <div>
          <strong ref={facetsRef}>691,324</strong>
          <span>Cast facets</span>
        </div>
      </aside>

      <aside className="note note-light" data-anchor="shoulder">
        <i className="sq" />
        <div>
          <strong ref={lightRef}>39°</strong>
          <span>Key light</span>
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
