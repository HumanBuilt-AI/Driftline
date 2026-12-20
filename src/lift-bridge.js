import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Stationing follows the US 41 centerline in the local vector tile.
// A miniature: slightly heavier members and exaggerated relief to read at phone size.
export function addLiftBridge(village, floor, radius) {
  const group = new THREE.Group()
  group.name = 'Portage Lake Lift Bridge'
  const bearing = 0.146
  const meters = 1 / (radius * 1609.34)
  const vertical = meters * 2.56
  const bins = new Map()
  const steel = 0x1f5388,
    light = 0x5196ca,
    dark = 0x102e55,
    white = 0xeaf8ff,
    amber = 0xffc06b
  function box(x, y, z, w, h, d, color, rx = 0, rz = 0) {
    const geom = new THREE.BoxGeometry(w, h, d)
    geom.rotateX(rx)
    geom.rotateZ(rz)
    geom.translate(x, y, z)
    if (!bins.has(color)) bins.set(color, [])
    bins.get(color).push(geom)
  }
  function beam(x, y, z, Y, Z, w, c) {
    box(
      x,
      (y + Y) / 2,
      (z + Z) / 2,
      w,
      w,
      Math.hypot(Y - y, Z - z),
      c,
      -Math.atan2(Y - y, Z - z),
    )
  }
  // Coordinates in meters. Truss bays and double deck on both sides of the lift.
  for (const s of [-1, 1]) {
    for (const z of [44, 102, 160]) {
      box(0, 4, s * z, 32, 9, 8, steel)
      box(0, 8, s * z, 34, 2, 10, white)
    }
    box(0, 12, s * 178, 25, 4, 44, dark)
    box(0, 14.2, s * 178, 28, 1.1, 44, white)
  }
  for (const [a, b, bays] of [
    [-160, -102, 6],
    [-102, -44, 6],
    [-44, 44, 10],
    [44, 102, 6],
    [102, 160, 6],
  ]) {
    const mid = (a + b) / 2,
      h = mid === 0 ? 23 : 21
    box(0, 8, mid, 27, 2, b - a, steel)
    box(0, 14, mid, 27, 1.9, b - a, light)
    box(0, 15, mid, 25, 0.6, b - a, white)
    for (const x of [-13, 13]) {
      box(x, h, mid, 1.6, 1.4, b - a, white)
      box(x, h - 1, mid, 1.6, 1.5, b - a, steel)
      for (let j = 0; j < bays; j++) {
        const z = a + (j * (b - a)) / bays,
          next = a + ((j + 1) * (b - a)) / bays
        beam(x, j % 2 ? h : 8, z, j % 2 ? 8 : h, next, 1.45, dark)
        box(x, 14, z, 1.1, 12, 1.1, steel)
        if (j % 2 === 0) box(x, 16, z, 1.4, 1.4, 1.4, amber)
      }
    }
  }
  for (const s of [-1, 1]) {
    const z = 46 * s
    for (const x of [-14, 14]) {
      for (const dz of [-6, 6]) box(x, 32, z + dz, 3.1, 49, 3.1, steel)
      for (let j = 0; j < 4; j++) {
        const base = 18 + j * 9
        for (const d of [-1, 1])
          beam(x, base, z - 6 * d, base + 9, z + 6 * d, 1.52, light)
        box(x, base, z, 3, 1.4, 15, dark)
      }
      box(x, 52, z, 5, 7, 14, light)
      box(x, 56, z, 6, 1.4, 15, white)
      box(x, 57.5, z, 1.8, 2, 1.8, amber)
    }
    for (const dz of [-6, 6]) {
      box(0, 46, z + dz, 30, 2.1, 2.3, steel)
      for (const dir of [-1, 1])
        box(0, 41, z + dz, 30, 1.6, 1.5, steel, 0, dir * 0.35)
    }
    box(0, 52, z, 31, 7, 13, steel)
    box(0, 56, z, 34, 1.7, 15, white)
    for (let j = -2; j <= 2; j++)
      for (const d of [-1, 1]) box(j * 5, 52, z + d * 6.6, 3, 2, 0.6, amber)
  }
  for (const [color, geos] of bins) {
    const merged = mergeGeometries(geos)
    group.add(new THREE.Mesh(merged, new THREE.MeshBasicMaterial({ color })))
    geos.forEach((geom) => geom.dispose())
  }
  group.scale.set(meters * 1.27, vertical, meters)
  group.rotation.y = bearing
  group.position.y = 0.039
  village.add(group)

  // Transform falling flakes back into bridge coordinates so the snow
  // rests on the two towers and on the deck instead of falling through.
  const c = Math.cos(bearing) / meters,
    s = Math.sin(bearing) / meters
  return (x, z) => {
    const surface = floor(x, z)
    const across = Math.abs(x * c - z * s)
    const along = Math.abs(x * s + z * c)
    if (across > 18 || along > 200) return surface
    const top = Math.abs(along - 46) < 7 ? 56 : 15
    return Math.max(surface, group.position.y + vertical * top)
  }
}
