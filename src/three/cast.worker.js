import * as THREE from 'three'
import { STLLoader } from 'three/addons/loaders/STLLoader.js'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'

let result = null
let failed = null
let release = false

function own(array) {
  if (!array) return null
  if (array.byteOffset === 0 && array.byteLength === array.buffer.byteLength) return array
  return new array.constructor(array)
}

function deliver() {
  if (!release || (!result && !failed)) return
  if (failed) {
    self.postMessage({ error: failed })
    return
  }
  const payload = result
  result = null
  const transfer = [payload.position.buffer, payload.normal.buffer]
  if (payload.index) transfer.push(payload.index.buffer)
  self.postMessage(payload, transfer)
}

async function build() {
  const response = await fetch('/aphrodite.stl')
  if (!response.ok) throw new Error('missing')
  const bytes = new Uint8Array(await response.arrayBuffer())
  const loader = new STLLoader()
  let geometry = loader.parse(bytes.buffer)
  geometry.deleteAttribute('color')
  geometry.rotateX(Math.PI)
  geometry.center()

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
    // Keep the unwelded cast. The plate still draws.
  }
  geometry.computeVertexNormals()
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()

  const position = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  const index = geometry.getIndex()
  const box = geometry.boundingBox
  const sphere = geometry.boundingSphere
  result = {
    position: own(position.array),
    normal: own(normal.array),
    index: index ? own(index.array) : null,
    box: {
      min: [box.min.x, box.min.y, box.min.z],
      max: [box.max.x, box.max.y, box.max.z],
    },
    sphere: {
      center: [sphere.center.x, sphere.center.y, sphere.center.z],
      radius: sphere.radius,
    },
  }
}

self.onmessage = (event) => {
  if (event.data === 'start') {
    build().then(deliver).catch((error) => {
      failed = String(error && error.message ? error.message : error)
      deliver()
    })
    return
  }
  if (event.data === 'release') {
    release = true
    deliver()
  }
}
