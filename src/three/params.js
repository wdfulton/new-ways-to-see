/**
 * Visual and motion controls for the Aphrodite cast.
 * Edit these values and refresh. They are read once when the plate is made.
 *
 * Halftone scale is in CSS pixels (one Bayer cell). Larger = coarser print.
 * Light directions are world-space and stay fixed while the cast turns.
 * Spring stiffness / damping are a damped oscillator (inertia, then settle).
 */

export const params = {
  foreground: '#f3ead7',
  background: '#000000',

  halftoneScale: 1.28,
  ditherStrength: 1,
  contrast: 1.38,
  brightness: 1.16,
  shadowDepth: 1.62,
  toe: 0.09,
  shoulder: 0.8,
  edge: 0.22,

  ambient: 0.015,
  keyStrength: 1.05,
  fillStrength: 0.055,
  wrap: 0.1,
  keyDirection: [-0.68, 0.64, 0.42],
  fillDirection: [0.55, -0.05, 0.35],

  maxYaw: 35,
  maxPitch: 15,
  stiffness: 17.5,
  damping: 6.35,

  frameFill: 0.86,
  fov: 30,
  offsetY: -0.045,

  gazeLabel: '0.4 s',
}

export const ARCHIVE_FACETS = 691_324
