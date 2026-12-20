import * as THREE from 'three'
import { N, span } from './data.js'
import { cityGeometry } from './buildings.js'
import { addLiftBridge } from './lift-bridge.js'

// The miniature uses the globe's local map coordinates. Its
// permanent snow is decorative, independent of the map's weather layer.
export function winterVillage(
  field,
  layers,
  { bridge = false, radius = 0.5 } = {},
) {
  const village = new THREE.Group()
  const values = Array.from(field)
    .filter(Number.isFinite)
    .sort((a, b) => a - b)
  const sea = values[Math.floor(values.length * 0.02)]
  const relief = Math.max(
    bridge ? 46 : 65,
    values[Math.floor(values.length * 0.98)] - sea,
  )
  function ground(x, z) {
    const i = Math.round((x / span + 0.5) * (N - 1))
    const j = Math.round((z / span + 0.5) * (N - 1))
    const level = (field[j * N + i] - sea) / relief
    const rim = THREE.MathUtils.smoothstep(
      Math.hypot(x, z),
      bridge ? 0.81 : 0.7,
      1,
    )
    return (
      0.025 +
      (1 - rim) *
        (0.014 +
          THREE.MathUtils.clamp(level || 0, 0, 1.25) * (bridge ? 0.51 : 0.36))
    )
  }
  const land = new THREE.RingGeometry(0, 1.004, 480, 150)
  land.rotateX(-Math.PI / 2)
  const p = land.attributes.position
  for (let i = 0; i < p.count; i++) p.setY(i, ground(p.getX(i), p.getZ(i)))
  land.computeVertexNormals()
  const features = new THREE.CanvasTexture(layers.texture)
  features.flipY = false
  const snow = new THREE.ShaderMaterial({
    uniforms: { features: { value: features } },
    vertexShader: `
      varying vec3 vPos, n;
      void main(){
        vPos=position;
        n=normalMatrix*normal;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      uniform sampler2D features;
      varying vec3 vPos,n;
      void main(){
        vec3 map = texture2D(features,vPos.xz/${span}+.5).rgb;
        float sun = max(0.,dot(normalize(n),normalize(vec3(-.8,.58,.24))));
        vec3 ice = mix(vec3(.32,.56,.84),vec3(.98,1.,1.),sun);
        ice += .024*cos(vPos.y*390.)*smoothstep(.03,.13,vPos.y);
        vec3 water = mix(vec3(.06,.22,.41),vec3(.24,.58,.78),sun);
        float ripple = sin(vPos.x*40.+sin(vPos.z*227.))*sin(vPos.z*401.);
        ice=mix(ice,water+.035*ripple,map.r);
        ice=mix(ice,vec3(.18,.39,.61),map.g*.85);
        gl_FragColor=vec4(ice,1.);
      }`,
  })
  village.add(new THREE.Mesh(land, snow))

  // Use the exact roof triangles for a small height buffer. Snow can land
  // on buildings without raycasting each flake against every footprint.
  const dim = 320
  const roofs = new Float32Array(dim * dim)
  const cell = (v) => ((v + 1) * (dim - 1)) / 2
  function floor(x, z) {
    const index = Math.round(cell(z)) * dim + Math.round(cell(x))
    return roofs[index] || ground(x, z)
  }
  const blocks = layers.buildings.filter(({ rings }) =>
    rings[0].every(({ x, z }) => x * x + z * z < 0.98 * 0.98),
  )
  if (blocks.length) {
    const buildings = cityGeometry(blocks, ground, radius)
    const { position, shade } = buildings.attributes
    for (let i = 0; i < position.count; i += 3) {
      if (shade.getX(i) !== 1) continue
      const ax = cell(position.getX(i)),
        az = cell(position.getZ(i))
      const bx = cell(position.getX(i + 1)),
        bz = cell(position.getZ(i + 1))
      const cx = cell(position.getX(i + 2)),
        cz = cell(position.getZ(i + 2))
      const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz)
      if (!det) continue
      for (
        let z = Math.ceil(Math.min(az, bz, cz));
        z <= Math.max(az, bz, cz);
        z++
      ) {
        for (
          let x = Math.ceil(Math.min(ax, bx, cx));
          x <= Math.max(ax, bx, cx);
          x++
        ) {
          const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / det
          const v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / det
          if (u >= 0 && v >= 0 && u + v <= 1) {
            const k = z * dim + x
            roofs[k] = Math.max(roofs[k], position.getY(i) + 0.006)
          }
        }
      }
    }
    const material = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      vertexShader: `
        attribute float shade,cap;
        varying vec3 vPos;
        varying float face;
        void main(){
          vPos=position + vec3(0.,.006*cap,0.);
          face=shade;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(vPos,1.);
        }`,
      fragmentShader: `
        varying vec3 vPos;
        varying float face;
        void main(){
          vec3 wall=vec3(.18,.39,.66)*face;
          vec3 color=face>.95 ? vec3(.94,.985,1.) :
            (face>.8 ? vec3(.54,.77,.94) : wall);
          if(face<.8){
            vec2 cell=vec2((vPos.x+vPos.z)*124.,vPos.y*114.);
            float lit=fract(sin(dot(floor(cell),vec2(53.21,87.7)))*1741.);
            vec2 pane=abs(fract(cell)-.5);
            float window=(1.-smoothstep(.20,.41,max(pane.x,pane.y)))*step(.48,lit);
            color+=vec3(1.45,.81,.18)*window;
          }
          gl_FragColor=vec4(color,1.);
        }`,
    })
    village.add(new THREE.Mesh(buildings, material))
  }
  return {
    village,
    floor: bridge ? addLiftBridge(village, floor, radius) : floor,
    features,
  }
}
