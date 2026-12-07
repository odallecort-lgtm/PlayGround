import * as THREE from './three.module.js'
import { GRID, HALF, clamp, smoothstep, lerp } from './config.js'
import { GeoBuilder, roundedRectShape, makeTreeGeometry, makeRockGeometry, makeBoatGeometry } from './geo.js'

const C = (hex) => new THREE.Color(hex)
const _raycaster = new THREE.Raycaster()
const _ndc = new THREE.Vector2()
const _plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.05)
const _hit = new THREE.Vector3()

function grassTexture() {
  const size = 128
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#f5f8ea'
  ctx.fillRect(0, 0, size, size)
  for (let i = 0; i < 900; i++) {
    const x = Math.random() * size
    const y = Math.random() * size
    const a = 0.025 + Math.random() * 0.055
    ctx.fillStyle = Math.random() > 0.5 ? `rgba(70,110,50,${a})` : `rgba(255,255,235,${a})`
    ctx.fillRect(x, y, 1 + Math.random() * 2, 1 + Math.random() * 2)
  }
  ctx.strokeStyle = 'rgba(35,70,35,0.22)'
  ctx.lineWidth = 2
  ctx.strokeRect(0, 0, size, size)
  ctx.strokeStyle = 'rgba(255,255,255,0.08)'
  ctx.lineWidth = 1
  ctx.strokeRect(3, 3, size - 6, size - 6)
  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

function radialTexture(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)') {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d')
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62)
  g.addColorStop(0, inner)
  g.addColorStop(1, outer)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 128)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

export class World {
  constructor(canvas) {
    this.canvas = canvas
    this.clockTime = 0
    this.nightAmount = 0
    this.dayFactor = 1
    this.sunDir = new THREE.Vector3(0.4, 0.8, 0.4)

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      stencil: false
    })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.08
    this.renderer.outputColorSpace = THREE.SRGBColorSpace

    this.scene = new THREE.Scene()
    this.scene.fog = new THREE.Fog(0xc9e7f5, 90, 240)

    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 600)
    this.target = new THREE.Vector3(0, 0.5, 0)
    this.azimuth = 0.62
    this.polar = 0.93
    this.aspect = 1
    this.distance = 34
    this.baseDistance = 34
    this.fly = null

    this.setupLights()
    this.setupSky()
    this.setupIsland()
    this.setupOcean()
    this.setupDecor()
    this.setupParticles()
    this.setupHighlight()

    this.resize()
    this.updateEnvironment(0.34, 0)
    this.applyCamera()
  }

  setupLights() {
    this.hemi = new THREE.HemisphereLight(0xcfe8ff, 0x4f6b43, 1.0)
    this.scene.add(this.hemi)
    this.ambient = new THREE.AmbientLight(0xffffff, 0.18)
    this.scene.add(this.ambient)
    this.sun = new THREE.DirectionalLight(0xfff1dc, 2.0)
    this.sun.position.set(38, 54, 26)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(2048, 2048)
    const cam = this.sun.shadow.camera
    cam.left = -31
    cam.right = 31
    cam.top = 31
    cam.bottom = -31
    cam.near = 1
    cam.far = 150
    this.sun.shadow.bias = -0.0004
    this.sun.shadow.normalBias = 0.025
    this.sun.target.position.set(0, 0, 0)
    this.scene.add(this.sun)
    this.scene.add(this.sun.target)
  }

  setupSky() {
    this.skyUniforms = {
      uTop: { value: C(0x2f74c9) },
      uHorizon: { value: C(0xc7e9ff) },
      uSunColor: { value: C(0xffd9a0) },
      uSunDir: { value: this.sunDir.clone() },
      uSunset: { value: 0 }
    }
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      toneMapped: false,
      uniforms: this.skyUniforms,
      vertexShader: /* glsl */`
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */`
        uniform vec3 uTop;
        uniform vec3 uHorizon;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir;
        uniform float uSunset;
        varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          float t = smoothstep(-0.04, 0.62, d.y);
          vec3 col = mix(uHorizon, uTop, t);
          float sd = max(dot(d, normalize(uSunDir)), 0.0);
          col = mix(col, uSunColor, pow(sd, 7.0) * (0.18 + uSunset * 0.45));
          col = mix(col, vec3(1.0, 0.93, 0.8), pow(sd, 260.0) * 0.9);
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }
      `
    })
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(260, 32, 20), mat)
    this.sky.renderOrder = -10
    this.scene.add(this.sky)

    const starPos = []
    for (let i = 0; i < 800; i++) {
      const theta = Math.random() * Math.PI * 2
      const phi = Math.acos(0.05 + Math.random() * 0.95)
      const r = 235
      starPos.push(
        Math.sin(phi) * Math.cos(theta) * r,
        Math.cos(phi) * r * 0.9,
        Math.sin(phi) * Math.sin(theta) * r
      )
    }
    const starGeo = new THREE.BufferGeometry()
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3))
    this.stars = new THREE.Points(starGeo, new THREE.PointsMaterial({
      color: 0xdde8ff,
      size: 1.45,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
      toneMapped: false
    }))
    this.scene.add(this.stars)

    const glowTex = radialTexture('rgba(255,245,210,0.95)', 'rgba(255,190,110,0)')
    this.sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0xfff1c9, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false
    }))
    this.sunGlow.scale.set(34, 34, 1)
    this.scene.add(this.sunGlow)
    this.sunDisc = new THREE.Mesh(new THREE.SphereGeometry(2.4, 16, 12), new THREE.MeshBasicMaterial({ color: 0xfff4cf, fog: false, toneMapped: false }))
    this.scene.add(this.sunDisc)

    const moonTex = radialTexture('rgba(220,235,255,0.9)', 'rgba(160,190,255,0)')
    this.moonGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: moonTex, color: 0xbfd6ff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false
    }))
    this.moonGlow.scale.set(22, 22, 1)
    this.scene.add(this.moonGlow)
    this.moonDisc = new THREE.Mesh(new THREE.SphereGeometry(1.8, 16, 12), new THREE.MeshBasicMaterial({ color: 0xe4eeff, fog: false, toneMapped: false }))
    this.scene.add(this.moonDisc)

    this.clouds = []
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 1,
      metalness: 0,
      transparent: true,
      opacity: 0.86,
      flatShading: true,
      fog: false
    })
    for (let i = 0; i < 9; i++) {
      const gb = new GeoBuilder()
      const puffs = 3 + Math.floor(Math.random() * 3)
      for (let p = 0; p < puffs; p++) {
        gb.sphere(1.6 + Math.random() * 1.4, (Math.random() - 0.5) * 5, Math.random() * 0.7, (Math.random() - 0.5) * 3.5, 0xffffff, 0, 0.65)
      }
      const mesh = new THREE.Mesh(gb.build(), cloudMat)
      const a = Math.random() * Math.PI * 2
      const r = 45 + Math.random() * 55
      mesh.position.set(Math.cos(a) * r, 26 + Math.random() * 15, Math.sin(a) * r)
      mesh.rotation.y = Math.random() * Math.PI
      mesh.userData.speed = 0.012 + Math.random() * 0.02
      mesh.userData.angle = a
      mesh.userData.radius = r
      mesh.scale.setScalar(1.1 + Math.random() * 0.8)
      this.clouds.push(mesh)
      this.scene.add(mesh)
    }
  }

  setupIsland() {
    const tex = grassTexture()
    this.grassMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.98, metalness: 0 })
    const tileGeo = new THREE.PlaneGeometry(0.985, 0.985)
    tileGeo.rotateX(-Math.PI / 2)
    const count = GRID * GRID
    this.grassTiles = new THREE.InstancedMesh(tileGeo, this.grassMat, count)
    this.grassTiles.receiveShadow = true
    this.grassTiles.frustumCulled = false
    const dummy = new THREE.Object3D()
    const greens = [0x7dbb58, 0x77b551, 0x84c15f, 0x71ad4e, 0x8ac466]
    let i = 0
    for (let x = 0; x < GRID; x++) {
      for (let z = 0; z < GRID; z++) {
        dummy.position.set(x - HALF + 0.5, 0.04, z - HALF + 0.5)
        dummy.rotation.set(0, 0, 0)
        dummy.scale.set(1, 1, 1)
        dummy.updateMatrix()
        this.grassTiles.setMatrixAt(i, dummy.matrix)
        const c = new THREE.Color(greens[Math.floor(Math.random() * greens.length)])
        c.offsetHSL(0, 0, (Math.random() - 0.5) * 0.035)
        this.grassTiles.setColorAt(i, c)
        i++
      }
    }
    this.grassTiles.instanceMatrix.needsUpdate = true
    if (this.grassTiles.instanceColor) this.grassTiles.instanceColor.needsUpdate = true
    this.scene.add(this.grassTiles)

    const sandMat = new THREE.MeshStandardMaterial({ color: 0xe3d29f, roughness: 0.95 })
    const sandSide = new THREE.MeshStandardMaterial({ color: 0xcdbb8a, roughness: 0.95 })
    const sandGeo = new THREE.ExtrudeGeometry(roundedRectShape(39.6, 39.6, 3.4), {
      depth: 0.32,
      bevelEnabled: true,
      bevelThickness: 0.12,
      bevelSize: 0.12,
      bevelSegments: 2,
      steps: 1,
      curveSegments: 10
    })
    sandGeo.rotateX(-Math.PI / 2)
    const sand = new THREE.Mesh(sandGeo, [sandMat, sandSide])
    sand.position.y = -0.42
    sand.receiveShadow = true
    sand.castShadow = true
    this.scene.add(sand)

    const rockMat = new THREE.MeshStandardMaterial({ color: 0x8c7c67, roughness: 0.96, flatShading: true })
    const rockSide = new THREE.MeshStandardMaterial({ color: 0x746754, roughness: 0.98, flatShading: true })
    const rockGeo = new THREE.ExtrudeGeometry(roundedRectShape(41.6, 41.6, 4.4), {
      depth: 1.35,
      bevelEnabled: true,
      bevelThickness: 0.2,
      bevelSize: 0.25,
      bevelSegments: 2,
      steps: 1,
      curveSegments: 10
    })
    rockGeo.rotateX(-Math.PI / 2)
    const rock = new THREE.Mesh(rockGeo, [rockMat, rockSide])
    rock.position.y = -1.54
    rock.receiveShadow = true
    rock.castShadow = true
    this.scene.add(rock)

    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xd7ceb4, roughness: 0.85 })
    const rim = new THREE.Group()
    const edge = 0.14
    const len = GRID + edge * 2
    for (const [w, d, x, z] of [
      [len, edge, 0, HALF + edge / 2],
      [len, edge, 0, -HALF - edge / 2],
      [edge, len, HALF + edge / 2, 0],
      [edge, len, -HALF - edge / 2, 0]
    ]) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(w, 0.09, d), stoneMat)
      box.position.set(x, 0.075, z)
      box.receiveShadow = true
      rim.add(box)
    }
    this.scene.add(rim)
  }

  setupOcean() {
    this.waterUniforms = {
      uTime: { value: 0 },
      uDeep: { value: C(0x14586e) },
      uShallow: { value: C(0x2fa5ae) },
      uSun: { value: C(0xffe7b0) },
      uNight: { value: 0 }
    }
    const mat = new THREE.ShaderMaterial({
      uniforms: this.waterUniforms,
      toneMapped: false,
      fog: false,
      vertexShader: /* glsl */`
        varying vec3 vWorld;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorld = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */`
        uniform float uTime;
        uniform vec3 uDeep;
        uniform vec3 uShallow;
        uniform vec3 uSun;
        uniform float uNight;
        varying vec3 vWorld;
        void main() {
          vec2 p = vWorld.xz;
          float wave = sin(p.x * 0.55 + uTime * 0.85) * 0.5 + sin(p.y * 0.43 - uTime * 0.65) * 0.5;
          wave += sin((p.x + p.y) * 0.21 + uTime * 0.4) * 0.5;
          float shallow = 1.0 - smoothstep(18.5, 26.0, max(abs(p.x), abs(p.y)));
          vec3 col = mix(uDeep, uShallow, 0.32 + 0.16 * wave + shallow * 0.4);
          float sparkle = pow(max(0.0, sin(p.x * 2.3 + uTime * 1.7) * sin(p.y * 1.9 - uTime * 1.3)), 24.0);
          col += uSun * sparkle * (0.55 + 0.45 * (1.0 - uNight));
          float ripple = smoothstep(0.65, 1.0, sin(length(p * 0.6) - uTime * 0.7) * 0.5 + 0.5);
          col += uShallow * ripple * 0.04;
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }
      `
    })
    this.ocean = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), mat)
    this.ocean.rotation.x = -Math.PI / 2
    this.ocean.position.y = -1.08
    this.scene.add(this.ocean)
  }

  setupDecor() {
    const wood = 0xa0794f
    const darkWood = 0x7d5b3a
    const gb = new GeoBuilder()
    for (let i = 0; i < 14; i++) {
      gb.box(1.7, 0.07, 0.37, 8, 0, 18.6 + i * 0.42, i % 3 === 0 ? darkWood : wood)
    }
    for (const z of [18.9, 21.1, 23.3]) {
      for (const x of [7.25, 8.75]) {
        gb.box(0.12, 1.3, 0.12, x, -1.15, z, 0x6a4d31)
      }
    }
    gb.box(0.07, 0.65, 0.07, 7.2, 0.07, 23.85, 0x6a4d31)
    gb.box(0.07, 0.65, 0.07, 8.8, 0.07, 23.85, 0x6a4d31)
    gb.box(1.75, 0.06, 0.06, 8, 0.7, 23.85, 0xc9a26b)
    gb.box(0.5, 0.04, 0.3, 8, 0.12, 22.4, 0xc9a26b)
    gb.box(0.04, 0.18, 0.04, 7.8, 0.12, 22.4, 0x5b5f5f)
    const pier = new THREE.Mesh(gb.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }))
    pier.castShadow = true
    pier.receiveShadow = true
    this.scene.add(pier)

    const deco = new GeoBuilder()
    const treeGeo = makeTreeGeometry('palm')
    const rockGeo = makeRockGeometry()
    const spots = [
      [-18.6, -8.5, 1.25], [-19.1, 4.2, 1.1], [18.7, 7.4, 1.15], [18.5, -9.4, 1.25],
      [-7.2, 18.8, 1.0], [6.4, -19.0, 1.05], [-15.2, -14.0, 0.9], [15.4, -17.0, 0.95],
      [-19.2, 15.2, 1.1], [19.0, 15.0, 1.0]
    ]
    for (const [x, z, s] of spots) {
      const m = new THREE.Matrix4().makeScale(s, s, s)
      m.setPosition(x, 0.02, z)
      deco.add(treeGeo.clone(), 0, 0, 0, 0xffffff, 0, s, s, s)
    }
    for (const [x, z, s] of [[-17.5, 12, 1], [17.6, -4, 1.3], [12.3, 18.8, 0.9], [-13.5, -19, 1.2], [21.5, 12, 0.7]]) {
      deco.add(rockGeo.clone(), x, 0, z, 0xffffff, Math.random() * 3, s, s, s)
    }
    const decoMesh = new THREE.Mesh(deco.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true }))
    decoMesh.castShadow = true
    decoMesh.receiveShadow = true
    this.scene.add(decoMesh)

    // Offshore lighthouse islet
    const lh = new THREE.Group()
    const islet = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2.4, 2.1, 12), new THREE.MeshStandardMaterial({ color: 0x7a7565, roughness: 1, flatShading: true }))
    islet.position.y = -1.1
    islet.receiveShadow = true
    lh.add(islet)
    const sandCap = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.75, 0.18, 12), new THREE.MeshStandardMaterial({ color: 0xd9c795, roughness: 1 }))
    sandCap.position.y = -0.08
    lh.add(sandCap)
    const tower = new THREE.Group()
    const white = new THREE.MeshStandardMaterial({ color: 0xf1eee2, roughness: 0.7 })
    const red = new THREE.MeshStandardMaterial({ color: 0xc94f43, roughness: 0.7 })
    for (let i = 0; i < 4; i++) {
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.56 - i * 0.08, 0.63 - i * 0.08, 0.85, 12), i % 2 === 0 ? white : red)
      seg.position.y = 0.45 + i * 0.85
      seg.castShadow = true
      tower.add(seg)
    }
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.4, 10), new THREE.MeshStandardMaterial({ color: 0x2d3b44, emissive: 0xffd27a, emissiveIntensity: 0.4, roughness: 0.4 }))
    lantern.position.y = 3.92
    tower.add(lantern)
    this.lighthouseLantern = lantern
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.4, 10), red)
    cap.position.y = 4.3
    tower.add(cap)
    lh.add(tower)
    const beamMat = new THREE.MeshBasicMaterial({ color: 0xffe9b3, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false })
    const beam = new THREE.Mesh(new THREE.ConeGeometry(1.1, 18, 20, 1, true), beamMat)
    beam.rotation.z = Math.PI / 2
    beam.position.set(9, 3.95, 0)
    const beam2 = beam.clone()
    beam2.rotation.z = -Math.PI / 2
    beam2.position.set(-9, 3.95, 0)
    beamMat.opacity = 0.11
    this.lighthouseBeam = new THREE.Group()
    this.lighthouseBeam.add(beam, beam2)
    this.lighthouseBeam.position.y = 0
    lh.add(this.lighthouseBeam)
    lh.position.set(-24, 0.3, 15)
    this.scene.add(lh)
    this.lighthouse = lh

    // Distant islet
    const far = new GeoBuilder()
    far.cyl(2.5, 4.5, 2.2, 40, -1.6, -28, 0x6f6d5e, 9)
    far.cyl(2.1, 2.4, 0.3, 40, 0.4, -28, 0xd9c795, 9)
    far.add(makeTreeGeometry('palm'), 40, 0.5, -28, 0xffffff, 0.6, 1.7, 1.7, 1.7)
    far.add(makeTreeGeometry('round'), 38.6, 0.5, -27, 0xffffff, 0, 1.4, 1.4, 1.4)
    const farMesh = new THREE.Mesh(far.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }))
    this.scene.add(farMesh)

    const boatGeo = makeBoatGeometry()
    this.boats = []
    const b1 = new THREE.Mesh(boatGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }))
    b1.castShadow = true
    b1.position.set(14, -1.0, 24)
    b1.rotation.y = 0.7
    this.scene.add(b1)
    this.boats.push({ mesh: b1, cx: 2, cz: 22, r: 9, angle: 1.2, speed: 0.028 })
    const b2 = new THREE.Mesh(boatGeo.clone(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }))
    b2.castShadow = true
    b2.scale.setScalar(0.8)
    this.scene.add(b2)
    this.boats.push({ mesh: b2, cx: -16, cz: -4, r: 8, angle: 3.6, speed: -0.022 })

    this.decoBuilder = deco
  }

  setupParticles() {
    this.particles = []
    this.smokeSources = []
    const max = 200
    const positions = new Float32Array(max * 3)
    const colors = new Float32Array(max * 3)
    const sizes = new Float32Array(max)
    const alphas = new Float32Array(max)
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1))
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1))
    const tex = radialTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0)')
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexColors: true,
      toneMapped: false,
      uniforms: { uTex: { value: tex } },
      vertexShader: /* glsl */`
        attribute float aSize;
        attribute float aAlpha;
        varying float vAlpha;
        varying vec3 vColor;
        void main() {
          vColor = color;
          vAlpha = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * (240.0 / -mv.z);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */`
        uniform sampler2D uTex;
        varying float vAlpha;
        varying vec3 vColor;
        void main() {
          vec4 t = texture2D(uTex, gl_PointCoord);
          gl_FragColor = vec4(vColor, t.a * vAlpha);
          if (gl_FragColor.a < 0.01) discard;
          #include <colorspace_fragment>
        }
      `
    })
    this.pointCloud = new THREE.Points(geo, mat)
    this.pointCloud.frustumCulled = false
    this.pointCloud.renderOrder = 4
    this.scene.add(this.pointCloud)
    this.particleGeo = geo
    this.particleMax = max
    for (let i = 0; i < max; i++) {
      this.particles.push({ active: false, smoke: false, life: 0, maxLife: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 1, color: new THREE.Color(0xffffff), alpha: 0 })
    }

    this.dustTexture = tex
  }

  setupHighlight() {
    const fillGeo = new THREE.PlaneGeometry(0.96, 0.96)
    fillGeo.rotateX(-Math.PI / 2)
    this.hoverFillMat = new THREE.MeshBasicMaterial({ color: 0x72f0b2, transparent: true, opacity: 0.22, depthWrite: false })
    this.hoverFill = new THREE.Mesh(fillGeo, this.hoverFillMat)
    this.hoverFill.position.y = 0.07

    const border = new GeoBuilder()
    const t = 0.055
    border.box(1.0, 0.018, t, 0, 0, 0.5, 0xffffff)
    border.box(1.0, 0.018, t, 0, 0, -0.5, 0xffffff)
    border.box(t, 0.018, 1.0, 0.5, 0, 0, 0xffffff)
    border.box(t, 0.018, 1.0, -0.5, 0, 0, 0xffffff)
    this.hoverBorderMat = new THREE.MeshBasicMaterial({ color: 0x72f0b2, transparent: true, opacity: 1, depthWrite: false })
    this.hoverBorder = new THREE.Mesh(border.build(), this.hoverBorderMat)
    this.hoverBorder.position.y = 0.085
    this.hover = new THREE.Group()
    this.hover.add(this.hoverFill, this.hoverBorder)
    this.hover.visible = false
    this.scene.add(this.hover)

    this.radiusMat = new THREE.MeshBasicMaterial({ color: 0x5ee6b0, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide })
    this.radiusRing = new THREE.Mesh(new THREE.RingGeometry(0.94, 1, 64), this.radiusMat)
    this.radiusRing.rotation.x = -Math.PI / 2
    this.radiusRing.position.y = 0.06
    this.radiusFill = new THREE.Mesh(new THREE.CircleGeometry(0.94, 64), new THREE.MeshBasicMaterial({ color: 0x5ee6b0, transparent: true, opacity: 0.05, depthWrite: false }))
    this.radiusFill.rotation.x = -Math.PI / 2
    this.radiusFill.position.y = 0.055
    this.radiusGroup = new THREE.Group()
    this.radiusGroup.add(this.radiusRing, this.radiusFill)
    this.radiusGroup.visible = false
    this.scene.add(this.radiusGroup)
  }

  setHover(tile, mode = 'ok') {
    if (!tile) {
      this.hover.visible = false
      return
    }
    this.hover.visible = true
    this.hover.position.set(tile.x - HALF + 0.5, 0, tile.z - HALF + 0.5)
    const ok = mode !== 'bad'
    this.hoverFillMat.color.setHex(ok ? 0x72f0b2 : 0xff6a5a)
    this.hoverBorderMat.color.setHex(ok ? 0xb7ffd9 : 0xff9a8f)
    this.hoverFillMat.opacity = ok ? 0.2 : 0.28
  }

  setRadius(tile, radius, color = 0x5ee6b0) {
    if (!tile || !radius || radius <= 0) {
      this.radiusGroup.visible = false
      return
    }
    this.radiusGroup.visible = true
    this.radiusGroup.position.set(tile.x - HALF + 0.5, 0, tile.z - HALF + 0.5)
    this.radiusGroup.scale.setScalar(radius)
    this.radiusMat.color.setHex(color)
    this.radiusFill.material.color.setHex(color)
  }

  clearRadius() {
    this.radiusGroup.visible = false
  }

  pickTile(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect()
    _ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1
    _ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1
    _raycaster.setFromCamera(_ndc, this.camera)
    if (!_raycaster.ray.intersectPlane(_plane, _hit)) return null
    const gx = Math.floor(_hit.x + HALF)
    const gz = Math.floor(_hit.z + HALF)
    if (gx < 0 || gx >= GRID || gz < 0 || gz >= GRID) return null
    return { x: gx, z: gz, point: _hit.clone() }
  }

  resize() {
    const w = window.innerWidth
    const h = window.innerHeight
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.aspect = w / h
    const prevBase = this.baseDistance
    this.baseDistance = this.aspect < 0.8 ? 52 : this.aspect < 1.25 ? 40 : 34
    if (Math.abs(this.distance - prevBase) < 0.5) {
      this.distance = this.baseDistance
      if (this.fly) this.fly.to = this.baseDistance
    }
    this.applyCamera()
  }

  pan(dx, dy) {
    const scale = (2 * Math.tan((this.camera.fov * Math.PI) / 360) * this.distance) / this.renderer.domElement.clientHeight
    const sin = Math.sin(this.azimuth)
    const cos = Math.cos(this.azimuth)
    const rx = cos
    const rz = -sin
    const fx = -sin
    const fz = -cos
    this.target.x += -rx * dx * scale + fx * dy * scale
    this.target.z += -rz * dx * scale + fz * dy * scale
    this.clampTarget()
    this.applyCamera()
  }

  rotateCamera(dx, dy) {
    this.azimuth -= dx * 0.0055
    this.polar = clamp(this.polar + dy * 0.0045, 0.42, 1.24)
    this.applyCamera()
  }

  zoom(factor) {
    this.distance = clamp(this.distance * factor, 14, 82)
    this.applyCamera()
  }

  zoomBy(delta) {
    const factor = Math.exp(clamp(delta, -1, 1) * 0.9)
    this.zoom(factor)
  }

  clampTarget() {
    const lim = HALF + 4
    this.target.x = clamp(this.target.x, -lim, lim)
    this.target.z = clamp(this.target.z, -lim, lim)
  }

  setTargetWorld(x, z) {
    this.target.x = x
    this.target.z = z
    this.clampTarget()
    this.applyCamera()
  }

  flyTo(distance, azimuth, duration = 1.8) {
    this.fly = {
      from: this.distance,
      to: distance,
      fromAz: this.azimuth,
      toAz: azimuth ?? this.azimuth,
      t: 0,
      duration
    }
  }

  applyCamera() {
    const sp = Math.sin(this.polar)
    this.camera.position.set(
      this.target.x + this.distance * sp * Math.sin(this.azimuth),
      this.target.y + this.distance * Math.cos(this.polar),
      this.target.z + this.distance * sp * Math.cos(this.azimuth)
    )
    this.camera.lookAt(this.target)
  }

  setSmokeSources(sources) {
    this.smokeSources = sources
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i]
      if (i < 130) {
        p.smoke = true
        p.active = sources.length > 0
        if (sources.length) this.spawnSmoke(p, true)
      } else if (p.smoke) {
        p.active = false
        p.smoke = false
      }
    }
  }

  spawnSmoke(p, initial = false) {
    const src = this.smokeSources.length
      ? this.smokeSources[Math.floor(Math.random() * this.smokeSources.length)]
      : { x: 0, y: 0, z: 0 }
    p.x = src.x + (Math.random() - 0.5) * 0.14
    p.y = src.y + Math.random() * 0.1
    p.z = src.z + (Math.random() - 0.5) * 0.14
    p.vx = (Math.random() - 0.5) * 0.1
    p.vy = 0.18 + Math.random() * 0.3
    p.vz = (Math.random() - 0.5) * 0.1
    p.maxLife = 2.6 + Math.random() * 3.2
    p.life = initial ? Math.random() * p.maxLife : p.maxLife
    p.size = 0.7 + Math.random() * 1.5
    const g = 0.55 + Math.random() * 0.2
    p.color.setRGB(g, g * 0.98, g * 0.94)
    p.alpha = 0.28 + Math.random() * 0.22
    p.smoke = true
    p.active = true
  }

  burst(x, y, z, color = 0xd9c9a0, count = 12, spread = 0.22) {
    let made = 0
    for (let i = 0; i < this.particles.length && made < count; i++) {
      const p = this.particles[i]
      if (p.active && p.smoke) continue
      p.active = true
      p.smoke = false
      p.x = x + (Math.random() - 0.5) * 0.5
      p.y = y + Math.random() * 0.1
      p.z = z + (Math.random() - 0.5) * 0.5
      p.vx = (Math.random() - 0.5) * spread * 2.2
      p.vy = 0.5 + Math.random() * 0.9
      p.vz = (Math.random() - 0.5) * spread * 2.2
      p.maxLife = 0.6 + Math.random() * 0.6
      p.life = p.maxLife
      p.size = 0.35 + Math.random() * 0.75
      p.color.set(color)
      p.alpha = 0.75
      made++
    }
  }

  updateParticles(dt) {
    const pos = this.particleGeo.attributes.position.array
    const col = this.particleGeo.attributes.color.array
    const size = this.particleGeo.attributes.aSize.array
    const alpha = this.particleGeo.attributes.aAlpha.array
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i]
      if (!p.active) {
        alpha[i] = 0
        size[i] = 0
        continue
      }
      p.life -= dt
      if (p.life <= 0) {
        if (p.smoke && this.smokeSources.length) {
          this.spawnSmoke(p)
        } else {
          p.active = false
          alpha[i] = 0
          continue
        }
      }
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.z += p.vz * dt
      p.vy += (p.smoke ? 0.02 : -0.5) * dt
      p.vx += Math.sin(this.clockTime * 0.6 + i) * 0.008 * dt
      const lifeT = clamp(p.life / p.maxLife, 0, 1)
      pos[i * 3] = p.x
      pos[i * 3 + 1] = p.y
      pos[i * 3 + 2] = p.z
      col[i * 3] = p.color.r
      col[i * 3 + 1] = p.color.g
      col[i * 3 + 2] = p.color.b
      size[i] = p.size * (p.smoke ? (1.6 - lifeT * 0.7) : (1.2 - lifeT * 0.5))
      alpha[i] = p.alpha * Math.min(1, lifeT * 2.2) * (p.smoke ? 0.85 : 1)
    }
    this.particleGeo.attributes.position.needsUpdate = true
    this.particleGeo.attributes.color.needsUpdate = true
    this.particleGeo.attributes.aSize.needsUpdate = true
    this.particleGeo.attributes.aAlpha.needsUpdate = true
  }

  updateEnvironment(time, dt) {
    this.clockTime += dt
    const sunAngle = (time - 0.25) * Math.PI * 2
    this.sunDir.set(Math.cos(sunAngle), Math.sin(sunAngle), 0.32).normalize()
    const dayFactor = smoothstep(-0.07, 0.18, this.sunDir.y)
    this.dayFactor = dayFactor
    this.nightAmount = 1 - dayFactor
    const sunset = smoothstep(0.24, 0.0, Math.abs(this.sunDir.y)) * smoothstep(0.02, 0.12, Math.abs(this.sunDir.y) + 0.02)
    this.skyUniforms.uSunset.value = clamp(sunset, 0, 1) * dayFactor
    this.skyUniforms.uSunDir.value.copy(this.sunDir)
    this.skyUniforms.uTop.value.lerpColors(C(0x050a1a), C(0x2f74c9), dayFactor)
    this.skyUniforms.uHorizon.value.lerpColors(C(0x0b1330), C(0xc7e9ff), dayFactor)
    const sunsetColor = C(0xffb07a)
    this.skyUniforms.uHorizon.value.lerp(sunsetColor, clamp(sunset, 0, 1) * 0.55)
    this.skyUniforms.uSunColor.value.lerpColors(C(0xaec8ff), C(0xffd9a0), dayFactor)

    this.scene.fog.color.copy(this.skyUniforms.uHorizon.value)
    this.scene.fog.near = 95
    this.scene.fog.far = 260

    const sunPos = this.sunDir.clone().multiplyScalar(120)
    this.sun.position.copy(sunPos)
    this.sun.position.y = Math.max(this.sun.position.y, 6)
    this.sun.intensity = 0.26 + dayFactor * 1.9
    this.sun.color.lerpColors(C(0x9db8e8), C(0xfff3e0), dayFactor)
    this.sun.color.lerp(C(0xffb27a), clamp(sunset, 0, 1) * 0.55)
    this.hemi.intensity = 0.34 + dayFactor * 0.83
    this.hemi.color.lerpColors(C(0x40557f), C(0xcfe8ff), dayFactor)
    this.hemi.groundColor.lerpColors(C(0x2b3a48), C(0x5a744a), dayFactor)
    this.ambient.intensity = 0.11 + dayFactor * 0.09

    this.sunDisc.position.copy(sunPos)
    this.sunGlow.position.copy(sunPos)
    this.sunDisc.visible = this.sunDir.y > -0.03
    this.sunGlow.visible = this.sunDisc.visible
    this.sunGlow.material.opacity = 0.35 + dayFactor * 0.65
    this.sunGlow.scale.setScalar(30 + dayFactor * 10)

    const moonDir = this.sunDir.clone().multiplyScalar(-1)
    if (moonDir.y < 0.12) {
      moonDir.y = 0.2 + (1 - dayFactor) * 0.5
      moonDir.normalize()
    }
    const moonPos = moonDir.clone().multiplyScalar(170)
    this.moonDisc.position.copy(moonPos)
    this.moonGlow.position.copy(moonPos)
    this.moonDisc.visible = dayFactor < 0.6
    this.moonGlow.visible = this.moonDisc.visible
    this.moonGlow.material.opacity = (1 - dayFactor) * 0.8
    this.moonDisc.material.opacity = 1
    this.stars.material.opacity = Math.pow(this.nightAmount, 1.4) * 0.95
    this.stars.rotation.y += dt * 0.002

    this.stars.position.set(0, 0, 0)
    this.sky.position.copy(this.camera.position)

    this.waterUniforms.uTime.value = this.clockTime
    this.waterUniforms.uNight.value = this.nightAmount
    this.waterUniforms.uDeep.value.lerpColors(C(0x072030), C(0x14586e), dayFactor)
    this.waterUniforms.uShallow.value.lerpColors(C(0x0b2c3c), C(0x38abb1), dayFactor)
    this.waterUniforms.uSun.value.lerpColors(C(0x6f8fc7), C(0xffe7b0), dayFactor)

    if (this.lighthouseLantern) {
      this.lighthouseLantern.material.emissiveIntensity = 0.3 + this.nightAmount * 2.2
    }
    if (this.lighthouseBeam) {
      this.lighthouseBeam.rotation.y += dt * 0.9
      const op = this.nightAmount * 0.12
      this.lighthouseBeam.children.forEach(c => { c.material.opacity = op })
    }

    for (const b of this.boats) {
      b.angle += b.speed * dt
      const x = b.cx + Math.cos(b.angle) * b.r
      const z = b.cz + Math.sin(b.angle) * b.r
      b.mesh.position.set(x, -1.02 + Math.sin(this.clockTime * 1.6 + b.angle) * 0.06, z)
      b.mesh.rotation.y = -b.angle + Math.PI / 2 + Math.sin(this.clockTime * 0.4) * 0.1
      b.mesh.rotation.z = Math.sin(this.clockTime * 1.1 + b.angle) * 0.04
    }

    for (const cl of this.clouds) {
      cl.userData.angle += cl.userData.speed * dt * 0.12
      cl.position.x = Math.cos(cl.userData.angle) * cl.userData.radius
      cl.position.z = Math.sin(cl.userData.angle) * cl.userData.radius
    }

    if (this.fly) {
      this.fly.t += dt
      const t = clamp(this.fly.t / this.fly.duration, 0, 1)
      const e = 1 - Math.pow(1 - t, 3)
      this.distance = lerp(this.fly.from, this.fly.to, e)
      this.azimuth = lerp(this.fly.fromAz, this.fly.toAz, e)
      this.applyCamera()
      if (t >= 1) this.fly = null
    }
  }

  render() {
    this.renderer.render(this.scene, this.camera)
  }
}
