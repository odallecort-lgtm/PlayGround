import * as THREE from './three.module.js'
import { GeoBuilder } from './geo.js'

const C = (hex) => new THREE.Color(hex)

const RES_WALLS = [0xf0dfc2, 0xe6cfae, 0xd8c3a2, 0xf4efe3, 0xd9dcd2, 0xe8bfa3, 0xc9d4cf, 0xe3d3b4]
const RES_ROOFS = [0xa94f3c, 0x7d3a30, 0x5b6875, 0x8a6047, 0x496b57, 0x6d5252, 0x8c4436]
const COM_WALLS = [0xdfe6e7, 0xc9d8dc, 0xbfc7c9, 0xe9e2d3, 0xd4dde0]
const COM_GLASS = [0x6fa6bd, 0x5b92aa, 0x7fb3c4, 0x4f8299, 0x8cbcc6]
const IND_WALLS = [0xa8aca9, 0x9b9d92, 0xb6a98e, 0x8d9699, 0xa59e8c]
const SIGN_COLORS = [0xffb45e, 0x5ee6b0, 0xff7e70, 0x7fd8ff, 0xffd76a]
const LEAF = [0x4b9e4d, 0x5cb35a, 0x428c45, 0x63b75e, 0x3f8a4c]
const TRIM = 0xeee9dc
const DARK = 0x2d3740
const WOOD = 0x8a6444
const CONCRETE = 0xa8a99f

export function mulberry32(a) {
  return function () {
    a |= 0
    a = (a + 0x6D2B79F5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function pick(arr, rng) {
  return arr[Math.floor(rng() * arr.length) % arr.length]
}

function tint(hex, rng, amount = 0.05) {
  const c = C(hex)
  c.offsetHSL((rng() - 0.5) * 0.02, (rng() - 0.5) * 0.08, (rng() - 0.5) * amount)
  return c
}

function mul(hex, f) {
  const c = C(hex)
  c.multiplyScalar(f)
  return c
}

export function createBuilders(x, z, rotation) {
  const cos = Math.cos(rotation)
  const sin = Math.sin(rotation)
  const builders = {
    body: new GeoBuilder(x, z, rotation),
    glass: new GeoBuilder(x, z, rotation),
    glow: new GeoBuilder(x, z, rotation),
    smoke: [],
    rotation,
    originX: x,
    originZ: z,
    smokeAt(lx, ly, lz, rate = 1) {
      builders.smoke.push({
        x: x + lx * cos + lz * sin,
        y: ly,
        z: z - lx * sin + lz * cos,
        rate
      })
    }
  }
  return builders
}

function tree(b, x, z, scale, rng, kind = 'round') {
  const trunk = WOOD
  if (kind === 'palm') {
    b.body.cyl(0.025 * scale, 0.04 * scale, 0.42 * scale, x, 0.02, z, 0x9a7850, 5)
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + rng()
      b.body.box(0.055 * scale, 0.02 * scale, 0.36 * scale, x + Math.sin(a) * 0.13 * scale, 0.44 * scale, z + Math.cos(a) * 0.13 * scale, pick(LEAF, rng), a)
    }
    return
  }
  b.body.cyl(0.03 * scale, 0.045 * scale, 0.24 * scale, x, 0.02, z, trunk, 5)
  b.body.sphere(0.17 * scale, x, 0.34 * scale, z, pick(LEAF, rng), 0, 0.9)
  b.body.sphere(0.11 * scale, x + 0.08 * scale, 0.28 * scale, z + 0.03 * scale, pick(LEAF, rng), 0, 0.9)
}

function bench(b, x, z, ry = 0) {
  b.body.box(0.18, 0.025, 0.06, x, 0.1, z, WOOD, ry)
  b.body.box(0.18, 0.05, 0.015, x, 0.12, z - 0.03, WOOD, ry)
  b.body.box(0.015, 0.1, 0.05, x - 0.07, 0.02, z, DARK, ry)
  b.body.box(0.015, 0.1, 0.05, x + 0.07, 0.02, z, DARK, ry)
}

function acUnit(b, x, z, y) {
  b.body.box(0.14, 0.08, 0.12, x, y, z, 0x8b9498)
  b.body.box(0.1, 0.02, 0.09, x, y + 0.08, z, 0x6d767a)
}

function windowsOnFront(b, n, y0, dy, width, z, color, panelH = 0.11) {
  for (let row = 0; row < n; row++) {
    const y = y0 + row * dy
    for (const sx of [-1, 1]) {
      b.glass.box(0.11, panelH, 0.022, sx * width, y, z, color)
    }
  }
}

function house(b, rng, level, abandoned) {
  const wall = tint(pick(RES_WALLS, rng), rng, 0.06)
  const roof = tint(pick(RES_ROOFS, rng), rng, 0.05)
  const glassC = abandoned ? C(0x44505a) : C(0x4c7890)
  const bw = 0.5 + rng() * 0.12
  const bd = 0.4 + rng() * 0.08
  const bh = 0.3 + rng() * 0.09
  const zOff = -0.05
  b.body.box(0.94, 0.035, 0.94, 0, 0.0, 0, 0xa9bb84)
  b.body.box(0.26, 0.025, 0.5, bw / 2 + 0.18, 0.02, 0.18, 0xb7b6ab)
  b.body.box(bw, bh, bd, 0, 0.045, zOff, wall)
  b.body.gable(bw + 0.12, 0.2 + rng() * 0.05, bd + 0.08, 0, 0.045 + bh, zOff, roof)
  b.body.box(0.07, 0.16, 0.07, bw * 0.28, bh + 0.14, zOff - 0.1, mul(roof.getHex(), 0.7), 0)
  b.body.box(0.3, 0.025, 0.12, 0, 0.04, bd / 2 + 0.12, 0xcac3b2)
  b.body.box(0.06, 0.26, 0.03, 0, 0.05, bd / 2 + 0.01, WOOD)
  b.glass.box(0.09, 0.1, 0.02, -bw * 0.25, 0.23, bd / 2 + 0.012, glassC)
  b.glass.box(0.09, 0.1, 0.02, bw * 0.25, 0.23, bd / 2 + 0.012, glassC)
  b.glass.box(0.018, 0.09, 0.1, bw / 2 + 0.01, 0.21, zOff, glassC)
  b.body.box(0.02, 0.3, 0.02, -0.42, 0.02, 0.28, 0xf0ede1)
  b.body.box(0.02, 0.3, 0.02, -0.3, 0.02, 0.28, 0xf0ede1)
  b.body.box(0.14, 0.02, 0.02, -0.36, 0.24, 0.28, 0xf0ede1)
  if (rng() > 0.35) tree(b, -0.33, -0.32, 0.65 + rng() * 0.25, rng)
  if (level > 1) {
    b.body.box(0.18, 0.05, 0.1, 0.28, 0.02, -0.4, 0x8a9d6b)
  }
}

function townhouses(b, rng, abandoned) {
  const glassC = abandoned ? C(0x44505a) : C(0x4c7890)
  for (let i = 0; i < 2; i++) {
    const x = i === 0 ? -0.22 : 0.22
    const wall = tint(pick(RES_WALLS, rng), rng, 0.05)
    const roof = tint(pick(RES_ROOFS, rng), rng, 0.05)
    const h = 0.5 + rng() * 0.12
    b.body.box(0.42, h, 0.56, x, 0.03, -0.04, wall)
    b.body.gable(0.46, 0.14, 0.6, x, 0.03 + h, -0.04, roof)
    b.body.box(0.07, 0.25, 0.03, x, 0.03, 0.25, WOOD)
    b.glass.box(0.1, 0.1, 0.02, x - 0.13, 0.23, 0.255, glassC)
    b.glass.box(0.1, 0.1, 0.02, x + 0.13, 0.23, 0.255, glassC)
    b.glass.box(0.1, 0.1, 0.02, x - 0.13, 0.38, 0.255, glassC)
    b.glass.box(0.1, 0.1, 0.02, x + 0.13, 0.38, 0.255, glassC)
    b.body.box(0.24, 0.03, 0.08, x, 0.02, 0.3, 0xc8c1b0)
  }
  b.body.box(0.94, 0.03, 0.94, 0, 0, 0, 0x9db57c)
  tree(b, -0.38, 0.34, 0.7, rng)
}

function apartment(b, rng, level, abandoned) {
  const wall = tint(pick(RES_WALLS, rng), rng, 0.05)
  const accent = tint(pick(RES_ROOFS, rng), rng, 0.04)
  const glassC = abandoned ? C(0x3d4852) : C(0x527f96)
  const h = 1.05 + rng() * 0.4 + (level > 2 ? 0.7 : 0)
  const w = 0.62 + rng() * 0.1
  b.body.box(0.94, 0.03, 0.94, 0, 0, 0, 0x9fb17c)
  b.body.box(w, h, 0.58, 0, 0.03, -0.06, wall)
  b.body.box(w + 0.05, 0.05, 0.63, 0, 0.03 + h, -0.06, accent)
  b.body.box(0.26, 0.16, 0.22, 0.12, 0.03 + h + 0.05, -0.1, 0x9aa5a4)
  b.body.box(0.05, 0.05, 0.05, -0.18, 0.03 + h + 0.05, -0.1, 0x7b8584)
  b.body.box(0.36, 0.03, 0.16, 0, 0.03, 0.25, 0xd2cbb9)
  b.body.box(0.035, 0.22, 0.035, -0.15, 0.03, 0.25, TRIM)
  b.body.box(0.035, 0.22, 0.035, 0.15, 0.03, 0.25, TRIM)
  const floors = Math.max(2, Math.round(h / 0.32))
  for (let f = 0; f < floors; f++) {
    const y = 0.16 + f * 0.29
    for (const sx of [-1, 1]) {
      b.glass.box(0.15, 0.13, 0.022, sx * 0.17, y, 0.225, glassC)
      b.glass.box(0.15, 0.13, 0.022, sx * 0.17, y, -0.345, glassC)
    }
    if (f > 0 && f % 2 === 0) {
      b.body.box(0.34, 0.02, 0.1, 0, y - 0.03, 0.29, accent)
      b.body.box(0.34, 0.02, 0.02, 0, y + 0.07, 0.33, TRIM)
    }
  }
  b.body.box(0.03, 0.06, 0.03, 0.2, 0.03 + h + 0.2, -0.12, 0x777f7f)
  if (level > 2) {
    b.glass.box(w, 0.35, 0.02, 0, 0.03 + h - 0.02, 0.22, C(0x7fb2c6))
  }
}

function highriseRes(b, rng, abandoned) {
  const wall = tint([0xc9d7d7, 0xd9d2c3, 0xbfcdd4, 0xddd4c4][Math.floor(rng() * 4)], rng, 0.04)
  const glassC = abandoned ? C(0x36424c) : C(0x5f93aa)
  const h = 1.9 + rng() * 0.9
  const w = 0.68
  b.body.box(0.94, 0.03, 0.94, 0, 0, 0, 0x97ab74)
  b.body.box(w, h, 0.62, 0, 0.03, -0.04, wall)
  b.body.box(w + 0.04, 0.06, 0.66, 0, 0.03 + h, -0.04, 0xd8d3c5)
  b.body.box(w * 0.62, 0.5, 0.5, 0, 0.09 + h, -0.04, wall)
  b.body.box(w * 0.64 + 0.03, 0.05, 0.53, 0, 0.09 + h + 0.5, -0.04, 0xc9c4b7)
  b.body.box(0.03, 0.4, 0.03, 0.14, 0.64 + h, -0.04, 0x7d8586)
  b.glow.box(0.045, 0.045, 0.045, 0.14, 1.04 + h, -0.04, 0xff6a5a)
  const floors = Math.round(h / 0.24)
  for (let f = 1; f < floors; f++) {
    const y = 0.08 + f * 0.23
    for (let c = 0; c < 3; c++) {
      const x = -0.2 + c * 0.2
      b.glass.box(0.14, 0.11, 0.02, x, y, 0.282, glassC)
      b.glass.box(0.14, 0.11, 0.02, x, y, -0.362, glassC)
    }
    if (f % 3 === 0) {
      b.glass.box(0.14, 0.11, 0.02, 0.352, y, -0.04, glassC, Math.PI / 2)
    }
    if (f % 3 === 1) {
      b.body.box(0.2, 0.025, 0.08, -0.18, y - 0.03, 0.31, 0xd4cec0)
    }
  }
  b.body.box(0.7, 0.03, 0.3, 0, 0.03, 0.28, 0xc9c3b4)
  for (let i = 0; i < 3; i++) {
    b.body.box(0.04, 0.16, 0.04, -0.15 + i * 0.15, 0.03, 0.42, 0xb9b3a5)
  }
  b.body.box(0.7, 0.02, 0.02, 0, 0.19, 0.42, 0xb9b3a5)
}

function shop(b, rng, level, abandoned) {
  const wall = tint(pick(COM_WALLS, rng), rng, 0.05)
  const glassC = abandoned ? C(0x3b4650) : C(0x78b0c5)
  const sign = abandoned ? C(0x6c6a63) : C(pick(SIGN_COLORS, rng))
  const awning = C(pick([0xd9574d, 0x479f8c, 0x3f7fbf, 0xdba33c, 0xb55a8e], rng))
  const h = 0.45 + rng() * 0.22
  b.body.box(0.94, 0.03, 0.94, 0, 0, 0, 0xb3b0a3)
  b.body.box(0.8, h, 0.64, 0, 0.03, -0.05, wall)
  b.body.box(0.84, 0.06, 0.68, 0, h + 0.03, -0.05, 0xc9c4b6)
  b.body.box(0.58, 0.02, 0.14, 0, 0.03, 0.34, 0xd9d2c0)
  b.glass.box(0.5, 0.26, 0.025, 0, 0.07, 0.277, glassC)
  for (let i = 0; i < 7; i++) {
    b.body.box(0.055, 0.055, 0.16, -0.215 + i * 0.072, 0.44, 0.32, i % 2 === 0 ? awning : 0xf2ede1)
  }
  b.glass.box(0.3, 0.11, 0.025, 0, h - 0.02, 0.278, sign)
  b.body.box(0.06, 0.16, 0.03, -0.3, 0.03, 0.285, 0x49545c)
  b.body.box(0.06, 0.16, 0.03, 0.3, 0.03, 0.285, 0x49545c)
  acUnit(b, 0.22, -0.22, h + 0.09)
  if (level > 1) {
    b.body.box(0.86, 0.35, 0.7, 0, h + 0.09, -0.05, mul(wall.getHex(), 1.02))
    b.glass.box(0.55, 0.12, 0.02, 0, h + 0.3, 0.302, glassC)
    b.body.box(0.88, 0.04, 0.72, 0, h + 0.44, -0.05, 0xc9c4b6)
  }
}

function office(b, rng, level, abandoned) {
  const glassC = abandoned ? C(0x3a464f) : tint(pick(COM_GLASS, rng), rng, 0.04)
  const frame = tint(pick(COM_WALLS, rng), rng, 0.04)
  const h = 0.95 + rng() * 0.5 + (level > 2 ? 0.9 : 0)
  const w = 0.66
  b.body.box(0.94, 0.03, 0.94, 0, 0, 0, 0xb0ada0)
  b.body.box(w, h, 0.62, 0, 0.03, -0.05, frame)
  b.body.box(w - 0.1, h - 0.12, 0.54, 0, 0.07, -0.05, 0x8a969b)
  for (let f = 0; f < Math.round(h / 0.26); f++) {
    const y = 0.1 + f * 0.26
    b.glass.box(w - 0.08, 0.19, 0.035, 0, y, 0.265, glassC)
    b.glass.box(w - 0.08, 0.19, 0.035, 0, y, -0.365, glassC)
    b.glass.box(0.035, 0.19, 0.54, w / 2 + 0.005, y, -0.05, glassC)
    b.glass.box(0.035, 0.19, 0.54, -w / 2 - 0.005, y, -0.05, glassC)
  }
  b.body.box(w + 0.06, 0.05, 0.66, 0, h + 0.03, -0.05, frame)
  b.body.box(0.26, 0.12, 0.18, 0.14, h + 0.08, -0.14, 0x8a9498)
  b.body.box(0.04, 0.32, 0.04, -0.16, h + 0.08, -0.05, 0x8a9498)
  b.body.box(0.6, 0.03, 0.18, 0, 0.03, 0.3, 0xcfc9b8)
  for (let i = 0; i < 3; i++) b.body.box(0.025, 0.2, 0.025, -0.2 + i * 0.18, 0.03, 0.29, 0xb6b1a3)
  b.glow.box(0.18, 0.04, 0.02, 0, 0.27, 0.31, C(pick(SIGN_COLORS, rng)))
}

function officeTower(b, rng, abandoned) {
  const glassC = abandoned ? C(0x35424e) : tint(pick(COM_GLASS, rng), rng, 0.03)
  const frame = tint([0xd6dee0, 0xc4ced2, 0xe6e1d6][Math.floor(rng() * 3)], rng, 0.03)
  const h = 2.1 + rng() * 1.1
  const w = 0.7
  b.body.box(0.94, 0.03, 0.94, 0, 0, 0, 0xaba89c)
  b.body.box(w, h * 0.72, 0.64, 0, 0.03, -0.04, frame)
  b.body.box(w * 0.76, h * 0.38, 0.5, 0, 0.03 + h * 0.72, -0.04, frame)
  b.body.box(w * 0.5, 0.28, 0.34, 0, 0.06 + h * 1.1, -0.04, frame)
  for (let f = 0; f < Math.round(h * 0.72 / 0.22); f++) {
    const y = 0.1 + f * 0.22
    b.glass.box(w - 0.06, 0.15, 0.03, 0, y, 0.285, glassC)
    b.glass.box(w - 0.06, 0.15, 0.03, 0, y, -0.355, glassC)
    b.glass.box(0.03, 0.15, 0.56, w / 2 + 0.002, y, -0.04, glassC)
    b.glass.box(0.03, 0.15, 0.56, -w / 2 - 0.002, y, -0.04, glassC)
  }
  for (let f = 0; f < Math.round(h * 0.38 / 0.22); f++) {
    const y = 0.08 + f * 0.22 + h * 0.72
    b.glass.box(w * 0.66, 0.14, 0.03, 0, y, 0.215, glassC)
    b.glass.box(w * 0.66, 0.14, 0.03, 0, y, -0.295, glassC)
  }
  b.body.box(w + 0.05, 0.04, 0.7, 0, h * 1.1 + 0.04, -0.04, 0xc9d0d2)
  b.body.box(0.03, 0.7, 0.03, 0.1, h * 1.1 + 0.26, -0.04, 0x9aa3a6)
  b.glow.box(0.08, 0.08, 0.08, 0.1, h * 1.1 + 0.97, -0.04, 0xff6a5a)
  b.body.box(0.6, 0.03, 0.2, 0, 0.03, 0.32, 0xcfc9b8)
  b.glow.box(0.3, 0.07, 0.02, 0, 0.09, 0.335, C(pick(SIGN_COLORS, rng)))
}

function factory(b, rng, abandoned) {
  const wall = tint(pick(IND_WALLS, rng), rng, 0.05)
  const roof = tint(pick([0x5c666c, 0x6c7478, 0x4f5b62], rng), rng, 0.03)
  const glowC = abandoned ? C(0x5a5850) : C(0xffc46a)
  b.body.box(0.96, 0.04, 0.96, 0, 0, 0, 0x9c9c90)
  b.body.box(0.82, 0.42, 0.7, 0, 0.04, -0.06, wall)
  for (let i = 0; i < 3; i++) {
    b.body.gable(0.27, 0.13, 0.72, -0.27 + i * 0.27, 0.46, -0.06, roof)
    b.glass.box(0.2, 0.06, 0.02, -0.27 + i * 0.27, 0.48, 0.305, C(0x517284))
  }
  b.body.box(0.6, 0.03, 0.1, 0, 0.04, 0.35, 0x8c8c81)
  b.body.box(0.18, 0.22, 0.04, -0.2, 0.04, 0.295, 0x5c6266)
  b.body.box(0.18, 0.22, 0.04, 0.02, 0.04, 0.295, 0x5c6266)
  b.glass.box(0.12, 0.1, 0.02, 0.3, 0.2, 0.297, C(0x517284))
  b.body.cyl(0.055, 0.075, 0.85, 0.3, 0.46, -0.22, 0xa9aaa1, 8)
  b.glow.box(0.09, 0.05, 0.09, 0.3, 1.31, -0.22, glowC)
  b.smokeAt(0.3, 1.36, -0.22, 1.0)
  b.body.cyl(0.13, 0.13, 0.26, -0.28, 0.04, -0.32, 0xb4b3a7, 10)
  b.body.cyl(0.13, 0.13, 0.26, 0.02, 0.04, -0.32, 0xb4b3a7, 10)
}

function warehouse(b, rng, abandoned) {
  const wall = tint(pick(IND_WALLS, rng), rng, 0.05)
  const roof = tint(pick([0x5c666c, 0x665f55, 0x4f5b62], rng), rng, 0.03)
  b.body.box(0.96, 0.04, 0.96, 0, 0, 0, 0x9c9c90)
  b.body.box(0.86, 0.55, 0.72, 0, 0.04, -0.06, wall)
  b.body.box(0.9, 0.06, 0.76, 0, 0.59, -0.06, roof)
  b.body.box(0.87, 0.03, 0.06, 0, 0.62, 0.31, 0x6c757a)
  b.body.box(0.2, 0.3, 0.03, -0.22, 0.04, 0.305, 0x626a6d)
  b.body.box(0.2, 0.3, 0.03, 0.05, 0.04, 0.305, 0x626a6d)
  b.body.box(0.16, 0.12, 0.02, 0.3, 0.18, 0.307, 0x517284)
  for (let i = 0; i < 4; i++) b.body.box(0.08, 0.12, 0.08, -0.25 + i * 0.16, 0.65, -0.1, 0x8d9496)
  b.body.box(0.02, 0.02, 0.02, -0.2, 0.59, 0.31, 0xffc46a)
  b.smokeAt(-0.15, 0.65, -0.1, 0.6)
}

function refinery(b, rng, abandoned) {
  const wall = tint(pick(IND_WALLS, rng), rng, 0.04)
  const metal = 0xb9b8ad
  b.body.box(0.96, 0.04, 0.96, 0, 0, 0, 0x9a9a8e)
  b.body.box(0.42, 0.28, 0.36, -0.16, 0.04, -0.18, wall)
  b.body.box(0.44, 0.04, 0.38, -0.16, 0.32, -0.18, 0x687176)
  b.body.cyl(0.17, 0.2, 0.55, 0.22, 0.04, 0.18, metal, 12)
  b.body.cyl(0.17, 0.2, 0.42, 0.22, 0.04, -0.24, metal, 12)
  b.body.cone(0.17, 0.08, 0.22, 0.59, 0.18, 0x70797d, 12)
  b.body.cone(0.17, 0.08, 0.22, 0.46, -0.24, 0x70797d, 12)
  b.body.box(0.03, 0.5, 0.03, 0.06, 0.35, 0.06, 0x8b9092)
  b.body.box(0.5, 0.03, 0.03, 0, 0.6, 0.06, 0x8b9092)
  b.body.box(0.28, 0.03, 0.03, -0.08, 0.45, 0.06, 0x8b9092)
  b.body.cyl(0.04, 0.05, 0.7, -0.34, 0.32, 0.2, 0xa9aaa1, 8)
  b.glow.box(0.07, 0.04, 0.07, -0.34, 1.05, 0.2, C(0xffc46a))
  b.smokeAt(-0.34, 1.1, 0.2, 1.2)
  b.smokeAt(0.22, 0.66, 0.18, 0.7)
}

function park(b, rng, level) {
  const grass = 0x70b45c
  b.body.box(0.96, 0.035, 0.96, 0, 0, 0, grass)
  b.body.box(0.96, 0.02, 0.2, 0, 0.02, 0, 0xd7c79e)
  b.body.box(0.2, 0.02, 0.96, 0, 0.02, 0, 0xd7c79e)
  b.body.cyl(0.2, 0.22, 0.07, 0, 0.03, 0, 0xcfc5ae, 12)
  b.glass.cyl(0.16, 0.16, 0.03, 0, 0.1, 0, C(0x6fc4d6), 12)
  b.body.cyl(0.03, 0.045, 0.14, 0, 0.1, 0, 0xbdb49f, 8)
  b.glass.cyl(0.02, 0.02, 0.12, 0, 0.22, 0, C(0xa7e5ef), 8)
  const spots = [[-0.32, -0.3], [0.33, -0.33], [0.34, 0.32], [-0.34, 0.35], [0, -0.38]]
  const n = level > 1 ? 5 : 4
  for (let i = 0; i < n; i++) {
    const [x, z] = spots[i]
    tree(b, x, z, 0.7 + rng() * 0.45, rng, rng() > 0.72 ? 'palm' : 'round')
  }
  bench(b, -0.4, 0.1, Math.PI / 2)
  bench(b, 0.4, -0.12, -Math.PI / 2)
  for (let i = 0; i < 3; i++) {
    b.body.box(0.1, 0.05, 0.1, -0.38 + i * 0.1, 0.04, 0.38, C(pick([0xff8a7a, 0xffd86a, 0xd58cff], rng)))
  }
  b.glow.box(0.025, 0.18, 0.025, 0.42, 0.03, 0.42, 0xffd9a0)
  b.glow.box(0.05, 0.05, 0.05, 0.42, 0.21, 0.42, 0xffc46a)
}

function school(b, rng) {
  const brick = 0xc07a5c
  b.body.box(0.96, 0.035, 0.96, 0, 0, 0, 0xa7b58c)
  b.body.box(0.72, 0.55, 0.56, -0.04, 0.035, -0.12, brick)
  b.body.box(0.76, 0.045, 0.6, -0.04, 0.585, -0.12, 0xe3d8c4)
  b.body.box(0.18, 0.2, 0.18, 0.18, 0.48, -0.16, 0xb7b3a8)
  b.body.box(0.08, 0.32, 0.03, -0.2, 0.04, 0.165, 0x6c4c3d)
  b.body.box(0.36, 0.03, 0.12, -0.04, 0.035, 0.2, 0xd0c8b3)
  b.body.box(0.04, 0.24, 0.04, -0.28, 0.035, 0.2, 0xe9e4d7)
  b.body.box(0.04, 0.24, 0.04, 0.2, 0.035, 0.2, 0xe9e4d7)
  b.glass.box(0.13, 0.11, 0.02, -0.25, 0.2, 0.165, C(0x5d8ba1))
  b.glass.box(0.13, 0.11, 0.02, -0.04, 0.2, 0.165, C(0x5d8ba1))
  b.glass.box(0.13, 0.11, 0.02, 0.12, 0.2, 0.165, C(0x5d8ba1))
  b.glass.box(0.42, 0.13, 0.02, -0.04, 0.39, 0.165, C(0x5d8ba1))
  b.body.box(0.94, 0.025, 0.94, 0.0, 0.0, 0.0, 0x91a97b)
  b.body.box(0.3, 0.02, 0.3, 0.3, 0.03, 0.3, 0xc9775a)
  b.body.box(0.03, 0.6, 0.03, 0.38, 0.03, -0.3, 0xd7d3c8)
  b.body.box(0.16, 0.1, 0.02, 0.45, 0.54, -0.3, 0xd9574d)
  b.glow.box(0.22, 0.06, 0.02, -0.04, 0.32, 0.18, 0xffd76a)
}

function policeStation(b, rng) {
  const wall = 0x4f6f86
  const trim = 0xdbe3e2
  const glassC = C(0x87b9c9)
  b.body.box(0.96, 0.035, 0.96, 0, 0, 0, 0xa2ad91)
  b.body.box(0.72, 0.42, 0.52, -0.04, 0.035, -0.12, wall)
  b.body.box(0.76, 0.055, 0.56, -0.04, 0.455, -0.12, trim)
  b.body.box(0.32, 0.24, 0.38, 0.3, 0.035, -0.16, 0x6f8999)
  b.body.box(0.34, 0.04, 0.4, 0.3, 0.275, -0.16, 0x506b7c)
  for (let i = 0; i < 3; i++) {
    b.glass.box(0.13, 0.1, 0.02, -0.27 + i * 0.18, 0.27, 0.145, glassC)
    b.glass.box(0.13, 0.1, 0.02, -0.27 + i * 0.18, 0.12, 0.145, glassC)
  }
  b.body.box(0.16, 0.25, 0.03, 0.24, 0.035, 0.15, 0x314756)
  b.glass.box(0.12, 0.08, 0.02, 0.24, 0.2, 0.172, C(0x8fc8d8))
  b.glow.box(0.38, 0.07, 0.025, -0.04, 0.37, 0.157, C(0x4fc3ff))
  b.body.box(0.3, 0.03, 0.13, -0.04, 0.035, 0.2, 0xd4d0c1)
  b.body.box(0.04, 0.21, 0.04, -0.25, 0.035, 0.2, trim)
  b.body.box(0.04, 0.21, 0.04, 0.17, 0.035, 0.2, trim)
  b.body.box(0.04, 0.42, 0.04, 0.26, 0.46, -0.28, 0x7d898d)
  b.glow.box(0.05, 0.05, 0.05, 0.26, 0.9, -0.28, 0x4fc3ff)
  b.body.box(0.3, 0.07, 0.16, 0.28, 0.035, 0.28, 0xf0efe6)
  b.glass.box(0.12, 0.06, 0.02, 0.28, 0.1, 0.365, C(0x547d8e), 0)
  b.glow.box(0.06, 0.025, 0.03, 0.28, 0.14, 0.37, C(0xff5b4d))
  b.body.box(0.025, 0.06, 0.025, 0.22, 0.1, 0.28, 0x2f3a41)
  b.body.box(0.025, 0.06, 0.025, 0.34, 0.1, 0.28, 0x2f3a41)
}

function fireStation(b, rng) {
  const brick = 0xb75b4d
  const trim = 0xeee5d3
  b.body.box(0.96, 0.035, 0.96, 0, 0, 0, 0x9ea98f)
  b.body.box(0.8, 0.5, 0.58, -0.04, 0.035, -0.12, brick)
  b.body.box(0.84, 0.05, 0.62, -0.04, 0.54, -0.12, trim)
  for (const x of [-0.23, 0.07]) {
    b.body.box(0.24, 0.31, 0.035, x, 0.035, 0.18, 0x35424a)
    b.body.box(0.26, 0.04, 0.05, x, 0.35, 0.185, 0xd5cbb8)
    b.glass.box(0.18, 0.08, 0.02, x, 0.26, 0.195, C(0x6e9aad))
  }
  b.body.box(0.18, 0.18, 0.03, 0.3, 0.035, 0.185, 0x4d3b37)
  b.glass.box(0.1, 0.1, 0.02, 0.3, 0.13, 0.205, C(0x83b5c6))
  b.glow.box(0.48, 0.07, 0.02, -0.06, 0.43, 0.172, C(0xffb34d))
  b.body.box(0.16, 0.72, 0.16, 0.31, 0.5, -0.14, 0xc7b9a5)
  b.body.box(0.19, 0.05, 0.19, 0.31, 1.22, -0.14, 0x7e8a8d)
  b.glow.box(0.07, 0.05, 0.07, 0.31, 1.27, -0.14, 0xff6a5a)
  b.body.box(0.3, 0.03, 0.12, -0.25, 0.035, 0.2, 0xd0c7b4)
  b.body.box(0.34, 0.13, 0.18, -0.26, 0.035, 0.28, 0xe8e2d6)
  b.body.box(0.09, 0.07, 0.18, -0.09, 0.065, 0.29, 0xd94a36)
  b.glass.box(0.09, 0.05, 0.02, -0.38, 0.09, 0.36, C(0x577f91))
  b.body.box(0.03, 0.03, 0.03, -0.4, 0.02, 0.35, 0x2f3438)
  b.body.box(0.03, 0.03, 0.03, -0.23, 0.02, 0.35, 0x2f3438)
}

function hospital(b, rng) {
  const wall = 0xe4e5df
  const glassC = C(0x79aebd)
  b.body.box(0.96, 0.035, 0.96, 0, 0, 0, 0xa7b095)
  b.body.box(0.58, 0.92, 0.48, -0.06, 0.035, -0.1, wall)
  b.body.box(0.62, 0.05, 0.52, -0.06, 0.955, -0.1, 0xc6cfce)
  b.body.box(0.34, 0.3, 0.38, 0.28, 0.035, -0.06, 0xd7dbd5)
  b.body.box(0.37, 0.04, 0.4, 0.28, 0.335, -0.06, 0xbcc7c6)
  for (let f = 0; f < 5; f++) {
    const y = 0.12 + f * 0.16
    b.glass.box(0.4, 0.1, 0.02, -0.06, y, 0.145, glassC)
    b.glass.box(0.1, 0.1, 0.02, 0.1, y, 0.145, glassC)
    b.glass.box(0.1, 0.1, 0.02, -0.22, y, 0.145, glassC)
    b.glass.box(0.02, 0.1, 0.28, 0.235, y, -0.1, glassC)
  }
  b.body.box(0.28, 0.03, 0.12, -0.06, 0.035, 0.2, 0xbfc8c5)
  b.body.box(0.05, 0.24, 0.05, -0.21, 0.035, 0.2, 0xd9ded9)
  b.body.box(0.05, 0.24, 0.05, 0.09, 0.035, 0.2, 0xd9ded9)
  b.body.box(0.28, 0.035, 0.13, -0.06, 0.275, 0.2, 0xd9ded9)
  b.body.box(0.08, 0.26, 0.03, -0.06, 0.05, 0.15, 0x6b8790)
  b.glow.box(0.24, 0.07, 0.02, -0.06, 0.86, 0.157, C(0x7ce7c2))
  // Red cross on the roof, the universal hospital landmark.
  b.glow.box(0.26, 0.08, 0.08, -0.06, 1.04, -0.15, C(0xff5b4d))
  b.glow.box(0.08, 0.26, 0.08, -0.06, 1.04, -0.15, C(0xff5b4d))
  b.body.box(0.36, 0.35, 0.34, 0.28, 0.37, -0.16, 0xeef0ea)
  b.body.box(0.4, 0.03, 0.38, 0.28, 0.72, -0.16, 0xc6cfce)
  b.glass.box(0.26, 0.08, 0.02, 0.28, 0.5, 0.015, glassC)
  b.glass.box(0.26, 0.08, 0.02, 0.28, 0.62, 0.015, glassC)
}

function powerPlant(b, rng) {
  const wall = 0x9da4a0
  const metal = 0xb9b8ad
  b.body.box(0.98, 0.04, 0.98, 0, 0, 0, 0x8f9086)
  b.body.box(0.56, 0.4, 0.42, -0.19, 0.04, -0.2, wall)
  b.body.box(0.6, 0.05, 0.46, -0.19, 0.44, -0.2, 0x6a7377)
  for (let i = 0; i < 3; i++) b.body.box(0.1, 0.08, 0.1, -0.34 + i * 0.15, 0.49, -0.2, 0x7d8689)
  b.body.cyl(0.17, 0.23, 0.5, 0.2, 0.04, 0.14, metal, 12)
  b.body.cyl(0.17, 0.23, 0.5, 0.2, 0.04, -0.22, metal, 12)
  b.body.cyl(0.14, 0.14, 0.05, 0.2, 0.54, 0.14, 0x727b7e, 12)
  b.body.cyl(0.14, 0.14, 0.05, 0.2, 0.54, -0.22, 0x727b7e, 12)
  b.body.cyl(0.06, 0.08, 0.9, -0.26, 0.44, 0.24, 0xa9aaa1, 8)
  b.body.box(0.11, 0.06, 0.11, -0.26, 1.33, 0.24, 0xd6d2c5)
  b.glow.box(0.08, 0.05, 0.08, -0.26, 1.38, 0.24, 0xff6a5a)
  b.smokeAt(-0.26, 1.42, 0.24, 1.3)
  b.smokeAt(0.2, 0.58, 0.14, 0.5)
  b.body.box(0.18, 0.18, 0.12, 0.32, 0.04, 0.3, 0x7b8588)
  b.glass.box(0.1, 0.08, 0.02, 0.32, 0.12, 0.365, C(0x5d8ba1))
  b.glow.box(0.06, 0.04, 0.06, 0.25, 0.26, 0.3, 0x5ee6b0)
}

function waterTower(b, rng) {
  const metal = 0xbcc4c4
  b.body.box(0.96, 0.035, 0.96, 0, 0, 0, 0xa3ab9b)
  b.body.box(0.42, 0.04, 0.42, 0, 0.03, 0, 0xbab9ad)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      b.body.box(0.045, 0.55, 0.045, sx * 0.15, 0.03, sz * 0.15, 0x8c9698)
    }
  }
  b.body.box(0.32, 0.025, 0.025, 0, 0.28, 0, 0x8c9698)
  b.body.box(0.025, 0.025, 0.32, 0, 0.28, 0, 0x8c9698)
  b.body.cyl(0.25, 0.25, 0.3, 0, 0.58, 0, metal, 14)
  b.body.cyl(0.27, 0.27, 0.05, 0, 0.55, 0, 0x97a3a5, 14)
  b.body.cyl(0.27, 0.27, 0.05, 0, 0.86, 0, 0x97a3a5, 14)
  b.body.cone(0.27, 0.16, 0, 0.91, 0, 0x707b7e, 14)
  b.body.box(0.05, 0.55, 0.05, 0.33, 0.03, 0.33, 0x8c9698)
  b.glass.box(0.12, 0.16, 0.02, 0, 0.65, 0.255, C(0x5d8ba1))
  b.glow.box(0.05, 0.05, 0.05, 0.33, 0.6, 0.33, 0xffc46a)
}

export function addZoneBuilding(builders, kind, level, seed, options = {}) {
  const rng = mulberry32(seed)
  const abandoned = Boolean(options.abandoned)
  const b = builders
  if (kind === 'res') {
    if (level <= 1) {
      if (rng() > 0.4) house(b, rng, level, abandoned)
      else townhouses(b, rng, abandoned)
    } else if (level === 2) {
      if (rng() > 0.45) apartment(b, rng, level, abandoned)
      else townhouses(b, rng, abandoned)
    } else {
      if (rng() > 0.45) highriseRes(b, rng, abandoned)
      else apartment(b, rng, level, abandoned)
    }
  } else if (kind === 'com') {
    if (level <= 1) shop(b, rng, level, abandoned)
    else if (level === 2) {
      if (rng() > 0.45) office(b, rng, level, abandoned)
      else shop(b, rng, level, abandoned)
    } else officeTower(b, rng, abandoned)
  } else if (kind === 'ind') {
    if (level <= 1) {
      if (rng() > 0.5) factory(b, rng, abandoned)
      else warehouse(b, rng, abandoned)
    } else if (level === 2) {
      if (rng() > 0.45) warehouse(b, rng, abandoned)
      else factory(b, rng, abandoned)
    } else refinery(b, rng, abandoned)
  }
}

export function addServiceBuilding(builders, kind, seed, level = 1) {
  const rng = mulberry32(seed)
  if (kind === 'park') park(builders, rng, level)
  else if (kind === 'school') school(builders, rng)
  else if (kind === 'police') policeStation(builders, rng)
  else if (kind === 'fire') fireStation(builders, rng)
  else if (kind === 'hospital') hospital(builders, rng)
  else if (kind === 'power') powerPlant(builders, rng)
  else if (kind === 'water') waterTower(builders, rng)
}
