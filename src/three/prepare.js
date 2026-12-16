let worker = null
let started = false

export function prepareCast() {
  if (started || typeof Worker === 'undefined') return
  started = true
  try {
    worker = new Worker(new URL('./cast.worker.js', import.meta.url), { type: 'module' })
    worker.postMessage('start')
  } catch (error) {
    worker = null
  }
}

export function takeCast() {
  if (!worker) return Promise.resolve(null)
  const current = worker
  return new Promise((resolve) => {
    let settled = false
    const finish = (value) => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      current.terminate()
      if (worker === current) worker = null
      resolve(value)
    }
    const timer = window.setTimeout(() => finish(null), 20000)
    current.addEventListener('message', (event) => {
      const data = event.data
      finish(data && !data.error ? data : null)
    })
    current.addEventListener('error', () => finish(null))
    current.postMessage('release')
  })
}
