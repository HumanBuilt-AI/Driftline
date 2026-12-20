import * as THREE from 'three'
import { winterVillage } from './globe-land.js'
import { phoneShake } from './globe-motion.js'
import { glassShell, pedestal, center, radius } from './globe-glass.js'

function powder(floor) {
  const count = 1600
  const positions = new THREE.BufferAttribute(new Float32Array(count * 3), 3)
  const sizes = new THREE.BufferAttribute(new Float32Array(count), 1)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', positions)
  geometry.setAttribute('size', sizes)
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { scale: { value: 1 } },
    vertexShader: `
      attribute float size;
      uniform float scale;
      varying float alpha;
      void main(){
        vec4 view=modelViewMatrix*vec4(position,1.);
        float nearSide=smoothstep(-5.,-4.,view.z);
        gl_PointSize=max(1.2,size*scale*(1.+nearSide*.48));
        alpha=.63+nearSide*.32;
        gl_Position=projectionMatrix*view;
      }`,
    fragmentShader: `
      varying float alpha;
      void main(){
        float r=length(gl_PointCoord-.5)*2.;
        gl_FragColor=vec4(.92,.98,1.,alpha*(1.-smoothstep(.38,1.,r)));
      }`,
  })
  const flakes = new THREE.Points(geometry, material)
  flakes.frustumCulled = false
  flakes.renderOrder = 2
  const bound = radius - 0.025
  const particles = Array.from({ length: count }, (_, i) => {
    const size = 0.005 + 0.017 * Math.random() ** 3
    sizes.setX(i, size)
    return {
      p: new THREE.Vector3(),
      v: new THREE.Vector3(),
      speed: 0.17 + size * 8,
      phase: Math.random() * 6.28,
    }
  })
  function scatter() {
    particles.forEach(({ p, v }, i) => {
      const r = 0.98 * Math.sqrt(Math.random()),
        a = Math.random() * Math.PI * 2
      const x = r * Math.cos(a),
        z = r * Math.sin(a)
      const y = floor(x, z)
      p.set(
        x,
        THREE.MathUtils.lerp(
          y,
          center + Math.sqrt(bound * bound - r * r),
          Math.random(),
        ),
        z,
      )
      v.set(0, 0, 0)
      positions.setXYZ(i, p.x, p.y, p.z)
    })
    positions.needsUpdate = true
  }
  scatter()
  let swirl = 0
  function toss(direction, strength) {
    swirl = direction * 3.1 * strength
    for (const { p, v } of particles) {
      // The impulse travels upward from the floor. Airborne flakes get a
      // smaller kick, so a second shake doesn't pin them all to the dome.
      const lift = (0.9 + Math.random() * 6.6) * (1 - p.y * 0.47)
      v.set(
        p.z * swirl + (Math.random() - 0.5) * 1.4,
        lift * strength,
        -p.x * swirl + (Math.random() - 0.5) * 1.4,
      )
    }
  }
  const normal = new THREE.Vector3()
  function step(dt, time) {
    swirl *= Math.exp(-dt * 1.28)
    const drag = 1 - Math.exp(-dt * 3.7)
    let moving = false
    particles.forEach(({ p, v, speed, phase }, i) => {
      if (v.y === 0 && p.y <= floor(p.x, p.z)) return
      moving = true
      v.x += (swirl * p.z + 0.095 * Math.sin(phase + time * 2.5) - v.x) * drag
      v.z += (-swirl * p.x + 0.09 * Math.cos(phase + time * 1.7) - v.z) * drag
      v.y += (-speed - v.y) * drag
      p.addScaledVector(v, dt)
      normal.copy(p)
      normal.y -= center
      const length = normal.length()
      if (length > bound) {
        normal.multiplyScalar(1 / length)
        p.addScaledVector(normal, bound - length)
        v.addScaledVector(normal, -1.24 * Math.max(0, v.dot(normal)))
      }
      const r = Math.hypot(p.x, p.z)
      if (r > 0.996) {
        p.x *= 0.996 / r
        p.z *= 0.996 / r
      }
      const y = floor(p.x, p.z)
      if (p.y <= y) {
        p.y = y
        if (v.y < 0) v.set(0, 0, 0)
      }
      positions.setXYZ(i, p.x, p.y, p.z)
    })
    positions.needsUpdate = true
    return moving
  }
  return { flakes, step, toss, scatter }
}

export function mountGlobe(
  stage,
  { field, layers, name, view, signal, shake, motion, phoneMotion, hint, permission },
) {
  const scene = new THREE.Scene()
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 12)
  const bridge = view?.bridge
  const root = new THREE.Group()
  scene.add(root)
  const { village, floor, features } = winterVillage(field, layers, view)
  const snow = powder(floor)
  village.add(snow.flakes)
  root.add(...glassShell(), village, pedestal(name))
  village.rotation.y = bridge ? 1.38 : 2.4
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 3.2),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: `varying vec2 vUv;
        void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 vUv;
        void main(){float r=length(vUv-.5);
          gl_FragColor=vec4(.001,.008,.028,.91*(1.-smoothstep(.27,.49,r)));}`,
    }),
  )
  shadow.rotation.x = -Math.PI / 2
  shadow.position.y = -0.257
  shadow.renderOrder = -1
  scene.add(shadow)
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true })
  const canvas = renderer.domElement
  stage.append(canvas)
  canvas.tabIndex = 0
  canvas.setAttribute(
    'aria-label',
    name + (bridge ? ' · Portage Lake Lift Bridge' : '') +
      ' snow globe. Drag or use arrow keys to turn. Pinch to zoom. Tap or press Space to shake.',
  )
  let frame = 0,
    last = 0,
    elapsed = 0,
    spin = 0,
    rock = 0,
    falling = motion,
    hold = null
  const contacts = new Map()
  let pinch = null
  function schedule() {
    if (!frame && !document.hidden && !signal.aborted)
      frame = requestAnimationFrame(draw)
  }
  function draw(now) {
    frame = 0
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000))
    last = now
    elapsed += dt
    if (falling) falling = snow.step(dt, elapsed)
    if (!hold) {
      village.rotation.y += spin * dt
      spin *= Math.exp(-dt * 2.55)
    }
    rock = Math.max(0, rock - dt)
    root.rotation.z = 0.09 * rock * rock * Math.sin(rock * 23)
    renderer.render(scene, camera)
    if (falling || rock || (!hold && Math.abs(spin) > 0.005)) schedule()
  }
  // Keep the orthographic view in scene units. A zoom of 1 fits the glass.
  const offset = new THREE.Vector2()
  let fit, zoom, adjusted = false
  camera.position.set(0, 2.58, 4.6)
  camera.lookAt(0, 0.63, 0)
  function frameGlobe() {
    const { clientWidth: w, clientHeight: h } = stage
    const scale = fit * zoom
    // Bring the globe back to center as the entire shell comes into view.
    const limit = Math.max(0, 1 - 1 / zoom)
    offset.clampScalar(-limit, limit)
    camera.left = offset.x - w / (2 * scale)
    camera.right = offset.x + w / (2 * scale)
    camera.top = offset.y + h / (2 * scale)
    camera.bottom = offset.y - h / (2 * scale)
    camera.updateProjectionMatrix()
    snow.flakes.material.uniforms.scale.value = scale * renderer.getPixelRatio()
    canvas.classList.toggle('bridge-closeup', bridge && w < h && zoom > 1.1)
    canvas.setAttribute('aria-description', Math.round(zoom * 100) + '% zoom')
    schedule()
  }
  function resize() {
    const { clientWidth: w, clientHeight: h } = stage
    if (!w || !h) return
    fit = Math.min(w / 2.63, h / (bridge ? 2.54 : 2.71))
    if (!adjusted) {
      const closeUp = bridge && w < h
      zoom = closeUp ? Math.min(w * 0.66, h * 0.46) / fit : 1
      offset.set(0, closeUp ? -0.30 * Math.cos(camera.rotation.x) : 0)
    }
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    renderer.setSize(w, h, false)
    frameGlobe()
    if (pinch) beginPinch()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(stage)
  resize()
  const listen = (node, type, fn) => node.addEventListener(type, fn, { signal })
  function shakeUp(direction = 1, strength = 1) {
    if (motion) {
      snow.toss(direction, strength)
      falling = true
      rock = 0.85
    } else snow.scatter()
    schedule()
  }
  listen(shake, 'click', () => shakeUp())
  if (motion) phoneShake(phoneMotion, hint, shakeUp, signal, permission)
  function measurePinch() {
    const [a, b] = contacts.values()
    const rect = canvas.getBoundingClientRect()
    return {
      distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      x: (a.x + b.x - rect.left - rect.right) / 2,
      y: (rect.top + rect.bottom - a.y - b.y) / 2,
    }
  }
  function beginPinch() {
    const { distance, x, y } = measurePinch()
    pinch = {
      distance, zoom,
      x: offset.x + x / (fit * zoom),
      y: offset.y + y / (fit * zoom),
    }
  }
  listen(canvas, 'pointerdown', (e) => {
    if (e.button !== 0 || contacts.size >= 2) return
    canvas.setPointerCapture(e.pointerId)
    contacts.set(e.pointerId, new THREE.Vector2(e.clientX, e.clientY))
    spin = 0
    if (contacts.size === 2) {
      // Neither finger should trigger a tap, flick or shake on release.
      hold = null
      beginPinch()
      return
    }
    hold = {
      id: e.pointerId,
      startY: e.clientY,
      x: e.clientX,
      y: e.clientY,
      last: e.timeStamp,
      distance: 0,
    }
  })
  listen(canvas, 'pointermove', (e) => {
    const contact = contacts.get(e.pointerId)
    if (!contact) return
    contact.set(e.clientX, e.clientY)
    if (pinch) {
      const { distance, x, y } = measurePinch()
      adjusted = true
      zoom = THREE.MathUtils.clamp(pinch.zoom * distance / pinch.distance, 0.8, 4)
      // Keep the same point under the fingers as they spread or move.
      offset.set(pinch.x - x / (fit * zoom), pinch.y - y / (fit * zoom))
      frameGlobe()
      return
    }
    if (e.pointerId !== hold?.id) return
    const dx = e.clientX - hold.x,
      dy = e.clientY - hold.y
    hold.distance += Math.hypot(dx, dy)
    const turn = (dx * 4) / Math.min(canvas.clientWidth, canvas.clientHeight)
    village.rotation.y += turn
    spin = motion
      ? THREE.MathUtils.clamp(
          (turn * 1000) / Math.max(8, e.timeStamp - hold.last),
          -5,
          5,
        )
      : 0
    Object.assign(hold, { x: e.clientX, y: e.clientY, last: e.timeStamp })
    schedule()
  })
  function release(e) {
    if (!contacts.delete(e.pointerId)) return
    pinch = null
    if (e.pointerId !== hold?.id) return
    if (e.type !== 'pointerup') {
      hold = null
      spin = 0
      return
    }
    if (e.timeStamp - hold.last > 100 || hold.distance < 6) spin = 0
    if (
      hold.distance < 6 ||
      Math.abs(spin) > 1.5 ||
      Math.abs(e.clientY - hold.startY) > 55
    )
      shakeUp(Math.sign(spin) || 1)
    hold = null
    schedule()
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
    listen(canvas, type, release)
  listen(canvas, 'keydown', (e) => {
    if (e.key === ' ' || e.key === 'Enter') {
      if (!e.repeat) shakeUp()
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      village.rotation.y += e.key === 'ArrowRight' ? 0.18 : -0.18
      schedule()
    } else return
    e.preventDefault()
  })
  listen(document, 'visibilitychange', schedule)
  // The release handler must survive removal of the signal-bound listeners.
  signal.addEventListener(
    'abort',
    () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
      scene.traverse((node) => {
        node.geometry?.dispose()
        node.material?.map?.dispose()
        node.material?.dispose()
      })
      features.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      canvas.remove()
    },
    { once: true },
  )
}
