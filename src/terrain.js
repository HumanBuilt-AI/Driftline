import { gestures } from './gestures.js'
import { snowField, snowGLSL } from './snow.js'
import { cityMesh } from './buildings.js'
import * as THREE from 'three'
import { N, span, estimate } from './data.js'

const vertexShader = `
  ${snowGLSL}
  uniform sampler2D features;
  varying vec3 pos, norm;
  varying float amount;
  void main(){
    pos=position;
    norm=normal;
    amount=snowAt(position.xz);
    float water=texture2D(features,position.xz/3.68+.5).r;
    float land=(1.-water)*(1.-smoothstep(.96,1.,length(position.xz)));
    pos.y += land*thickness(amount)*smoothstep(.05,.75,normal.y);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(pos,1.);
  }`
const fragmentShader = `
  varying vec3 pos,norm;
  varying float amount;
  uniform float light;
  uniform float scaleInches;
  uniform vec2 pulseOrigin;
  uniform float pulseTime;
  float grain(vec2 p){
    vec3 h=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
    h+=dot(h,h.yzx+33.33);
    return fract((h.x+h.y)*h.z);
  }
  uniform sampler2D features;
  float line(float v,float w){
    float d=fwidth(v);
    return (1.-smoothstep(0.,d*w,abs(fract(v-.5)-.5)))*(1.-smoothstep(.28,.75,d));
  }
  void main(){
    float r=length(pos.xz);
    float region=1.-smoothstep(.996,1.004,r);
    vec3 n=normalize(norm);
    float slope=max(dot(n,normalize(vec3(-.65,.62,-.48))),0.);
    float elevation=clamp(pos.y/.24,0.,1.);
    vec3 deep=vec3(.028,.068,.15);
    vec3 base=mix(vec3(.07,.19,.39),vec3(.24,.65,.98),smoothstep(.0,.55,amount));
    base=mix(base,vec3(.83,.966,1.),smoothstep(.45,1.,amount));
    base=mix(vec3(.11,.17,.27),base,.18+.82*region);
    float edges=line(pos.y*105.,1.);
    float grid=max(line(pos.x*17.,.72),line(pos.z*17.,.72));
    float dots=line(pos.x*87.,1.22)*line(pos.z*87.,1.22);
    vec3 color=deep+base*(.09+.77*slope+.14*elevation)*light;
    color+=vec3(.42,.75,1.)*(edges*(.09+.26*elevation)+grid*.086+dots*.36)*(.44+region*.56);
    // Fine flecks coalesce as snow builds. Steep faces retain less cover.
    float dust=grain(floor(pos.xz*380.));
    float coat=(1.-exp(-amount*scaleInches*3.))*smoothstep(.06,.84,n.y);
    float coverage=smoothstep(dust*.74,dust*.74+.28,coat);
    vec3 ice=vec3(.45,.76,1.)*(.49+.55*slope)+.085*dust;
    color=mix(color,ice*light,region*coverage*.39);
    vec3 layer=texture2D(features,pos.xz/3.68+.5).rgb;
    color=mix(color,vec3(.025,.102,.215),layer.r);
    color+=vec3(.3,.68,1.)*layer.b*.65;
    color=mix(color,vec3(.72,.90,1.),layer.g*(.24+.43*region));
    // Illuminate every third contour, keeping the relief and snow field fixed.
    if(pulseTime < 1.){
      float travel = distance(pos.xz,pulseOrigin) - pulseTime*(2.12-.44*pulseTime);
      float crest = exp(-58.*travel*travel);
      float wake = exp(-14.*(travel+.09)*(travel+.09));
      float fade = (1.-smoothstep(.48,1.,pulseTime))*(1.-layer.r)
                 * (1.-smoothstep(.97,1.16,r));
      float ridge = line(pos.y*35.,1.45);
      float glow = line(pos.y*35.,3.8);
      color = mix(color,color*vec3(.32,.52,.72),fade*wake*.72);
      color += vec3(.12,.58,.96)*fade*(glow*.41+edges*.19)*wake;
      color = mix(color,vec3(.88,1.,1.),fade*crest*ridge);
    }
    float theta=atan(pos.z,pos.x);
    float ring=(1.-smoothstep(0.,fwidth(r)*1.45,abs(r-1.)))*step(.36,fract(theta*28.648));
    color+=vec3(.66,.86,1.)*(ring*.96+(.16*(1.-smoothstep(0.,fwidth(r),abs(r-.5)))));
    gl_FragColor=vec4(color,1.-smoothstep(1.10,1.82,r));
  }`

export function createTerrain(container, onSelect) {
  const canvas = container.querySelector('canvas')
  const pins = container.querySelector('.pins')
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true })
  const renderer = gl
    ? new THREE.WebGLRenderer({
        canvas,
        context: gl,
        alpha: true,
        antialias: true,
      })
    : null
  const scene = new THREE.Scene(),
    camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 20)
  const surface = new THREE.PlaneGeometry(span, span, N - 1, N - 1)
  surface.rotateX(-Math.PI / 2)
  const pos = surface.attributes.position
  const snow = snowField()
  const material = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    transparent: true,
    uniforms: {
      ...snow.uniforms,
      light: { value: 1 },
      pulseOrigin: { value: new THREE.Vector2() },
      pulseTime: { value: 1 },
      features: { value: null },
    },
  })
  const mesh = new THREE.Mesh(surface, material)
  scene.add(mesh)
  let angle = 0,
    tilt = 0.55,
    zoom = 1,
    model,
    selected = 0,
    w,
    h,
    scale,
    cx,
    cy,
    raf = 0
  let marks = [],
    buildings
  const motion = document.getElementById('motion')
  const { pulseOrigin, pulseTime } = material.uniforms
  let pulseStart
  function illuminate({ x, z }) {
    if (!renderer || !motion.checked) return
    pulseOrigin.value.set(x, z)
    pulseStart = performance.now()
    pulseTime.value = 0
    schedule()
  }
  function ground(x, z) {
    const col = Math.round((x / span + 0.5) * (N - 1)),
      row = Math.round((z / span + 0.5) * (N - 1))
    return pos.getY(row * N + col)
  }
  function applyMap(layers, radius) {
    const tex = material.uniforms.features
    tex.value?.dispose()
    tex.value = null
    if (buildings) {
      scene.remove(buildings)
      buildings.geometry.dispose()
      buildings.material.dispose()
      buildings = null
    }
    if (layers) {
      tex.value = new THREE.CanvasTexture(layers.texture)
      tex.value.flipY = false
      if (layers.buildings.length) {
        buildings = cityMesh(layers.buildings, ground, radius, snow.uniforms)
        scene.add(buildings)
      }
    }
    render()
  }
  function updateTerrain(data) {
    pulseTime.value = 1
    model = data
    const vals = data.field
    const sorted = Array.from(vals)
      .filter(Number.isFinite)
      .sort((a, b) => a - b)
    const min = sorted[Math.floor(sorted.length * 0.03)] || 0
    const range = Math.max(
      55,
      (sorted[Math.floor(sorted.length * 0.99)] || 0) - min,
    )
    for (let i = 0; i < N * N; i++) {
      const v = Number.isFinite(vals[i]) ? vals[i] : min
      pos.setY(i, Math.min(0.48, Math.max(0, ((v - min) / range) * 0.235)))
    }
    pos.needsUpdate = true
    surface.computeVertexNormals()
    surface.computeBoundingSphere()
    applyMap(null)
  }
  function updateSnow(data) {
    model = data
    const { points, low, high } = data
    snow.fill(points, low, high)
    material.uniforms.light.value = data.day ? 1 : 0.83
    pins.replaceChildren()
    if (data.probe) {
      const el = document.createElement('button')
      el.className = 'marker'
      el.innerHTML =
        '<span>' +
        data.probe.name +
        ' ×</span><b>≈ ' +
        data.format(estimate(points, data.probe.x, data.probe.z)) +
        '</b>'
      el.onclick = () => onSelect(0)
      pins.append(el)
      marks = [{ ...data.probe, i: -1, el }]
    } else marks = []
    const towns = points
      .map((p, i) => ({ ...p, i }))
      .filter((p) => p.i === 0 || p.name)
    if (towns.length < 4)
      for (const i of [3, 7, 11, 15]) {
        const p = points[i]
        if (towns.every((t) => Math.hypot(p.x - t.x, p.z - t.z) > 0.38))
          towns.push({ ...p, i })
      }
    marks.push(
      ...towns.map((p) => {
        const el = document.createElement('button')
        el.className = 'marker'
        const label = document.createElement('span'),
          num = document.createElement('b')
        label.textContent = data.label(p.i)
        num.textContent = data.format(p.value)
        el.append(label, num)
        el.addEventListener('click', () => {
          illuminate(p)
          onSelect(p.i)
        })
        pins.append(el)
        return { ...p, el }
      }),
    )
    render()
  }
  function replayFrame() {
    const { points, low, high, format, day } = model
    snow.fill(points, low, high)
    material.uniforms.light.value = day ? 1 : 0.83
    for (const m of marks) {
      const value =
        m.i === -1
          ? '≈ ' + format(estimate(points, m.x, m.z))
          : format(points[m.i].value)
      const number = m.el.lastElementChild
      if (number.textContent !== value) number.textContent = value
    }
    schedule()
  }
  function project(x, z, y = 0) {
    const u = x * Math.cos(angle) - z * Math.sin(angle),
      d = x * Math.sin(angle) + z * Math.cos(angle)
    return [
      cx + u * scale,
      cy + (d * Math.sin(tilt) - y * Math.cos(tilt)) * scale,
    ]
  }
  function render() {
    if (!model) return
    w = container.clientWidth
    h = container.clientHeight
    const small = w < 740
    cx = w * (small ? 0.5 : 0.61)
    cy = h * (small ? 0.64 : 0.555)
    scale =
      Math.min(w * (small ? 0.425 : 0.327), h * (small ? 0.45 : 0.69)) * zoom
    camera.left = -cx / scale
    camera.right = (w - cx) / scale
    camera.top = cy / scale
    camera.bottom = (cy - h) / scale
    camera.position.set(
      5 * Math.sin(angle) * Math.cos(tilt),
      5 * Math.sin(tilt),
      5 * Math.cos(angle) * Math.cos(tilt),
    )
    camera.lookAt(0, 0, 0)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    if (renderer) {
      const ratio = Math.min(devicePixelRatio, 2)
      if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio)
      if (
        canvas.width !== Math.floor(w * ratio) ||
        canvas.height !== Math.floor(h * ratio)
      )
        renderer.setSize(w, h, false)
      renderer.render(scene, camera)
    } else drawCanvas()
    document.querySelector('#needle').style.transform =
      'rotate(' + angle + 'rad)'
    const used = []
    const current = model.probe ? -1 : selected
    for (const m of [...marks].sort(
      (a, b) => Number(b.i === current) - Number(a.i === current),
    )) {
      const y =
        ground(m.x, m.z) +
        0.018 * (1 - Math.exp(-snow.sample(m.x, m.z) * model.high * 1.65))
      const [x, t] = project(m.x, m.z, y)
      const active = m.i === current
      const hide =
        (!active &&
          used.some(
            ([a, b]) =>
              Math.abs(a - x) < (small ? 88 : 116) &&
              Math.abs(b - t) < (small ? (Math.abs(a - x) > 30 ? 50 : 68) : 81),
          )) ||
        x < (small ? 42 : w * 0.269) ||
        x > w - 48 ||
        t < (small ? 238 : 108) ||
        t > h - 45 ||
        (!small && x > w * 0.77 && t < 0.1 * h + 117) ||
        (!small && x > w * 0.892 && t < h * 0.7)
      m.el.hidden = hide
      if (hide) continue
      used.push([x, t])
      m.el.style.left = x + 'px'
      m.el.style.top = t + 'px'
      m.el.setAttribute('aria-pressed', String(active))
    }
  }
  // Project the same elevation mesh without WebGL on restricted devices.
  function drawCanvas() {
    const ctx = canvas.getContext('2d')
    canvas.width = w * 1.5
    canvas.height = h * 1.5
    ctx.scale(1.5, 1.5)
    const c = Math.cos(angle),
      s = Math.sin(angle)
    for (let j = -175; j <= 175; j++) {
      let prev
      for (let i = -175; i <= 175; i++) {
        const u = i / 100,
          d = j / 100,
          x = u * c + d * s,
          z = d * c - u * s,
          r = Math.hypot(x, z)
        if (r > 1.75) continue
        const k =
          Math.round((z / span + 0.5) * (N - 1)) * N +
          Math.round((x / span + 0.5) * (N - 1))
        const [a, b] = project(x, z, pos.getY(k))
        if (prev) {
          const value = snow.sample(x, z),
            light = Math.max(
              0.05,
              0.5 - 0.44 * surface.attributes.normal.getX(k),
            )
          ctx.fillStyle =
            'hsl(' +
            (218 - 25 * value) +
            ' 55% ' +
            (8 + (r > 1 ? 12 : 22 + value * 48) * light) +
            '%)'
          ctx.globalAlpha = Math.min(1, (1.75 - r) * 1.6)
          ctx.beginPath()
          ctx.moveTo(...prev)
          ctx.lineTo(a, b)
          ctx.lineTo(a, b + 13)
          ctx.lineTo(prev[0], prev[1] + 13)
          ctx.fill()
          ctx.strokeStyle = 'rgba(190,228,255,.24)'
          ctx.beginPath()
          ctx.moveTo(...prev)
          ctx.lineTo(a, b)
          ctx.stroke()
        }
        prev = [a, b]
      }
    }
  }
  // A stationary camera only needs a shader redraw during the pulse.
  let viewChanged = false
  function schedule(redrawView = true) {
    if (redrawView) viewChanged = true
    if (!raf)
      raf = requestAnimationFrame((now) => {
        raf = 0
        const pulsing = pulseTime.value < 1
        if (pulsing)
          pulseTime.value = motion.checked
            ? THREE.MathUtils.clamp((now - pulseStart) / 1550, 0, 1)
            : 1
        if (viewChanged) render()
        else if (pulsing) renderer.render(scene, camera)
        viewChanged = false
        if (pulseTime.value < 1) schedule(false)
      })
  }
  const ray = new THREE.Raycaster()
  gestures(
    container,
    () => ({ angle, tilt, zoom }),
    (next) => {
      angle = next.angle
      zoom = THREE.MathUtils.clamp(next.zoom, 0.75, 2.35)
      tilt = THREE.MathUtils.clamp(next.tilt, 0.32, 1.46)
      schedule()
    },
    (e) => {
      if (!model) return
      const rect = canvas.getBoundingClientRect()
      ray.setFromCamera(
        {
          x: ((e.clientX - rect.left) / w) * 2 - 1,
          y: 1 - ((e.clientY - rect.top) / h) * 2,
        },
        camera,
      )
      const point = ray.intersectObject(mesh)[0]?.point
      if (point && Math.hypot(point.x, point.z) <= 1) {
        illuminate(point)
        onSelect(-1, point)
      } else if (model.probe) onSelect(0)
    },
  )
  function reset() {
    angle = 0
    tilt = 0.55
    zoom = 1
    render()
  }
  function magnify(delta) {
    zoom = THREE.MathUtils.clamp(zoom + delta, 0.75, 2.35)
    render()
  }
  canvas.onkeydown = (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft')
      angle += e.key === 'ArrowRight' ? 0.2 : -0.2
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown')
      tilt = THREE.MathUtils.clamp(
        tilt + (e.key === 'ArrowUp' ? 0.1 : -0.1),
        0.32,
        1.46,
      )
    else return
    e.preventDefault()
    render()
  }
  new ResizeObserver(schedule).observe(container)
  return {
    hasWebGL: Boolean(renderer),
    applyMap,
    updateTerrain,
    updateSnow,
    replayFrame,
    reset,
    magnify,
    select(i) {
      selected = i
      render()
    },
  }
}
