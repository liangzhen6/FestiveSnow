// 节日音效：烟花使用 CC0 授权的真实录音（见 AUDIO-LICENSES.md），
// 雪橇铃与低音补充用 Web Audio 实时合成。
// 所有声音按屏幕横向位置做左右声像，靠近哪边就从哪边响。

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const rand = (max, min = 0) => min + Math.random() * (max - min);

const SFX_FILES = {
  boom: new URL('../audio/firework-boom.mp3', import.meta.url).href,
};

export class Sfx {
  constructor(scene, log = null) {
    this.scene = scene;
    this.log = log;
    this.enabled = true;
    this.volume = 0.32;
    this.ctx = null;
    this.master = null;
    this.noise = null;
    this.buffers = {};
    this.loadPromise = null;
    this.lastBoomAt = -1;
    this.boomCount = 0;
    this.boomWindow = 0;
    this.logged = false;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return this.ctx;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      const ctx = new AudioCtx();
      const master = ctx.createGain();
      master.gain.value = this.enabled ? this.volume : 0;
      master.connect(ctx.destination);
      this.ctx = ctx;
      this.master = master;
      this.noise = this.makeNoise(ctx);
      // WebView 允许自动播放时这里会直接 running；被策略拦住时等下一次调用再恢复
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      if (!this.logged) {
        this.logged = true;
        this.log?.(`sfx audio init state=${ctx.state} rate=${ctx.sampleRate}`);
        if (ctx.state === 'suspended') {
          ctx
            .resume()
            .then(() => this.log?.(`sfx audio resumed state=${ctx.state}`))
            .catch(() => {});
        }
      }
      this.loadSamples();
      return ctx;
    } catch (err) {
      if (!this.logged) {
        this.logged = true;
        this.log?.(`sfx audio unavailable: ${(err && err.message) || err}`);
      }
      return null;
    }
  }

  resume() {
    if (!this.enabled) return;
    this.ensure();
  }

  loadSamples() {
    if (this.loadPromise || !this.ctx) return this.loadPromise;
    const ctx = this.ctx;
    if (typeof fetch !== 'function') return null;
    const entries = Object.entries(SFX_FILES);
    let loaded = 0;
    this.loadPromise = Promise.all(
      entries.map(async ([name, url]) => {
        try {
          const res = await fetch(url);
          if (!res.ok) throw new Error(`http ${res.status}`);
          const bytes = await res.arrayBuffer();
          this.buffers[name] = await ctx.decodeAudioData(bytes);
          loaded++;
        } catch (err) {
          this.log?.(`sfx sample failed ${name}: ${(err && err.message) || err}`);
        }
      }),
    ).then(() => {
      this.log?.(`sfx samples loaded ${loaded}/${entries.length}`);
    });
    return this.loadPromise;
  }

  setEnabled(on) {
    this.enabled = on !== false;
    if (!this.master || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(this.enabled ? this.volume : 0, t, 0.05);
  }

  makeNoise(ctx) {
    const len = Math.floor(ctx.sampleRate * 2);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      // 轻微低通，去掉最刺耳的高频毛刺
      last = last * 0.55 + white * 0.45;
      data[i] = last;
    }
    return buf;
  }

  noiseSource() {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    return src;
  }

  // 每个声音单独一条声像总线，避免并发时互相改声像
  bus(pan) {
    const ctx = this.ctx;
    const gain = ctx.createGain();
    gain.gain.value = 1;
    if (ctx.createStereoPanner) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = clamp(pan, -1, 1);
      gain.connect(panner);
      panner.connect(this.master);
    } else {
      gain.connect(this.master);
    }
    return gain;
  }

  // 播放一段已解码的采样；offset / duration 以音频自身秒数为单位
  sample(name, when, opts = {}) {
    const buf = this.buffers[name];
    if (!buf) return false;
    const ctx = this.ctx;
    const {
      pan = 0,
      gain = 1,
      offset = 0,
      duration = null,
      rate = 1,
      fadeIn = 0.006,
      fadeOut = 0.15,
    } = opts;

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;

    const avail = Math.max(0.01, buf.duration - offset);
    const playDur = Math.min(avail, duration == null ? avail : duration);
    const outDur = playDur / rate;
    const fi = Math.min(fadeIn, outDur * 0.25);
    const fo = Math.min(fadeOut, outDur * 0.4);
    const peak = Math.max(0.0002, gain);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(peak, when + Math.max(0.001, fi));
    if (fo > 0.01) {
      g.gain.setValueAtTime(peak, when + Math.max(fi, outDur - fo));
      g.gain.exponentialRampToValueAtTime(0.0001, when + outDur);
    }

    src.connect(g).connect(this.bus(pan));
    src.start(when, offset, playDur);
    src.stop(when + outDur + 0.03);
    return true;
  }

  // pos: 0（屏幕左）~ 1（屏幕右）
  // strength: 0.5 ~ 1.2，礼花弹越大越沉
  boom(pos = 0.5, strength = 1) {
    if (!this.enabled) return;
    const ctx = this.ensure();
    if (!ctx) return;

    const now = ctx.currentTime;
    // 连发时做限流，避免同时爆裂太多把声音削爆
    if (now - this.lastBoomAt < 0.07) return;
    if (now - this.boomWindow > 1) {
      this.boomWindow = now;
      this.boomCount = 0;
    }
    if (this.boomCount >= 6) return;
    this.boomCount++;
    this.lastBoomAt = now;

    const t = now + 0.01;
    const s = clamp(strength, 0.5, 1.2);
    const pan = clamp((pos - 0.5) * 1.6, -1, 1);

    if (
      this.sample('boom', t, {
        pan,
        gain: 0.95 * s,
        offset: 0,
        duration: 1.15,
        fadeOut: 0.3,
        rate: rand(1.04, 0.92),
      })
    ) {
      return;
    }
    this.boomSynth(t, pan, s);
  }

  // ---------- 合成兜底（采样尚未加载或加载失败时使用） ----------

  boomSynth(t, pan, s) {
    const ctx = this.ctx;
    const out = this.bus(pan);

    // 低频「蹦」
    const body = ctx.createOscillator();
    body.type = 'sine';
    body.frequency.setValueAtTime(150 * rand(1.08, 0.9), t);
    body.frequency.exponentialRampToValueAtTime(44, t + 0.5);
    const bodyGain = ctx.createGain();
    bodyGain.gain.setValueAtTime(0.0001, t);
    bodyGain.gain.exponentialRampToValueAtTime(0.5 * s, t + 0.015);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.62);
    body.connect(bodyGain).connect(out);
    body.start(t);
    body.stop(t + 0.65);

    // 爆开的空气噪声
    const burst = this.noiseSource();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(3200, t);
    lp.frequency.exponentialRampToValueAtTime(260, t + 0.4);
    const burstGain = ctx.createGain();
    burstGain.gain.setValueAtTime(0.0001, t);
    burstGain.gain.exponentialRampToValueAtTime(0.28 * s, t + 0.02);
    burstGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.44);
    burst.connect(lp).connect(burstGain).connect(out);
    burst.start(t);
    burst.stop(t + 0.46);
  }

  // ---------- 圣诞老人：雪橇铃（合成） ----------

  // 一串雪橇铃；pan 跟随圣诞老人的位置
  jingle(pan = 0, volume = 1) {
    if (!this.enabled) return;
    const ctx = this.ensure();
    if (!ctx) return;
    const t0 = ctx.currentTime + 0.01;
    const out = this.bus(pan);
    const vol = clamp(volume, 0, 1);
    const strikes = [
      { at: 0, gain: 1, freq: 2360 },
      { at: 0.11, gain: 0.72, freq: 2650 },
      { at: 0.23, gain: 0.95, freq: 2240 },
      { at: 0.37, gain: 0.6, freq: 2480 },
    ];
    for (const s of strikes) {
      this.bell(ctx, out, t0 + s.at, s.freq, s.gain * vol);
    }
  }

  bell(ctx, out, at, freq, gain) {
    if (gain <= 0.001) return;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq * rand(1.02, 0.985), at);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(0.13 * gain, at + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.34);
    osc.connect(g).connect(out);
    osc.start(at);
    osc.stop(at + 0.36);

    // 金属泛音
    const overtone = ctx.createOscillator();
    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(freq * 2.46, at);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.0001, at);
    og.gain.exponentialRampToValueAtTime(0.045 * gain, at + 0.004);
    og.gain.exponentialRampToValueAtTime(0.0001, at + 0.16);
    overtone.connect(og).connect(out);
    overtone.start(at);
    overtone.stop(at + 0.18);

    // 铃舌碰铃壁的细碎声
    const tick = this.noiseSource();
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 3600;
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(0.0001, at);
    tg.gain.exponentialRampToValueAtTime(0.02 * gain, at + 0.003);
    tg.gain.exponentialRampToValueAtTime(0.0001, at + 0.05);
    tick.connect(hp).connect(tg).connect(out);
    tick.start(at);
    tick.stop(at + 0.06);
  }
}
