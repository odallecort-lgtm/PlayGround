import { CITY_NAME, TOOL_ORDER, TOOLS, MILESTONES, FUNDING, money, clamp } from './config.js'

const $ = (sel, root = document) => root.querySelector(sel)
const fmt = (n) => Math.round(n).toLocaleString('en-US')
const pct = (n) => `${Math.round(clamp(n, 0, 1) * 100)}%`

export class UI {
  constructor(handlers) {
    this.h = handlers
    this.currentTool = 'inspect'
    this.lastStats = null
    this.toastHistory = {}
    this.activeToasts = []
    this.saveAvailable = false
    this.modalOpen = false
    this.newspaperOpen = false
    this.taxDraft = 9
    this.refs = {
      start: $('#start-screen'),
      startBtn: $('#btn-start'),
      continueBtn: $('#btn-continue'),
      toolbar: $('#toolbar'),
      toolInfo: $('#tool-info'),
      toolName: $('#tool-info-name'),
      toolCost: $('#tool-info-cost'),
      toolDesc: $('#tool-info-desc'),
      toolIcon: $('#tool-info-icon'),
      toolCancel: $('#tool-cancel'),
      statMoney: $('#stat-money'),
      statMoneyBox: $('#stat-money-box'),
      statPop: $('#stat-pop'),
      statHappy: $('#stat-happy'),
      statJobs: $('#stat-jobs'),
      statPower: $('#stat-power'),
      statPowerCap: $('#stat-power-cap'),
      statWater: $('#stat-water'),
      statWaterCap: $('#stat-water-cap'),
      powerBar: $('#power-bar'),
      waterBar: $('#water-bar'),
      date: $('#date-label'),
      clock: $('#clock'),
      cityName: $('#city-name'),
      emergency: $('#emergency'),
      emergencyText: $('#emergency-text'),
      demand: {
        res: $('#demand-res'),
        com: $('#demand-com'),
        ind: $('#demand-ind')
      },
      goalTitle: $('#goal-title'),
      goalBlurb: $('#goal-blurb'),
      goalBar: $('#goal-bar'),
      goalCount: $('#goal-count'),
      goalReward: $('#goal-reward'),
      goalIndex: $('#goal-index'),
      minimap: $('#minimap'),
      mapCoords: $('#map-coords'),
      toasts: $('#toasts'),
      inspect: $('#inspect-card'),
      inspectRows: $('#inspect-rows'),
      inspectTitle: $('#inspect-title'),
      inspectBadge: $('#inspect-badge'),
      inspectSub: $('#inspect-subtitle'),
      inspectClose: $('#inspect-close'),
      modalRoot: $('#modal-root'),
      modal: $('#modal'),
      modalBackdrop: $('#modal-backdrop'),
      soundBtn: $('#btn-sound'),
      menuBtn: $('#btn-menu'),
      hud: $('#hud'),
      hint: $('#hud-hint')
    }
    this.speedBtns = [...document.querySelectorAll('.speed-btn')]
    this.refs.cityName.textContent = CITY_NAME
    this.buildToolbar()
    this.bind()
    this.updateTool('inspect')
    this.updateGoal(null, 0)
  }

  ready() {
    document.body.classList.remove('booting')
  }

  buildToolbar() {
    let lastGroup = null
    for (const id of TOOL_ORDER) {
      const tool = TOOLS[id]
      if (!tool) continue
      if (lastGroup && tool.group !== lastGroup) {
        const sep = document.createElement('div')
        sep.className = 'tool-sep'
        sep.setAttribute('aria-hidden', 'true')
        this.refs.toolbar.appendChild(sep)
      }
      lastGroup = tool.group
      const btn = document.createElement('button')
      btn.className = `tool${id === 'bulldoze' ? ' is-danger' : ''}`
      btn.dataset.tool = id
      btn.setAttribute('aria-label', `${tool.name}${tool.cost ? `, $${tool.cost}` : ''}`)
      btn.setAttribute('aria-pressed', 'false')
      btn.title = `${tool.name}${tool.cost ? ` — $${tool.cost}` : ''}`
      btn.innerHTML = `
        <svg class="icon"><use href="#i-${tool.icon}"/></svg>
        <span class="tool-label">${tool.name.replace(' plant', '').replace(' tower', '').replace(' station', '')}</span>
        <span class="tool-key">${tool.key}</span>
      `
      btn.addEventListener('click', () => {
        this.h.onSelectTool?.(id)
      })
      btn.addEventListener('mouseenter', () => this.showToolDetails(id))
      btn.addEventListener('mouseleave', () => this.showToolDetails(this.currentTool))
      this.refs.toolbar.appendChild(btn)
    }
    this.toolButtons = [...this.refs.toolbar.querySelectorAll('.tool')]
  }

  bind() {
    this.refs.startBtn.addEventListener('click', () => this.h.onStart?.())
    this.refs.continueBtn.addEventListener('click', () => this.h.onContinue?.())
    this.refs.toolCancel.addEventListener('click', () => this.h.onSelectTool?.('inspect'))
    this.refs.menuBtn.addEventListener('click', () => this.openMenu())
    this.refs.soundBtn.addEventListener('click', () => {
      const muted = this.h.onToggleSound?.()
      this.setMuted(Boolean(muted))
    })
    this.refs.statMoneyBox.addEventListener('click', () => this.openBudget())
    this.refs.inspectClose.addEventListener('click', () => this.hideInspect())
    this.refs.modalBackdrop.addEventListener('click', () => this.closeModal())
    this.refs.modal.addEventListener('click', (e) => {
      if (e.target.closest('[data-close]')) this.closeModal()
    })
    for (const btn of this.speedBtns) {
      btn.addEventListener('click', () => {
        const speed = Number(btn.dataset.speed)
        this.h.onSpeed?.(speed)
      })
    }
    let miniDown = false
    const moveMini = (e) => {
      const rect = this.refs.minimap.getBoundingClientRect()
      const nx = clamp((e.clientX - rect.left) / rect.width, 0, 0.999)
      const nz = clamp((e.clientY - rect.top) / rect.height, 0, 0.999)
      this.h.onMinimap?.(nx, nz)
    }
    this.refs.minimap.addEventListener('pointerdown', (e) => {
      miniDown = true
      this.refs.minimap.setPointerCapture(e.pointerId)
      moveMini(e)
    })
    this.refs.minimap.addEventListener('pointermove', (e) => {
      if (miniDown) moveMini(e)
    })
    this.refs.minimap.addEventListener('pointerup', () => { miniDown = false })
    this.refs.minimap.addEventListener('pointercancel', () => { miniDown = false })

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (this.modalOpen) this.closeModal()
        else this.h.onEscape?.()
      }
    })
  }

  setSaveAvailable(available) {
    this.saveAvailable = available
    this.refs.continueBtn.hidden = !available
  }

  showStart(show) {
    this.refs.start.classList.toggle('is-hidden', !show)
  }

  showToolDetails(id) {
    const tool = TOOLS[id]
    if (!tool) return
    this.refs.toolName.textContent = tool.name
    this.refs.toolCost.textContent = id === 'inspect' ? 'Free'
      : id === 'bulldoze' ? 'Refund 25%'
        : `$${fmt(tool.cost)}`
    this.refs.toolDesc.textContent = tool.desc
    const icon = this.refs.toolIcon.querySelector('svg')
    if (icon) icon.querySelector('use').setAttribute('href', `#i-${tool.icon}`)
  }

  updateTool(id) {
    this.currentTool = id
    for (const btn of this.toolButtons) {
      const active = btn.dataset.tool === id
      btn.classList.toggle('is-active', active)
      btn.setAttribute('aria-pressed', String(active))
    }
    this.showToolDetails(id)
    this.refs.toolInfo.style.opacity = '1'
  }

  setSpeed(speed) {
    for (const btn of this.speedBtns) {
      btn.classList.toggle('is-active', Number(btn.dataset.speed) === speed)
    }
  }

  setMuted(muted) {
    const use = this.refs.soundBtn.querySelector('use')
    if (use) use.setAttribute('href', muted ? '#i-mute' : '#i-sound')
    this.refs.soundBtn.classList.toggle('is-muted', muted)
    this.refs.soundBtn.setAttribute('aria-label', muted ? 'Turn sound on' : 'Turn sound off')
  }

  setText(el, value) {
    if (el && el.textContent !== String(value)) el.textContent = value
  }

  updateStats(s) {
    if (!s) return
    this.lastStats = s
    this.setText(this.refs.statMoney, money(s.money))
    this.refs.statMoneyBox.classList.toggle('is-negative', s.money < 0)
    this.setText(this.refs.statPop, fmt(s.population))
    this.refs.statHappy.innerHTML = `${Math.round(s.happiness)}<small>%</small>`
    this.setText(this.refs.statJobs, fmt(s.jobs))
    this.setText(this.refs.statPower, fmt(s.power.used))
    this.setText(this.refs.statPowerCap, `/${fmt(s.power.cap)}`)
    this.setText(this.refs.statWater, fmt(s.water.used))
    this.setText(this.refs.statWaterCap, `/${fmt(s.water.cap)}`)
    const pw = s.power.cap ? s.power.used / s.power.cap : 0
    const ww = s.water.cap ? s.water.used / s.water.cap : 0
    this.refs.powerBar.style.width = `${clamp(pw, 0, 1) * 100}%`
    this.refs.waterBar.style.width = `${clamp(ww, 0, 1) * 100}%`
    this.refs.powerBar.classList.toggle('is-low', pw < 0.55)
    this.refs.waterBar.classList.toggle('is-low', ww < 0.55)

    this.setText(this.refs.date, s.date.label)
    this.setText(this.refs.clock, s.date.clock)
    this.setSpeed(s.speed)

    for (const [key, el] of Object.entries(this.refs.demand)) {
      const d = s.demand[key] ?? 0
      el.style.width = `${Math.max(2, clamp(d, 0, 1) * 100)}%`
      el.style.opacity = d <= 0.02 ? '0.22' : '1'
    }
    this.updateGoal(s.milestone, s.population, s.milestoneIndex)
    this.updateHudStatus(s)
    this.refs.mapCoords.textContent = `${s.counts.roads} roads · ${s.counts.buildings} buildings`
    const fires = s.fires || 0
    this.refs.emergency.hidden = fires <= 0
    if (fires > 0 && this.refs.emergencyText) {
      this.refs.emergencyText.textContent = fires === 1
        ? 'FIRE CREWS DISPATCHED'
        : `${fires} FIRES — CREWS STRETCHED THIN`
    }
  }

  updateHudStatus(s) {
    const happy = s.happiness
    const happyEl = this.refs.statHappy
    happyEl.classList.toggle('is-bad', happy < 38)
    happyEl.classList.toggle('is-good', happy >= 70)
    this.refs.statMoneyBox.classList.toggle('is-negative', s.money < 0)
  }

  updateGoal(milestone, population, index = 0) {
    if (!milestone) {
      this.setText(this.refs.goalTitle, 'Metropolis')
      this.setText(this.refs.goalBlurb, 'All city goals complete. Keep building your legacy.')
      this.refs.goalBar.style.width = '100%'
      this.setText(this.refs.goalCount, 'Complete')
      this.setText(this.refs.goalReward, 'Every goal achieved')
      this.setText(this.refs.goalIndex, '★')
      return
    }
    this.setText(this.refs.goalIndex, String(index + 1).padStart(2, '0'))
    this.setText(this.refs.goalTitle, milestone.title)
    this.setText(this.refs.goalBlurb, `${milestone.blurb} Reach ${fmt(milestone.pop)} residents.`)
    this.refs.goalBar.style.width = `${clamp(population / milestone.pop, 0, 1) * 100}%`
    this.setText(this.refs.goalCount, `${fmt(population)} / ${fmt(milestone.pop)}`)
    this.setText(this.refs.goalReward, `$${fmt(milestone.reward)} reward`)
  }

  toast(message, kind = 'info', key = null, cooldown = 5500) {
    if (!message) return
    const now = performance.now()
    if (key) {
      if (now - (this.toastHistory[key] || 0) < cooldown) return
      this.toastHistory[key] = now
    }
    const el = document.createElement('div')
    el.className = `toast ${kind}`
    el.innerHTML = `<span class="toast-icon">${kind === 'warn' ? '!' : kind === 'danger' ? '!' : kind === 'success' ? '✓' : 'i'}</span><span class="toast-msg"></span>`
    el.querySelector('.toast-msg').textContent = message
    this.refs.toasts.appendChild(el)
    this.activeToasts.push(el)
    while (this.activeToasts.length > 3) {
      const old = this.activeToasts.shift()
      old.remove()
    }
    setTimeout(() => {
      if (!el.isConnected) return
      el.classList.add('is-out')
      setTimeout(() => {
        el.remove()
        this.activeToasts = this.activeToasts.filter(t => t !== el)
      }, 300)
    }, 4200)
  }

  showInspect(info) {
    if (!info) {
      this.hideInspect()
      return
    }
    this.refs.inspect.hidden = false
    this.refs.inspect.dataset.tone = info.tone || ''
    this.setText(this.refs.inspectBadge, info.badge)
    this.setText(this.refs.inspectTitle, info.title)
    this.setText(this.refs.inspectSub, info.subtitle)
    this.refs.inspectRows.innerHTML = ''
    for (const row of info.rows || []) {
      const div = document.createElement('div')
      div.className = 'inspect-row'
      const label = document.createElement('span')
      label.textContent = row.label
      const value = document.createElement('b')
      value.textContent = row.value
      const v = String(row.value).toLowerCase()
      if (/connected|yes|ready|nearby|complete|^[0-9]+ \/ 3$/.test(v)) value.classList.add('good')
      if (/no power|no water|abandoned|none|no road|fire|burning/.test(v)) value.classList.add('bad')
      div.append(label, value)
      this.refs.inspectRows.appendChild(div)
    }
  }

  hideInspect() {
    this.refs.inspect.hidden = true
  }

  openModal(html, { wide = false, className = 'panel' } = {}) {
    this.refs.modal.className = `modal ${wide ? 'modal-wide' : ''} ${className}`.trim()
    this.refs.modal.innerHTML = html
    this.refs.modalRoot.hidden = false
    this.modalOpen = true
    this.bindModalInputs()
    const focusable = this.refs.modal.querySelector('button, input')
    focusable?.focus({ preventScroll: true })
  }

  bindModalInputs() {
    const tax = this.refs.modal.querySelector('#tax-slider')
    if (tax) {
      const s = this.lastStats
      this.taxDraft = s?.taxRate ?? 9
      const tint = () => {
        const v = Number(tax.value)
        this.taxDraft = v
        tax.style.setProperty('--fill', `${((v - 5) / 10) * 100}%`)
        const label = this.refs.modal.querySelector('#tax-display')
        if (label) label.textContent = `${v}%`
        if (s) this.budgetFigures(s, v)
      }
      tax.addEventListener('input', () => {
        tint()
        this.h.onTaxRate?.(Number(tax.value))
      })
      tint()
    }

    for (const input of this.refs.modal.querySelectorAll('[data-funding]')) {
      const key = input.dataset.funding
      const paint = () => {
        const v = Number(input.value)
        input.style.setProperty('--fill', `${((v - 50) / 80) * 100}%`)
        const label = this.refs.modal.querySelector(`#fund-${key}-val`)
        if (label) label.textContent = `${v}%`
      }
      input.addEventListener('input', () => {
        paint()
        this.h.onFunding?.(key, Number(input.value))
        const fresh = this.h.onGetStats?.() || this.lastStats
        if (fresh) this.budgetFigures(fresh)
      })
      paint()
    }
  }

  budgetFigures(s, rateOverride = null) {
    if (!s) return
    const tax = this.refs.modal.querySelector('#tax-slider')
    const rate = rateOverride ?? (tax ? Number(tax.value) : (s.taxRate ?? 9))
    const income = (s.taxBase || 0) * (rate / 9)
    const expenses = s.expenses || 0
    const net = income - expenses
    const incomeEl = this.refs.modal.querySelector('#budget-income')
    if (incomeEl) incomeEl.textContent = money(income)
    const expensesEl = this.refs.modal.querySelector('#budget-expenses')
    if (expensesEl) expensesEl.textContent = money(expenses)
    const expensesTotal = this.refs.modal.querySelector('#budget-expenses-total')
    if (expensesTotal) expensesTotal.textContent = money(expenses)
    const netEl = this.refs.modal.querySelector('#budget-net')
    if (netEl) {
      netEl.textContent = money(net, true)
      netEl.className = net >= 0 ? 'pos' : 'neg'
    }
    for (const row of s.expensesBreakdown || []) {
      const el = this.refs.modal.querySelector(`#exp-${row.key}`)
      if (el) el.textContent = money(row.value)
    }
  }

  sparkline(rows, key, color = '#5ee6b0') {
    const values = (rows || [])
      .map(r => Number(r[key]))
      .filter(v => Number.isFinite(v))
      .slice(-40)
    if (values.length < 2) {
      return '<div class="trend-empty">The city almanac fills in as the years pass.</div>'
    }
    const w = 100
    const h = 34
    const max = Math.max(...values)
    const min = Math.min(...values)
    const range = max - min || 1
    const pts = values.map((v, i) => {
      const x = (i / (values.length - 1)) * w
      const y = h - 3 - ((v - min) / range) * (h - 7)
      return `${x.toFixed(2)},${y.toFixed(2)}`
    })
    const area = `0,${h} ${pts.join(' ')} ${w},${h}`
    return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">
      <polygon points="${area}" fill="${color}" opacity="0.12"/>
      <polyline points="${pts.join(' ')}" fill="none" stroke="${color}" stroke-width="1.4" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>
    </svg>`
  }

  closeModal() {
    if (!this.modalOpen) return
    const wasNewspaper = this.newspaperOpen
    this.newspaperOpen = false
    this.refs.modalRoot.hidden = true
    this.modalOpen = false
    this.refs.modal.innerHTML = ''
    if (wasNewspaper) this.h.onNewspaperClose?.()
    else this.h.onModalClose?.()
  }

  openBudget() {
    const s = this.lastStats
    if (!s) return
    const c = s.counts
    const expenses = s.expenses
    const net = s.income - expenses
    const rows = s.expensesBreakdown || []
    const hist = s.history || []
    const firstPop = hist.length ? hist[0].pop : s.population
    const delta = Math.round(s.population - firstPop)
    const fundingRows = Object.entries(FUNDING).map(([key, info]) => {
      const value = s.funding?.[key] ?? 100
      return `
        <div class="funding-row">
          <div class="funding-head">
            <span>${info.name}</span>
            <b id="fund-${key}-val">${value}%</b>
          </div>
          <input class="funding-slider" data-funding="${key}" type="range" min="50" max="130" step="5" value="${value}"
            style="--fill:${((value - 50) / 80) * 100}%" aria-label="${info.name} funding">
          <span class="funding-hint">${info.desc}</span>
        </div>`
    }).join('')

    this.openModal(`
      <div class="modal-head">
        <div>
          <h2 id="modal-title">City Budget</h2>
          <p>${CITY_NAME} · ${s.date.full} · Day ${s.day} · Balance the books without emptying the streets.</p>
        </div>
        <button class="modal-close" data-close aria-label="Close"><svg class="icon"><use href="#i-close"/></svg></button>
      </div>
      <div class="budget-hero">
        <div class="budget-tile"><span>Daily income</span><b class="pos" id="budget-income">${money(s.income)}</b></div>
        <div class="budget-tile"><span>Daily expenses</span><b class="neg" id="budget-expenses">${money(expenses)}</b></div>
        <div class="budget-tile"><span>Net / day</span><b class="${net >= 0 ? 'pos' : 'neg'}" id="budget-net">${money(net, true)}</b></div>
      </div>
      <div class="budget-section">
        <h4>Tax rate</h4>
        <div class="tax-control">
          <input id="tax-slider" type="range" min="5" max="15" step="1" value="${s.taxRate}" aria-label="Tax rate">
          <span class="tax-value" id="tax-display">${s.taxRate}%</span>
        </div>
        <div class="budget-row" style="margin-top:6px;border:0;padding-bottom:0">
          <span>Citizens approve of lower taxes. Higher taxes mean more income but lower happiness.</span>
        </div>
      </div>
      <div class="budget-section">
        <h4>Department funding</h4>
        <div class="funding-list">${fundingRows}</div>
      </div>
      <div class="budget-section">
        <h4>Expenses breakdown</h4>
        ${rows.map(row => `<div class="budget-row"><span>${row.label}</span><b id="exp-${row.key}">${money(row.value)}</b></div>`).join('')}
        <div class="budget-row"><span><b>Total expenses</b></span><b class="neg" id="budget-expenses-total">${money(expenses)}</b></div>
      </div>
      <div class="budget-section">
        <h4>Population trend</h4>
        ${this.sparkline(hist, 'pop', '#5ee6b0')}
        <div class="trend-foot">
          <span>Residents: ${fmt(c.resCap)} capacity · ${fmt(c.zonedEmpty)} vacant lots</span>
          <b class="${delta >= 0 ? 'pos' : 'neg'}">${delta >= 0 ? '+' : ''}${fmt(delta)}</b>
        </div>
      </div>
      <div class="modal-actions">
        <button class="btn-ghost" data-close>Done</button>
      </div>
    `)
  }

  openAlmanac() {
    const s = this.lastStats
    this.openNewspaper(s?.date?.year || 2000, s)
  }

  openNewspaper(year, stats) {
    const s = stats || this.lastStats
    if (!s) return
    const c = s.counts
    const pop = Math.round(s.population)
    const previous = (s.yearly || []).slice(-1)[0]
    const firstEdition = !previous
    const before = previous ? previous.pop : pop
    const growth = pop - before
    const growthPct = before ? (growth / before) * 100 : 0
    const cov = s.coverage || {}
    const moneyNow = money(s.money)
    const approval = Math.round(s.happiness)

    let headline = 'A NEW YEAR DAWNS OVER WILLMOTT\'S BAY'
    let deck = 'City hall pledges steady growth and reliable services for the year ahead.'
    if (firstEdition) {
      headline = 'WILLMOTT\'S BAY ENTERS THE NEW MILLENNIUM'
      deck = `A quiet island bay opens the year 2000 with ${fmt(pop)} residents and a skyline full of promise.`
    } else if (growthPct > 18) {
      headline = 'BAY BOOMS AS THE NEW MILLENNIUM SKYLINE SOARS'
      deck = `Cranes crowd the horizon as the population climbs to ${fmt(pop)}.`
    } else if (growthPct > 5) {
      headline = 'GROWTH RETURNS TO WILLMOTT\'S BAY'
      deck = `New neighbourhoods push the population to ${fmt(pop)} residents.`
    } else if (growthPct < -4) {
      headline = 'RESIDENTS PACK UP AS THE CITY SLOWS'
      deck = 'City hall faces questions after a difficult year on the bay.'
    } else if (pop > 900) {
      headline = 'A CITY COMES OF AGE ON THE BAY'
      deck = 'A maturing skyline, a busy port and a growing reputation.'
    }

    const mood = approval >= 70
      ? 'approval is strong'
      : approval >= 45 ? 'the public mood is mixed' : 'residents are restless'
    const direction = growth >= 0 ? 'added' : 'lost'
    const lead = firstEdition
      ? `Willmott's Bay opens ${year} with ${fmt(pop)} residents and ${fmt(s.jobs)} jobs. ${mood.charAt(0).toUpperCase() + mood.slice(1)} at ${approval}%, and the treasury stands at ${moneyNow}. The first edition of the Tribune salutes the mayors, builders and families who made it this far.`
      : `Willmott's Bay closes the books on ${year - 1} with ${fmt(pop)} residents and ${fmt(s.jobs)} jobs. The city ${direction} ${fmt(Math.abs(growth))} people over the year (${growthPct >= 0 ? '+' : ''}${growthPct.toFixed(1)}%), while ${mood} at ${approval}%. The treasury stands at ${moneyNow}.`
    const secondary = `City hall counts ${c.police} police station${c.police === 1 ? '' : 's'}, ${c.fire} fire station${c.fire === 1 ? '' : 's'}, ${c.hospitals} hospital${c.hospitals === 1 ? '' : 's'} and ${c.schools} school${c.schools === 1 ? '' : 's'}. The daily balance is ${money(s.net, true)}. ${c.fires ? `${c.fires} blaze${c.fires === 1 ? ' still smoulders' : 's still smoulder'} across the city.` : 'No major emergencies were reported at press time.'}`

    const quote = approval >= 70
      ? 'We are not just laying roads. We are laying the foundation for the next century.'
      : approval >= 45
        ? 'Every budget is a balancing act. We are listening to every neighbourhood.'
        : 'We know there is work to do. The city will answer with action, not excuses.'

    let forecast = 'The planning office expects demand for homes and shops to hold steady through the spring.'
    if ((cov.powerPct ?? 1) < 0.8 || (cov.waterPct ?? 1) < 0.8) {
      forecast = 'Engineers warn that power and water coverage is slipping. New utilities should be the first item on the council agenda.'
    } else if ((cov.firePct ?? 1) < 0.55) {
      forecast = 'The fire brigade urges new stations before the dry season. Large parts of the city remain outside a protected radius.'
    } else if ((cov.parkPct ?? 0) < 0.3) {
      forecast = 'Readers write to ask for more green space. Parks and schools remain the surest route to higher land values.'
    } else if ((s.demand?.res ?? 0) > 0.5) {
      forecast = 'Demand for housing is rising. Rezone land near roads and keep the utilities running to capture the boom.'
    }

    const chartRows = (s.yearly || []).length >= 2 ? s.yearly : (s.history || [])
    const chartLabel = (s.yearly || []).length >= 2 ? 'POPULATION, YEAR BY YEAR' : 'POPULATION, RECENT REPORTS'

    this.openModal(`
      <div class="paper-top">
        <span class="paper-name">The Willmott&rsquo;s Bay Tribune</span>
        <div class="paper-top-right">
          <span class="paper-price">50&cent;</span>
          <button class="paper-x" data-close aria-label="Close edition">&times;</button>
        </div>
      </div>
      <div class="paper-meta">
        <span>VOL. ${Math.max(1, year - 1999)}</span>
        <span>WILLMOTT'S BAY, JANUARY 1, ${year}</span>
        <span>FINAL EDITION</span>
      </div>
      <h2 class="paper-headline">${headline}</h2>
      <p class="paper-deck">${deck}</p>
      <div class="paper-body">
        <div class="paper-main">
          <p class="paper-lead">${lead}</p>
          <p>${secondary}</p>
          <p class="paper-quote">&ldquo;${quote}&rdquo; <span>&mdash; The Mayor</span></p>
          <p class="paper-small"><b>ABOUT THE CITY:</b> ${CITY_NAME} was founded on a quiet island bay at the turn of the millennium. Its 36-block grid is home to families, shopkeepers and industry alike.</p>
        </div>
        <aside class="paper-side">
          <h4>The year in numbers</h4>
          <div class="paper-stat"><span>Population</span><b>${fmt(pop)}</b></div>
          <div class="paper-stat"><span>Jobs</span><b>${fmt(s.jobs)}</b></div>
          <div class="paper-stat"><span>Approval</span><b>${approval}%</b></div>
          <div class="paper-stat"><span>Treasury</span><b>${moneyNow}</b></div>
          <div class="paper-stat"><span>Net / day</span><b>${money(s.net, true)}</b></div>
          <div class="paper-chart">
            ${this.sparkline(chartRows, 'pop', '#8a2f25')}
            <span>${chartLabel}</span>
          </div>
          <h4>Planning forecast</h4>
          <p class="paper-brief">${forecast}</p>
        </aside>
      </div>
      <div class="paper-foot">
        <span>&ldquo;ALL THE NEWS THAT FITS, WE PRINT.&rdquo;</span>
        <button class="paper-close" data-close>Fold the paper</button>
      </div>
    `, { wide: true, className: 'newspaper' })
    this.newspaperOpen = true
  }

  openMenu() {
    const hasSave = this.saveAvailable
    this.openModal(`
      <div class="modal-head">
        <div>
          <h2 id="modal-title">City Menu</h2>
          <p>${CITY_NAME} is autosaved to this browser. Pick up where you left off.</p>
        </div>
        <button class="modal-close" data-close aria-label="Close"><svg class="icon"><use href="#i-close"/></svg></button>
      </div>
      <div class="menu-list">
        <button class="menu-item" data-action="save">
          <svg class="icon"><use href="#i-save"/></svg>
          <span><strong>Save game</strong><span>Store the current city in this browser</span></span>
        </button>
        <button class="menu-item" data-action="load" ${hasSave ? '' : 'disabled style="opacity:.45"'}>
          <svg class="icon"><use href="#i-folder"/></svg>
          <span><strong>Load game</strong><span>${hasSave ? 'Resume your saved city' : 'No saved city yet'}</span></span>
        </button>
        <button class="menu-item" data-action="almanac">
          <svg class="icon"><use href="#i-newspaper"/></svg>
          <span><strong>City almanac</strong><span>The latest edition of the Willmott&rsquo;s Bay Tribune</span></span>
        </button>
        <button class="menu-item" data-action="help">
          <svg class="icon"><use href="#i-help"/></svg>
          <span><strong>How to play</strong><span>Tools, controls and a few mayor tips</span></span>
        </button>
        <button class="menu-item" data-action="sound">
          <svg class="icon"><use href="#i-sound"/></svg>
          <span><strong>Sound</strong><span>Toggle the city soundscape</span></span>
        </button>
        <button class="menu-item danger" data-action="new">
          <svg class="icon"><use href="#i-refresh"/></svg>
          <span><strong>New city</strong><span>Start fresh on a new island</span></span>
        </button>
      </div>
    `)
    this.refs.modal.querySelectorAll('[data-action]').forEach(btn => {
      btn.addEventListener('click', () => {
        const action = btn.dataset.action
        if (action === 'save') {
          this.h.onSave?.()
          this.closeModal()
        } else if (action === 'load') {
          if (!hasSave) return
          this.h.onLoad?.()
          this.closeModal()
        } else if (action === 'almanac') {
          this.openAlmanac()
        } else if (action === 'help') {
          this.openHelp()
        } else if (action === 'sound') {
          const muted = this.h.onToggleSound?.()
          this.setMuted(Boolean(muted))
          this.closeModal()
        } else if (action === 'new') {
          this.openNewCityConfirm()
        }
      })
    })
  }

  openNewCityConfirm() {
    this.openModal(`
      <div class="modal-head">
        <div>
          <h2 id="modal-title">Start a new city?</h2>
          <p>This will replace the city currently in play. Saved cities are kept until you save again.</p>
        </div>
        <button class="modal-close" data-close aria-label="Close"><svg class="icon"><use href="#i-close"/></svg></button>
      </div>
      <div class="help-note"><b>Heads up:</b> the current unsaved layout, funds and progress will be lost.</div>
      <div class="modal-actions">
        <button class="btn-ghost" data-close>Keep building</button>
        <button class="btn-ghost" data-new-confirm style="border-color:rgba(255,112,97,.4);color:#ffb0a8">Start new city</button>
      </div>
    `)
    this.refs.modal.querySelector('[data-new-confirm]').addEventListener('click', () => {
      this.closeModal()
      this.h.onNewCity?.()
    })
  }

  openHelp() {
    this.openModal(`
      <div class="modal-head">
        <div>
          <h2 id="modal-title">How to play</h2>
          <p>Keep citizens housed, employed and happy while the city grows.</p>
        </div>
        <button class="modal-close" data-close aria-label="Close"><svg class="icon"><use href="#i-close"/></svg></button>
      </div>
      <div class="help-grid">
        <div class="help-card">
          <svg class="icon"><use href="#i-road"/></svg>
          <strong>1. Lay roads</strong>
          <p>Drag to paint roads. Developed lots need a street within two tiles.</p>
        </div>
        <div class="help-card">
          <svg class="icon"><use href="#i-home"/></svg>
          <strong>2. Zone land</strong>
          <p>Paint R, C and I zones beside roads. Buildings appear as demand rises.</p>
        </div>
        <div class="help-card">
          <svg class="icon"><use href="#i-bolt"/></svg>
          <strong>3. Add utilities</strong>
          <p>Power plants and water towers cover a radius. Watch grid capacity.</p>
        </div>
        <div class="help-card">
          <svg class="icon"><use href="#i-shield"/></svg>
          <strong>4. Protect the city</strong>
          <p>Police, fire and hospitals improve safety and health. Fires can break out in unsafe blocks.</p>
        </div>
        <div class="help-card">
          <svg class="icon"><use href="#i-tree"/></svg>
          <strong>5. Keep them happy</strong>
          <p>Parks and schools raise land value. Low taxes and jobs keep folks around.</p>
        </div>
        <div class="help-card">
          <svg class="icon"><use href="#i-newspaper"/></svg>
          <strong>6. Read the news</strong>
          <p>Tune taxes and department funding in the budget. Each January the Tribune reviews your year.</p>
        </div>
      </div>
      <div class="key-list">
        <div class="key-row"><span>Pan the camera</span><span class="keys"><span class="kbd">Drag</span><span class="kbd">WASD</span></span></div>
        <div class="key-row"><span>Orbit / rotate</span><span class="keys"><span class="kbd">Right-drag</span><span class="kbd">Q</span><span class="kbd">E</span></span></div>
        <div class="key-row"><span>Zoom</span><span class="keys"><span class="kbd">Scroll</span><span class="kbd">+</span><span class="kbd">−</span></span></div>
        <div class="key-row"><span>Select tools</span><span class="keys"><span class="kbd">1</span>–<span class="kbd">9</span><span class="kbd">P</span><span class="kbd">F</span><span class="kbd">Y</span><span class="kbd">0</span></span></div>
        <div class="key-row"><span>Pause / resume</span><span class="keys"><span class="kbd">Space</span></span></div>
        <div class="key-row"><span>Budget</span><span class="keys"><span class="kbd">B</span></span></div>
        <div class="key-row"><span>City almanac</span><span class="keys"><span class="kbd">N</span></span></div>
        <div class="key-row"><span>Cancel / inspect</span><span class="keys"><span class="kbd">Esc</span></span></div>
      </div>
      <div class="help-note" style="margin-top:12px"><b>On touch screens:</b> one finger paints or pans, two fingers pan and pinch to zoom. Tap the minimap to jump around the island. <b>Funding</b> below 100% saves money but shrinks service ranges and utility capacity.</div>
      <div class="modal-actions"><button class="btn-ghost" data-close>Got it</button></div>
    `)
  }
}
