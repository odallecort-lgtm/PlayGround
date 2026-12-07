import {
  CAPACITY, DAY_SECONDS, MILESTONES, SERVICE_RADII, START_MONEY, clamp
} from './config.js'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
const START_MONTH = 4
const START_DAY = 1

export class Sim {
  constructor(city) {
    this.city = city
    this.onGrowth = null
    this.onUpgrade = null
    this.onMilestone = null
    this.onNotify = null
    this.onDay = null
    this.speed = 1
    this.started = false
    this.reset()
  }

  reset() {
    this.money = START_MONEY
    this.day = 1
    this.time = 0.34
    this.taxRate = 9
    this.population = 0
    this.jobs = 0
    this.happiness = 76
    this.demand = { res: 0.2, com: 0.1, ind: 0.1 }
    this.milestoneIndex = 0
    this.statTimer = 0
    this.growthTimer = 0
    this.notifyTimer = 0
    this.lastIncome = 0
    this.lastExpenses = 0
    this.lastNet = 0
    this.counts = this.city.getCounts()
    this.coverage = { powerPct: 1, waterPct: 1, parkPct: 0, schoolPct: 0, pollution: 0, unemployment: 0 }
    this.power = { used: 0, cap: 0 }
    this.water = { used: 0, cap: 0 }
    this.bootstrap()
  }

  bootstrap() {
    this.counts = this.city.getCounts()
    this.computeCoverage()
    this.population = this.counts.resCap * 0.82
    this.jobs = (this.counts.comJobs + this.counts.indJobs) * 0.78
    this.happiness = 78
    this.refresh(true)
    this.population = this.targetPop ?? this.population
    this.jobs = this.targetJobs ?? this.jobs
    this.refresh(true)
  }

  restore(state = {}) {
    this.money = typeof state.money === 'number' ? state.money : START_MONEY
    this.day = state.day || 1
    this.time = typeof state.time === 'number' ? state.time : 0.34
    this.taxRate = state.taxRate || 9
    this.milestoneIndex = state.milestoneIndex || 0
    this.happiness = state.happiness || 78
    this.speed = state.speed ?? 1
    this.counts = this.city.getCounts()
    this.computeCoverage()
    this.population = this.counts.resCap * 0.82
    this.jobs = (this.counts.comJobs + this.counts.indJobs) * 0.78
    this.refresh(true)
    this.population = this.targetPop ?? this.population
    this.jobs = this.targetJobs ?? this.jobs
    this.refresh(true)
  }

  serviceTiles(kind) {
    return this.city.getBuildingsByKind(kind)
  }

  coverageForTile(tile, services, radius) {
    let best = Infinity
    for (const s of services) {
      const dx = s.x - tile.x
      const dz = s.z - tile.z
      const d = dx * dx + dz * dz
      if (d < best) best = d
    }
    return { covered: best <= radius * radius, dist2: best }
  }

  computeCoverage() {
    const buildings = this.city.getZoneBuildings()
    const plants = this.serviceTiles('power')
    const towers = this.serviceTiles('water')
    const parks = this.serviceTiles('park')
    const schools = this.serviceTiles('school')
    const inds = this.serviceTiles('ind')
    const powerCap = plants.length * CAPACITY.power
    const waterCap = towers.length * CAPACITY.water
    const powerCovered = []
    const waterCovered = []
    let parkCovered = 0
    let schoolCovered = 0
    let pollutionScore = 0
    let resCount = 0
    for (const t of buildings) {
      const b = t.building
      const dp = this.coverageForTile(t, plants, SERVICE_RADII.power)
      const dw = this.coverageForTile(t, towers, SERVICE_RADII.water)
      b.powered = false
      b.watered = false
      if (dp.covered) powerCovered.push({ t, d: dp.dist2 })
      if (dw.covered) waterCovered.push({ t, d: dw.dist2 })
      const dpark = this.coverageForTile(t, parks, SERVICE_RADII.park)
      if (dpark.covered) parkCovered++
      const dschool = this.coverageForTile(t, schools, SERVICE_RADII.school)
      if (dschool.covered) schoolCovered++
      if (b.kind === 'res' && !b.abandoned) {
        resCount++
        let poll = 0
        for (const ind of inds) {
          const dx = ind.x - t.x
          const dz = ind.z - t.z
          if (dx * dx + dz * dz <= 16) poll++
        }
        pollutionScore += Math.min(3, poll)
      }
    }
    powerCovered.sort((a, b) => a.d - b.d)
    waterCovered.sort((a, b) => a.d - b.d)
    for (let i = 0; i < powerCovered.length; i++) {
      if (i < powerCap) powerCovered[i].t.building.powered = true
    }
    for (let i = 0; i < waterCovered.length; i++) {
      if (i < waterCap) waterCovered[i].t.building.watered = true
    }
    const need = buildings.length
    const powered = buildings.reduce((n, t) => n + (t.building.powered ? 1 : 0), 0)
    const watered = buildings.reduce((n, t) => n + (t.building.watered ? 1 : 0), 0)
    this.power = { used: powered, cap: powerCap, covered: powerCovered.length }
    this.water = { used: watered, cap: waterCap, covered: waterCovered.length }
    const unemployed = Math.max(0, this.population * 0.48 - this.jobs) / Math.max(1, this.population * 0.48)
    this.coverage = {
      powerPct: need ? powered / need : 1,
      waterPct: need ? watered / need : 1,
      parkPct: need ? parkCovered / need : 0,
      schoolPct: need ? schoolCovered / need : 0,
      pollution: resCount ? clamp(pollutionScore / (resCount * 2), 0, 1) : 0,
      unemployment: clamp(unemployed, 0, 1),
      need
    }
    this.counts = this.city.getCounts()
  }

  refresh(snap = false) {
    this.computeCoverage()
    const c = this.counts
    const cov = this.coverage
    const abandonedPct = c.buildings ? c.abandoned / Math.max(1, c.buildings) : 0
    let happy = 52
    happy += cov.powerPct * 15
    happy += cov.waterPct * 9
    happy += cov.parkPct * 11
    happy += cov.schoolPct * 7
    happy -= cov.unemployment * 28
    happy -= cov.pollution * 12
    happy -= abandonedPct * 18
    happy += (9 - this.taxRate) * 1.8
    if (this.money < 0) happy -= 8
    this.targetHappiness = clamp(happy, 4, 99)

    const jobTotal = c.comJobs + c.indJobs
    this.demand.res = clamp((jobTotal * 1.45 + 30 - this.population) / (this.population * 0.45 + 55), -0.4, 1)
    this.demand.com = clamp((this.population * 0.24 + 10 - c.comJobs * 0.92) / 55, -0.4, 1)
    this.demand.ind = clamp((this.population * 0.3 + 8 - c.indJobs * 0.92) / 60, -0.4, 1)
    this.demand.res *= 0.45 + this.happiness / 120
    this.demand.com *= 0.45 + this.happiness / 120
    this.demand.ind *= 0.45 + this.happiness / 120

    const occupancy = clamp(0.36 + this.happiness / 170 + Math.max(-0.1, this.demand.res) * 0.16, 0.2, 0.98)
    this.targetPop = c.resCap * occupancy
    this.targetJobs = jobTotal * clamp(0.5 + this.happiness / 280 + (this.demand.com + this.demand.ind) * 0.08, 0.32, 1)

    this.lastIncome = (this.population * 0.55 + c.comJobs * 0.7 + c.indJobs * 0.5) * (this.taxRate / 9)
    this.lastExpenses = c.roads * 0.12 + c.parks * 1.5 + c.schools * 9 + c.plants * 14 + c.towers * 7 + 5
    this.lastNet = this.lastIncome - this.lastExpenses

    if (snap) {
      this.population = this.targetPop
      this.jobs = this.targetJobs
      this.happiness = this.targetHappiness
    }
  }

  update(dt) {
    if (!this.started) return
    const speed = this.speed
    if (speed <= 0) return
    this.time += (dt * speed) / DAY_SECONDS
    let dayChanged = false
    while (this.time >= 1) {
      this.time -= 1
      this.day++
      dayChanged = true
    }
    const gameDt = dt * speed
    this.statTimer += gameDt
    if (this.statTimer > 0.28) {
      this.statTimer = 0
      this.refresh(false)
    }
    const k = 1 - Math.exp(-gameDt * 0.45)
    this.population += ((this.targetPop ?? this.population) - this.population) * k
    this.jobs += ((this.targetJobs ?? this.jobs) - this.jobs) * k
    this.happiness += ((this.targetHappiness ?? this.happiness) - this.happiness) * (1 - Math.exp(-gameDt * 0.7))
    this.population = Math.max(0, this.population)
    this.jobs = Math.max(0, this.jobs)

    this.growthTimer += gameDt
    if (this.growthTimer > 0.62) {
      this.growthTimer = 0
      this.refresh(false)
      this.attemptGrowth()
    }
    this.notifyTimer += dt
    if (this.notifyTimer > 2.5) {
      this.notifyTimer = 0
      this.checkWarnings()
    }
    if (dayChanged) this.endOfDay()
    this.checkMilestones()
  }

  attemptGrowth() {
    const cov = this.coverage
    if (this.happiness < 24) return
    if (cov.powerPct < 0.5 || cov.waterPct < 0.5) {
      this.warn('utilities', 'Growth has stalled — some homes lack power or water.')
      return
    }
    const zones = ['res', 'com', 'ind']
    let total = 0
    for (const z of zones) total += Math.max(0, this.demand[z])
    if (total <= 0.03) return
    let pick = Math.random() * total
    let zone = 'res'
    for (const z of zones) {
      pick -= Math.max(0, this.demand[z])
      if (pick <= 0) { zone = z; break }
    }
    const candidates = []
    for (const t of this.city.tiles) {
      if (t.zone !== zone || t.building) continue
      if (!this.city.hasRoadAccess(t.x, t.z)) continue
      if (!this.hasServiceAt(t, 'power', SERVICE_RADII.power)) continue
      if (!this.hasServiceAt(t, 'water', SERVICE_RADII.water)) continue
      candidates.push(t)
    }
    if (!candidates.length) return
    const chance = clamp(0.26 + this.demand[zone] * 0.75, 0, 0.92)
    if (Math.random() > chance) return
    const tile = candidates[Math.floor(Math.random() * candidates.length)]
    const lv = this.city.landValue(tile.x, tile.z) + this.demand[zone] * 0.55
    const level = this.city.levelForLand(lv)
    const b = this.city.growBuilding(tile, level)
    if (b && this.onGrowth) this.onGrowth(zone, b, tile)
  }

  hasServiceAt(tile, kind, radius) {
    for (const s of this.city.getBuildingsByKind(kind)) {
      const dx = s.x - tile.x
      const dz = s.z - tile.z
      if (dx * dx + dz * dz <= radius * radius) return true
    }
    return false
  }

  checkWarnings() {
    const c = this.counts
    const need = this.city.getZoneBuildings().length
    if (!need) return
    if (c.plants === 0) {
      this.warn('power', 'No power plants — homes will not grow. Build one in Utilities.')
    } else if (this.power.cap < need && this.power.used >= this.power.cap * 0.9) {
      this.warn('power', 'The power grid is near capacity. Add another power plant.')
    }
    if (c.towers === 0) {
      this.warn('water', 'No water towers — the city is thirsty.')
    } else if (this.water.cap < need && this.water.used >= this.water.cap * 0.9) {
      this.warn('water', 'Water pressure is dropping. Add a water tower.')
    }
    if (this.happiness < 35) {
      this.warn('unhappy', 'Citizens are unhappy — check services, taxes and pollution.')
    }
    if (this.money < 0) {
      this.warn('broke', 'The city is in debt. Raise taxes or trim services.')
    }
  }

  warn(key, message) {
    if (this.onNotify) this.onNotify(message, 'warn', key)
  }

  endOfDay() {
    this.refresh(false)
    this.lastIncome = (this.population * 0.55 + this.counts.comJobs * 0.7 + this.counts.indJobs * 0.5) * (this.taxRate / 9)
    this.lastExpenses = this.counts.roads * 0.12 + this.counts.parks * 1.5 + this.counts.schools * 9 + this.counts.plants * 14 + this.counts.towers * 7 + 5
    this.lastNet = this.lastIncome - this.lastExpenses
    this.money += this.lastNet
    for (const t of this.city.tiles) {
      if (t.building) {
        t.building.landValue = this.city.landValue(t.x, t.z)
        if (this.happiness < 30 && !t.building.abandoned && !t.building.service && Math.random() < 0.035) {
          t.building.abandoned = true
          this.city.dirty = true
          this.warn('abandon', 'A building has been abandoned. Improve services and lower taxes.')
        } else if (t.building.abandoned && this.happiness > 56 && t.building.powered && t.building.watered && Math.random() < 0.14) {
          t.building.abandoned = false
          this.city.dirty = true
        }
      }
    }
    this.maybeUpgrade()
    this.checkMilestones()
    if (this.onDay) this.onDay(this)
  }

  maybeUpgrade() {
    if (Math.random() > 0.42) return
    const options = this.city.getZoneBuildings().filter(t =>
      !t.building.abandoned && t.building.level < 3 && t.building.powered && t.building.watered &&
      t.building.landValue > 1.55
    )
    if (!options.length) return
    const t = options[Math.floor(Math.random() * options.length)]
    if (this.city.upgradeBuilding(t)) {
      if (this.onUpgrade) this.onUpgrade(t.building, t)
    }
  }

  checkMilestones() {
    if (!this.started) return
    while (this.milestoneIndex < MILESTONES.length && this.population >= MILESTONES[this.milestoneIndex].pop) {
      const m = MILESTONES[this.milestoneIndex]
      this.money += m.reward
      this.milestoneIndex++
      if (this.onMilestone) this.onMilestone(m, this.milestoneIndex)
    }
  }

  nextMilestone() {
    return MILESTONES[this.milestoneIndex] || null
  }

  dateInfo() {
    let month = START_MONTH
    let day = START_DAY + (this.day - 1)
    while (day > MONTH_DAYS[month]) {
      day -= MONTH_DAYS[month]
      month = (month + 1) % 12
    }
    const hours = Math.floor(this.time * 24)
    const minutes = Math.floor((this.time * 24 - hours) * 60)
    return {
      month: MONTHS[month],
      day,
      hours,
      minutes,
      label: `${MONTHS[month]} ${day}`,
      clock: `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
    }
  }

  snapshot() {
    const c = this.counts
    const need = Math.max(1, c.buildings)
    return {
      money: this.money,
      day: this.day,
      time: this.time,
      speed: this.speed,
      taxRate: this.taxRate,
      population: Math.round(this.population),
      jobs: Math.round(this.jobs),
      happiness: Math.round(this.happiness),
      demand: { ...this.demand },
      counts: c,
      power: { ...this.power, pct: this.coverage.powerPct },
      water: { ...this.water, pct: this.coverage.waterPct },
      coverage: { ...this.coverage },
      income: this.lastIncome,
      expenses: this.lastExpenses,
      net: this.lastNet,
      date: this.dateInfo(),
      milestone: this.nextMilestone(),
      milestoneIndex: this.milestoneIndex,
      abandonedPct: c.abandoned / need
    }
  }

  serialize() {
    return {
      money: Math.round(this.money),
      day: this.day,
      time: this.time,
      taxRate: this.taxRate,
      milestoneIndex: this.milestoneIndex,
      happiness: this.happiness,
      speed: this.speed
    }
  }
}
