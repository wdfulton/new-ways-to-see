import * as THREE from 'three'
import { params } from './params.js'

const BAYER_8 = [
  0, 32, 8, 40, 2, 34, 10, 42,
  48, 16, 56, 24, 50, 18, 58, 26,
  12, 44, 4, 36, 14, 46, 6, 38,
  60, 28, 52, 20, 62, 30, 54, 22,
  3, 35, 11, 43, 1, 33, 9, 41,
  51, 19, 59, 27, 49, 17, 57, 25,
  15, 47, 7, 39, 13, 45, 5, 37,
  63, 31, 55, 23, 61, 29, 53, 21,
]

function createBayerTexture() {
  const data = new Uint8Array(64 * 4)
  for (let i = 0; i < 64; i += 1) {
    const value = Math.round(((BAYER_8[i] + 0.5) / 64) * 255)
    data[i * 4] = value
    data[i * 4 + 1] = value
    data[i * 4 + 2] = value
    data[i * 4 + 3] = 255
  }
  const texture = new THREE.DataTexture(data, 8, 8)
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.magFilter = THREE.NearestFilter
  texture.minFilter = THREE.NearestFilter
  texture.generateMipmaps = false
  texture.colorSpace = THREE.NoColorSpace
  texture.flipY = false
  texture.needsUpdate = true
  return texture
}

function normalize(values) {
  const length = Math.hypot(values[0], values[1], values[2]) || 1
  return values.map((value) => value / length)
}

const vertexShader = /* glsl */ `
out vec3 vNormalW;
out vec3 vWorldPos;

void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorldPos = world.xyz;
  vNormalW = mat3(modelMatrix) * normal;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`

const fragmentShader = /* glsl */ `
in vec3 vNormalW;
in vec3 vWorldPos;
out vec4 fragColor;

uniform sampler2D uBayer;
uniform float uScale;
uniform float uDitherStrength;
uniform float uContrast;
uniform float uBrightness;
uniform float uShadowDepth;
uniform float uToe;
uniform float uShoulder;
uniform float uEdge;
uniform float uAmbient;
uniform float uKeyStrength;
uniform float uFillStrength;
uniform float uWrap;
uniform vec3 uKeyDir;
uniform vec3 uFillDir;
uniform vec3 uInk;
uniform vec3 uPaper;
uniform sampler2D uCover;
uniform vec2 uResolution;
uniform vec4 uCoverRect;

float wrapLight(vec3 normal, vec3 lightDir, float wrapAmount) {
  return clamp((dot(normal, lightDir) + wrapAmount) / (1.0 + wrapAmount), 0.0, 1.0);
}

void main() {
  vec3 normal = normalize(vNormalW);
  vec3 viewDir = normalize(cameraPosition - vWorldPos);

  float key = wrapLight(normal, uKeyDir, uWrap);
  float fill = wrapLight(normal, uFillDir, uWrap);
  float shade = uAmbient + key * uKeyStrength + fill * uFillStrength;
  shade *= uBrightness;
  shade = clamp((shade - 0.5) * uContrast + 0.5, 0.0, 1.0);
  shade = pow(max(shade, 0.0), uShadowDepth);

  float facing = clamp(dot(normal, viewDir), 0.0, 1.0);
  shade *= smoothstep(0.0, max(uEdge, 0.001), facing);

  float density = smoothstep(uToe, uShoulder, shade);
  vec2 cell = gl_FragCoord.xy / max(uScale, 0.5);
  float threshold = texture(uBayer, cell / 8.0).r;
  float gate = mix(0.5, threshold, clamp(uDitherStrength, 0.0, 1.0));
  float ink = step(gate, density);

  fragColor = vec4(mix(uPaper, uInk, ink), 1.0);

  vec2 screen = vec2(gl_FragCoord.x, uResolution.y - gl_FragCoord.y);
  vec2 local = screen - uCoverRect.xy;
  if (uCoverRect.z > 1.0 && local.x >= 0.0 && local.y >= 0.0 && local.x < uCoverRect.z && local.y < uCoverRect.w) {
    float cover = texture(uCover, local / uCoverRect.zw).a;
    fragColor.rgb = mix(fragColor.rgb, uInk, cover);
  }
}
`

export function createHalftoneMaterial() {
  const bayer = createBayerTexture()
  const ink = new THREE.Color(params.foreground)
  const paper = new THREE.Color(params.background)
  const key = normalize(params.keyDirection)
  const fill = normalize(params.fillDirection)

  const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1)
  blank.needsUpdate = true
  blank.generateMipmaps = false
  blank.colorSpace = THREE.NoColorSpace

  const uniforms = {
    uBayer: { value: bayer },
    uScale: { value: params.halftoneScale },
    uDitherStrength: { value: params.ditherStrength },
    uContrast: { value: params.contrast },
    uBrightness: { value: params.brightness },
    uShadowDepth: { value: params.shadowDepth },
    uToe: { value: params.toe },
    uShoulder: { value: params.shoulder },
    uEdge: { value: params.edge },
    uAmbient: { value: params.ambient },
    uKeyStrength: { value: params.keyStrength },
    uFillStrength: { value: params.fillStrength },
    uWrap: { value: params.wrap },
    uKeyDir: { value: new THREE.Vector3(key[0], key[1], key[2]) },
    uFillDir: { value: new THREE.Vector3(fill[0], fill[1], fill[2]) },
    uInk: { value: ink },
    uPaper: { value: paper },
    uCover: { value: blank },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uCoverRect: { value: new THREE.Vector4(0, 0, 0, 0) },
  }

  const material = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms,
    vertexShader,
    fragmentShader,
    side: THREE.FrontSide,
    toneMapped: false,
    depthTest: true,
    depthWrite: true,
  })

  return { material, uniforms, bayer }
}

export function keyLightElevation() {
  const [x, y, z] = params.keyDirection
  const length = Math.hypot(x, y, z) || 1
  return Math.round((Math.asin(y / length) * 180) / Math.PI)
}
