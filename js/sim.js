import {
  CAPACITY, DAY_SECONDS, FUNDING, FUNDING_DEFAULT, MILESTONES,
  SERVICE_RADII, START_MONEY, START_YEAR, clamp
} from './config.js'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
const START_MONTH = 0
const START_DAY = 1

export class Sim {
  constructor(city) {
    this.city = city
    this.onGrowth = null
    this.onUpgrade = null
    this.onMilestone = null
    this.onNotify = null
    this.onDay = null
    this.onNewYear = null
    this.onFire = null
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
    this.funding = { ...FUNDING_DEFAULT }
    this.history = []
    this.yearly = []
    this.firesStarted = 0
    this.currentYear = START_YEAR
    this.counts = this.city.getCounts()
    this.coverage = {
      powerPct: 1, waterPct: 1, parkPct: 0, schoolPct: 0,
      policePct: 0, firePct: 1, healthPct: 0,
      pollution: 0, unemployment: 0
    }
    this.power = { used: 0, cap: 0 }
    this.water = { used: 0, cap: 0 }
    this.bootstrap()
    // The starter city is already established. Treat its earlier growth as
    // history rather than paying out every milestone reward on day one.
    this.milestoneIndex = MILESTONES.filter(m => this.population >= m.pop).length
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
    this.currentYear = this.dateInfo().year
    this.history = []
    this.recordHistory(true)
  }

  restore(state = {}) {
    this.money = typeof state.money === 'number' ? state.money : START_MONEY
    this.day = state.day || 1
    this.time = typeof state.time === 'number' ? state.time : 0.34
    this.taxRate = state.taxRate || 9
    this.milestoneIndex = state.milestoneIndex || 0
    this.happiness = state.happiness || 78
    this.speed = state.speed ?? 1
    this.funding = { ...FUNDING_DEFAULT, ...(state.funding || {}) }
    this.firesStarted = state.firesStarted || 0
    this.counts = this.city.getCounts()
    this.computeCoverage()
    this.population = this.counts.resCap * 0.82
    this.jobs = (this.counts.comJobs + this.counts.indJobs) * 0.78
    this.refresh(true)
    this.population = this.targetPop ?? this.population
    this.jobs = this.targetJobs ?? this.jobs
    this.refresh(true)
    this.currentYear = this.dateInfo().year
    this.history = Array.isArray(state.history) ? state.history.slice(-80) : []
    this.yearly = Array.isArray(state.yearly) ? state.yearly.slice(-40) : []
    if (!this.history.length) this.recordHistory(true)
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

  fundingFactor(percent, floor = 0.65) {
    return clamp(floor + (1 - floor) * (percent / 100), 0.5, 1.3)
  }

  computeCoverage() {
    const buildings = this.city.getZoneBuildings()
    const plants = this.serviceTiles('power')
    const towers = this.serviceTiles('water')
    const parks = this.serviceTiles('park')
    const schools = this.serviceTiles('school')
    const police = this.serviceTiles('police')
    const fire = this.serviceTiles('fire')
    const hospitals = this.serviceTiles('hospital')
    const inds = this.serviceTiles('ind')
    const f = this.funding

    const powerCap = Math.floor(plants.length * CAPACITY.power * this.fundingFactor(f.utilities, 0.7))
    const waterCap = Math.floor(towers.length * CAPACITY.water * this.fundingFactor(f.utilities, 0.7))
    const parkRadius = SERVICE_RADII.park * this.fundingFactor(f.parks)
    const schoolRadius = SERVICE_RADII.school * this.fundingFactor(f.education)
    const policeRadius = SERVICE_RADII.police * this.fundingFactor(f.safety)
    const fireRadius = SERVICE_RADII.fire * this.fundingFactor(f.safety)
    const hospitalRadius = SERVICE_RADII.hospital * this.fundingFactor(f.health)

    const powerCovered = []
    const waterCovered = []
    let parkCovered = 0
    let schoolCovered = 0
    let policeCovered = 0
    let fireCovered = 0
    let healthCovered = 0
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
      if (this.coverageForTile(t, parks, parkRadius).covered) parkCovered++
      if (this.coverageForTile(t, schools, schoolRadius).covered) schoolCovered++
      if (this.coverageForTile(t, police, policeRadius).covered) policeCovered++
      if (this.coverageForTile(t, fire, fireRadius).covered) fireCovered++
      if (this.coverageForTile(t, hospitals, hospitalRadius).covered) healthCovered++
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
      policePct: need ? policeCovered / need : 0,
      firePct: need ? fireCovered / need : 1,
      healthPct: need ? healthCovered / need : 0,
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
    const avgFunding = Object.values(this.funding).reduce((n, v) => n + v, 0) / Object.keys(FUNDING).length
    const fundingMood = clamp((avgFunding - 100) * 0.055, -4.5, 4.5)
    let happy = 44
    happy += cov.powerPct * 14
    happy += cov.waterPct * 8
    happy += cov.parkPct * 10
    happy += cov.schoolPct * 6
    happy += cov.policePct * 6
    happy += cov.firePct * 4
    happy += cov.healthPct * 7
    happy -= cov.unemployment * 25
    happy -= cov.pollution * 12
    happy -= abandonedPct * 18
    happy += (9 - this.taxRate) * 1.8
    happy += fundingMood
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

    this.taxBase = this.population * 0.55 + c.comJobs * 0.7 + c.indJobs * 0.5
    this.lastIncome = this.taxBase * (this.taxRate / 9)
    this.lastExpenses = this.dailyExpenses()
    this.lastNet = this.lastIncome - this.lastExpenses

    if (snap) {
      this.population = this.targetPop
      this.jobs = this.targetJobs
      this.happiness = this.targetHappiness
    }
  }

  expenseBreakdown() {
    const c = this.counts
    const f = this.funding
    return [
      { key: 'roads', label: 'Road maintenance', value: c.roads * 0.7 * (f.roads / 100) },
      { key: 'parks', label: 'Parks & recreation', value: c.parks * 8.5 * (f.parks / 100) },
      { key: 'education', label: 'Schools', value: c.schools * 51 * (f.education / 100) },
      { key: 'safety', label: 'Police & fire', value: (c.police * 40 + c.fire * 45) * (f.safety / 100) },
      { key: 'health', label: 'Hospitals', value: c.hospitals * 68 * (f.health / 100) },
      { key: 'utilities', label: 'Power & water', value: (c.plants * 80 + c.towers * 40) * (f.utilities / 100) },
      { key: 'city', label: 'City hall', value: 25 }
    ]
  }

  dailyExpenses() {
    return this.expenseBreakdown().reduce((sum, row) => sum + row.value, 0)
  }

  update(dt) {
    if (!this.started) return
    const speed = this.speed
    if (speed <= 0) return
    this.time += (dt * speed) / DAY_SECONDS
    let dayChanged = false
    const yearBefore = this.dateInfo().year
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
    if (dayChanged) {
      const yearAfter = this.dateInfo().year
      if (yearAfter !== yearBefore) {
        this.yearly.push({
          year: yearBefore,
          pop: Math.round(this.population),
          money: Math.round(this.money),
          happy: Math.round(this.happiness)
        })
        while (this.yearly.length > 40) this.yearly.shift()
        this.currentYear = yearAfter
        this.recordHistory(true)
        if (this.onNewYear) this.onNewYear(yearAfter)
      }
      this.endOfDay()
    }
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
      this.warn('power', 'The power grid is near capacity. Add a power plant or raise Utilities funding.')
    }
    if (c.towers === 0) {
      this.warn('water', 'No water towers — the city is thirsty.')
    } else if (this.water.cap < need && this.water.used >= this.water.cap * 0.9) {
      this.warn('water', 'Water pressure is dropping. Add a tower or raise Utilities funding.')
    }
    if (this.population > 220 && c.police === 0) {
      this.warn('police', 'Residents are asking for a police station.')
    }
    if (this.population > 260 && c.fire === 0) {
      this.warn('fire', 'No fire station in town — every block is at risk. Open Services.')
    }
    if (this.population > 320 && c.hospitals === 0) {
      this.warn('hospital', 'The nearest hospital is out of town. Residents want healthcare.')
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

  startRandomFire() {
    const candidates = this.city.getZoneBuildings().filter(t =>
      t.building && !t.building.abandoned && !t.building.burning && !t.building.service
    )
    if (!candidates.length) return null
    // Fires in poorly protected blocks are a little more likely.
    const unsafe = candidates.filter(t => !this.hasServiceAt(t, 'fire', SERVICE_RADII.fire))
    const pool = unsafe.length && Math.random() < 0.7 ? unsafe : candidates
    const tile = pool[Math.floor(Math.random() * pool.length)]
    const protectedTile = this.hasServiceAt(tile, 'fire', SERVICE_RADII.fire)
    if (!this.city.startFire(tile, protectedTile ? 9 : 15)) return null
    this.firesStarted++
    this.counts = this.city.getCounts()
    this.refresh(false)
    if (this.onFire) this.onFire(tile)
    this.warn('fire', 'FIRE! Crews are responding. Fire stations reduce the risk of a blaze.')
    return tile
  }

  endOfDay() {
    this.refresh(false)
    this.lastIncome = this.taxBase * (this.taxRate / 9)
    this.lastExpenses = this.dailyExpenses()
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
    const fireChance = clamp(0.011 + this.coverage.pollution * 0.018 + (1 - this.coverage.firePct) * 0.015, 0, 0.055)
    if (this.day > 4 && this.counts.buildings > 12 && !this.counts.fires && Math.random() < fireChance) {
      this.startRandomFire()
    }
    if (this.day % 3 === 0) this.recordHistory(false)
    this.refresh(false)
    this.maybeUpgrade()
    this.checkMilestones()
    if (this.onDay) this.onDay(this)
  }

  recordHistory(force = false) {
    const last = this.history[this.history.length - 1]
    if (!force && last && this.day - last.day < 3) return
    const date = this.dateInfo()
    this.history.push({
      day: this.day,
      year: date.year,
      pop: Math.round(this.population),
      money: Math.round(this.money),
      happy: Math.round(this.happiness)
    })
    while (this.history.length > 80) this.history.shift()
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
    let year = START_YEAR
    let month = START_MONTH
    let day = START_DAY + (this.day - 1)
    while (day > MONTH_DAYS[month]) {
      day -= MONTH_DAYS[month]
      month = (month + 1) % 12
      if (month === 0) year++
    }
    const hours = Math.floor(this.time * 24)
    const minutes = Math.floor((this.time * 24 - hours) * 60)
    return {
      year,
      month,
      monthName: MONTHS[month],
      day,
      hours,
      minutes,
      label: `${MONTHS[month]} ${year}`,
      full: `${MONTHS[month]} ${day}, ${year}`,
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
      approval: Math.round(this.happiness),
      demand: { ...this.demand },
      counts: c,
      power: { ...this.power, pct: this.coverage.powerPct },
      water: { ...this.water, pct: this.coverage.waterPct },
      coverage: { ...this.coverage },
      funding: { ...this.funding },
      income: this.lastIncome,
      expenses: this.lastExpenses,
      net: this.lastNet,
      expensesBreakdown: this.expenseBreakdown(),
      taxBase: this.taxBase || 0,
      date: this.dateInfo(),
      milestone: this.nextMilestone(),
      milestoneIndex: this.milestoneIndex,
      abandonedPct: c.abandoned / need,
      fires: c.fires || 0,
      history: this.history.slice(-40),
      yearly: this.yearly.slice(-20)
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
      speed: this.speed,
      funding: { ...this.funding },
      history: this.history.slice(-80),
      yearly: this.yearly.slice(-40),
      firesStarted: this.firesStarted
    }
  }
}
