export class AudioEngine {
  constructor() {
    this.ctx = null
    this.master = null
    this.muted = false
    this.started = false
    this.lastBuild = 0
    this.padStop = null
  }

  ensure() {
    if (this.ctx) return this.ctx
    const Ctx = window.AudioContext || window.webkitAudioContext
    if (!Ctx) return null
    this.ctx = new Ctx()
    this.master = this.ctx.createGain()
    this.master.gain.value = 0.22
    this.master.connect(this.ctx.destination)
    return this.ctx
  }

  start() {
    const ctx = this.ensure()
    if (!ctx || this.started) return
    this.started = true
    if (ctx.state === 'suspended') ctx.resume()
    this.startAmbience()
  }

  startAmbience() {
    const ctx = this.ctx
    if (!ctx) return
    const bufferSize = ctx.sampleRate * 3
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    let last = 0
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1
      last = (last + 0.015 * white) / 1.015
      data[i] = last * 2.8
    }
    const noise = ctx.createBufferSource()
    noise.buffer = buffer
    noise.loop = true
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 420
    const noiseGain = ctx.createGain()
    noiseGain.gain.value = 0.32
    noise.connect(filter).connect(noiseGain).connect(this.master)
    noise.start()

    const pad = ctx.createGain()
    pad.gain.value = 0.032
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 720
    pad.connect(lp).connect(this.master)
    const freqs = [130.81, 196.0, 261.63]
    const oscs = freqs.map((f, i) => {
      const o = ctx.createOscillator()
      o.type = i === 1 ? 'triangle' : 'sine'
      o.frequency.value = f
      o.detune.value = (i - 1) * 4
      const g = ctx.createGain()
      g.gain.value = i === 0 ? 0.7 : 0.42
      const lfo = ctx.createOscillator()
      const lg = ctx.createGain()
      lfo.frequency.value = 0.045 + i * 0.012
      lg.gain.value = 0.14
      lfo.connect(lg).connect(g.gain)
      o.connect(g).connect(pad)
      o.start()
      lfo.start()
      return { o, lfo }
    })
    this.padStop = () => {
      noise.stop()
      oscs.forEach(({ o, lfo }) => { o.stop(); lfo.stop() })
    }
  }

  toggle() {
    this.muted = !this.muted
    if (this.master) {
      const now = this.ctx.currentTime
      this.master.gain.cancelScheduledValues(now)
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.22, now, 0.08)
    }
    if (!this.muted) this.start()
    return this.muted
  }

  tone(freq, duration = 0.08, type = 'sine', gain = 0.06, delay = 0, slide = 0) {
    const ctx = this.ensure()
    if (!ctx || this.muted) return
    const t = ctx.currentTime + delay
    const o = ctx.createOscillator()
    o.type = type
    o.frequency.setValueAtTime(freq, t)
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t + duration)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(gain, t + 0.012)
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration)
    o.connect(g).connect(this.master)
    o.start(t)
    o.stop(t + duration + 0.02)
  }

  noiseBurst(duration = 0.18, gain = 0.12, freq = 500) {
    const ctx = this.ensure()
    if (!ctx || this.muted) return
    const t = ctx.currentTime
    const len = Math.floor(ctx.sampleRate * duration)
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len)
    const src = ctx.createBufferSource()
    src.buffer = buffer
    const f = ctx.createBiquadFilter()
    f.type = 'lowpass'
    f.frequency.setValueAtTime(freq, t)
    f.frequency.exponentialRampToValueAtTime(120, t + duration)
    const g = ctx.createGain()
    g.gain.value = gain
    src.connect(f).connect(g).connect(this.master)
    src.start(t)
  }

  click() {
    this.tone(760, 0.045, 'triangle', 0.035, 0, -160)
  }

  select() {
    this.tone(520, 0.05, 'triangle', 0.03, 0, 90)
    this.tone(780, 0.06, 'sine', 0.02, 0.03)
  }

  build() {
    const now = performance.now()
    if (now - this.lastBuild < 70) return
    this.lastBuild = now
    this.tone(150, 0.12, 'sine', 0.06, 0, -60)
    this.noiseBurst(0.09, 0.045, 900)
  }

  bulldoze() {
    this.noiseBurst(0.3, 0.14, 700)
    this.tone(90, 0.2, 'sawtooth', 0.035, 0, -40)
  }

  error() {
    this.tone(210, 0.1, 'square', 0.028)
    this.tone(160, 0.14, 'square', 0.022, 0.08)
  }

  success() {
    const notes = [523.25, 659.25, 783.99, 1046.5]
    notes.forEach((f, i) => this.tone(f, 0.16, 'sine', 0.04, i * 0.075))
  }

  alert() {
    this.tone(660, 0.09, 'triangle', 0.03)
    this.tone(520, 0.12, 'triangle', 0.028, 0.1)
  }
}
