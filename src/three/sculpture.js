import * as THREE from 'three'
import { STLLoader } from 'three/addons/loaders/STLLoader.js'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { ARCHIVE_FACETS, params } from './params.js'
import { createHalftoneMaterial, keyLightElevation } from './halftone.js'
import { takeCast } from './prepare.js'
import { bindLeaders, moveLeader, releaseLeaders } from '../strings.js'
import { releaseOutline, syncOutline } from './outline.js'

const DEG = Math.PI / 180
const MAX_YAW = params.maxYaw * DEG
const MAX_PITCH = params.maxPitch * DEG
const PHONE_SCALE = 0.65

function isPhone() {
  const visual = window.visualViewport?.width
  const layout = document.documentElement.clientWidth
  const width = Math.min(window.innerWidth || Infinity, visual || Infinity, layout || Infinity)
  return width <= 760 || window.matchMedia('(max-width: 760px)').matches
}

function nextFrame() {
  return new Promise((resolve) => {
    if (document.hidden) {
      resolve()
      return
    }
    requestAnimationFrame(() => requestAnimationFrame(resolve))
  })
}

function formatHeading(yaw) {
  let degrees = Math.round(180 + (yaw * 180) / Math.PI)
  degrees = ((degrees % 360) + 360) % 360
  const names = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
  const name = names[Math.round(degrees / 45) % 8]
  return `HEADING ${degrees}° ${name}`
}

function formatPitch(pitch) {
  const degrees = (pitch * 180) / Math.PI
  const sign = degrees >= 0 ? '+' : '−'
  return `PITCH ${sign}${Math.abs(degrees).toFixed(1)}°`
}

export function mountSculpture({
  canvas,
  heading,
  pitch,
  needle,
  leaders,
  status,
  facets,
  light,
  latency,
  signal,
}) {
  let disposed = false
  let renderer
  let geometry
  let material
  let bayer
  let raf = 0
  let running = false
  let last = 0
  const labelPoints = {}
  const anchors = {}
  const world = new THREE.Vector3()

  const motion = {
    yaw: 0,
    pitch: 0,
    yawVel: 0,
    pitchVel: 0,
    targetYaw: 0,
    targetPitch: 0,
  }

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(params.fov, 1, 0.01, 40)
  const pivot = new THREE.Group()
  pivot.rotation.order = 'YXZ'
  scene.add(pivot)

  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches
  let castWidth = 1
  let castDepth = 0.5

  function setStatus(text) {
    if (status) status.textContent = text
  }

  function fail(message) {
    document.documentElement.dataset.view = 'fallback'
    setStatus(message)
  }

  function measureLabels() {
    document.querySelectorAll('.note[data-anchor]').forEach((note) => {
      const mark = note.querySelector('.sq')
      if (!mark || note.offsetParent === null) {
        delete labelPoints[note.dataset.anchor]
        return
      }
      const rect = mark.getBoundingClientRect()
      labelPoints[note.dataset.anchor] = {
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
      }
    })
  }

  function project(object) {
    object.getWorldPosition(world)
    world.project(camera)
    if (world.z > 1) return null
    return {
      x: (world.x * 0.5 + 0.5) * window.innerWidth,
      y: (-world.y * 0.5 + 0.5) * window.innerHeight,
    }
  }

  function updateLeaders() {
    if (!leaders) return
    leaders.querySelectorAll('path[data-anchor]').forEach((path) => {
      const name = path.dataset.anchor
      const start = labelPoints[name]
      const anchor = anchors[name]
      const end = anchor ? project(anchor) : null
      if (!start || !end) {
        path.setAttribute('visibility', 'hidden')
        return
      }
      path.setAttribute('visibility', 'visible')
      moveLeader(name, start.x, start.y, end.x, end.y)
    })
  }

  function updateCompass() {
    const yawDeg = (motion.yaw * 180) / Math.PI
    if (needle) needle.setAttribute('transform', `rotate(${yawDeg.toFixed(2)} 50 50)`)
    if (heading) heading.textContent = formatHeading(motion.yaw)
    if (pitch) pitch.textContent = formatPitch(motion.pitch)
  }

  function frameCamera() {
    const phone = isPhone()
    const box = phone ? canvas.getBoundingClientRect() : null
    const width = phone && box.width >= 1 ? box.width : window.innerWidth
    const height = phone && box.height >= 1 ? box.height : Math.max(window.innerHeight, 1)
    const dprCap = finePointer ? 1.5 : 1
    const dpr = Math.min(window.devicePixelRatio || 1, dprCap)
    renderer.setPixelRatio(dpr)
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.fov = params.fov
    camera.updateProjectionMatrix()

    const fill = params.frameFill
    const span = 2 * Math.tan((camera.fov * DEG) / 2)
    const byHeight = 1 / fill / span
    const byWidth = castWidth / fill / (span * camera.aspect)
    const distance = Math.max(byHeight, byWidth)
    camera.position.set(0, 0, distance)
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld()

    const scale = phone ? PHONE_SCALE : 1
    pivot.scale.setScalar(scale)
    pivot.position.y = params.offsetY
    if (phone && box && box.height >= 1) {
      const intro = document.querySelector('.intro')
      const brand = document.querySelector('.brand')
      const introTop = intro ? intro.getBoundingClientRect().top - box.top - 56 : 0
      if (introTop > 0) {
        const tan = span / 2
        const viewZ = distance - (castDepth * scale) / 2
        const ndcY = 1 - (2 * introTop) / height
        let y = ndcY * viewZ * tan + 0.5 * scale
        if (brand) {
          const logoBottom = brand.getBoundingClientRect().bottom - box.top
          const safeTop = logoBottom + 16
          const safeNdc = 1 - (2 * safeTop) / height
          const maxY = safeNdc * viewZ * tan - 0.5 * scale
          if (y > maxY) y = maxY
        }
        pivot.position.y = y
      }
    }

    const visibleWidth = distance * span * camera.aspect
    pivot.position.x = visibleWidth * (phone ? 0.03 : 0.045)

    if (material) material.uniforms.uScale.value = params.halftoneScale * dpr
  }

  function render() {
    updateLeaders()
    updateCompass()
    if (material) syncOutline(renderer, material.uniforms)
    renderer.render(scene, camera)
  }

  function step(dt) {
    const steps = Math.max(1, Math.ceil(dt / (1 / 120)))
    const h = dt / steps
    for (let i = 0; i < steps; i += 1) {
      const yawAcc = (motion.targetYaw - motion.yaw) * params.stiffness - motion.yawVel * params.damping
      motion.yawVel += yawAcc * h
      motion.yaw += motion.yawVel * h
      const pitchAcc = (motion.targetPitch - motion.pitch) * params.stiffness - motion.pitchVel * params.damping
      motion.pitchVel += pitchAcc * h
      motion.pitch += motion.pitchVel * h
    }

    const settled =
      Math.abs(motion.targetYaw - motion.yaw) < 0.00012 &&
      Math.abs(motion.targetPitch - motion.pitch) < 0.00012 &&
      Math.abs(motion.yawVel) < 0.00012 &&
      Math.abs(motion.pitchVel) < 0.00012

    if (settled) {
      motion.yaw = motion.targetYaw
      motion.pitch = motion.targetPitch
      motion.yawVel = 0
      motion.pitchVel = 0
    }

    pivot.rotation.y = motion.yaw
    pivot.rotation.x = motion.pitch
    return !settled
  }

  function applyPointer(event) {
    const width = window.innerWidth || 1
    const height = window.innerHeight || 1
    const nx = (event.clientX / width) * 2 - 1
    const ny = (event.clientY / height) * 2 - 1
    motion.targetYaw = THREE.MathUtils.clamp(nx, -1, 1) * MAX_YAW
    motion.targetPitch = THREE.MathUtils.clamp(ny, -1, 1) * MAX_PITCH
  }

  function loop(now) {
    if (disposed) return
    if (document.hidden) {
      running = false
      return
    }
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016)
    last = now
    const moving = step(dt)
    render()
    if (moving) raf = requestAnimationFrame(loop)
    else running = false
  }

  function kick() {
    if (disposed || !renderer || document.hidden) return
    if (running) return
    running = true
    last = performance.now()
    raf = requestAnimationFrame(loop)
  }

  function onMove(event) {
    applyPointer(event)
    kick()
  }

  function onLeave(event) {
    if (event && event.relatedTarget) return
    motion.targetYaw = 0
    motion.targetPitch = 0
    kick()
  }

  function onResize() {
    if (!renderer) return
    frameCamera()
    measureLabels()
    kick()
  }

  function onVisibility() {
    if (document.hidden) {
      running = false
      cancelAnimationFrame(raf)
      return
    }
    kick()
  }

  function adoptCast(prepared) {
    const cast = new THREE.BufferGeometry()
    cast.setAttribute('position', new THREE.BufferAttribute(prepared.position, 3))
    cast.setAttribute('normal', new THREE.BufferAttribute(prepared.normal, 3))
    if (prepared.index) cast.setIndex(new THREE.BufferAttribute(prepared.index, 1))
    cast.boundingBox = new THREE.Box3(
      new THREE.Vector3().fromArray(prepared.box.min),
      new THREE.Vector3().fromArray(prepared.box.max),
    )
    cast.boundingSphere = new THREE.Sphere(
      new THREE.Vector3().fromArray(prepared.sphere.center),
      prepared.sphere.radius,
    )
    return cast
  }

  async function readArchive() {
    setStatus('Opening the archive')
    const response = await fetch('/aphrodite.stl', { signal })
    if (!response.ok) throw new Error('missing')
    const total = Number(response.headers.get('content-length')) || 0
    const reader = response.body?.getReader()
    if (!reader) throw new Error('missing')

    const chunks = []
    let received = 0
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      chunks.push(value)
      received += value.byteLength
      if (total) setStatus(`Casting ${Math.round((received / total) * 100)}%`)
    }
    if (disposed) return

    const buffer = new Uint8Array(received)
    let offset = 0
    for (const chunk of chunks) {
      buffer.set(chunk, offset)
      offset += chunk.byteLength
    }

    setStatus('Reading the cast')
    await nextFrame()
    if (disposed) return

    const loader = new STLLoader()
    geometry = loader.parse(buffer.buffer)
    geometry.deleteAttribute('color')
    geometry.rotateX(Math.PI)
    geometry.center()

    setStatus('Preparing the plate')
    await nextFrame()
    if (disposed) return

    const sizeBefore = geometry.boundingBox
      ? geometry.boundingBox.getSize(new THREE.Vector3())
      : new THREE.Vector3()
    geometry.computeBoundingBox()
    const rawSize = geometry.boundingBox.getSize(new THREE.Vector3())
    const tolerance = Math.max(rawSize.length(), sizeBefore.length(), 1) * 1e-5
    try {
      const welded = mergeVertices(geometry, tolerance)
      geometry.dispose()
      geometry = welded
    } catch (error) {
      console.warn('Heliograph kept the unwelded cast.', error)
    }
    geometry.computeVertexNormals()
    geometry.computeBoundingBox()
    geometry.computeBoundingSphere()
  }

  async function load() {
    const prepared = await takeCast()
    if (disposed) return
    if (prepared?.position && prepared?.normal && prepared?.box && prepared?.sphere) {
      geometry = adoptCast(prepared)
    } else {
      await readArchive()
    }
    if (disposed || !geometry) return

    const size = geometry.boundingBox.getSize(new THREE.Vector3())
    const plate = createHalftoneMaterial()
    material = plate.material
    bayer = plate.bayer

    const mesh = new THREE.Mesh(geometry, material)
    mesh.scale.setScalar(1 / size.y)
    castWidth = size.x / size.y
    castDepth = size.z / size.y
    pivot.add(mesh)
    pivot.position.y = params.offsetY

    const place = (fx, fy, fz) => new THREE.Vector3(size.x * fx, size.y * fy, size.z * fz)
    const points = {
      temple: place(0.12, 0.31, 0.2),
      chest: place(-0.04, -0.02, 0.16),
      shoulder: place(0.2, 0.1, 0.12),
    }
    for (const [name, position] of Object.entries(points)) {
      const marker = new THREE.Object3D()
      marker.position.copy(position)
      mesh.add(marker)
      anchors[name] = marker
    }

    const rendered = geometry.index ? geometry.index.count / 3 : geometry.attributes.position.count / 3
    if (facets) facets.textContent = Math.round(rendered).toLocaleString('en-GB')
    if (light) light.textContent = `${keyLightElevation()}°`
    if (latency) latency.textContent = params.gazeLabel

    frameCamera()
    measureLabels()
    document.documentElement.dataset.view = 'live'
    setStatus('')
    render()
    kick()

    console.info(
      `Heliograph · archive ${ARCHIVE_FACETS.toLocaleString('en-GB')} facets · plate ${Math.round(rendered).toLocaleString('en-GB')} · ${geometry.attributes.position.count.toLocaleString('en-GB')} vertices`,
    )

    if (import.meta.env.DEV) {
      window.__helio = { motion, pivot, kick, render, step, material, params, rendered }
    }
  }

  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: false,
      powerPreference: 'high-performance',
      stencil: false,
      depth: true,
    })
  } catch {
    fail('This cast needs WebGL')
    return { dispose() {} }
  }

  if (!renderer.capabilities.isWebGL2) {
    renderer.dispose()
    fail('This cast needs WebGL')
    return { dispose() {} }
  }

  renderer.setClearColor(0x000000, 0)
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace
  renderer.toneMapping = THREE.NoToneMapping
  renderer.autoClear = true

  bindLeaders(leaders)
  window.addEventListener('resize', onResize)
  window.visualViewport?.addEventListener('resize', onResize)
  window.visualViewport?.addEventListener('scroll', onResize)
  const viewObserver = new ResizeObserver(() => onResize())
  viewObserver.observe(canvas)
  document.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('pointermove', onMove, { passive: true, capture: true })
  window.addEventListener('mousemove', onMove, { passive: true, capture: true })
  document.addEventListener('pointerout', onLeave, true)
  document.fonts?.ready.then(() => {
    if (disposed) return
    measureLabels()
    kick()
  })

  load().catch((error) => {
    if (disposed || error?.name === 'AbortError') return
    console.error(error)
    fail('The cast could not be read')
  })

  return {
    dispose() {
      disposed = true
      running = false
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', onResize)
      window.visualViewport?.removeEventListener('resize', onResize)
      window.visualViewport?.removeEventListener('scroll', onResize)
      viewObserver.disconnect()
      window.removeEventListener('pointermove', onMove, true)
      window.removeEventListener('mousemove', onMove, true)
      document.removeEventListener('pointerout', onLeave, true)
      document.removeEventListener('visibilitychange', onVisibility)
      geometry?.dispose()
      if (material) releaseOutline(material.uniforms)
      material?.dispose()
      bayer?.dispose()
      renderer?.dispose()
      releaseLeaders()
      if (import.meta.env.DEV && window.__helio) delete window.__helio
    },
  }
}
