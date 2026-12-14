// 春节主题：灯笼、春联、横批、中国结、糖葫芦、梅花、福字、烟花、红包
// 窗花、鞭炮等元素预留给后续版本，避免画面过载。

import { Theme } from './theme.js';
import {
  rand, pick, clamp, seeded, coloredGlow, getSprite, roundRect, diamond, starPath,
  FONT_SERIF, TAU,
} from './util.js';

const FW_COLORS = ['#ff5a4a', '#ff8a3d', '#ffd166', '#fff3d6', '#ff3b30', '#ffb3c1'];
const BLOSSOM_TONES = [
  ['#ffc2ce', '#e2556f'],
  ['#ffb0c0', '#d94c67'],
  ['#ffd6dd', '#e86d84'],
];

function drawGlow(ctx, color, x, y, size, alpha) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = alpha;
  ctx.drawImage(coloredGlow(color), x - size / 2, y - size / 2, size, size);
  ctx.restore();
}

export class SpringTheme extends Theme {
  constructor(scene) {
    super(scene);
    this.lanterns = [];
    this.banner = null;
    this.couplets = [];
    this.tanghulu = null;
    this.thDrag = null;
    this.thDown = false;
    this.thJump = 0;
    this.thScare = 0;
    this.plum = null;
    this.plumDrag = null;
    this.plumDown = false;
    this.fu = null;
    this.petals = [];
    this.itemTimer = rand(12, 5);
    this.fw = { rockets: [], particles: [], timer: rand(12, 5), queue: [] };
  }

  get plowColors() {
    return {
      body: '#c8352b', bodyDark: '#982018', trim: '#f2c879', glass: '#3a2730',
      wheel: '#26262e', blade: '#e0563f', bladeEdge: '#ffe2a8', beacon: '#ffb340', accent: 'lantern',
    };
  }

  layout(w, h) {
    super.layout(w, h);
    this.buildBanner();
    this.buildLanterns();
    this.buildCouplets();
    this.buildTanghulu();
    this.buildPlum();
    this.resetPetals();
    this.fw = { rockets: [], particles: [], timer: rand(12, 5), queue: [] };
  }

  // ---------- 布局 ----------

  buildBanner() {
    const w = this.w;
    const bw = clamp(w * 0.175, 220, 300);
    this.banner = { w: bw, h: bw * 0.28, x: w / 2, y: this.insetTop + 18 };
  }

  buildLanterns() {
    const w = this.w;
    const perSide = clamp(Math.round(w / 760), 2, 3);
    const fracs = perSide === 2 ? [0.09, 0.27] : [0.07, 0.19, 0.31];
    this.lanterns = [];
    for (const side of [-1, 1]) {
      for (const f of fracs) {
        const size = rand(46, 28) * clamp(w / 1600, 0.85, 1.12);
        const x = side < 0 ? w * f : w * (1 - f);
        this.lanterns.push({
          x: x + rand(10, -10),
          size,
          hang: rand(size * 2.5 + 46, size * 1.4 + 18),
          phase: rand(TAU),
          speed: rand(0.85, 0.5),
          fu: size > 35,
        });
      }
    }
  }

  buildCouplets() {
    const w = this.w;
    const h = this.h;
    const sw = clamp(w * 0.026, 28, 44);
    const sh = clamp(h * 0.46, 230, 520);
    const y = this.insetTop + 76;
    this.couplets = [
      { x: 10, y, w: sw, h: sh, text: '瑞雪兆丰年' },
      { x: w - 10 - sw, y, w: sw, h: sh, text: '红梅报新春' },
    ];
  }

  buildTanghulu() {
    const w = this.w;
    const x = clamp(w * 0.085, 80, 200);
    const rnd = seeded(41);
    const skewers = [];
    for (const ang of [-0.42, 0.0, 0.38]) {
      const len = 116 + rnd() * 30;
      const haws = 4;
      const hawRadius = 7.6 + rnd() * 1.3;
      skewers.push({
        ang: ang + rand(0.03, -0.03),
        len,
        haws,
        hawRadius,
        phase: rand(TAU),
      });
    }
    skewers.sort((a, b) => a.ang - b.ang);
    this.tanghulu = { x, baseY: null, falling: false, vy: 0, shakeT: 0, skewers };
    this.fu = { x: x + 82, size: 46, tilt: rand(-0.16, -0.06) };
  }

  buildPlum() {
    const rnd = seeded(97);
    const branches = [];
    const blossoms = [];
    const buds = [];

    const grow = (x, y, ang, len, width, depth) => {
      const nx = x + Math.cos(ang) * len;
      const ny = y + Math.sin(ang) * len;
      const mx = (x + nx) / 2 + (rnd() - 0.5) * 12;
      const my = (y + ny) / 2 + (rnd() - 0.5) * 12;
      branches.push({ x1: x, y1: y, cx: mx, cy: my, x2: nx, y2: ny, w: width, snow: rnd() < 0.55 });
      if (depth <= 0) {
        blossoms.push({
          x: nx, y: ny, r: 2.2 + rnd() * 1.8, tone: (rnd() * 3) | 0, phase: rnd() * TAU,
        });
        return;
      }
      const spread = 0.42 + rnd() * 0.3;
      grow(nx, ny, ang - spread, len * (0.6 + rnd() * 0.2), width * 0.64, depth - 1);
      grow(nx, ny, ang + spread * 0.85, len * (0.5 + rnd() * 0.26), width * 0.58, depth - 1);
      if (rnd() < 0.55) buds.push({ x: nx, y: ny, r: 1.6 + rnd() * 1.4 });
    };

    grow(0, 0, -Math.PI * 0.6, 88, 6.6, 3);
    grow(10, 4, -Math.PI * 0.84, 66, 4.6, 3);
    this.plum = { branches, blossoms, buds, x: this.w - 26 };
  }

  resetPetals() {
    const n = Math.round(clamp(this.w / 140, 8, 20));
    this.petals = Array.from({ length: n }, () => ({
      x: rand(this.w),
      y: rand(this.h),
      vy: rand(26, 8),
      sway: rand(22, 8),
      phase: rand(TAU),
      rot: rand(TAU),
      spin: rand(1.2, -1.2),
      size: rand(4.4, 2.4),
    }));
  }

  // ---------- 更新 ----------

  update(dt, t) {
    super.update(dt, t);
    if (!this.enabled) return;

    // 铲雪车开到 Dock 上时，糖葫芦靶子也跳一下
    const snow = this.scene.snow;

    // 红梅枝：可以拖到 Dock / 窗口上，站稳后跟随承接面
    const plum = this.plum;
    if (plum && plum.shakeT > 0) plum.shakeT = Math.max(0, plum.shakeT - dt);
    if (plum && !this.plumDrag) {
      if (plum.falling) {
        const prev = plum.baseY;
        plum.vy = Math.min((plum.vy || 0) + 820 * dt, 400);
        plum.baseY += plum.vy * dt;
        let hit = null;
        for (const s of snow.surfaces) {
          if (!s.contains(plum.x)) continue;
          const top = s.y - s.heightAt(plum.x);
          if (top >= prev - 1 && top <= plum.baseY && (!hit || top < hit.top)) {
            hit = { s, top };
          }
        }
        if (hit) {
          plum.baseY = hit.top + 4;
          plum.surfaceId = hit.s.id;
          plum.offsetX = plum.x - hit.s.x;
          plum.falling = false;
          plum.vy = 0;
        } else if (plum.baseY >= this.h + 10) {
          plum.baseY = this.h + 10;
          plum.surfaceId = null;
          plum.falling = false;
          plum.vy = 0;
        }
      } else if (plum.surfaceId) {
        const host = snow.surfaces.find((it) => it.id === plum.surfaceId);
        if (host) {
          plum.x = clamp(host.x + plum.offsetX, host.x + 30, host.x + host.w - 30);
          plum.baseY = host.y - host.heightAt(plum.x) + 4;
        } else {
          // 承接面消失：往下掉到下一层承接面或地面
          plum.surfaceId = null;
          plum.falling = true;
          plum.vy = 0;
        }
      }
    }

    // 糖葫芦：正在下落时先落到下方第一块承接面；站稳后跟随承接面移动
    const th = this.tanghulu;
    if (th && th.shakeT > 0) th.shakeT = Math.max(0, th.shakeT - dt);
    if (th && !this.thDrag) {
      if (th.falling) {
        const prev = th.baseY;
        th.vy = Math.min((th.vy || 0) + 820 * dt, 400);
        th.baseY += th.vy * dt;
        let hit = null;
        for (const s of snow.surfaces) {
          if (!s.contains(th.x)) continue;
          const top = s.y - s.heightAt(th.x);
          // 只接住从上方穿过的承接面，不会向上吸
          if (top >= prev - 1 && top <= th.baseY && (!hit || top < hit.top)) {
            hit = { s, top };
          }
        }
        if (hit) {
          th.baseY = hit.top + 6;
          th.surfaceId = hit.s.id;
          th.offsetX = th.x - hit.s.x;
          th.falling = false;
          th.vy = 0;
        } else if (th.baseY >= this.h) {
          th.baseY = this.h;
          th.surfaceId = null;
          th.falling = false;
          th.vy = 0;
        }
      } else if (th.surfaceId) {
        const host = snow.surfaces.find((it) => it.id === th.surfaceId);
        if (host) {
          th.x = clamp(host.x + th.offsetX, host.x + 30, host.x + host.w - 30);
          th.baseY = host.y - host.heightAt(th.x) + 6;
        } else {
          // 承接面消失（窗口关闭 / Dock 自动隐藏）：往下掉到下一层承接面或地面
          th.surfaceId = null;
          th.falling = true;
          th.vy = 0;
        }
      }
    }

    this.thJump = Math.max(0, this.thJump - dt * 1.7);
    if (this.thScare > 0) this.thScare -= dt;
    const plows = snow.plows || [];
    if (this.tanghulu && this.thScare <= 0 && !this.thDrag && !this.tanghulu.falling) {
      const host = this.tanghulu.surfaceId
        ? snow.surfaces.find((it) => it.id === this.tanghulu.surfaceId)
        : null;
      for (const pl of plows) {
        if (!host || pl.surface !== host) continue;
        if (Math.abs(pl.x - this.tanghulu.x) < 135 * (pl.scale || 1)) {
          this.thJump = 1;
          this.thScare = 2.4;
          break;
        }
      }
    }

    for (const p of this.petals) {
      p.y += p.vy * dt;
      p.x += Math.sin(t * 0.8 + p.phase) * p.sway * dt - 6 * dt;
      p.rot += p.spin * dt;
      if (p.y > this.h + 20) { p.y = -20; p.x = rand(this.w); }
      if (p.x < -20) p.x = this.w + 20;
    }

    this.itemTimer -= dt;
    if (this.itemTimer <= 0) {
      if (Math.random() < 0.68) this.spawnItem('envelope');
      else {
        const x0 = rand(this.w);
        this.spawnItem('coin', x0, -30);
        this.spawnItem('coin', x0 + rand(26, 12), -50);
      }
      this.itemTimer = rand(20, 9);
    }

    this.updateFireworks(dt, t);
  }

  trigger(kind) {
    if (kind === 'sky') {
      this.fw.queue.push({ delay: 0 }, { delay: 0.55 }, { delay: 1.1 }, { delay: 1.7 });
      return;
    }
    super.trigger(kind);
  }

  updateFireworks(dt, t) {
    const fw = this.fw;
    for (let i = fw.queue.length - 1; i >= 0; i--) {
      fw.queue[i].delay -= dt;
      if (fw.queue[i].delay <= 0) {
        this.launchRocket();
        fw.queue.splice(i, 1);
      }
    }

    fw.timer -= dt;
    if (fw.timer <= 0) {
      fw.timer = rand(42, 18);
      const n = 1 + (Math.random() < 0.5 ? 1 : 0);
      for (let i = 0; i < n; i++) fw.queue.push({ delay: i * rand(0.8, 0.35) });
    }

    for (let i = fw.rockets.length - 1; i >= 0; i--) {
      const r = fw.rockets[i];
      r.y += r.vy * dt;
      r.x += r.vx * dt;
      r.trail -= dt;
      if (r.trail <= 0) {
        r.trail = 0.02;
        fw.particles.push({
          x: r.x, y: r.y, vx: rand(18, -18), vy: rand(30, -10),
          gravity: 60, drag: 1.2, life: rand(0.5, 0.25), maxLife: 0.5,
          size: rand(1.6, 0.9), color: '#ffd88a', twinkle: false,
        });
      }
      if (r.y <= r.targetY) {
        this.explode(r);
        fw.rockets.splice(i, 1);
      }
    }

    for (let i = fw.particles.length - 1; i >= 0; i--) {
      const p = fw.particles[i];
      p.life -= dt;
      if (p.life <= 0) { fw.particles.splice(i, 1); continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += (p.gravity || 0) * dt;
      p.vx *= 1 - (p.drag || 0.5) * dt;
      p.vy *= 1 - (p.drag || 0.5) * dt * 0.5;
    }
  }

  launchRocket(x = rand(this.w * 0.8, this.w * 0.2)) {
    this.fw.rockets.push({
      x,
      y: this.h * 0.92,
      targetY: rand(this.h * 0.36, this.h * 0.12) + this.insetTop,
      vx: rand(18, -18),
      vy: -rand(620, 470),
      trail: 0,
      color: pick(FW_COLORS),
    });
  }

  explode(r) {
    const fw = this.fw;
    const ring = Math.random() < 0.28;
    this.scene.sfx?.boom(r.x / Math.max(1, this.w), ring ? 0.8 : 1);
    const base = r.color;
    const n = 95 + ((Math.random() * 55) | 0);
    for (let i = 0; i < n; i++) {
      const a = ring ? (i / n) * TAU : rand(TAU);
      const speed = ring ? rand(225, 165) : rand(300, 80);
      const color = Math.random() < 0.74 ? base : pick(FW_COLORS);
      const life = rand(2.4, 1.2);
      fw.particles.push({
        x: r.x,
        y: r.y,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        gravity: rand(52, 28),
        drag: rand(0.75, 0.45),
        life,
        maxLife: life,
        size: rand(2.6, 1.0),
        color,
        twinkle: true,
        phase: rand(TAU),
      });
    }
    fw.particles.push({
      x: r.x, y: r.y, vx: 0, vy: 0, gravity: 0, drag: 0,
      life: 0.22, maxLife: 0.22, size: 9, color: '#fff1cf', twinkle: false, flash: true,
    });
  }

  // ---------- 绘制 ----------

  drawSkyBack(ctx, t) {
    if (!this.enabled) return;
    this.drawFireworks(ctx, t);
  }

  drawFireworks(ctx, t) {
    const fw = this.fw;
    if (!fw.rockets.length && !fw.particles.length) return;

    ctx.save();

    // 光晕层
    ctx.globalCompositeOperation = 'lighter';
    for (const r of fw.rockets) {
      ctx.globalAlpha = 0.9;
      ctx.drawImage(coloredGlow('#ffd88a'), r.x - 9, r.y - 9, 18, 18);
      ctx.fillStyle = '#fff3d0';
      ctx.beginPath();
      ctx.arc(r.x, r.y, 1.7, 0, TAU);
      ctx.fill();
    }
    for (const p of fw.particles) {
      const a = clamp(p.life / p.maxLife, 0, 1);
      const glow = coloredGlow(p.color);
      if (p.flash) {
        ctx.globalAlpha = a * 0.4;
        const s = 70 * (1 - a) + 26;
        ctx.drawImage(glow, p.x - s / 2, p.y - s / 2, s, s);
        continue;
      }
      const gs = p.size * (5 + 7 * a);
      ctx.globalAlpha = a * 0.3;
      ctx.drawImage(glow, p.x - gs / 2, p.y - gs / 2, gs, gs);
    }

    // 实体火星：正常混合，浅色窗口上也能看清；带一小段运动拖尾
    ctx.globalCompositeOperation = 'source-over';
    for (const p of fw.particles) {
      if (p.flash) continue;
      const a = clamp(p.life / p.maxLife, 0, 1);
      let alpha = a;
      if (p.twinkle) alpha *= 0.62 + 0.38 * Math.sin(t * 22 + p.phase);
      ctx.globalAlpha = Math.min(1, alpha * 1.15);
      ctx.fillStyle = p.color;
      ctx.strokeStyle = p.color;
      ctx.lineWidth = Math.max(0.8, p.size * 0.7);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p.x - p.vx * 0.045, p.y - p.vy * 0.045);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(0.6, p.size * (0.5 + 0.4 * a)), 0, TAU);
      ctx.fill();
    }

    ctx.restore();
    ctx.globalAlpha = 1;
  }

  drawHanging(ctx, t) {
    // 有独立背景层时，横幅 / 春联 / 灯笼交给背景层画，避免挡住桌面窗口
    if (!this.enabled || this.scene.layered) return;
    this.drawHangingDecor(ctx, t);
  }

  drawBackDecor(ctx, t) {
    if (!this.enabled) return;
    this.drawHangingDecor(ctx, t);
  }

  drawHangingDecor(ctx, t) {
    for (const l of this.lanterns) this.drawLantern(ctx, l, t);
    this.drawBanner(ctx, t);
    for (const c of this.couplets) this.drawCouplet(ctx, c);
    this.drawKnot(ctx, this.banner.x, this.banner.y + this.banner.h + 20, 18, t);
  }

  drawLantern(ctx, l, t) {
    const sway = Math.sin(t * l.speed + l.phase) * 0.05;
    const s = l.size;
    const cy = l.hang + s * 0.72;
    const flick = 0.85 + 0.15 * Math.sin(t * 2.1 + l.phase);

    ctx.save();
    ctx.translate(l.x, 0);
    ctx.rotate(sway);

    // 提绳
    ctx.strokeStyle = 'rgba(112,26,24,0.6)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, l.hang);
    ctx.stroke();

    // 暖光
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.22 * flick;
    ctx.drawImage(coloredGlow('#ff6a3c'), -s * 1.4, cy - s * 1.4, s * 2.8, s * 2.8);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;

    // 顶盖
    ctx.fillStyle = '#e8b94f';
    roundRect(ctx, -s * 0.24, l.hang + s * 0.06, s * 0.48, 5, 1.5);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath();
    ctx.ellipse(0, l.hang + s * 0.05, s * 0.22, 1.6, 0, 0, TAU);
    ctx.fill();

    // 灯身
    const bodyH = s * 1.28;
    const grd = ctx.createLinearGradient(0, cy - bodyH / 2, 0, cy + bodyH / 2);
    grd.addColorStop(0, '#ff6d5a');
    grd.addColorStop(0.42, '#e02a24');
    grd.addColorStop(1, '#9e1015');
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.ellipse(0, cy, s * 0.52, bodyH / 2, 0, 0, TAU);
    ctx.fill();

    // 左侧高光
    ctx.fillStyle = 'rgba(255,214,170,0.18)';
    ctx.beginPath();
    ctx.ellipse(-s * 0.16, cy - s * 0.12, s * 0.22, bodyH * 0.36, 0.12, 0, TAU);
    ctx.fill();

    // 灯笼骨
    ctx.strokeStyle = 'rgba(120,12,16,0.42)';
    ctx.lineWidth = 1;
    for (const k of [-0.26, 0, 0.26]) {
      ctx.beginPath();
      ctx.moveTo(k * s, cy - bodyH * 0.46);
      ctx.quadraticCurveTo(k * s * 1.6, cy, k * s, cy + bodyH * 0.46);
      ctx.stroke();
    }

    // 福
    if (l.fu) {
      ctx.fillStyle = '#f6d27d';
      ctx.font = `700 ${s * 0.42}px ${FONT_SERIF}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(90,0,0,0.4)';
      ctx.shadowBlur = 3;
      ctx.fillText('福', 0, cy + 1);
      ctx.shadowBlur = 0;
    }

    // 底盖
    ctx.fillStyle = '#e8b94f';
    roundRect(ctx, -s * 0.24, cy + bodyH / 2 - 5, s * 0.48, 5, 1.5);
    ctx.fill();

    // 流苏
    ctx.strokeStyle = '#d9a441';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, cy + bodyH / 2);
    ctx.lineTo(0, cy + bodyH / 2 + 6);
    ctx.stroke();
    const tasselLen = s * 0.55;
    const swayT = Math.sin(t * 1.4 + l.phase) * 2.2;
    ctx.strokeStyle = '#e04434';
    ctx.lineWidth = 2;
    for (const dx of [-3, 0, 3]) {
      ctx.beginPath();
      ctx.moveTo(dx * 0.5, cy + bodyH / 2 + 5);
      ctx.quadraticCurveTo(dx + swayT * 0.3, cy + bodyH / 2 + tasselLen * 0.6, dx + swayT, cy + bodyH / 2 + tasselLen);
      ctx.stroke();
    }
    // 金色小坠
    ctx.fillStyle = '#e8b94f';
    ctx.beginPath();
    ctx.arc(0, cy + bodyH / 2 + 5, 2, 0, TAU);
    ctx.fill();

    ctx.restore();
  }

  drawBanner(ctx, t) {
    const b = this.banner;
    const x = b.x - b.w / 2;
    const y = b.y;

    ctx.save();
    // 柔光
    drawGlow(ctx, '#ffb26b', b.x, y + b.h / 2, b.w * 1.5, 0.14);

    // 悬挂绳
    ctx.strokeStyle = 'rgba(110,20,20,0.5)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x + b.w * 0.12, 0);
    ctx.lineTo(x + b.w * 0.12, y);
    ctx.moveTo(x + b.w * 0.88, 0);
    ctx.lineTo(x + b.w * 0.88, y);
    ctx.stroke();

    // 红纸
    const grd = ctx.createLinearGradient(x, y, x, y + b.h);
    grd.addColorStop(0, '#d92c2a');
    grd.addColorStop(1, '#a31316');
    ctx.fillStyle = grd;
    roundRect(ctx, x, y, b.w, b.h, 3);
    ctx.fill();
    ctx.strokeStyle = '#7e0c0e';
    ctx.lineWidth = 2;
    ctx.stroke();

    // 金边
    ctx.strokeStyle = 'rgba(246,210,125,0.85)';
    ctx.lineWidth = 1.2;
    roundRect(ctx, x + 4, y + 4, b.w - 8, b.h - 8, 2);
    ctx.stroke();

    // 字
    const fs = b.h * 0.56;
    ctx.font = `700 ${fs}px ${FONT_SERIF}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const gold = ctx.createLinearGradient(0, y, 0, y + b.h);
    gold.addColorStop(0, '#fff0bd');
    gold.addColorStop(0.55, '#f2cf7e');
    gold.addColorStop(1, '#d9a441');
    ctx.fillStyle = gold;
    ctx.shadowColor = 'rgba(70,0,0,0.45)';
    ctx.shadowBlur = 4;
    const chars = ['恭', '贺', '新', '禧'];
    const step = b.w * 0.185;
    chars.forEach((ch, i) => {
      ctx.fillText(ch, b.x + (i - 1.5) * step, y + b.h * 0.53);
    });
    ctx.shadowBlur = 0;

    // 两端流苏
    ctx.strokeStyle = '#e8b94f';
    for (const px of [x + 8, x + b.w - 8]) {
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(px, y + b.h);
      ctx.lineTo(px, y + b.h + 12);
      ctx.stroke();
      ctx.fillStyle = '#d92c2a';
      ctx.beginPath();
      ctx.ellipse(px, y + b.h + 15, 2.4, 4, 0, 0, TAU);
      ctx.fill();
    }

    // 顶边薄雪
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    roundRect(ctx, x + 2, y - 1.5, b.w - 4, 3.5, 1.75);
    ctx.fill();

    ctx.restore();
  }

  drawCouplet(ctx, c) {
    ctx.save();
    const grd = ctx.createLinearGradient(c.x, 0, c.x + c.w, 0);
    grd.addColorStop(0, '#b3181b');
    grd.addColorStop(0.5, '#d92c2a');
    grd.addColorStop(1, '#a31316');
    ctx.fillStyle = grd;
    roundRect(ctx, c.x, c.y, c.w, c.h, 2.5);
    ctx.fill();
    ctx.strokeStyle = '#7e0c0e';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.strokeStyle = 'rgba(246,210,125,0.55)';
    ctx.lineWidth = 1;
    roundRect(ctx, c.x + 3.5, c.y + 3.5, c.w - 7, c.h - 7, 1.5);
    ctx.stroke();

    // 上下金色菱形压角
    ctx.fillStyle = 'rgba(246,210,125,0.75)';
    diamond(ctx, c.x + c.w / 2, c.y + 10, 6, 6);
    ctx.fill();
    diamond(ctx, c.x + c.w / 2, c.y + c.h - 10, 6, 6);
    ctx.fill();

    const chars = [...c.text];
    const top = c.y + 26;
    const bottom = c.y + c.h - 26;
    const step = (bottom - top) / chars.length;
    const fs = c.w * 0.62;
    ctx.font = `600 ${fs}px ${FONT_SERIF}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const gold = ctx.createLinearGradient(0, c.y, 0, c.y + c.h);
    gold.addColorStop(0, '#ffedb4');
    gold.addColorStop(0.5, '#f2cf7e');
    gold.addColorStop(1, '#d9a441');
    ctx.fillStyle = gold;
    ctx.shadowColor = 'rgba(60,0,0,0.4)';
    ctx.shadowBlur = 2;
    chars.forEach((ch, i) => ctx.fillText(ch, c.x + c.w / 2, top + step * (i + 0.5)));
    ctx.shadowBlur = 0;

    // 顶部薄雪
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    roundRect(ctx, c.x + 1, c.y - 1.5, c.w - 2, 3, 1.5);
    ctx.fill();

    ctx.restore();
  }

  drawKnot(ctx, x, y, s, t) {
    ctx.save();
    ctx.translate(x, y);
    // 挂绳
    ctx.strokeStyle = 'rgba(110,20,20,0.55)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, -s * 2.2);
    ctx.lineTo(0, -s * 0.9);
    ctx.stroke();

    const sway = Math.sin(t * 0.9) * 0.02;
    ctx.rotate(sway);

    // 主结（两个交叠菱形）
    ctx.strokeStyle = '#cf2b26';
    ctx.lineWidth = s * 0.18;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    diamond(ctx, 0, 0, s * 1.7, s * 1.7);
    ctx.stroke();
    diamond(ctx, 0, 0, s * 1.02, s * 1.02);
    ctx.stroke();

    // 四个小环
    ctx.fillStyle = '#a31316';
    for (const [dx, dy] of [[0, -s * 0.86], [s * 0.86, 0], [0, s * 0.86], [-s * 0.86, 0]]) {
      ctx.beginPath();
      ctx.arc(dx, dy, s * 0.13, 0, TAU);
      ctx.fill();
    }

    // 中心金珠
    ctx.fillStyle = '#f2cf7e';
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.2, 0, TAU);
    ctx.fill();

    // 流苏
    ctx.strokeStyle = '#d92c2a';
    ctx.lineWidth = 1.5;
    for (const dx of [-s * 0.18, 0, s * 0.18]) {
      ctx.beginPath();
      ctx.moveTo(dx * 0.6, s * 0.86);
      ctx.quadraticCurveTo(dx, s * 1.4, dx * 1.4, s * 1.85);
      ctx.stroke();
    }
    ctx.restore();
  }

  // ---------- 红梅枝：也可以拖到 Dock / 窗口上 ----------

  plumBaseY() {
    const p = this.plum;
    if (!p) return this.h + 10;
    return p.baseY ?? this.surfaceY(p.x) + 10;
  }

  hitPlum(x, y) {
    if (!this.enabled || !this.plum) return false;
    const baseY = this.plumBaseY();
    const ax = this.plum.x;
    return x > ax - 195 && x < ax + 26 && y > baseY - 220 && y < baseY + 14;
  }

  dropPlum(x, y) {
    const drag = this.plumDrag;
    this.plumDrag = null;
    const p = this.plum;
    if (!p || !drag) return;

    // 点一下：抖一抖树枝，把积雪抖下来
    if (Math.hypot(x - drag.downX, y - drag.downY) < 8) {
      p.x = drag.home.x;
      p.baseY = drag.home.baseY;
      p.surfaceId = drag.home.surfaceId;
      p.offsetX = drag.home.offsetX;
      p.falling = drag.home.falling;
      p.vy = drag.home.vy;
      if (!drag.home.falling) this.tapPlum();
      return;
    }

    p.x = clamp(p.x, 40, this.w - 40);

    const snow = this.scene.snow;
    let below = null;
    for (const s of snow.surfaces) {
      if (!s.contains(p.x)) continue;
      const top = s.y - s.heightAt(p.x);
      if (top < p.baseY - 6) continue; // 不能向上吸附
      if (!below || top < below.top) below = { s, top };
    }

    p.vy = 0;
    if (below && below.top - p.baseY <= 14) {
      p.baseY = below.top + 4;
      p.surfaceId = below.s.id;
      p.offsetX = p.x - below.s.x;
      p.falling = false;
    } else {
      p.surfaceId = null;
      p.falling = true;
    }
  }

  tapPlum() {
    const p = this.plum;
    if (!p) return;
    p.shakeT = 0.5;
    const snow = this.scene.snow;
    const baseY = this.plumBaseY();
    for (const [dx, dy] of [[-34, -118], [-76, -152], [6, -86], [-118, -72]]) {
      snow.burst(p.x + dx, baseY + dy, 2, {
        spread: 34, up: 54, life: [0.4, 1.1], size: [0.9, 2.3],
        kind: 'dot', gravity: 380,
      });
    }
  }

  // ---------- 糖葫芦：拖到 Dock / 窗口上 ----------

  tanghuluBaseY() {
    const th = this.tanghulu;
    return th.baseY ?? this.surfaceY(th.x) + 6;
  }

  hitTanghulu(x, y) {
    if (!this.enabled || !this.tanghulu) return false;
    const baseY = this.tanghuluBaseY();
    return Math.abs(x - this.tanghulu.x) < 56 && y > baseY - 215 && y < baseY + 14;
  }

  pointerOver(x, y) {
    return this.hitPlum(x, y) || this.hitTanghulu(x, y) || super.pointerOver(x, y);
  }

  pointerActive() {
    return !!this.plumDrag || !!this.thDrag || super.pointerActive();
  }

  cancelPointer() {
    if (this.plumDrag && this.plum) {
      const p = this.plum;
      this.plumDrag = null;
      this.plumDown = false;
      this.dropPlum(p.x, this.plumBaseY());
    }
    if (this.thDrag && this.tanghulu) {
      const th = this.tanghulu;
      this.thDrag = null;
      this.thDown = false;
      this.dropTanghulu(th.x, th.baseY ?? this.h);
    }
    super.cancelPointer();
  }

  pointerMove(x, y, now, down) {
    // 红梅枝优先；没点中再交给糖葫芦和地上的小物
    const wasPlumDown = this.plumDown;
    this.plumDown = !!down;
    const plum = this.plum;
    if (this.enabled && plum) {
      if (this.plumDrag) {
        if (down) {
          plum.surfaceId = null;
          plum.x = clamp(x - this.plumDrag.offX, 30, this.w - 30);
          plum.baseY = y - this.plumDrag.offY;
          return true;
        }
        this.dropPlum(x, y);
        return true;
      }
      if (down && !wasPlumDown && this.hitPlum(x, y)) {
        const baseY = this.plumBaseY();
        const home = {
          x: plum.x, baseY: plum.baseY,
          surfaceId: plum.surfaceId, offsetX: plum.offsetX,
          falling: plum.falling, vy: plum.vy,
        };
        plum.baseY = baseY;
        plum.falling = false;
        plum.vy = 0;
        this.plumDrag = { offX: x - plum.x, offY: y - baseY, downX: x, downY: y, home };
        return true;
      }
    }

    const th = this.tanghulu;
    if (!this.enabled || !th) {
      this.thDrag = null;
      this.thDown = !!down;
      return super.pointerMove(x, y, now, down);
    }
    const wasDown = this.thDown;
    this.thDown = !!down;
    if (this.thDrag) {
      if (down) {
        th.surfaceId = null;
        th.x = clamp(x - this.thDrag.offX, 40, this.w - 40);
        th.baseY = y - this.thDrag.offY;
        return true;
      }
      this.dropTanghulu(x, y);
      return true;
    }
    if (down && !wasDown && this.hitTanghulu(x, y)) {
      const baseY = this.tanghuluBaseY();
      const home = {
        x: th.x, baseY,
        surfaceId: th.surfaceId, offsetX: th.offsetX,
        falling: th.falling, vy: th.vy,
      };
      th.baseY = baseY;
      th.falling = false;
      th.vy = 0;
      this.thDrag = { offX: x - th.x, offY: y - baseY, downX: x, downY: y, home };
      return true;
    }
    return super.pointerMove(x, y, now, down);
  }

  // 松手：只能落在下方第一块承接面；离得近就吸附，悬空就往下掉
  dropTanghulu(x, y) {
    const drag = this.thDrag;
    this.thDrag = null;
    const th = this.tanghulu;
    if (!th) return;

    // 按下后几乎没移动 = 点按：抖一摇，把雪抖下来
    if (Math.hypot(x - drag.downX, y - drag.downY) < 8) {
      th.x = drag.home.x;
      th.baseY = drag.home.baseY;
      th.surfaceId = drag.home.surfaceId;
      th.offsetX = drag.home.offsetX;
      th.falling = drag.home.falling;
      th.vy = drag.home.vy;
      if (!drag.home.falling) this.tapTanghulu();
      return;
    }

    th.x = clamp(th.x, 60, this.w - 60);

    const snow = this.scene.snow;
    let below = null;
    for (const s of snow.surfaces) {
      if (!s.contains(th.x)) continue;
      const top = s.y - s.heightAt(th.x);
      if (top < th.baseY - 6) continue; // 在松手位置上方，不能向上吸附
      if (!below || top < below.top) below = { s, top };
    }

    th.vy = 0;
    if (below && below.top - th.baseY <= 14) {
      th.baseY = below.top + 6;
      th.surfaceId = below.s.id;
      th.offsetX = th.x - below.s.x;
      th.falling = false;
    } else {
      th.surfaceId = null;
      th.falling = true; // 掉到下一层窗口 / Dock / 地面
    }
  }

  tapTanghulu() {
    const th = this.tanghulu;
    if (!th) return;
    th.shakeT = 0.42;
    const snow = this.scene.snow;
    const baseY = this.tanghuluBaseY();
    for (const dy of [55, 95, 135]) {
      snow.burst(th.x + rand(24, -24), baseY - dy, 3, {
        spread: 42, up: 62, vyBias: -6, life: [0.45, 1.2],
        size: [1.0, 2.6], kind: 'dot', gravity: 400,
      });
    }
  }

  // ---------- 地面装饰 ----------

  drawGroundDecor(ctx, t) {
    if (!this.enabled) return;
    this.drawPlum(ctx, t);
    this.drawTanghulu(ctx, t);
    this.drawFu(ctx);
  }

  drawTanghulu(ctx, t) {
    const th = this.tanghulu;
    if (!th) return;
    const baseY = this.tanghuluBaseY();
    const cx = th.x;
    const jumpY = Math.sin(clamp(this.thJump, 0, 1) * Math.PI) * 12;

    const sh = th.shakeT > 0
      ? Math.sin((0.42 - th.shakeT) * 42) * 0.13 * (th.shakeT / 0.42)
      : 0;

    ctx.save();
    ctx.translate(cx, baseY - jumpY);
    ctx.rotate(sh);

    // 草靶子（插糖葫芦的稻草束）
    ctx.strokeStyle = '#b98a4f';
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';
    for (let i = 0; i < 13; i++) {
      const u = (i / 12 - 0.5);
      ctx.beginPath();
      ctx.moveTo(u * 12, -30);
      ctx.quadraticCurveTo(u * 24, -48, u * 40, -58 - (i % 3) * 4);
      ctx.stroke();
    }
    for (let i = 0; i < 7; i++) {
      const u = (i / 6 - 0.5);
      ctx.beginPath();
      ctx.moveTo(u * 10, -28);
      ctx.quadraticCurveTo(u * 18, -8, u * 34, 2);
      ctx.stroke();
    }

    // 红色绑带
    ctx.fillStyle = '#c8352b';
    roundRect(ctx, -12, -34, 24, 6, 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    roundRect(ctx, -12, -34, 24, 1.6, 1);
    ctx.fill();

    // 三根糖葫芦
    for (const sk of th.skewers) {
      const dirX = Math.sin(sk.ang);
      const dirY = -Math.cos(sk.ang);
      const ax = 0;
      const ay = -30;
      const bx = ax + dirX * sk.len;
      const by = ay + dirY * sk.len;

      // 竹签
      ctx.strokeStyle = '#d8b077';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(ax, ay - 22);
      ctx.lineTo(bx, by);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(120,80,30,0.35)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(ax, ay - 22);
      ctx.lineTo(bx, by);
      ctx.stroke();

      // 山楂
      const start = 0.4;
      const span = 0.52;
      for (let i = 0; i < sk.haws; i++) {
        const u = start + (i / Math.max(1, sk.haws - 1)) * span;
        const hx = ax + (bx - ax) * u;
        const hy = ay + (by - ay) * u;
        const r = sk.hawRadius;
        const grd = ctx.createRadialGradient(hx - r * 0.35, hy - r * 0.42, r * 0.12, hx, hy, r * 1.08);
        grd.addColorStop(0, '#ff9782');
        grd.addColorStop(0.42, '#f03b2f');
        grd.addColorStop(1, '#960b10');
        ctx.fillStyle = grd;
        ctx.beginPath();
        ctx.arc(hx, hy, r, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(110,12,12,0.35)';
        ctx.lineWidth = 0.8;
        ctx.stroke();

        // 糖壳高光
        ctx.fillStyle = 'rgba(255,255,255,0.8)';
        ctx.beginPath();
        ctx.ellipse(hx - r * 0.32, hy - r * 0.38, r * 0.25, r * 0.16, -0.5, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,240,210,0.35)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(hx, hy, r * 0.72, -2.3, -1.1);
        ctx.stroke();

        // 顶果薄雪
        if (i === sk.haws - 1) {
          ctx.fillStyle = 'rgba(255,255,255,0.7)';
          ctx.beginPath();
          ctx.ellipse(hx + 1, hy - r + 2, r * 0.55, 2.2, -0.2, 0, TAU);
          ctx.fill();
        }
      }
    }

    // 底部雪堆
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath();
    ctx.ellipse(0, 4, 36, 10, 0, Math.PI, 0);
    ctx.fill();

    ctx.restore();
  }

  drawFu(ctx) {
    const f = this.fu;
    if (!f) return;
    const baseY = this.surfaceY(f.x) + 4;
    const s = f.size;

    ctx.save();
    ctx.translate(f.x, baseY - s * 0.52);
    ctx.rotate(f.tilt);

    // 菱形红纸
    const grd = ctx.createLinearGradient(-s / 2, -s / 2, s / 2, s / 2);
    grd.addColorStop(0, '#e33a30');
    grd.addColorStop(1, '#a31316');
    ctx.fillStyle = grd;
    diamond(ctx, 0, 0, s, s);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,220,150,0.85)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    diamond(ctx, 0, 0, s - 8, s - 8);
    ctx.strokeStyle = 'rgba(120,10,10,0.6)';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // 倒福
    ctx.fillStyle = '#f6d27d';
    ctx.font = `700 ${s * 0.52}px ${FONT_SERIF}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.rotate(Math.PI);
    ctx.fillText('福', 0, 1);
    ctx.rotate(-Math.PI);

    // 顶部积雪
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 3.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-s * 0.4, -s * 0.1);
    ctx.lineTo(0, -s * 0.43);
    ctx.lineTo(s * 0.4, -s * 0.1);
    ctx.stroke();

    ctx.restore();
  }

  drawPlum(ctx, t) {
    const p = this.plum;
    if (!p) return;
    const ax = p.x;
    const ay = this.plumBaseY();
    const sh = p.shakeT > 0
      ? Math.sin((0.5 - p.shakeT) * 38) * 0.09 * (p.shakeT / 0.5)
      : 0;

    ctx.save();
    ctx.translate(ax, ay);
    if (sh) ctx.rotate(sh);

    // 枝条
    for (const b of p.branches) {
      ctx.strokeStyle = '#3e241d';
      ctx.lineWidth = b.w;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1);
      ctx.quadraticCurveTo(b.cx, b.cy, b.x2, b.y2);
      ctx.stroke();
    }
    // 枝条高光
    for (const b of p.branches) {
      ctx.strokeStyle = 'rgba(118,76,58,0.55)';
      ctx.lineWidth = Math.max(1, b.w * 0.32);
      ctx.beginPath();
      ctx.moveTo(b.x1 - b.w * 0.16, b.y1 - b.w * 0.2);
      ctx.quadraticCurveTo(b.cx - 1, b.cy - 1, b.x2 - b.w * 0.1, b.y2 - b.w * 0.15);
      ctx.stroke();
    }
    // 枝上积雪
    for (const b of p.branches) {
      if (!b.snow) continue;
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.lineWidth = Math.max(1.2, b.w * 0.42);
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1 - b.w * 0.5);
      ctx.quadraticCurveTo(b.cx, b.cy - b.w * 0.5, b.x2, b.y2 - b.w * 0.45);
      ctx.stroke();
    }

    // 花苞
    for (const b of p.buds) {
      ctx.fillStyle = '#e2556f';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, TAU);
      ctx.fill();
    }

    // 梅花
    for (const b of p.blossoms) this.drawBlossom(ctx, b, t);

    ctx.restore();
  }

  drawBlossom(ctx, b, t) {
    const [light, deep] = BLOSSOM_TONES[b.tone % BLOSSOM_TONES.length];
    const sway = 1 + Math.sin(t * 1.6 + b.phase) * 0.06;
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.scale(sway, sway);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU - Math.PI / 2;
      const px = Math.cos(a) * b.r * 1.05;
      const py = Math.sin(a) * b.r * 1.05;
      ctx.fillStyle = light;
      ctx.beginPath();
      ctx.arc(px, py, b.r * 0.82, 0, TAU);
      ctx.fill();
      ctx.fillStyle = deep;
      ctx.beginPath();
      ctx.arc(px * 0.42, py * 0.42, b.r * 0.4, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = '#f2cf7e';
    ctx.beginPath();
    ctx.arc(0, 0, b.r * 0.34, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // 飘落花瓣（前景）
  drawSkyFront(ctx, t) {
    if (!this.enabled) return;
    ctx.save();
    for (const p of this.petals) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = 'rgba(255,168,185,0.75)';
      ctx.beginPath();
      ctx.ellipse(0, 0, p.size, p.size * 0.52, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  // ---------- 飘落小物 ----------

  itemSize(kind) {
    if (kind === 'envelope') return { w: 22, h: 30 };
    if (kind === 'coin') return { w: 18, h: 18 };
    return { w: 20, h: 20 };
  }

  drawItem(ctx, it, size, t) {
    if (it.kind === 'envelope') this.drawEnvelope(ctx, it, size);
    else if (it.kind === 'coin') this.drawCoin(ctx, it, size, t);
  }

  drawEnvelope(ctx, it, size) {
    const { w, h } = size;
    const grd = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
    grd.addColorStop(0, '#e2372e');
    grd.addColorStop(1, '#a51217');
    ctx.fillStyle = grd;
    roundRect(ctx, -w / 2, -h / 2, w, h, 3);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,226,160,0.5)';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // 金色封口
    ctx.fillStyle = 'rgba(255,214,133,0.9)';
    ctx.beginPath();
    ctx.moveTo(-w / 2, -h / 2);
    ctx.quadraticCurveTo(0, -h * 0.12, w / 2, -h / 2);
    ctx.closePath();
    ctx.fill();

    // 金印
    ctx.fillStyle = '#f4cf7c';
    ctx.beginPath();
    ctx.arc(0, h * 0.06, w * 0.23, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#a51217';
    ctx.font = `700 ${w * 0.3}px ${FONT_SERIF}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('福', 0, h * 0.07);

    // 顶雪
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    roundRect(ctx, -w / 2 + 1, -h / 2 - 1, w - 2, 2.5, 1.2);
    ctx.fill();
  }

  drawCoin(ctx, it, size, t) {
    const r = size.w / 2;
    const spin = it.landed ? 0.5 : 0.22 + 0.78 * Math.abs(Math.cos(t * 2 + it.phase));
    ctx.save();
    ctx.scale(spin, 1);

    const grd = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r);
    grd.addColorStop(0, '#ffe9a8');
    grd.addColorStop(0.55, '#e8b94f');
    grd.addColorStop(1, '#b07d24');

    // 圆币 + 方孔（一次 evenodd 填充，孔洞透出背景）
    const hole = r * 0.34;
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.rect(-hole, -hole, hole * 2, hole * 2);
    ctx.fill('evenodd');
    ctx.strokeStyle = 'rgba(120,80,20,0.5)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(120,80,20,0.45)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.rect(-hole, -hole, hole * 2, hole * 2);
    ctx.stroke();

    // 高光
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.78, -2.6, -1.5);
    ctx.stroke();

    ctx.restore();
  }
}
