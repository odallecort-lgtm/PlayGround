import { TOOL_ORDER, TOOLS, MILESTONES, money, clamp } from './config.js'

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
        <span class="tool-label">${tool.name.replace(' plant', '').replace(' tower', '')}</span>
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
      if (/no power|no water|abandoned|none|no road/.test(v)) value.classList.add('bad')
      div.append(label, value)
      this.refs.inspectRows.appendChild(div)
    }
  }

  hideInspect() {
    this.refs.inspect.hidden = true
  }

  openModal(html, { wide = false } = {}) {
    this.refs.modal.className = `modal panel${wide ? ' modal-wide' : ''}`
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
        const projected = this.refs.modal.querySelector('#budget-income')
        if (projected && s) {
          const base = s.population * 0.55 + s.counts.comJobs * 0.7 + s.counts.indJobs * 0.5
          projected.textContent = money(base * (v / 9))
        }
        const net = this.refs.modal.querySelector('#budget-net')
        if (net && s) {
          const base = s.population * 0.55 + s.counts.comJobs * 0.7 + s.counts.indJobs * 0.5
          const inc = base * (v / 9)
          net.textContent = money(inc - s.expenses, true)
          net.className = inc - s.expenses >= 0 ? 'pos' : 'neg'
        }
      }
      tax.addEventListener('input', () => {
        tint()
        this.h.onTaxRate?.(Number(tax.value))
      })
      tint()
    }
  }

  closeModal() {
    if (!this.modalOpen) return
    this.refs.modalRoot.hidden = true
    this.modalOpen = false
    this.refs.modal.innerHTML = ''
    this.h.onModalClose?.()
  }

  openBudget() {
    const s = this.lastStats
    if (!s) return
    const c = s.counts
    const income = s.income
    const expenses = s.expenses
    const net = income - expenses
    const rows = [
      ['Road maintenance', c.roads * 0.12],
      ['Parks', c.parks * 1.5],
      ['Schools', c.schools * 9],
      ['Power plants', c.plants * 14],
      ['Water towers', c.towers * 7],
      ['City hall', 5]
    ]
    this.openModal(`
      <div class="modal-head">
        <div>
          <h2 id="modal-title">City Budget</h2>
          <p>${s.date.label} · Day ${s.day} · Balance the books without emptying the streets.</p>
        </div>
        <button class="modal-close" data-close aria-label="Close"><svg class="icon"><use href="#i-close"/></svg></button>
      </div>
      <div class="budget-hero">
        <div class="budget-tile"><span>Daily income</span><b class="pos" id="budget-income">${money(income)}</b></div>
        <div class="budget-tile"><span>Daily expenses</span><b class="neg">−${money(expenses).replace('$', '$')}</b></div>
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
        <h4>Expenses breakdown</h4>
        ${rows.map(([n, v]) => `<div class="budget-row"><span>${n}</span><b>${money(v)}</b></div>`).join('')}
        <div class="budget-row"><span><b>Total expenses</b></span><b class="neg">${money(expenses)}</b></div>
      </div>
      <div class="modal-actions">
        <button class="btn-ghost" data-close>Done</button>
      </div>
    `)
  }

  openMenu() {
    const hasSave = this.saveAvailable
    this.openModal(`
      <div class="modal-head">
        <div>
          <h2 id="modal-title">City Menu</h2>
          <p>Greenfield is autosaved to this browser. Pick up where you left off.</p>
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
          <svg class="icon"><use href="#i-tree"/></svg>
          <strong>4. Keep them happy</strong>
          <p>Parks and schools raise land value. Low taxes and jobs keep folks around.</p>
        </div>
      </div>
      <div class="key-list">
        <div class="key-row"><span>Pan the camera</span><span class="keys"><span class="kbd">Drag</span><span class="kbd">WASD</span></span></div>
        <div class="key-row"><span>Orbit / rotate</span><span class="keys"><span class="kbd">Right-drag</span><span class="kbd">Q</span><span class="kbd">E</span></span></div>
        <div class="key-row"><span>Zoom</span><span class="keys"><span class="kbd">Scroll</span><span class="kbd">+</span><span class="kbd">−</span></span></div>
        <div class="key-row"><span>Select tools</span><span class="keys"><span class="kbd">1</span>–<span class="kbd">9</span><span class="kbd">0</span></span></div>
        <div class="key-row"><span>Pause / resume</span><span class="keys"><span class="kbd">Space</span></span></div>
        <div class="key-row"><span>Cancel / inspect</span><span class="keys"><span class="kbd">Esc</span></span></div>
        <div class="key-row"><span>Budget</span><span class="keys"><span class="kbd">B</span></span></div>
      </div>
      <div class="help-note" style="margin-top:12px"><b>On touch screens:</b> one finger paints or pans, two fingers pan and pinch to zoom. Tap the minimap to jump around the island.</div>
      <div class="modal-actions"><button class="btn-ghost" data-close>Got it</button></div>
    `)
  }
}
