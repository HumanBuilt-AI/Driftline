import * as THREE from 'three'
import { snowGLSL } from './snow.js'

// Roof tops and the upper edge of the snow cap move together. Walls stay put.
export function cityGeometry(footprints, ground, radius) {
  const vertices = [],
    shades = [],
    caps = []
  function vertex(point, y, shade, cap = 0) {
    vertices.push(point.x, y, point.z)
    shades.push(shade)
    caps.push(cap)
  }
  for (const { rings, height } of footprints) {
    const [outer, ...holes] = rings.map((ring) =>
      ring.map((v) => new THREE.Vector2(v.x, v.z)),
    )
    const triangles = THREE.ShapeUtils.triangulateShape(outer, holes)
    const points = rings.flat()
    const base = points.map((p) => ground(p.x, p.z))
    const roof =
      Math.max(...base) + (Math.max(height, 3) / (radius * 1609)) * 1.8
    const min = Math.min(...base) - 0.004
    for (const face of triangles)
      for (const k of face) vertex(points[k], roof, 1, 1)
    for (const ring of rings)
      for (let j = 0; j < ring.length; j++) {
        const a = ring[j],
          b = ring[(j + 1) % ring.length]
        const c =
          0.32 +
          (0.35 * Math.abs(b.z - a.z)) / (Math.hypot(b.x - a.x, b.z - a.z) || 1)
        for (const cap of [0, 1]) {
          const bottom = cap ? roof : min
          const shade = cap ? 0.9 : c
          vertex(a, bottom, shade)
          vertex(a, roof, shade, cap)
          vertex(b, roof, shade, cap)
          vertex(a, bottom, shade)
          vertex(b, roof, shade, cap)
          vertex(b, bottom, shade)
        }
      }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  geo.setAttribute('shade', new THREE.Float32BufferAttribute(shades, 1))
  geo.setAttribute('cap', new THREE.Float32BufferAttribute(caps, 1))
  return geo
}

export function cityMesh(footprints, ground, radius, uniforms) {
  return new THREE.Mesh(
    cityGeometry(footprints, ground, radius),
    new THREE.ShaderMaterial({
      uniforms,
      side: THREE.DoubleSide,
      vertexShader: `
      ${snowGLSL}
      attribute float cap,shade;
      varying vec3 tint;
      void main(){
        vec3 pos=position;
        float amount=snowAt(pos.xz)*(1.-smoothstep(.98,1.,length(pos.xz)));
        float cover=1.-exp(-amount*scaleInches*4.);
        pos.y+=cap*thickness(amount)*1.4;
        tint=vec3(.105,.29,.51)*shade;
        if(shade>.95)tint=mix(vec3(.23,.48,.73),vec3(1.,1.,1.),cover);
        else if(shade>.8)tint=vec3(.4,.67,.92);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(pos,1.);
      }`,
      fragmentShader: `varying vec3 tint;void main(){gl_FragColor=vec4(tint,1.);}`,
    }),
  )
}
