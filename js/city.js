import * as THREE from './three.module.js'
import {
  GRID, HALF, TOOLS, ZONES, CAPACITY, SERVICE_RADII, COLORS, clamp
} from './config.js'
import { GeoBuilder, makeTreeGeometry, makeCarGeometry } from './geo.js'
import { addZoneBuilding, addServiceBuilding, createBuilders, mulberry32 } from './buildings.js'

const C = (hex) => new THREE.Color(hex)
const SERVICE_KINDS = ['park', 'school', 'police', 'fire', 'hospital', 'power', 'water']
const CAR_COLORS = [0xe8e6dc, 0xc7d3d6, 0x4f6f8a, 0xb74a42, 0xd9a53c, 0x3f8a6a, 0x8c8f93, 0x2e3f4e, 0xeee1c2, 0x6d8fb5]

function hash2(x, z, salt = 0) {
  let h = Math.imul(x + 1, 374761393) ^ Math.imul(z + 1, 668265263) ^ Math.imul(salt + 1, 1442695041)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

function flameTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 96
  canvas.height = 128
  const ctx = canvas.getContext('2d')

  const halo = ctx.createRadialGradient(48, 92, 6, 48, 92, 50)
  halo.addColorStop(0, 'rgba(255, 148, 38, 0.5)')
  halo.addColorStop(0.55, 'rgba(255, 104, 22, 0.16)')
  halo.addColorStop(1, 'rgba(255, 80, 0, 0)')
  ctx.fillStyle = halo
  ctx.fillRect(0, 0, 96, 128)

  const tongue = (cx, base, top, width) => {
    const grad = ctx.createLinearGradient(0, top, 0, base)
    grad.addColorStop(0, 'rgba(255, 82, 18, 0)')
    grad.addColorStop(0.16, 'rgba(255, 108, 24, 0.72)')
    grad.addColorStop(0.45, 'rgba(255, 164, 38, 0.95)')
    grad.addColorStop(0.74, 'rgba(255, 214, 92, 1)')
    grad.addColorStop(1, 'rgba(255, 248, 214, 1)')
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.moveTo(cx, top)
    ctx.bezierCurveTo(cx + width * 1.05, top + (base - top) * 0.32, cx + width, base - (base - top) * 0.16, cx, base)
    ctx.bezierCurveTo(cx - width, base - (base - top) * 0.16, cx - width * 1.05, top + (base - top) * 0.32, cx, top)
    ctx.closePath()
    ctx.fill()
  }

  tongue(48, 122, 10, 23)
  tongue(28, 120, 44, 15)
  tongue(70, 120, 38, 16)

  const core = ctx.createRadialGradient(48, 105, 2, 48, 103, 24)
  core.addColorStop(0, 'rgba(255, 255, 246, 1)')
  core.addColorStop(0.45, 'rgba(255, 236, 150, 0.95)')
  core.addColorStop(1, 'rgba(255, 180, 60, 0)')
  ctx.fillStyle = core
  ctx.beginPath()
  ctx.ellipse(48, 106, 17, 19, 0, 0, Math.PI * 2)
  ctx.fill()

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

export class City {
  constructor(world) {
    this.world = world
    this.scene = world.scene
    this.group = new THREE.Group()
    this.group.position.y = 0.045
    this.scene.add(this.group)
    this.tiles = []
    this.roadList = []
    this.cars = []
    this.spawnTimer = 0
    this.dirty = true
    this.lastRebuild = -10
    this.clock = 0
    this.carPoolSize = 46
    this.treePoolSize = 500
    this.smokeSources = []

    this.bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.03 })
    this.glassMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.25,
      metalness: 0.3,
      emissive: C(0xffb45e),
      emissiveIntensity: 0.01
    })
    this.glowMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.45,
      metalness: 0.05,
      emissive: C(0xffc98a),
      emissiveIntensity: 0.15
    })
    this.zoneMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.34, depthWrite: false })
    this.treeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true })
    this.carMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.25 })

    this.cityBody = null
    this.cityGlass = null
    this.cityGlow = null
    this.zoneMesh = null

    this.flameTex = flameTexture()
    this.flameMat = new THREE.SpriteMaterial({
      map: this.flameTex,
      transparent: true,
      blending: THREE.NormalBlending,
      depthWrite: false,
      depthTest: false,
      opacity: 0.86
    })
    this.fireGroup = new THREE.Group()
    this.group.add(this.fireGroup)
    this.fireSprites = new Map()

    const treeGeo = makeTreeGeometry('round')
    this.trees = new THREE.InstancedMesh(treeGeo, this.treeMat, this.treePoolSize)
    this.trees.castShadow = true
    this.trees.receiveShadow = true
    this.trees.frustumCulled = false
    this.trees.count = 0
    this.scene.add(this.trees)

    const bushGeo = makeTreeGeometry('bush')
    this.bushes = new THREE.InstancedMesh(bushGeo, this.treeMat, 240)
    this.bushes.castShadow = true
    this.bushes.frustumCulled = false
    this.bushes.count = 0
    this.scene.add(this.bushes)

    const carGeo = makeCarGeometry()
    this.carMesh = new THREE.InstancedMesh(carGeo, this.carMat, this.carPoolSize)
    this.carMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.carMesh.frustumCulled = false
    this.carMesh.count = 0
    this.carMesh.castShadow = true
    this.scene.add(this.carMesh)
    this.carDummy = new THREE.Object3D()

    this.reset(true)
  }

  reset(withStarter = true) {
    this.tiles = []
    for (let x = 0; x < GRID; x++) {
      for (let z = 0; z < GRID; z++) {
        this.tiles.push({
          x,
          z,
          type: 'grass',
          zone: null,
          building: null,
          seed: Math.floor(hash2(x, z, 7) * 1e9),
          levelHint: 0
        })
      }
    }
    this.cars = []
    this.carMesh.count = 0
    this.smokeSources = []
    this.clearFireSprites()
    this.world.setSmokeSources([])
    if (withStarter) this.buildStarterCity()
    this.dirty = true
    this.rebuild(true)
    if (withStarter) this.spawnInitialCars()
  }

  tile(x, z) {
    if (x < 0 || x >= GRID || z < 0 || z >= GRID) return null
    return this.tiles[x * GRID + z]
  }

  forEachTile(fn) {
    for (const t of this.tiles) fn(t)
  }

  isRoad(x, z) {
    const t = this.tile(x, z)
    return Boolean(t && t.type === 'road')
  }

  roadNeighbors(x, z) {
    const out = []
    if (this.isRoad(x, z + 1)) out.push({ x, z: z + 1, dir: 'S' })
    if (this.isRoad(x + 1, z)) out.push({ x: x + 1, z, dir: 'E' })
    if (this.isRoad(x, z - 1)) out.push({ x, z: z - 1, dir: 'N' })
    if (this.isRoad(x - 1, z)) out.push({ x: x - 1, z, dir: 'W' })
    return out
  }

  hasRoadAccess(x, z, range = 2) {
    for (let dx = -range; dx <= range; dx++) {
      for (let dz = -range; dz <= range; dz++) {
        const t = this.tile(x + dx, z + dz)
        if (t && t.type === 'road') return true
      }
    }
    return false
  }

  nearestRoadDirection(x, z) {
    const dirs = [
      { x: 0, z: 1, rot: 0 },
      { x: 1, z: 0, rot: Math.PI / 2 },
      { x: 0, z: -1, rot: Math.PI },
      { x: -1, z: 0, rot: -Math.PI / 2 }
    ]
    for (const d of dirs) {
      if (this.isRoad(x + d.x, z + d.z)) return d.rot
    }
    for (let r = 2; r <= 3; r++) {
      for (const d of dirs) {
        for (let i = 1; i <= r; i++) {
          if (this.isRoad(x + d.x * i, z + d.z * i)) return d.rot
        }
      }
    }
    return Math.floor(hash2(x, z, 11) * 4) * (Math.PI / 2)
  }

  setRoadRaw(x, z) {
    const t = this.tile(x, z)
    if (!t) return
    t.type = 'road'
    t.zone = null
    t.building = null
  }

  setZoneRaw(x, z, zone) {
    const t = this.tile(x, z)
    if (!t || t.type === 'road' || t.building) return
    t.zone = zone
  }

  addServiceRaw(x, z, kind, level = 1) {
    const t = this.tile(x, z)
    if (!t) return
    t.type = 'grass'
    t.zone = null
    t.building = this.makeBuilding(t, kind, level, kind)
  }

  makeBuilding(tile, kind, level, service = null) {
    const isService = SERVICE_KINDS.includes(kind)
    const seed = Math.floor(hash2(tile.x, tile.z, 23) * 1e9)
    const rng = mulberry32(seed)
    const building = {
      kind,
      level,
      seed,
      service: isService,
      rot: this.nearestRoadDirection(tile.x, tile.z),
      abandoned: false,
      powered: true,
      watered: true,
      burning: false,
      burnTimer: 0,
      cost: isService ? (TOOLS[kind]?.cost || 0) : (ZONES[kind]?.cost || 0),
      capacity: 0,
      jobs: 0,
      createdDay: 0,
      landValue: this.landValue(tile.x, tile.z)
    }
    if (kind === 'res') {
      building.capacity = Math.round([6, 18, 38][level - 1] + rng() * [4, 8, 16][level - 1])
    } else if (kind === 'com') {
      building.jobs = Math.round([5, 13, 30][level - 1] + rng() * [4, 7, 12][level - 1])
    } else if (kind === 'ind') {
      building.jobs = Math.round([10, 22, 42][level - 1] + rng() * [5, 8, 16][level - 1])
    }
    return building
  }

  landValue(x, z) {
    let v = 0.7 + hash2(x, z, 31) * 0.7
    let parkDist = 99
    let schoolDist = 99
    let safetyDist = 99
    let healthDist = 99
    let indDist = 99
    for (const t of this.tiles) {
      if (t.building?.kind === 'park' || t.zone === 'park') {
        parkDist = Math.min(parkDist, Math.max(Math.abs(t.x - x), Math.abs(t.z - z)))
      }
      if (t.building?.kind === 'school') {
        schoolDist = Math.min(schoolDist, Math.max(Math.abs(t.x - x), Math.abs(t.z - z)))
      }
      if (t.building?.kind === 'police' || t.building?.kind === 'fire') {
        safetyDist = Math.min(safetyDist, Math.max(Math.abs(t.x - x), Math.abs(t.z - z)))
      }
      if (t.building?.kind === 'hospital') {
        healthDist = Math.min(healthDist, Math.max(Math.abs(t.x - x), Math.abs(t.z - z)))
      }
      if (t.zone === 'ind' || t.building?.kind === 'ind') {
        indDist = Math.min(indDist, Math.max(Math.abs(t.x - x), Math.abs(t.z - z)))
      }
    }
    if (parkDist <= 3) v += 0.9
    else if (parkDist <= 5) v += 0.45
    if (schoolDist <= 7) v += 0.7
    if (safetyDist <= 8) v += 0.25
    if (healthDist <= 10) v += 0.3
    const edge = Math.min(x, z, GRID - 1 - x, GRID - 1 - z)
    if (edge < 4) v += 0.45
    if (indDist <= 3) v -= 0.55
    return v
  }

  levelForLand(value) {
    if (value > 2.25) return 3
    if (value > 1.5) return 2
    return 1
  }

  buildStarterCity() {
    for (const x of [13, 18, 23]) {
      for (let z = 9; z <= 27; z++) this.setRoadRaw(x, z)
    }
    for (const z of [12, 18, 23]) {
      for (let x = 9; x <= 27; x++) this.setRoadRaw(x, z)
    }

    this.addServiceRaw(9, 9, 'power')
    this.addServiceRaw(27, 27, 'power')
    this.addServiceRaw(27, 9, 'water')
    this.addServiceRaw(9, 27, 'water')
    this.addServiceRaw(11, 17, 'school')
    this.addServiceRaw(10, 20, 'police')
    this.addServiceRaw(26, 20, 'fire')
    this.addServiceRaw(26, 13, 'hospital')
    for (const [x, z] of [[15, 15], [21, 15], [15, 21], [21, 21]]) this.addServiceRaw(x, z, 'park')

    const zoneArea = (x0, x1, z0, z1, kind) => {
      for (let x = x0; x <= x1; x++) {
        for (let z = z0; z <= z1; z++) this.setZoneRaw(x, z, kind)
      }
    }
    zoneArea(14, 17, 13, 17, 'res')
    zoneArea(14, 17, 19, 22, 'res')
    zoneArea(19, 22, 13, 17, 'com')
    zoneArea(19, 22, 19, 22, 'ind')
    zoneArea(24, 25, 13, 17, 'com')
    zoneArea(24, 25, 19, 22, 'ind')
    zoneArea(14, 15, 24, 26, 'res')
    zoneArea(19, 22, 24, 26, 'ind')
    zoneArea(9, 11, 13, 16, 'res')

    const prebuildChance = { res: 0.55, com: 0.34, ind: 0.19 }
    const prebuild = []
    for (const t of this.tiles) {
      if (!t.zone || t.building) continue
      if (this.hasRoadAccess(t.x, t.z) && hash2(t.x, t.z, 41) < prebuildChance[t.zone]) {
        prebuild.push(t)
      }
    }
    for (const t of prebuild) {
      const lvl = this.levelForLand(this.landValue(t.x, t.z))
      t.building = this.makeBuilding(t, t.zone, lvl)
    }

    // A few extra landmarks to make the opening skyline feel lived in.
    for (const [x, z, kind, lvl] of [
      [16, 15, 'res', 3], [20, 16, 'com', 2], [21, 20, 'ind', 2],
      [15, 20, 'res', 2], [17, 14, 'com', 2]
    ]) {
      const t = this.tile(x, z)
      if (t && !t.building && t.type !== 'road') {
        t.zone = kind
        t.building = this.makeBuilding(t, kind, lvl)
      }
    }
  }

  previewAction(toolId, x, z) {
    const t = this.tile(x, z)
    if (!t) return { ok: false, reason: 'Outside the city limits.' }
    const tool = TOOLS[toolId]
    if (toolId === 'inspect') return { ok: true, cost: 0, refund: 0 }
    if (toolId === 'road') {
      if (t.type === 'road') return { ok: false, reason: 'There is already a road here.' }
      if (t.building) return { ok: false, reason: 'Demolish the building first.' }
      return { ok: true, cost: tool.cost, refund: 0 }
    }
    if (toolId === 'residential' || toolId === 'commercial' || toolId === 'industrial') {
      if (t.type === 'road') return { ok: false, reason: 'Roads cannot be zoned.' }
      if (t.building) return { ok: false, reason: 'That lot is occupied. Bulldoze it first.' }
      if (t.zone === tool.zone) return { ok: false, reason: 'This lot is already zoned.' }
      return { ok: true, cost: tool.cost, refund: 0 }
    }
    if (SERVICE_KINDS.includes(toolId)) {
      if (t.type === 'road') return { ok: false, reason: 'Choose a lot beside the road.' }
      if (t.building) return { ok: false, reason: 'That lot is occupied. Bulldoze it first.' }
      if (!this.hasRoadAccess(x, z, 3) && toolId !== 'power' && toolId !== 'water') {
        return { ok: false, reason: 'This needs to be within 3 tiles of a road.' }
      }
      return { ok: true, cost: tool.cost, refund: 0 }
    }
    if (toolId === 'bulldoze') {
      if (!t.building && !t.zone && t.type !== 'road') return { ok: false, reason: 'Nothing to demolish here.' }
      let refund = 0
      if (t.building) refund += Math.round((t.building.cost || 0) * 0.25)
      else if (t.zone) refund += Math.round(ZONES[t.zone].cost * 0.25)
      if (t.type === 'road') refund += Math.round(TOOLS.road.cost * 0.25)
      return { ok: true, cost: 0, refund }
    }
    return { ok: false, reason: 'Unknown tool.' }
  }

  apply(toolId, x, z) {
    const t = this.tile(x, z)
    if (!t) return false
    if (toolId === 'road') {
      t.type = 'road'
      t.zone = null
      t.building = null
      this.dirty = true
      this.burstAt(x, z, 0xcfd0c6)
      return true
    }
    if (toolId === 'residential' || toolId === 'commercial' || toolId === 'industrial') {
      t.type = 'grass'
      t.zone = TOOLS[toolId].zone
      t.building = null
      this.dirty = true
      this.burstAt(x, z, ZONES[t.zone].color)
      return true
    }
    if (SERVICE_KINDS.includes(toolId)) {
      t.type = 'grass'
      t.zone = null
      t.building = this.makeBuilding(t, toolId, 1, toolId)
      this.dirty = true
      this.burstAt(x, z, 0xe6d5a5, 15)
      return true
    }
    if (toolId === 'bulldoze') {
      t.building = null
      t.zone = null
      t.type = 'grass'
      this.removeFireSprites(t)
      this.dirty = true
      this.burstAt(x, z, 0xb39c7d, 14)
      return true
    }
    return false
  }

  growBuilding(tile, level) {
    if (!tile || !tile.zone || tile.building) return null
    const b = this.makeBuilding(tile, tile.zone, level)
    tile.building = b
    this.dirty = true
    this.burstAt(tile.x, tile.z, 0xd9c9a0, 8)
    return b
  }

  upgradeBuilding(tile) {
    const b = tile.building
    if (!b || b.service || b.level >= 3) return false
    b.level = Math.min(3, b.level + 1)
    const seed = Math.floor(hash2(tile.x, tile.z, 23 + b.level) * 1e9)
    b.seed = seed
    const rng = mulberry32(seed)
    if (b.kind === 'res') b.capacity = Math.round([6, 18, 38][b.level - 1] + rng() * [4, 8, 16][b.level - 1])
    if (b.kind === 'com') b.jobs = Math.round([5, 13, 30][b.level - 1] + rng() * [4, 7, 12][b.level - 1])
    if (b.kind === 'ind') b.jobs = Math.round([10, 22, 42][b.level - 1] + rng() * [5, 8, 16][b.level - 1])
    this.dirty = true
    this.burstAt(tile.x, tile.z, 0xffe3a0, 10)
    return true
  }

  burstAt(x, z, color, count = 10) {
    this.world.burst(x - HALF + 0.5, 0.2, z - HALF + 0.5, color, count, 0.2)
  }

  getZoneBuildings() {
    const out = []
    for (const t of this.tiles) {
      if (t.building && !t.building.service) out.push(t)
    }
    return out
  }

  getBuildingsByKind(kind) {
    const out = []
    for (const t of this.tiles) {
      if (t.building?.kind === kind) out.push(t)
    }
    return out
  }

  getCounts() {
    const c = {
      roads: 0, res: 0, com: 0, ind: 0,
      resCap: 0, comJobs: 0, indJobs: 0,
      parks: 0, schools: 0, police: 0, fire: 0, hospitals: 0,
      plants: 0, towers: 0, fires: 0,
      zonedEmpty: 0, buildings: 0, abandoned: 0
    }
    for (const t of this.tiles) {
      if (t.type === 'road') { c.roads++; continue }
      if (!t.building && t.zone) c.zonedEmpty++
      if (!t.building) continue
      c.buildings++
      const b = t.building
      if (b.abandoned) c.abandoned++
      if (b.kind === 'res') { c.res++; if (!b.abandoned) c.resCap += b.capacity }
      else if (b.kind === 'com') { c.com++; if (!b.abandoned) c.comJobs += b.jobs }
      else if (b.kind === 'ind') { c.ind++; if (!b.abandoned) c.indJobs += b.jobs }
      else if (b.kind === 'park') c.parks++
      else if (b.kind === 'school') c.schools++
      else if (b.kind === 'police') c.police++
      else if (b.kind === 'fire') c.fire++
      else if (b.kind === 'hospital') c.hospitals++
      else if (b.kind === 'power') c.plants++
      else if (b.kind === 'water') c.towers++
      if (b.burning) c.fires++
    }
    return c
  }

  rebuild(force = false) {
    this.clock = 0
    if (!force && !this.dirty) return
    this.dirty = false
    this.lastRebuild = performance.now()

    const body = new GeoBuilder()
    const glass = new GeoBuilder()
    const glow = new GeoBuilder()
    const smoke = []
    const zoneQuads = new GeoBuilder()
    const quad = new THREE.PlaneGeometry(0.93, 0.93)
    quad.rotateX(-Math.PI / 2)

    this.roadList = []
    for (const t of this.tiles) {
      const wx = t.x - HALF + 0.5
      const wz = t.z - HALF + 0.5
      if (t.type === 'road') {
        this.roadList.push(t)
        this.buildRoad(t, body, glow)
        continue
      }
      if (t.zone && !t.building) {
        zoneQuads.add(quad.clone(), wx, 0.062, wz, ZONES[t.zone].color)
      }
      if (t.building) {
        const b = t.building
        const builders = createBuilders(wx, wz, b.rot)
        if (b.service) addServiceBuilding(builders, b.kind, b.seed, b.level)
        else addZoneBuilding(builders, b.kind, b.level, b.seed, { abandoned: b.abandoned })
        body.merge(builders.body)
        glass.merge(builders.glass)
        glow.merge(builders.glow)
        if (builders.smoke.length) smoke.push(...builders.smoke)
      }
    }
    quad.dispose()

    this.disposeCityMeshes()
    if (body.positions.length) {
      this.cityBody = new THREE.Mesh(body.build(), this.bodyMat)
      this.cityBody.castShadow = true
      this.cityBody.receiveShadow = true
      this.group.add(this.cityBody)
    }
    if (glass.positions.length) {
      this.cityGlass = new THREE.Mesh(glass.build(), this.glassMat)
      this.cityGlass.castShadow = false
      this.group.add(this.cityGlass)
    }
    if (glow.positions.length) {
      this.cityGlow = new THREE.Mesh(glow.build(), this.glowMat)
      this.group.add(this.cityGlow)
    }
    if (zoneQuads.positions.length) {
      this.zoneMesh = new THREE.Mesh(zoneQuads.build(), this.zoneMat)
      this.zoneMesh.renderOrder = 1
      this.group.add(this.zoneMesh)
    }
    this.smokeSources = smoke
    this.world.setSmokeSources(smoke)
    this.rebuildTrees()
    this.pruneCars()
  }

  buildRoad(t, body, glow) {
    const wx = t.x - HALF + 0.5
    const wz = t.z - HALF + 0.5
    const n = this.isRoad(t.x, t.z - 1)
    const s = this.isRoad(t.x, t.z + 1)
    const e = this.isRoad(t.x + 1, t.z)
    const w = this.isRoad(t.x - 1, t.z)
    const shade = 0x393f46 + Math.floor(hash2(t.x, t.z, 5) * 3) * 0x010101
    body.box(0.94, 0.035, 0.94, wx, 0.012, wz, shade)
    const curb = 0xc6bfac
    const edge = 0.055
    if (!n) body.box(0.94, 0.045, edge, wx, 0.012, wz - 0.465, curb)
    if (!s) body.box(0.94, 0.045, edge, wx, 0.012, wz + 0.465, curb)
    if (!w) body.box(edge, 0.045, 0.94, wx - 0.465, 0.012, wz, curb)
    if (!e) body.box(edge, 0.045, 0.94, wx + 0.465, 0.012, wz, curb)

    const mark = 0xe5dcb7
    if (n || s) {
      for (let i = -1; i <= 1; i++) {
        body.box(0.035, 0.012, 0.16, wx, 0.047, wz + i * 0.27, mark)
      }
    }
    if (e || w) {
      for (let i = -1; i <= 1; i++) {
        body.box(0.16, 0.012, 0.035, wx + i * 0.27, 0.047, wz, mark)
      }
    }

    if (hash2(t.x, t.z, 17) > 0.76) {
      const lx = 0.4
      const lz = 0.4
      body.box(0.045, 0.38, 0.045, wx + lx, 0.02, wz + lz, 0x4b5258)
      body.box(0.09, 0.025, 0.09, wx + lx, 0.37, wz + lz, 0x3f464c)
      glow.box(0.055, 0.06, 0.055, wx + lx, 0.385, wz + lz, 0xffd9a0)
    }
  }

  disposeCityMeshes() {
    for (const key of ['cityBody', 'cityGlass', 'cityGlow', 'zoneMesh']) {
      const mesh = this[key]
      if (mesh) {
        this.group.remove(mesh)
        mesh.geometry.dispose()
        this[key] = null
      }
    }
  }

  rebuildTrees() {
    let ti = 0
    let bi = 0
    const d = new THREE.Object3D()
    for (const t of this.tiles) {
      if (t.building || t.zone || t.type === 'road') continue
      const h = hash2(t.x, t.z, 61)
      if (h > 0.145) continue
      const wx = t.x - HALF + 0.5
      const wz = t.z - HALF + 0.5
      d.position.set(wx + (hash2(t.x, t.z, 62) - 0.5) * 0.45, 0.045, wz + (hash2(t.x, t.z, 63) - 0.5) * 0.45)
      d.rotation.set(0, h * 30, 0)
      const s = 0.7 + hash2(t.x, t.z, 64) * 0.55
      d.scale.set(s, s, s)
      d.updateMatrix()
      if (ti < this.treePoolSize) this.trees.setMatrixAt(ti++, d.matrix)
      if (bi < 240) {
        d.position.set(wx + 0.3, 0.045, wz - 0.25)
        d.scale.setScalar(0.7 + h)
        d.updateMatrix()
        this.bushes.setMatrixAt(bi++, d.matrix)
      }
    }
    this.trees.count = ti
    this.bushes.count = bi
    this.trees.instanceMatrix.needsUpdate = true
    this.bushes.instanceMatrix.needsUpdate = true
  }

  spawnInitialCars() {
    this.cars = []
    const n = Math.min(14, Math.floor(this.roadList.length * 0.5))
    for (let i = 0; i < n; i++) this.spawnCar(true)
  }

  spawnCar(initial = false) {
    if (this.cars.length >= this.carPoolSize || this.roadList.length < 2) return
    for (let attempts = 0; attempts < 20; attempts++) {
      const tile = this.roadList[Math.floor(Math.random() * this.roadList.length)]
      const options = this.roadNeighbors(tile.x, tile.z)
      if (!options.length) continue
      const next = options[Math.floor(Math.random() * options.length)]
      const car = {
        cur: { x: tile.x, z: tile.z },
        next: { x: next.x, z: next.z },
        prev: { x: tile.x, z: tile.z },
        t: initial ? Math.random() : 0,
        speed: 1.25 + Math.random() * 1.6,
        color: new THREE.Color(CAR_COLORS[Math.floor(Math.random() * CAR_COLORS.length)]),
        tilt: 0
      }
      this.cars.push(car)
      this.carMesh.setColorAt(this.cars.length - 1, car.color)
      if (this.carMesh.instanceColor) this.carMesh.instanceColor.needsUpdate = true
      return
    }
  }

  pruneCars() {
    const valid = []
    for (const car of this.cars) {
      if (this.isRoad(car.cur.x, car.cur.z) && this.isRoad(car.next.x, car.next.z)) valid.push(car)
    }
    this.cars = valid
    for (let i = 0; i < this.cars.length; i++) {
      this.carMesh.setColorAt(i, this.cars[i].color)
    }
    if (this.carMesh.instanceColor) this.carMesh.instanceColor.needsUpdate = true
    this.carMesh.count = 0
  }

  clearFireSprites() {
    for (const group of this.fireSprites.values()) this.fireGroup.remove(group)
    this.fireSprites.clear()
  }

  removeFireSprites(tile) {
    const group = this.fireSprites.get(tile)
    if (!group) return
    this.fireGroup.remove(group)
    this.fireSprites.delete(tile)
  }

  addFireSprites(tile) {
    if (this.fireSprites.has(tile)) return
    const wx = tile.x - HALF + 0.5
    const wz = tile.z - HALF + 0.5
    const group = new THREE.Group()
    group.position.set(wx, 0, wz)
    const baseY = tile.building?.level >= 3 ? 2.15 : tile.building?.level === 2 ? 1.25 : 0.55
    const flames = [
      { y: baseY, w: 1.02, h: 1.6, ox: 0, oz: 0 },
      { y: baseY * 0.66, w: 0.8, h: 1.15, ox: -0.26, oz: 0.2 },
      { y: baseY * 0.88, w: 0.7, h: 1.05, ox: 0.25, oz: -0.22 }
    ]
    for (const f of flames) {
      const sprite = new THREE.Sprite(this.flameMat)
      sprite.position.set(f.ox, f.y, f.oz)
      sprite.scale.set(f.w, f.h, 1)
      sprite.renderOrder = 8
      sprite.userData.base = { y: f.y, w: f.w, h: f.h }
      group.add(sprite)
    }
    this.fireGroup.add(group)
    this.fireSprites.set(tile, group)
  }

  startFire(tile, duration = 13) {
    const b = tile?.building
    if (!b || b.service || b.burning || b.abandoned) return false
    b.burning = true
    b.burnTimer = duration
    b.fireFx = 0
    this.addFireSprites(tile)
    const wx = tile.x - HALF + 0.5
    const wz = tile.z - HALF + 0.5
    this.world.burst(wx, 0.55, wz, 0xff6a32, 28, 0.55)
    this.world.burst(wx, 0.9, wz, 0xffc247, 14, 0.4)
    this.world.burst(wx, 0.8, wz, 0x5b5f5f, 8, 0.3)
    return true
  }

  updateFires(dt) {
    let changed = false
    for (const t of this.tiles) {
      const b = t.building
      if (!b?.burning) continue
      const spriteGroup = this.fireSprites.get(t)
      if (spriteGroup) {
        const flicker = 0.82 + Math.sin(this.clock * 15 + t.x * 2.1 + t.z * 1.7) * 0.12 + Math.random() * 0.1
        for (const sprite of spriteGroup.children) {
          const base = sprite.userData.base
          sprite.scale.set(base.w * flicker, base.h * (0.94 + Math.random() * 0.12), 1)
          sprite.position.y = base.y + Math.sin(this.clock * 9 + sprite.position.x * 4) * 0.05
        }
      }
      b.burnTimer -= dt
      b.fireFx = (b.fireFx || 0) - dt
      if (b.fireFx <= 0) {
        b.fireFx = 0.1 + Math.random() * 0.07
        const wx = t.x - HALF + 0.5
        const wz = t.z - HALF + 0.5
        this.world.burst(wx, 0.34 + Math.random() * 0.55, wz, Math.random() > 0.45 ? 0xff7a32 : 0xffc247, 6, 0.4)
        if (Math.random() > 0.55) this.world.burst(wx, 0.75, wz, 0x626666, 2, 0.2)
      }
      if (b.burnTimer <= 0) {
        b.burning = false
        b.abandoned = true
        changed = true
        this.removeFireSprites(t)
        const wx = t.x - HALF + 0.5
        const wz = t.z - HALF + 0.5
        this.world.burst(wx, 0.55, wz, 0x5d5d5d, 14, 0.4)
      }
    }
    if (changed) this.dirty = true
  }

  update(dt) {
    this.clock += dt
    this.updateFires(dt)
    if (this.dirty) {
      // Coalesce paint strokes into at most ten rebuilds per second.
      this.rebuildTimer = (this.rebuildTimer || 0) + dt
      if (this.rebuildTimer > 0.09) {
        this.rebuildTimer = 0
        this.rebuild()
      }
    }
    this.updateCars(dt)
    this.spawnTimer += dt
    if (this.spawnTimer > 1.6) {
      this.spawnTimer = 0
      const desired = Math.min(this.carPoolSize, Math.floor(this.roadList.length * 0.6))
      if (this.cars.length < desired) this.spawnCar()
    }
  }

  updateCars(dt) {
    for (const car of this.cars) {
      const cur = this.tile(car.cur.x, car.cur.z)
      if (!cur || cur.type !== 'road') {
        car.t = 1.1
        continue
      }
      car.t += dt * car.speed
      if (car.t >= 1) {
        car.prev = car.cur
        car.cur = car.next
        car.t -= 1
        const options = this.roadNeighbors(car.cur.x, car.cur.z)
        let choice = null
        if (options.length) {
          const straight = options.find(o => o.x === car.cur.x + (car.cur.x - car.prev.x) && o.z === car.cur.z + (car.cur.z - car.prev.z))
          if (straight && Math.random() > 0.25) choice = straight
          else {
            const filtered = options.filter(o => !(o.x === car.prev.x && o.z === car.prev.z))
            choice = filtered.length ? filtered[Math.floor(Math.random() * filtered.length)] : options[Math.floor(Math.random() * options.length)]
          }
        }
        if (choice) {
          car.next = { x: choice.x, z: choice.z }
        } else {
          const tmp = car.prev
          car.prev = car.cur
          car.next = tmp
          car.t = 0.5
        }
      }
      const ax = car.cur.x - HALF + 0.5
      const az = car.cur.z - HALF + 0.5
      const bx = car.next.x - HALF + 0.5
      const bz = car.next.z - HALF + 0.5
      const dx = bx - ax
      const dz = bz - az
      const len = Math.hypot(dx, dz) || 1
      const nx = dx / len
      const nz = dz / len
      const t = clamp(car.t, 0, 1)
      const px = ax + dx * t + nz * 0.15
      const pz = az + dz * t - nx * 0.15
      const yaw = Math.atan2(nx, nz)
      const d = this.carDummy
      d.position.set(px, 0.085, pz)
      d.rotation.set(0, yaw, 0)
      d.scale.setScalar(1)
      d.updateMatrix()
      this.carMesh.setMatrixAt(this.cars.indexOf(car), d.matrix)
    }
    this.carMesh.count = this.cars.length
    this.carMesh.instanceMatrix.needsUpdate = true
  }

  setNight(night) {
    this.glassMat.emissiveIntensity = 0.015 + night * 1.35
    this.glowMat.emissiveIntensity = 0.1 + night * 2.4
  }

  drawMinimap(canvas, target) {
    const size = canvas.width
    const tileSize = size / GRID
    const ctx = canvas.getContext('2d')
    ctx.clearRect(0, 0, size, size)
    ctx.fillStyle = '#0a2b3b'
    ctx.fillRect(0, 0, size, size)
    ctx.fillStyle = '#d9c795'
    const pad = tileSize * 1.1
    ctx.beginPath()
    ctx.roundRect(pad, pad, size - pad * 2, size - pad * 2, tileSize * 1.2)
    ctx.fill()
    for (const t of this.tiles) {
      const x = t.x * tileSize
      const z = t.z * tileSize
      let color = '#649b54'
      if (t.type === 'road') color = '#3d444a'
      else if (t.building) {
        const k = t.building.kind
        if (k === 'res') color = t.building.level > 1 ? '#81df91' : '#6bd47b'
        else if (k === 'com') color = '#57b8ff'
        else if (k === 'ind') color = '#e8b04b'
        else if (k === 'park') color = '#2f8f4e'
        else if (k === 'school') color = '#f0e6cf'
        else if (k === 'police') color = '#6ea8ff'
        else if (k === 'fire') color = '#ff7e68'
        else if (k === 'hospital') color = '#f7fbf6'
        else if (k === 'power') color = '#ffd35c'
        else if (k === 'water') color = '#7fe3f0'
        if (t.building.burning) color = '#ff4f36'
      } else if (t.zone) {
        color = t.zone === 'res' ? 'rgba(88,201,107,0.5)' : t.zone === 'com' ? 'rgba(63,169,245,0.55)' : 'rgba(242,182,50,0.55)'
      }
      ctx.fillStyle = color
      ctx.fillRect(x, z, tileSize + 0.5, tileSize + 0.5)
    }
    if (target) {
      const tx = (target.x + HALF) / GRID * size
      const tz = (target.z + HALF) / GRID * size
      ctx.strokeStyle = 'rgba(255,255,255,0.9)'
      ctx.lineWidth = Math.max(1.2, size * 0.014)
      ctx.beginPath()
      ctx.arc(tx, tz, size * 0.028, 0, Math.PI * 2)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(tx - size * 0.05, tz)
      ctx.lineTo(tx + size * 0.05, tz)
      ctx.moveTo(tx, tz - size * 0.05)
      ctx.lineTo(tx, tz + size * 0.05)
      ctx.stroke()
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.25)'
    ctx.lineWidth = Math.max(1, size * 0.008)
    ctx.strokeRect(1, 1, size - 2, size - 2)
  }

  describe(t) {
    if (!t) return null
    const b = t.building
    if (b) {
      const title = b.kind === 'res' ? 'Residential'
        : b.kind === 'com' ? 'Commercial'
          : b.kind === 'ind' ? 'Industrial'
            : TOOLS[b.kind]?.name || b.kind
      const rows = []
      rows.push({ label: 'Level', value: `${b.level} / 3` })
      if (b.kind === 'res') rows.push({ label: 'Capacity', value: `${b.capacity} residents` })
      if (b.kind === 'com' || b.kind === 'ind') rows.push({ label: 'Jobs', value: `${b.jobs}` })
      if (SERVICE_RADII[b.kind]) rows.push({ label: 'Service radius', value: `${SERVICE_RADII[b.kind]} tiles` })
      if (b.kind === 'power') rows.push({ label: 'Grid capacity', value: `${CAPACITY.power} buildings` })
      if (b.kind === 'water') rows.push({ label: 'Water capacity', value: `${CAPACITY.water} buildings` })
      if (b.burning) rows.push({ label: 'Emergency', value: 'Fire crews responding' })
      if (!b.service) {
        rows.push({ label: 'Power', value: b.abandoned ? 'Abandoned' : b.powered ? 'Connected' : 'No power' })
        rows.push({ label: 'Water', value: b.abandoned ? '—' : b.watered ? 'Connected' : 'No water' })
      }
      rows.push({ label: 'Land value', value: b.landValue.toFixed(1) })
      return {
        title,
        badge: b.burning ? 'ON FIRE' : b.abandoned ? 'ABANDONED' : b.service ? 'CIVIC' : 'ZONE',
        subtitle: b.burning ? 'Emergency crews are on the scene' : b.abandoned ? 'Neglected and boarded up' : `${TOOLS[b.kind]?.name || title} · ${b.service ? 'civic building' : 'developed lot'}`,
        rows,
        tone: b.burning || b.abandoned ? 'danger' : b.service ? 'civic' : b.kind
      }
    }
    if (t.type === 'road') {
      const links = this.roadNeighbors(t.x, t.z).length
      return {
        title: 'Street',
        badge: 'ROAD',
        subtitle: `${links}-way junction`,
        rows: [{ label: 'Access', value: links ? 'Connected' : 'Dead end' }, { label: 'Maintenance', value: '$0.70 / day' }],
        tone: 'road'
      }
    }
    if (t.zone) {
      return {
        title: `${ZONES[t.zone].name} lot`,
        badge: 'VACANT ZONE',
        subtitle: 'Waiting for the right demand',
        rows: [
          { label: 'Road access', value: this.hasRoadAccess(t.x, t.z) ? 'Yes' : 'No — lay a road' },
          { label: 'Fertile ground', value: 'Ready to build' },
          { label: 'Land value', value: this.landValue(t.x, t.z).toFixed(1) }
        ],
        tone: t.zone
      }
    }
    return {
      title: 'Grassland',
      badge: 'OPEN LAND',
      subtitle: 'An empty lot inside the city limits',
      rows: [{ label: 'Road access', value: this.hasRoadAccess(t.x, t.z) ? 'Nearby' : 'None' }],
      tone: 'empty'
    }
  }

  serialize() {
    const tiles = []
    for (const t of this.tiles) {
      if (t.type !== 'road' && !t.zone && !t.building) continue
      const item = { x: t.x, z: t.z }
      if (t.type === 'road') item.r = 1
      if (t.zone) item.z2 = t.zone
      if (t.building) {
        const b = t.building
        item.b = {
          k: b.kind, l: b.level, a: b.abandoned ? 1 : 0,
          s: b.seed, c: b.capacity, j: b.jobs, cost: b.cost
        }
      }
      tiles.push(item)
    }
    return { version: 1, size: GRID, tiles }
  }

  deserialize(data) {
    if (!data || !Array.isArray(data.tiles)) return false
    this.tiles = []
    for (let x = 0; x < GRID; x++) {
      for (let z = 0; z < GRID; z++) {
        this.tiles.push({
          x, z, type: 'grass', zone: null, building: null,
          seed: Math.floor(hash2(x, z, 7) * 1e9)
        })
      }
    }
    this.cars = []
    this.carMesh.count = 0
    this.clearFireSprites()
    for (const item of data.tiles) {
      const t = this.tile(item.x, item.z)
      if (!t) continue
      if (item.r) t.type = 'road'
      if (item.z2) t.zone = item.z2
      if (item.b) {
        const d = item.b
        t.building = {
          kind: d.k,
          level: d.l || 1,
          seed: d.s || t.seed,
          service: SERVICE_KINDS.includes(d.k),
          rot: this.nearestRoadDirection(t.x, t.z),
          abandoned: Boolean(d.a),
          powered: true,
          watered: true,
          burning: false,
          burnTimer: 0,
          cost: d.cost || 0,
          capacity: d.c || 0,
          jobs: d.j || 0,
          landValue: this.landValue(t.x, t.z)
        }
        if (t.building.service) {
          t.zone = null
          t.type = 'grass'
        }
      }
    }
    this.dirty = true
    this.rebuild(true)
    this.spawnInitialCars()
    return true
  }
}
