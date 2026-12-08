import { World } from './world.js'
import { City } from './city.js'
import { Sim } from './sim.js'
import { UI } from './ui.js'
import { AudioEngine } from './audio.js'
import {
  CITY_NAME, GRID, HALF, TOOLS, TOOL_ORDER, SAVE_KEY, clamp, money
} from './config.js'

const canvas = document.getElementById('scene')
const minimap = document.getElementById('minimap')

let world
let city
let sim
let audio
let ui

const game = {
  started: false,
  pristine: true,
  previewTime: 0.345,
  keys: new Set(),
  lastMouse: null,
  lastHoverKey: '',
  lowFundsAt: 0,
  flags: {},
  saveTimer: 0,
  uiTimer: 0,
  mapTimer: 0
}

let dragMode = null
let dragPointer = null
let lastX = 0
let lastY = 0
let downX = 0
let downY = 0
let moved = 0
let paintTiles = new Set()
let lastPaintTile = null
let gesture = null
let newspaperResume = null
let pendingNewspaper = null
const pointerPositions = new Map()

function init() {
  try {
    world = new World(canvas)
    city = new City(world)
    sim = new Sim(city)
    audio = new AudioEngine()

    world.target.set(0, 0.5, 0)
    world.distance = world.baseDistance + 7
    world.azimuth = 0.74
    world.polar = 0.95
    world.applyCamera()

    ui = new UI({
      onSelectTool: selectTool,
      onSpeed: setSpeed,
      onStart: () => startGame(false),
      onContinue: () => startGame(true),
      onTaxRate: (v) => {
        sim.taxRate = v
        sim.refresh(false)
        audio.click()
      },
      onSave: () => saveGame(true),
      onLoad: () => loadGame(true),
      onNewCity: () => newCity(),
      onFunding: (key, value) => {
        sim.funding[key] = value
        sim.refresh(false)
        if (ui.lastStats) ui.lastStats.expenses = sim.dailyExpenses()
      },
      onGetStats: () => sim.snapshot(),
      onNewspaperClose: () => {
        if (newspaperResume != null) {
          sim.speed = newspaperResume
          ui.setSpeed(sim.speed)
          newspaperResume = null
        }
      },
      onToggleSound: () => {
        const muted = audio.toggle()
        if (!muted) audio.select()
        return muted
      },
      onMinimap: (nx, nz) => {
        const wx = nx * GRID + 0.5 - HALF
        const wz = nz * GRID + 0.5 - HALF
        world.setTargetWorld(wx, wz)
        audio.click()
        if (game.lastMouse) updateHover(game.lastMouse.x, game.lastMouse.y)
      },
      onEscape: () => {
        selectTool('inspect')
        ui.hideInspect()
      },
      onModalClose: () => {
        if (pendingNewspaper) {
          const pending = pendingNewspaper
          pendingNewspaper = null
          setTimeout(() => openNewspaper(pending.year, pending.snap), 120)
        }
      }
    })

    sim.onGrowth = (zone, b, tile) => {
      const msgs = {
        res: 'New homes are going up — residents are moving in.',
        com: 'A new shop opened its doors downtown.',
        ind: 'A factory broke ground on the east side.'
      }
      ui.toast(msgs[zone] || 'A new building appeared.', 'success', 'growth', 16000)
    }
    sim.onUpgrade = () => {
      ui.toast('A building just leveled up. Land values are climbing.', 'success', 'upgrade', 24000)
    }
    sim.onMilestone = (m, index) => {
      ui.toast(`Goal reached: ${m.title}! Reward ${money(m.reward)} added to the treasury.`, 'success')
      audio.success()
    }
    sim.onNotify = (msg, kind, key) => {
      ui.toast(msg, kind, key, 18000)
    }
    sim.onFire = () => {
      audio.alert()
    }
    sim.onNewYear = (year) => {
      const snap = sim.snapshot()
      if (ui.modalOpen) {
        pendingNewspaper = { year, snap }
        ui.toast('The new year edition of the Tribune is ready in the menu.', 'info', 'almanac', 12000)
        return
      }
      openNewspaper(year, snap)
    }

    bindInput()
    ui.updateStats(sim.snapshot())
    ui.setSpeed(sim.speed)
    ui.setSaveAvailable(hasSave())
    ui.setMuted(false)
    minimap.width = 320
    minimap.height = 320
    city.drawMinimap(minimap, world.target)

    window.__simcity = { world, city, sim, ui, game }

    world.render()
    ui.ready()
    requestAnimationFrame(loop)
  } catch (err) {
    console.error(err)
    const boot = document.getElementById('boot-screen')
    if (boot) {
      boot.innerHTML = `<div style="max-width:440px;text-align:center;padding:24px;font-family:Segoe UI,sans-serif;color:#dbe9ec">
        <h2 style="font-family:Arial Black,sans-serif;letter-spacing:.04em;margin:0 0 10px">SIMCITY 2000 3D</h2>
        <p style="opacity:.7;line-height:1.6;font-size:14px">This city needs WebGL 2 to render. Try a recent Chrome, Edge, Firefox or Safari with hardware acceleration enabled.</p>
        <p style="opacity:.4;font-size:11px;margin-top:18px">${String(err?.message || err)}</p>
      </div>`
    }
  }
}

function loop(now) {
  const dt = clamp((now - (loop.last || now)) / 1000, 0.0001, 0.05)
  loop.last = now
  if (game.started) {
    sim.update(dt)
    updateKeyboardCamera(dt)
  } else {
    game.previewTime = 0.345 + Math.sin(now * 0.00002) * 0.01
    world.azimuth += dt * 0.006
    world.applyCamera()
  }
  city.update(dt)
  city.setNight(world.nightAmount)
  world.updateParticles(dt)
  world.updateEnvironment(game.started ? sim.time : game.previewTime, dt)
  world.render()

  game.uiTimer += dt
  if (game.uiTimer > 0.11) {
    game.uiTimer = 0
    ui.updateStats(sim.snapshot())
  }
  game.mapTimer += dt
  if (game.mapTimer > 0.42) {
    game.mapTimer = 0
    city.drawMinimap(minimap, world.target)
  }
  if (game.started) {
    game.saveTimer += dt
    if (game.saveTimer > 22) {
      game.saveTimer = 0
      saveGame(false)
    }
  }
  requestAnimationFrame(loop)
}

/* ---------------- Tools ---------------- */

function selectTool(id) {
  if (!TOOLS[id]) return
  ui.updateTool(id)
  ui.hideInspect()
  canvas.style.cursor = id === 'inspect' ? 'grab' : 'crosshair'
  if (game.lastMouse) updateHover(game.lastMouse.x, game.lastMouse.y)
  if (game.started) audio.select()
  if (id === 'bulldoze' && game.started && !game.flags.bulldozeHint) {
    game.flags.bulldozeHint = true
    ui.toast('Bulldoze mode — click or drag to clear lots. You get 25% back.', 'warn')
  }
}

function setSpeed(speed) {
  sim.speed = speed
  ui.setSpeed(speed)
  if (game.started) audio.click()
}

function openNewspaper(year, snap) {
  if (!game.started) return
  newspaperResume = sim.speed > 0 ? sim.speed : 1
  sim.speed = 0
  ui.setSpeed(0)
  ui.openNewspaper(year, snap || sim.snapshot())
}

function togglePause() {
  if (!game.started) return
  if (sim.speed === 0) setSpeed(1)
  else setSpeed(0)
}

function attemptBuild(toolId, x, z, quiet = false) {
  if (!game.started) return false
  const preview = city.previewAction(toolId, x, z)
  if (!preview.ok) {
    if (!quiet && preview.reason) ui.toast(preview.reason, 'warn', `invalid-${preview.reason}`, 5000)
    return false
  }
  if (preview.cost > sim.money) {
    const now = performance.now()
    if (now - game.lowFundsAt > 3500) {
      game.lowFundsAt = now
      ui.toast('Not enough funds. Raise taxes, or wait for the next day\'s revenue.', 'danger', 'funds')
      audio.error()
    }
    return false
  }
  sim.money += preview.refund
  sim.money -= preview.cost
  city.apply(toolId, x, z)
  if (toolId === 'bulldoze') audio.bulldoze()
  else audio.build()
  if (!quiet) {
    if (toolId === 'road' && !game.flags.firstRoad) {
      game.flags.firstRoad = true
      ui.toast('Roads connect your city. Zones need to be within two tiles of a street.', 'success')
    }
    if ((toolId === 'residential' || toolId === 'commercial' || toolId === 'industrial') && !game.flags.firstZone) {
      game.flags.firstZone = true
      ui.toast('Zone painted. Buildings will appear when demand, power and water allow.', 'success')
    }
    if (toolId === 'power') ui.toast('Power plant online. Grid capacity increased by 90 buildings.', 'success')
    if (toolId === 'water') ui.toast('Water tower online. Water capacity increased by 110 buildings.', 'success')
    if (toolId === 'park') ui.toast('Park opened. Nearby land values and happiness are rising.', 'success')
    if (toolId === 'school') ui.toast('School opened. Education boosts land value across the neighbourhood.', 'success')
  }
  if (ui.lastStats) ui.updateStats(sim.snapshot())
  return true
}

function paintLine(from, to, toolId) {
  const dx = to.x - from.x
  const dz = to.z - from.z
  const steps = Math.max(Math.abs(dx), Math.abs(dz))
  if (steps === 0) return
  for (let i = 1; i <= steps; i++) {
    const x = Math.round(from.x + (dx * i) / steps)
    const z = Math.round(from.z + (dz * i) / steps)
    const key = `${x},${z}`
    if (paintTiles.has(key)) continue
    if (!attemptBuild(toolId, x, z, true)) {
      paintTiles.add(key)
      continue
    }
    paintTiles.add(key)
    lastPaintTile = { x, z }
  }
}

/* ---------------- Hover ---------------- */

function updateHover(clientX, clientY) {
  if (!game.started) {
    world.setHover(null)
    world.clearRadius()
    return
  }
  const tile = world.pickTile(clientX, clientY)
  if (!tile) {
    world.setHover(null)
    world.clearRadius()
    game.lastHoverKey = ''
    return
  }
  const key = `${tile.x},${tile.z},${ui.currentTool}`
  if (key === game.lastHoverKey) return
  game.lastHoverKey = key
  const preview = city.previewAction(ui.currentTool, tile.x, tile.z)
  const tooPoor = preview.ok && preview.cost > sim.money
  world.setHover(tile, preview.ok && !tooPoor ? 'ok' : 'bad')
  const tool = TOOLS[ui.currentTool]
  if (tool && tool.radius) {
    world.setRadius(tile, tool.radius, preview.ok && !tooPoor ? 0x5ee6b0 : 0xff6a5a)
  } else {
    world.clearRadius()
  }
}

function inspectAt(x, z) {
  const tile = city.tile(x, z)
  if (!tile) {
    ui.hideInspect()
    return
  }
  const info = city.describe(tile)
  if (info) {
    ui.showInspect(info)
    audio.select()
  }
}

/* ---------------- Input ---------------- */

function bindInput() {
  canvas.addEventListener('contextmenu', (e) => e.preventDefault())

  canvas.addEventListener('pointerdown', (e) => {
    if (!game.started) return
    canvas.focus?.()
    pointerPositions.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (e.pointerType === 'touch' && pointerPositions.size === 2) {
      startGesture()
      return
    }
    if (pointerPositions.size > 2) return
    e.preventDefault()
    dragPointer = e.pointerId
    lastX = downX = e.clientX
    lastY = downY = e.clientY
    moved = 0
    game.lastMouse = { x: e.clientX, y: e.clientY }
    try { canvas.setPointerCapture(e.pointerId) } catch {}
    if (e.button === 2 || e.button === 1) {
      dragMode = 'orbit'
      canvas.style.cursor = 'grabbing'
      return
    }
    if (e.button !== 0) return
    const tile = world.pickTile(e.clientX, e.clientY)
    if (ui.currentTool === 'inspect') {
      dragMode = 'pan'
      canvas.style.cursor = 'grabbing'
    } else {
      dragMode = 'paint'
      paintTiles = new Set()
      lastPaintTile = null
      if (tile) {
        paintTiles.add(`${tile.x},${tile.z}`)
        attemptBuild(ui.currentTool, tile.x, tile.z, false)
        lastPaintTile = { x: tile.x, z: tile.z }
      }
      updateHover(e.clientX, e.clientY)
      game.lastHoverKey = ''
    }
  })

  canvas.addEventListener('pointermove', (e) => {
    if (!game.started) return
    if (pointerPositions.has(e.pointerId)) pointerPositions.set(e.pointerId, { x: e.clientX, y: e.clientY })
    game.lastMouse = { x: e.clientX, y: e.clientY }
    if (dragMode === 'pinch') {
      updateGesture()
      return
    }
    if (dragMode === 'orbit') {
      world.rotateCamera(e.clientX - lastX, e.clientY - lastY)
      lastX = e.clientX
      lastY = e.clientY
      game.lastHoverKey = ''
      updateHover(e.clientX, e.clientY)
      return
    }
    if (dragMode === 'pan') {
      const dx = e.clientX - lastX
      const dy = e.clientY - lastY
      moved += Math.abs(dx) + Math.abs(dy)
      world.pan(dx, dy)
      lastX = e.clientX
      lastY = e.clientY
      updateHover(e.clientX, e.clientY)
      return
    }
    if (dragMode === 'paint') {
      const tile = world.pickTile(e.clientX, e.clientY)
      if (tile) {
        if (lastPaintTile) paintLine(lastPaintTile, tile, ui.currentTool)
        else {
          const key = `${tile.x},${tile.z}`
          if (!paintTiles.has(key) && attemptBuild(ui.currentTool, tile.x, tile.z, true)) {
            paintTiles.add(key)
          }
          lastPaintTile = { x: tile.x, z: tile.z }
        }
      }
      updateHover(e.clientX, e.clientY)
      game.lastHoverKey = ''
      return
    }
    updateHover(e.clientX, e.clientY)
  })

  const endPointer = (e) => {
    if (!game.started) return
    if (dragMode === 'pinch') {
      pointerPositions.delete(e.pointerId)
      if (pointerPositions.size < 2) {
        dragMode = null
        gesture = null
        canvas.style.cursor = ui.currentTool === 'inspect' ? 'grab' : 'crosshair'
      }
      return
    }
    if (dragMode === 'pan' && moved < 6 && e.button === 0) {
      const tile = world.pickTile(e.clientX, e.clientY)
      if (tile) inspectAt(tile.x, tile.z)
    }
    pointerPositions.delete(e.pointerId)
    dragMode = null
    dragPointer = null
    try { canvas.releasePointerCapture(e.pointerId) } catch {}
    canvas.style.cursor = ui.currentTool === 'inspect' ? 'grab' : 'crosshair'
    if (game.lastMouse) updateHover(game.lastMouse.x, game.lastMouse.y)
  }
  canvas.addEventListener('pointerup', endPointer)
  canvas.addEventListener('pointercancel', (e) => {
    pointerPositions.delete(e.pointerId)
    if (dragMode === 'pinch') {
      dragMode = gesture = null
    } else {
      dragMode = null
      dragPointer = null
    }
  })

  canvas.addEventListener('pointerleave', () => {
    if (!dragMode) {
      world.setHover(null)
      world.clearRadius()
      game.lastHoverKey = ''
    }
  })

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault()
    if (!game.started) return
    world.zoom(Math.exp(clamp(e.deltaY, -150, 150) * 0.0016))
    if (game.lastMouse) {
      game.lastHoverKey = ''
      updateHover(game.lastMouse.x, game.lastMouse.y)
    }
  }, { passive: false })

  window.addEventListener('resize', () => {
    world.resize()
    if (game.lastMouse) updateHover(game.lastMouse.x, game.lastMouse.y)
  })

  window.addEventListener('keydown', (e) => {
    if (ui.modalOpen) return
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (e.target?.closest?.('input, textarea, select')) return
    if (e.code === 'Space') {
      e.preventDefault()
      togglePause()
      return
    }
    if (e.key === 'b' || e.key === 'B') {
      if (game.started) ui.openBudget()
      return
    }
    if (e.key === 'h' || e.key === 'H') {
      if (game.started) ui.openHelp()
      return
    }
    if (e.key === 'm' || e.key === 'M') {
      if (game.started) ui.openMenu()
      return
    }
    if (e.key === 'n' || e.key === 'N') {
      if (game.started) ui.openAlmanac()
      return
    }
    if (e.key === '+' || e.key === '=') {
      world.zoom(0.9)
      return
    }
    if (e.key === '-' || e.key === '_') {
      world.zoom(1.1)
      return
    }
    if (!game.started) return
    const key = e.key.toLowerCase()
    const toolId = TOOL_ORDER.find(id => TOOLS[id].key.toLowerCase() === key)
    if (toolId) {
      selectTool(toolId)
      return
    }
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      game.keys.add(e.code)
      e.preventDefault()
    }
  })

  window.addEventListener('keyup', (e) => {
    game.keys.delete(e.code)
  })
  window.addEventListener('blur', () => game.keys.clear())

  window.addEventListener('beforeunload', () => {
    if (game.started) saveGame(false)
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game.started) saveGame(false)
  })
}

function startGesture() {
  if (dragMode === 'paint') paintTiles.clear()
  dragMode = 'pinch'
  const pts = [...pointerPositions.values()]
  const dx = pts[0].x - pts[1].x
  const dy = pts[0].y - pts[1].y
  gesture = {
    dist: Math.hypot(dx, dy),
    angle: Math.atan2(dy, dx),
    midX: (pts[0].x + pts[1].x) / 2,
    midY: (pts[0].y + pts[1].y) / 2
  }
  canvas.style.cursor = 'grabbing'
  world.setHover(null)
  world.clearRadius()
}

function updateGesture() {
  if (!gesture || pointerPositions.size < 2) return
  const pts = [...pointerPositions.values()]
  const dx = pts[0].x - pts[1].x
  const dy = pts[0].y - pts[1].y
  const dist = Math.hypot(dx, dy)
  const angle = Math.atan2(dy, dx)
  const midX = (pts[0].x + pts[1].x) / 2
  const midY = (pts[0].y + pts[1].y) / 2
  if (gesture.dist > 10 && dist > 10) world.zoom(gesture.dist / dist)
  world.pan(midX - gesture.midX, midY - gesture.midY)
  const da = angle - gesture.angle
  if (Math.abs(da) < 0.6) world.rotateCamera(-da * 160, 0)
  gesture = { dist, angle, midX, midY }
  game.lastHoverKey = ''
}

function updateKeyboardCamera(dt) {
  const keys = game.keys
  if (!keys.size) return
  const speed = 620 * dt
  let dx = 0
  let dy = 0
  if (keys.has('KeyW') || keys.has('ArrowUp')) dy += speed
  if (keys.has('KeyS') || keys.has('ArrowDown')) dy -= speed
  if (keys.has('KeyA') || keys.has('ArrowLeft')) dx += speed
  if (keys.has('KeyD') || keys.has('ArrowRight')) dx -= speed
  if (dx || dy) {
    world.pan(dx, dy)
    if (game.lastMouse) {
      game.lastHoverKey = ''
      updateHover(game.lastMouse.x, game.lastMouse.y)
    }
  }
  if (keys.has('KeyQ')) world.rotateCamera(260 * dt, 0)
  if (keys.has('KeyE')) world.rotateCamera(-260 * dt, 0)
}

/* ---------------- Lifecycle ---------------- */

function startGame(load) {
  if (load) {
    if (!loadGame(true)) return
  } else if (!game.pristine) {
    newCity(true)
  }
  ui.showStart(false)
  game.started = true
  game.pristine = false
  sim.started = true
  sim.speed = 1
  ui.setSpeed(1)
  ui.setSaveAvailable(hasSave())
  audio.start()
  audio.success()
  world.flyTo(world.baseDistance, 0.62, 1.8)
  setTimeout(() => {
    if (!game.started) return
    ui.toast(`Welcome, Mayor. It is January 2000 in ${CITY_NAME}. Zone along roads, keep power and water flowing, and watch the bay grow.`, 'success', 'welcome', 999999)
    game.keys.clear()
  }, 380)
}

function newCity(silent = false) {
  city.reset(true)
  sim.reset()
  sim.started = game.started
  sim.speed = 1
  game.flags = {}
  pendingNewspaper = null
  newspaperResume = null
  ui.setSpeed(1)
  ui.hideInspect()
  selectTool('inspect')
  world.setTargetWorld(0, 0)
  world.flyTo(world.baseDistance, 0.62, 1.1)
  if (!silent) {
    ui.toast('A fresh island awaits. Your new city is ready to build.', 'success')
    audio.success()
  }
  ui.updateStats(sim.snapshot())
}

function hasSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY)
    if (!raw) return false
    const data = JSON.parse(raw)
    return Boolean(data && data.city && data.sim)
  } catch {
    return false
  }
}

function saveGame(manual = false) {
  try {
    const payload = {
      version: 1,
      savedAt: Date.now(),
      city: city.serialize(),
      sim: sim.serialize()
    }
    localStorage.setItem(SAVE_KEY, JSON.stringify(payload))
    ui.setSaveAvailable(true)
    if (manual) {
      ui.toast('City saved to this browser. Come back any time, Mayor.', 'success')
      audio.success()
    }
    return true
  } catch (err) {
    if (manual) ui.toast('Could not save — browser storage may be full or blocked.', 'danger')
    return false
  }
}

function loadGame(fromOverlay = false) {
  try {
    const raw = localStorage.getItem(SAVE_KEY)
    if (!raw) {
      if (fromOverlay) ui.toast('No saved city found yet.', 'warn')
      return false
    }
    const data = JSON.parse(raw)
    if (!data.city || !data.sim) throw new Error('bad save')
    if (!city.deserialize(data.city)) throw new Error('bad city')
    sim.restore(data.sim)
    game.started = true
    game.pristine = false
    sim.started = true
    sim.speed = 1
    game.flags = { firstRoad: true, firstZone: true }
    ui.setSpeed(1)
    ui.showStart(false)
    ui.setSaveAvailable(true)
    ui.hideInspect()
    world.setTargetWorld(0, 0)
    world.flyTo(world.baseDistance, 0.62, 1.2)
    selectTool('inspect')
    ui.updateStats(sim.snapshot())
    ui.toast(`Welcome back to ${CITY_NAME}. Your city is right where you left it.`, 'success')
    audio.start()
    audio.success()
    return true
  } catch (err) {
    console.error(err)
    ui.toast('That save could not be loaded. It may be from an older version.', 'danger')
    return false
  }
}

init()
