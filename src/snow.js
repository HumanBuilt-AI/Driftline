import * as THREE from 'three'
import { span } from './data.js'

// Precompute the same inverse-distance weights used by the map probes.
// The ground and roofs read one shared texture as the timeline advances.
const size = 81
export function snowField() {
  const pixels = new Uint8Array(size * size)
  const texture = new THREE.DataTexture(pixels, size, size, THREE.RedFormat)
  texture.magFilter = texture.minFilter = THREE.LinearFilter
  const uniforms = { snowField: { value: texture }, scaleInches: { value: 1 } }
  let source, weights
  function fill(points, low, high) {
    const n = points.length
    if (source !== points) {
      source = points
      weights = new Float32Array(pixels.length * n)
      for (let i = 0; i < pixels.length; i++) {
        const x = ((i % size) / (size - 1) - 0.5) * span
        const z = (Math.floor(i / size) / (size - 1) - 0.5) * span
        for (let j = 0; j < n; j++) {
          const d = (points[j].x - x) ** 2 + (points[j].z - z) ** 2
          weights[i * n + j] = 1 / Math.max(1e-12, d ** 1.36)
        }
      }
    }
    uniforms.scaleInches.value = high
    for (let i = 0; i < pixels.length; i++) {
      let sum = 0,
        w = 0
      for (let j = 0; j < n; j++) {
        if (points[j].value == null) continue
        const a = weights[i * n + j]
        sum += points[j].value * a
        w += a
      }
      pixels[i] = w
        ? Math.max(
            0,
            Math.min(255, Math.round((255 * (sum / w - low)) / (high - low))),
          )
        : 0
    }
    texture.needsUpdate = true
  }
  function sample(x, z) {
    const index = (v) => Math.round((v / span + 0.5) * (size - 1))
    return pixels[index(x) + size * index(z)] / 255
  }
  return { fill, uniforms, sample }
}
export const snowGLSL = `
  uniform sampler2D snowField;
  uniform float scaleInches;
  float snowAt(vec2 p) {
    return texture2D(snowField, (clamp(p/${span}+.5,0.,1.)*80.+.5)/81.).r;
  }
  // A deliberately exaggerated vertical scale keeps a light dusting visible.
  float thickness(float depth) {
    return .018*(1.-exp(-depth*scaleInches*1.65));
  }
`
