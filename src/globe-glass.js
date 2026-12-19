import * as THREE from 'three'

export const radius = 1.21
export const center = 0.64

const normalVertex = `
  varying vec3 n;
  void main(){
    n=normalMatrix*normal;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`

export function glassShell() {
  // Both faces share a cut sphere that meets the lip of the plinth.
  const shell = new THREE.SphereGeometry(
    radius,
    144,
    96,
    0,
    2 * Math.PI,
    0,
    Math.acos(-center / radius),
  )
  const sky = new THREE.Mesh(
    shell,
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: normalVertex,
      fragmentShader: `
      varying vec3 n;
      void main(){
        vec3 normal=normalize(n);
        float height=normal.y+.09*normal.x;
        vec3 twilight=mix(vec3(.025,.085,.23),vec3(.16,.37,.66),1.-smoothstep(-.26,.82,height));
        twilight=mix(twilight,vec3(.60,.82,.97),1.-smoothstep(-.44,-.02,height));
        float edge=1.-abs(normal.z);
        gl_FragColor=vec4(twilight+vec3(.19,.33,.43)*edge*edge,1.);
      }`,
    }),
  )
  const glass = new THREE.Mesh(
    shell,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: normalVertex,
      fragmentShader: `
      varying vec3 n;
      float glint(vec3 v, vec3 target, float power){
        return pow(max(0.,dot(v,normalize(target))),power);
      }
      void main(){
        vec3 v=normalize(n);
        float f=1.-max(0.,v.z);
        float rim=.33*pow(f,2.)+.86*pow(f,10.);
        float lip=exp(-pow(abs(v.z-.19)*32.,2.));
        // Softbox and tall window reflections in the curved front surface.
        vec3 reflected=reflect(vec3(0.,0.,-1.),v);
        float arc=glint(v,vec3(-.54,.73,.43),9.)*exp(-pow(abs(v.z-.44)*14.,2.));
        float light=glint(v,vec3(-.51,.74,.45),103.)*.54+
                    glint(v,vec3(.83,.23,.51),82.)*.21;
        vec2 pane=abs(vec2(atan(reflected.x,reflected.z)+1.58,reflected.y-.34));
        float strip=(1.-smoothstep(.043,.08,pane.x))*(1.-smoothstep(.19,.28,pane.y));
        float band=glint(v,vec3(.75,-.41,.48),7.)*exp(-pow(abs(v.z-.36)*15.,2.));
        float alpha=rim+.22*lip+.56*arc+light+.23*strip+.27*band+.018;
        gl_FragColor=vec4(mix(vec3(.45,.8,1.),vec3(1.),min(1.,alpha*1.65)),min(1.,alpha));
      }`,
    }),
  )
  glass.renderOrder = 4
  sky.position.y = glass.position.y = center
  return [sky, glass]
}

export function pedestal(name) {
  const base = new THREE.Group()
  const finish = new THREE.ShaderMaterial({
    vertexShader: normalVertex,
    fragmentShader: `
      varying vec3 n;
      void main(){
        vec3 v=normalize(n);
        float x=v.x;
        float key=exp(-pow(abs(x+.62)*4.,2.))+.58*exp(-pow(abs(x-.79)*5.,2.));
        float edge=pow(1.-abs(v.z),3.);
        vec3 c=vec3(.023,.065,.15)+vec3(.057,.125,.23)*key+vec3(.12,.26,.41)*edge;
        c+=vec3(.27,.40,.54)*pow(max(0.,dot(v,normalize(vec3(-.5,.74,.62)))),10.);
        gl_FragColor=vec4(c,1.);
      }`,
  })
  const profile = [
    [0, -0.253],
    [1.066, -0.253],
    [1.09, -0.24],
    [1.097, -0.218],
    [1.09, -0.199],
    [1.059, -0.185],
    [1.044, -0.17],
    [1.031, -0.145],
    [1.019, -0.076],
    [1.024, -0.056],
    [1.051, -0.044],
    [1.066, -0.025],
    [1.067, -0.002],
    [1.054, 0.016],
    [1.026, 0.025],
    [0, 0.025],
  ]
  base.add(
    new THREE.Mesh(
      new THREE.LatheGeometry(
        profile.map(([r, y]) => new THREE.Vector2(r, y)),
        192,
      ),
      finish,
    ),
  )
  const band = new THREE.ShaderMaterial({
    vertexShader: normalVertex,
    fragmentShader: `
      varying vec3 n;
      void main(){
        vec3 v=normalize(n);
        float shine=.48+.29*sin(v.x*9.)+.24*sin(v.x*17.+1.)+.27*v.y;
        gl_FragColor=vec4(mix(vec3(.18,.34,.52),vec3(.96,1.,1.),shine),1.);
      }`,
  })
  for (const [r, y, tube] of [
    [1.04, 0.018, 0.009],
    [1.064, -0.035, 0.005],
    [1.089, -0.208, 0.009],
    [1.08, -0.239, 0.004],
  ]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 10, 192), band)
    ring.rotation.x = Math.PI / 2
    ring.position.y = y
    base.add(ring)
  }
  const plaque = document.createElement('canvas')
  plaque.width = 2048
  plaque.height = 160
  const ctx = plaque.getContext('2d')
  ctx.font = '650 87px "DM Sans Variable", sans-serif'
  ctx.letterSpacing = '17px'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#ebf8ff'
  ctx.fillText(name.toUpperCase(), 1024, 84, 1880)
  const label = new THREE.CanvasTexture(plaque)
  label.colorSpace = THREE.SRGBColorSpace
  const lettering = new THREE.Mesh(
    new THREE.CylinderGeometry(1.021, 1.044, 0.124, 96, 1, true, -0.78, 1.56),
    new THREE.MeshBasicMaterial({
      map: label,
      transparent: true,
      depthWrite: false,
    }),
  )
  lettering.position.y = -0.117
  base.add(lettering)
  return base
}
