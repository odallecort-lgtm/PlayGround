import * as THREE from './three.module.js'

const _m = new THREE.Matrix4()
const _q = new THREE.Quaternion()
const _v = new THREE.Vector3()
const _s = new THREE.Vector3()
const _e = new THREE.Euler()

/** Accumulates transformed, vertex-coloured geometry into a single mesh. */
export class GeoBuilder {
  constructor(originX = 0, originZ = 0, rotation = 0) {
    this.positions = []
    this.normals = []
    this.colors = []
    this.base = new THREE.Matrix4().makeRotationY(rotation)
    this.base.setPosition(originX, 0, originZ)
    this._color = new THREE.Color()
  }

  setOrigin(originX, originZ, rotation = 0) {
    this.base.makeRotationY(rotation)
    this.base.setPosition(originX, 0, originZ)
    return this
  }

  merge(other) {
    if (!other || other.positions.length === 0) return this
    this.positions = this.positions.concat(other.positions)
    this.normals = this.normals.concat(other.normals)
    this.colors = this.colors.concat(other.colors)
    return this
  }

  add(geometry, x = 0, y = 0, z = 0, color = 0xffffff, ry = 0, sx = 1, sy = 1, sz = 1) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry
    _e.set(0, ry, 0)
    _q.setFromEuler(_e)
    _v.set(x, y, z)
    _s.set(sx, sy, sz)
    _m.compose(_v, _q, _s)
    _m.premultiply(this.base)
    g.applyMatrix4(_m)
    const pos = g.attributes.position.array
    const nrm = g.attributes.normal.array
    const c = color instanceof THREE.Color ? color : this._color.set(color)
    for (let i = 0; i < pos.length; i += 3) {
      this.positions.push(pos[i], pos[i + 1], pos[i + 2])
      this.normals.push(nrm[i], nrm[i + 1], nrm[i + 2])
      this.colors.push(c.r, c.g, c.b)
    }
    if (g !== geometry) g.dispose()
    geometry.dispose()
    return this
  }

  box(w, h, d, x, yBase, z, color, ry = 0) {
    const g = new THREE.BoxGeometry(w, h, d)
    this.add(g, x, yBase + h / 2, z, color, ry)
    return this
  }

  cyl(radiusTop, radiusBottom, h, x, yBase, z, color, segments = 10, ry = 0) {
    const g = new THREE.CylinderGeometry(radiusTop, radiusBottom, h, segments)
    this.add(g, x, yBase + h / 2, z, color, ry)
    return this
  }

  cone(radius, h, x, yBase, z, color, segments = 8, ry = 0) {
    const g = new THREE.ConeGeometry(radius, h, segments)
    this.add(g, x, yBase + h / 2, z, color, ry)
    return this
  }

  sphere(radius, x, y, z, color, detail = 0, scaleY = 1) {
    const g = new THREE.IcosahedronGeometry(radius, detail)
    this.add(g, x, y, z, color, 0, 1, scaleY, 1)
    return this
  }

  /** Triangular gable roof, ridge running along z. */
  gable(w, h, d, x, yBase, z, color, ry = 0) {
    const hw = w / 2
    const hd = d / 2
    const p = [
      -hw, 0, hd, hw, 0, hd, 0, h, hd,
      hw, 0, -hd, -hw, 0, -hd, 0, h, -hd,
      -hw, 0, -hd, -hw, 0, hd, 0, h, hd,
      -hw, 0, -hd, 0, h, hd, 0, h, -hd,
      hw, 0, hd, hw, 0, -hd, 0, h, -hd,
      hw, 0, hd, 0, h, -hd, 0, h, hd,
      -hw, 0, -hd, hw, 0, -hd, hw, 0, hd,
      -hw, 0, -hd, hw, 0, hd, -hw, 0, hd
    ]
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
    g.computeVertexNormals()
    this.add(g, x, yBase, z, color, ry)
    return this
  }

  /** Thin rectangular panel, useful for windows and doors. */
  panel(w, h, x, yCenter, z, color, ry = 0) {
    return this.box(w, h, 0.025, x, yCenter - h / 2, z, color, ry)
  }

  build() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3))
    g.computeBoundingSphere()
    return g
  }

  get empty() {
    return this.positions.length === 0
  }
}

export function makeTreeGeometry(kind = 'broad') {
  const gb = new GeoBuilder()
  const trunk = 0x7a563b
  if (kind === 'palm') {
    const trunkCol = 0x9a7850
    gb.cyl(0.035, 0.055, 0.55, 0, 0, 0, trunkCol, 6)
    gb.cyl(0.028, 0.04, 0.32, 0.06, 0.45, 0, trunkCol, 6, 0.5)
    const leaf = 0x3f9b4a
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2
      gb.box(0.075, 0.035, 0.55, Math.sin(a) * 0.22, 0.78, Math.cos(a) * 0.22, leaf, a)
    }
    gb.sphere(0.12, 0, 0.79, 0, 0x4cae56, 0)
    return gb.build()
  }
  if (kind === 'bush') {
    gb.sphere(0.2, 0, 0.17, 0, 0x4c9e4c, 0, 0.8)
    gb.sphere(0.14, 0.13, 0.13, 0.04, 0x5cb05a, 0, 0.9)
    return gb.build()
  }
  gb.cyl(0.05, 0.075, 0.34, 0, 0, 0, trunk, 6)
  gb.sphere(0.25, 0, 0.52, 0, 0x4b9e4d, 0, 0.92)
  gb.sphere(0.17, 0.15, 0.45, 0.08, 0x5cb35a, 0, 0.9)
  gb.sphere(0.15, -0.13, 0.47, -0.08, 0x428c45, 0, 0.85)
  return gb.build()
}

export function makeCarGeometry() {
  const gb = new GeoBuilder()
  gb.box(0.3, 0.1, 0.52, 0, 0.08, 0, 0xffffff)
  gb.box(0.24, 0.1, 0.25, 0, 0.18, -0.02, 0xffffff)
  gb.box(0.245, 0.07, 0.03, 0, 0.185, 0.105, 0x1a2733)
  gb.box(0.245, 0.07, 0.03, 0, 0.185, -0.145, 0x1a2733)
  gb.box(0.035, 0.065, 0.09, 0.14, 0.18, 0.07, 0x1a2733)
  gb.box(0.035, 0.065, 0.09, -0.14, 0.18, 0.07, 0x1a2733)
  for (const sx of [-0.16, 0.16]) {
    for (const sz of [-0.17, 0.17]) {
      gb.box(0.055, 0.09, 0.12, sx, 0.01, sz, 0x14181c)
    }
  }
  return gb.build()
}

export function makeBoatGeometry() {
  const gb = new GeoBuilder()
  gb.box(0.7, 0.16, 1.5, 0, 0.05, 0, 0xece4d2)
  gb.gable(0.7, 0.16, 1.5, 0, 0.05, 0, 0xded3bb)
  gb.box(0.5, 0.1, 0.8, 0, 0.2, 0.1, 0xc9a26b)
  gb.cyl(0.025, 0.035, 2.2, 0, 0.25, -0.1, 0xb9a184, 6)
  const sail = new THREE.BufferGeometry()
  sail.setAttribute('position', new THREE.Float32BufferAttribute([
    0, 0.35, -0.05, 0, 2.25, 0.05, 0, 0.4, 0.85
  ], 3))
  sail.computeVertexNormals()
  gb.add(sail, 0.03, 0, 0, 0xf6f1e4)
  gb.box(0.55, 0.06, 0.08, 0, 0.45, -0.1, 0xb9a184)
  return gb.build()
}

export function makeRockGeometry() {
  const gb = new GeoBuilder()
  gb.sphere(0.35, 0, 0.12, 0, 0x8d8e83, 0, 0.55)
  gb.sphere(0.2, 0.28, 0.06, 0.1, 0x7c7d73, 0, 0.5)
  return gb.build()
}

export function roundedRectShape(w, h, r) {
  const s = new THREE.Shape()
  const x = -w / 2
  const y = -h / 2
  s.moveTo(x + r, y)
  s.lineTo(x + w - r, y)
  s.quadraticCurveTo(x + w, y, x + w, y + r)
  s.lineTo(x + w, y + h - r)
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  s.lineTo(x + r, y + h)
  s.quadraticCurveTo(x, y + h, x, y + h - r)
  s.lineTo(x, y + r)
  s.quadraticCurveTo(x, y, x + r, y)
  return s
}
