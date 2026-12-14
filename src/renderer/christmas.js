// 圣诞主题：彩灯串、双圣诞树、礼物、圣诞老人与驯鹿雪橇

import { Theme } from './theme.js';
import {
  rand, pick, clamp, getSprite, coloredGlow, seeded, roundRect, starPath, TAU,
} from './util.js';

const BULB_COLORS = ['#ffe6a8', '#ffd479', '#ff8f7d', '#9fe0a5', '#9cc9ff', '#fff4d0', '#ffd479', '#ffe6a8'];
const ORNAMENT_COLORS = ['#e44c43', '#f2c14e', '#8fd694', '#cfe8ff', '#ffb37a'];

const TREE_TIERS = [
  { w: 176, apexY: -132, baseY: -12 },
  { w: 136, apexY: -202, baseY: -90 },
  { w: 98, apexY: -258, baseY: -162 },
];
const TREE_STAR_Y = -278;

function qBezier(a, c, b, t) {
  const u = 1 - t;
  return u * u * a + 2 * u * t * c + t * t * b;
}

export class ChristmasTheme extends Theme {
  constructor(scene) {
    super(scene);
    this.garland = null;
    this.bulbs = [];
    this.trees = [];
    this.santa = null;
    this.itemTimer = rand(14, 6);
    this.windowShake = new Map();
    this.treeDrag = null;
    this.treeDown = false;
  }

  get plowColors() {
    return {
      body: '#e8b23a', bodyDark: '#c08a20', trim: '#b3352f', glass: '#2f4b5e',
      wheel: '#26262e', blade: '#f2c15a', bladeEdge: '#fff2c9', beacon: '#ffb340', accent: 'wreath',
    };
  }

  layout(w, h) {
    super.layout(w, h);
    this.buildGarland();
    this.buildTrees();
  }

  buildGarland() {
    const w = this.w;
    const baseY = this.insetTop + 10;
    const swags = Math.max(3, Math.round(w / 300));
    const span = w / swags;
    const sag = clamp(w * 0.011, 10, 20);
    this.garland = { baseY, sag, span, swags };
    this.bulbs = [];
    const steps = Math.max(5, Math.round(span / 27));
    for (let s = 0; s < swags; s++) {
      const x0 = s * span;
      const x1 = x0 + span;
      const cx = (x0 + x1) / 2;
      const cy = baseY + sag * 2;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const x = qBezier(x0, cx, x1, t);
        const y = qBezier(baseY, cy, baseY, t);
        if (i === 0 || i === steps) continue;
        this.bulbs.push({
          x, y,
          color: pick(BULB_COLORS),
          phase: rand(TAU),
          size: rand(4.1, 3.2),
        });
      }
    }
  }

  buildTrees() {
    const h = this.h;
    const w = this.w;
    const treeH = clamp(h * 0.26, 160, 320);
    const marginL = Math.max(w * 0.06, 70);
    const marginR = Math.max(w * 0.06, 70);
    const defs = [
      { x: marginL, scale: treeH / 300, seed: 7, flip: false },
      { x: w - marginR, scale: (treeH * 0.85) / 300, seed: 19, flip: true },
    ];
    this.trees = defs.map((d) => {
      const rnd = seeded(d.seed);
      const ornaments = [];
      for (const tier of TREE_TIERS) {
        const n = 5 + ((rnd() * 3) | 0);
        for (let i = 0; i < n; i++) {
          const ty = tier.apexY + (tier.baseY - tier.apexY) * (0.3 + rnd() * 0.62);
          const halfW = (tier.w / 2) * (1 - (ty - tier.apexY) / (tier.baseY - tier.apexY));
          ornaments.push({
            x: (rnd() * 2 - 1) * halfW * 0.78,
            y: ty,
            r: 2.4 + rnd() * 2.4,
            color: pick(ORNAMENT_COLORS),
            gold: rnd() < 0.3,
          });
        }
      }
      const gifts = [
        { x: -54, y: -4, w: 26, h: 22, color: '#c8433d', ribbon: '#f2cf7e' },
        { x: 34, y: -2, w: 20, h: 18, color: '#2f7a4d', ribbon: '#ffe3a8' },
        { x: -16, y: -1, w: 17, h: 15, color: '#d9a441', ribbon: '#b3352f' },
      ];
      return { ...d, ornaments, gifts, falling: false, vy: 0, shakeT: 0 };
    });
  }

  // ---------- update ----------

  update(dt, t) {
    super.update(dt, t);
    for (const [id, v] of this.windowShake) {
      const nv = v - dt * 2.2;
      if (nv <= 0) this.windowShake.delete(id);
      else this.windowShake.set(id, nv);
    }
    if (!this.enabled) {
      this.santa = null;
      return;
    }

    // 圣诞树：正在下落时落到下方第一块承接面；站稳后跟随承接面移动
    for (const tree of this.trees) {
      if (tree.shakeT > 0) tree.shakeT = Math.max(0, tree.shakeT - dt);
      if (tree.dragging) continue;
      if (tree.falling) {
        const prev = tree.baseY;
        tree.vy = Math.min((tree.vy || 0) + 820 * dt, 400);
        tree.baseY += tree.vy * dt;
        let hit = null;
        for (const s of this.scene.snow.surfaces) {
          if (!s.contains(tree.x)) continue;
          const top = s.y - s.heightAt(tree.x);
          if (top >= prev - 1 && top <= tree.baseY && (!hit || top < hit.top)) {
            hit = { s, top };
          }
        }
        if (hit) {
          tree.baseY = hit.top + 5;
          tree.surfaceId = hit.s.id;
          tree.offsetX = tree.x - hit.s.x;
          tree.falling = false;
          tree.vy = 0;
        } else if (tree.baseY >= this.h) {
          tree.baseY = this.h;
          tree.surfaceId = null;
          tree.falling = false;
          tree.vy = 0;
        }
        continue;
      }
      if (!tree.surfaceId) continue;
      const host = this.scene.snow.surfaces.find((it) => it.id === tree.surfaceId);
      if (host) {
        tree.x = clamp(host.x + tree.offsetX, host.x + 20, host.x + host.w - 20);
        tree.baseY = host.y - host.heightAt(tree.x) + 5;
      } else {
        // 承接面消失（窗口关闭 / Dock 自动隐藏）：往下掉到下一层承接面或地面
        tree.surfaceId = null;
        tree.falling = true;
        tree.vy = 0;
      }
    }

    if (this.forceSky) {
      this.forceSky = false;
      this.startSanta();
    }

    if (this.santa) {
      const s = this.santa;
      s.time += dt;
      s.x += s.dir * s.speed * dt;
      // 飞行途中隔一会儿摇一串雪橇铃，声像跟着位置走
      s.jingleTimer = (s.jingleTimer ?? 1.6) - dt;
      if (s.jingleTimer <= 0) {
        s.jingleTimer = rand(2.6, 1.7);
        this.scene.sfx?.jingle(clamp((s.x / Math.max(1, this.w)) * 2 - 1, -1, 1), 0.85);
      }
      const off = (s.dir > 0 && s.x > this.w + 420) || (s.dir < 0 && s.x < -420);
      s.dropTimer -= dt;
      if (s.dropTimer <= 0 && s.dropped < 9) {
        s.dropTimer = rand(1.5, 0.75);
        s.dropped++;
        // 大部分时候一次撒一个，偶尔连撒两个，让礼物明显多一些
        const n = Math.random() < 0.38 ? 2 : 1;
        for (let i = 0; i < n; i++) {
          this.spawnItem('gift', s.x + s.dir * (-10 + i * 18), s.baseY + 26 + i * 10, {
            vy: rand(70, 40), vx: rand(20, -6) * s.dir,
          });
        }
      }
      if (off || s.time > s.dur) this.santa = null;
    } else {
      this.skyTimer -= dt;
      if (this.skyTimer <= 0) this.startSanta();
    }

    this.itemTimer -= dt;
    if (this.itemTimer <= 0) {
      this.spawnItem('gift');
      this.itemTimer = rand(24, 10);
    }
  }

  startSanta() {
    const dir = Math.random() < 0.5 ? 1 : -1;
    this.santa = {
      dir,
      x: dir > 0 ? -360 : this.w + 360,
      speed: (this.w + 760) / rand(12, 9.5),
      baseY: this.insetTop + rand(150, 84),
      time: 0,
      dur: 14,
      dropTimer: rand(2.4, 1.0),
      dropped: 0,
      jingleTimer: 0.25,
    };
    // dir>0 从左侧进场，所以起手铃在左声道
    this.scene.sfx?.jingle(dir > 0 ? -1 : 1, 0.9);
    this.skyTimer = rand(95, 55);
  }

  // ---------- draw ----------

  drawHanging(ctx, t) {
    if (!this.enabled || !this.garland) return;
    this.drawGarland(ctx, t);
  }

  drawGarland(ctx, t) {
    const { baseY, sag, span, swags } = this.garland;
    ctx.save();

    // 灯线
    ctx.strokeStyle = 'rgba(34,52,42,0.42)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    for (let s = 0; s < swags; s++) {
      const x0 = s * span;
      const x1 = x0 + span;
      ctx.moveTo(x0, baseY);
      ctx.quadraticCurveTo((x0 + x1) / 2, baseY + sag * 2, x1, baseY);
    }
    ctx.stroke();

    // 灯泡与柔光
    const glowCache = new Map();
    for (const b of this.bulbs) {
      const tw = 0.5 + 0.5 * Math.sin(t * 1.5 + b.phase);
      if (!glowCache.has(b.color)) glowCache.set(b.color, coloredGlow(b.color));
      const g = glowCache.get(b.color);
      ctx.globalAlpha = 0.2 + 0.34 * tw;
      const gs = 22 + 10 * tw;
      ctx.drawImage(g, b.x - gs / 2, b.y - gs / 2, gs, gs);

      ctx.globalAlpha = 0.95;
      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.size, 0, TAU);
      ctx.fill();

      ctx.globalAlpha = 0.8;
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath();
      ctx.arc(b.x - b.size * 0.3, b.y - b.size * 0.35, b.size * 0.32, 0, TAU);
      ctx.fill();

      // 灯顶薄雪
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.ellipse(b.x, b.y - b.size - 0.6, b.size * 0.9, 1.1, 0, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  // ---------- 窗口顶边的彩灯串 ----------

  drawWindowDecor(ctx, t) {
    if (!this.enabled) return;
    for (const s of this.scene.snow.surfaces) {
      if (s.kind !== 'window' || s.w < 150) continue;
      this.drawWindowGarland(ctx, s, t);
    }
  }

  drawWindowGarland(ctx, s, t) {
    const shake = this.windowShake.get(s.id) || 0;
    const inset = 12;
    const span = s.w - inset * 2;
    if (span < 50) return;
    const swags = Math.max(2, Math.round(span / 150));
    const step = span / swags;
    const sag = clamp(step * 0.13, 8, 16);
    const baseY = s.y + 4;
    const x0 = s.x + inset;

    ctx.save();
    ctx.strokeStyle = 'rgba(24,44,30,0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < swags; i++) {
      const a = x0 + i * step;
      ctx.moveTo(a, baseY);
      ctx.quadraticCurveTo(a + step / 2, baseY + sag * 2, a + step, baseY);
    }
    ctx.stroke();

    let idx = 0;
    for (let i = 0; i < swags; i++) {
      const a = x0 + i * step;
      for (let k = 0; k < 4; k++) {
        const u = (k + 0.5) / 4;
        const x = a + u * step;
        const y = baseY + 4 * sag * u * (1 - u);
        const tw = 0.55 + 0.45 * Math.sin(t * 1.8 + idx * 0.9);
        const swing = Math.sin(t * 2.5 + idx * 0.7) * (1.1 + shake * 9);
        this.drawWindowBulb(
          ctx, x + swing, y,
          BULB_COLORS[idx % BULB_COLORS.length], tw, 1 + shake * 1.4,
        );
        idx++;
      }
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  drawWindowBulb(ctx, x, y, color, tw, scale = 1) {
    const g = coloredGlow(color);
    const gs = (22 + 9 * tw) * scale;
    ctx.globalAlpha = 0.22 + 0.4 * tw;
    ctx.drawImage(g, x - gs / 2, y - gs / 2 + 3, gs, gs);

    // 金色灯座
    ctx.globalAlpha = 0.92;
    ctx.fillStyle = '#c9a94e';
    ctx.fillRect(x - 1.5, y - 2.6, 3, 2.8);

    // 水滴形灯泡
    const bw = 6.8 * scale;
    const bh = 9.4 * scale;
    ctx.globalAlpha = 0.97;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y + bh * 0.42, bw / 2, bh / 2, 0, 0, TAU);
    ctx.fill();

    ctx.globalAlpha = 0.8;
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.beginPath();
    ctx.ellipse(x - bw * 0.16, y + bh * 0.18, bw * 0.15, bh * 0.2, 0, 0, TAU);
    ctx.fill();

    // 灯顶薄雪
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.ellipse(x, y - 0.4, bw * 0.52, 1.2, 0, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  onSurfaceShake(surface, snowAmount) {
    super.onSurfaceShake(surface, snowAmount);
    this.windowShake.set(surface.id, 1);
    if (surface.kind === 'window' && snowAmount > 4 && Math.random() < 0.65 && this.items.length < 16) {
      const x = surface.x + surface.w * rand(0.75, 0.25);
      this.spawnItem('gift', x, surface.y + 12, {
        vy: rand(70, 30), vx: rand(24, -24),
      });
    }
  }

  // ---------- 圣诞树拖动 ----------

  treeBaseY(tree) {
    return tree.baseY ?? this.surfaceY(tree.x) + 5;
  }

  hitTree(x, y) {
    if (!this.enabled) return null;
    for (const tree of this.trees) {
      const baseY = this.treeBaseY(tree);
      const hw = 104 * tree.scale + 10;
      const top = baseY - 292 * tree.scale;
      if (Math.abs(x - tree.x) <= hw && y >= top && y <= baseY + 14) return tree;
    }
    return null;
  }

  pointerOver(x, y) {
    return !!this.hitTree(x, y) || super.pointerOver(x, y);
  }

  pointerActive() {
    return !!this.treeDrag || super.pointerActive();
  }

  pointerMove(x, y, now, down) {
    const wasDown = this.treeDown;
    this.treeDown = !!down;
    if (this.treeDrag) {
      if (down) {
        const tree = this.treeDrag.tree;
        tree.surfaceId = null;
        tree.x = clamp(x - this.treeDrag.offX, 40, this.w - 40);
        tree.baseY = y - this.treeDrag.offY;
        return true;
      }
      this.dropTree(x, y);
      return true;
    }
    if (down && !wasDown) {
      const tree = this.hitTree(x, y);
      if (tree) {
        const baseY = this.treeBaseY(tree);
        const home = {
          x: tree.x, baseY,
          surfaceId: tree.surfaceId, offsetX: tree.offsetX,
          falling: tree.falling, vy: tree.vy,
        };
        tree.baseY = baseY;
        tree.falling = false;
        tree.vy = 0;
        tree.dragging = true;
        this.treeDrag = { tree, offX: x - tree.x, offY: y - baseY, downX: x, downY: y, home };
        return true;
      }
    }
    return super.pointerMove(x, y, now, down);
  }

  dropTree(x, y) {
    const drag = this.treeDrag;
    this.treeDrag = null;
    const tree = drag?.tree;
    if (!tree) return;
    tree.dragging = false;

    // 按下后几乎没移动 = 点按：抖一抖，把树上的雪抖下来
    if (Math.hypot(x - drag.downX, y - drag.downY) < 8) {
      tree.x = drag.home.x;
      tree.baseY = drag.home.baseY;
      tree.surfaceId = drag.home.surfaceId;
      tree.offsetX = drag.home.offsetX;
      tree.falling = drag.home.falling;
      tree.vy = drag.home.vy;
      if (!drag.home.falling) this.tapTree(tree);
      return;
    }

    tree.x = clamp(tree.x, 50, this.w - 50);

    let below = null;
    for (const s of this.scene.snow.surfaces) {
      if (!s.contains(tree.x)) continue;
      const top = s.y - s.heightAt(tree.x);
      if (top < tree.baseY - 6) continue; // 在松手位置上方，不能向上吸附
      if (!below || top < below.top) below = { s, top };
    }

    tree.vy = 0;
    if (below && below.top - tree.baseY <= 14) {
      tree.baseY = below.top + 5;
      tree.surfaceId = below.s.id;
      tree.offsetX = tree.x - below.s.x;
      tree.falling = false;
    } else {
      tree.surfaceId = null;
      tree.falling = true; // 掉到下一层窗口 / Dock / 地面
    }
  }

  tapTree(tree) {
    tree.shakeT = 0.42;
    const snow = this.scene.snow;
    const baseY = this.treeBaseY(tree);
    for (const dy of [60, 110, 160]) {
      snow.burst(
        tree.x + rand(34, -34) * tree.scale,
        baseY - dy * tree.scale,
        4,
        {
          spread: 55, up: 70, vyBias: -8, life: [0.5, 1.3],
          size: [1.1, 3.0], kind: 'dot', gravity: 420,
        },
      );
    }
  }

  cancelPointer() {
    if (this.treeDrag) {
      const tree = this.treeDrag.tree;
      this.treeDrag = null;
      this.treeDown = false;
      this.dropTree(tree.x, tree.baseY ?? this.h);
    }
    super.cancelPointer();
  }

  drawGroundDecor(ctx, t) {
    if (!this.enabled) return;
    for (const tree of this.trees) this.drawTree(ctx, tree, t);
  }

  drawTree(ctx, tree, t) {
    const baseY = this.treeBaseY(tree);
    const sh = tree.shakeT > 0
      ? Math.sin((0.42 - tree.shakeT) * 42) * 0.13 * (tree.shakeT / 0.42)
      : 0;

    ctx.save();
    ctx.translate(tree.x, baseY);
    ctx.rotate(sh);
    ctx.scale(tree.scale, tree.scale);

    // 暖光
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.16;
    ctx.drawImage(getSprite('glow'), -190, -320, 380, 380);
    ctx.restore();

    // 树干
    ctx.fillStyle = '#5b412e';
    roundRect(ctx, -7, -30, 14, 32, 3);
    ctx.fill();

    // 三层树冠
    const green = ctx.createLinearGradient(0, -280, 0, 10);
    green.addColorStop(0, '#2c6e4b');
    green.addColorStop(0.55, '#1d5338');
    green.addColorStop(1, '#0f3727');

    for (const tier of TREE_TIERS) {
      const { w, apexY, baseY: tb } = tier;
      ctx.beginPath();
      ctx.moveTo(0, apexY);
      ctx.quadraticCurveTo(w * 0.16, apexY + (tb - apexY) * 0.62, w / 2, tb);
      ctx.quadraticCurveTo(0, tb + 9, -w / 2, tb);
      ctx.quadraticCurveTo(-w * 0.16, apexY + (tb - apexY) * 0.62, 0, apexY);
      ctx.closePath();
      ctx.fillStyle = green;
      ctx.fill();
      ctx.strokeStyle = 'rgba(8,30,20,0.28)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // 枝头积雪
      const scallops = Math.max(5, Math.round(w / 20));
      for (let i = 0; i < scallops; i++) {
        const x = -w / 2 + (i + 0.5) * (w / scallops);
        const r = 3 + (i % 3) * 1.6;
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        ctx.beginPath();
        ctx.ellipse(x, tb + 1.5, r, r * 0.62, 0, 0, TAU);
        ctx.fill();
      }
    }

    // 挂饰
    for (const o of tree.ornaments) {
      if (o.gold) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.3 + 0.15 * Math.sin(t * 1.8 + o.x);
        ctx.drawImage(coloredGlow(o.color), o.x - 8, o.y - 8, 16, 16);
        ctx.restore();
      }
      ctx.fillStyle = o.color;
      ctx.beginPath();
      ctx.arc(o.x, o.y, o.r, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.beginPath();
      ctx.arc(o.x - o.r * 0.3, o.y - o.r * 0.35, o.r * 0.28, 0, TAU);
      ctx.fill();
    }

    // 树顶星
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const starPulse = 0.55 + 0.45 * Math.sin(t * 1.4);
    ctx.globalAlpha = 0.32 + 0.2 * starPulse;
    ctx.drawImage(coloredGlow('#ffd873'), -34, TREE_STAR_Y - 34, 68, 68);
    ctx.restore();
    const starGrd = ctx.createLinearGradient(0, TREE_STAR_Y - 14, 0, TREE_STAR_Y + 14);
    starGrd.addColorStop(0, '#fff0b8');
    starGrd.addColorStop(1, '#e8a72b');
    ctx.fillStyle = starGrd;
    starPath(ctx, 0, TREE_STAR_Y, 14, 5.8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(120,80,10,0.35)';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // 树底礼物
    for (const g of tree.gifts) {
      ctx.fillStyle = g.color;
      roundRect(ctx, g.x, g.y - g.h, g.w, g.h, 2.5);
      ctx.fill();
      ctx.fillStyle = g.ribbon;
      ctx.fillRect(g.x + g.w / 2 - 2, g.y - g.h, 4, g.h);
      ctx.fillRect(g.x, g.y - g.h * 0.55, g.w, 3);
      // 盒顶薄雪
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      roundRect(ctx, g.x + 1, g.y - g.h - 1, g.w - 2, 3, 1.5);
      ctx.fill();
    }

    ctx.restore();
  }

  drawSkyFront(ctx, t) {
    if (!this.enabled || !this.santa) return;
    const s = this.santa;
    const bob = Math.sin(t * 3.2) * 5;
    const y = s.baseY + Math.sin(t * 1.1) * 7 + bob;
    ctx.save();
    ctx.translate(s.x, y);
    ctx.scale(s.dir, 1);
    this.drawSantaRig(ctx, t);
    ctx.restore();
  }

  drawSantaRig(ctx, t) {
    // 夜空中的暖光
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.16;
    ctx.drawImage(coloredGlow('#ff9a5a'), -60, -30, 170, 100);
    ctx.restore();

    // 尾迹星光
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 10; i++) {
      const d = i * 34 + ((t * 40) % 34);
      const a = Math.max(0, 1 - i / 10) * 0.25;
      ctx.globalAlpha = a * (0.6 + 0.4 * Math.sin(t * 6 + i));
      const sz = 10 - i * 0.6;
      ctx.drawImage(coloredGlow('#ffe6b0'), -d - sz, -4 - (i % 3) * 4, sz, sz);
    }
    ctx.restore();

    // 雪橇
    ctx.save();
    ctx.translate(0, 0);
    // 滑板
    ctx.strokeStyle = '#e9c46a';
    ctx.lineWidth = 3.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-46, 30);
    ctx.lineTo(44, 30);
    ctx.quadraticCurveTo(56, 30, 58, 20);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,240,200,0.5)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-40, 27); ctx.lineTo(44, 27);
    ctx.stroke();
    // 支架
    ctx.strokeStyle = '#8a5a2b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-30, 28); ctx.lineTo(-26, 10);
    ctx.moveTo(30, 28); ctx.lineTo(26, 10);
    ctx.stroke();

    // 车身
    const body = ctx.createLinearGradient(0, -14, 0, 16);
    body.addColorStop(0, '#d3423a');
    body.addColorStop(1, '#961f1e');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(-44, 10);
    ctx.quadraticCurveTo(-50, -6, -34, -10);
    ctx.lineTo(34, -10);
    ctx.quadraticCurveTo(46, -8, 50, 2);
    ctx.quadraticCurveTo(52, 12, 40, 14);
    ctx.lineTo(-32, 14);
    ctx.quadraticCurveTo(-44, 14, -44, 10);
    ctx.closePath();
    ctx.fill();
    // 车沿
    ctx.strokeStyle = '#f2cf7e';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-40, -7); ctx.lineTo(38, -7);
    ctx.stroke();

    // 圣诞老人
    ctx.save();
    ctx.translate(16, -22);
    // 身后礼物袋
    ctx.fillStyle = '#7c2a25';
    ctx.beginPath();
    ctx.ellipse(-18, 8, 16, 13, -0.3, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#f2cf7e';
    ctx.beginPath();
    ctx.arc(-26, 0, 2.4, 0, TAU);
    ctx.fill();
    // 身体
    ctx.fillStyle = '#c93530';
    roundRect(ctx, -10, -2, 22, 22, 7);
    ctx.fill();
    ctx.fillStyle = '#f7f2e6';
    ctx.fillRect(-10, 11, 22, 4);
    // 头
    ctx.fillStyle = '#f3c79b';
    ctx.beginPath();
    ctx.arc(1, -10, 8, 0, TAU);
    ctx.fill();
    // 胡子
    ctx.fillStyle = '#fbf7ee';
    ctx.beginPath();
    ctx.ellipse(1, -4, 7, 6, 0, 0, TAU);
    ctx.fill();
    // 帽子
    ctx.fillStyle = '#c93530';
    ctx.beginPath();
    ctx.moveTo(-7, -15);
    ctx.quadraticCurveTo(0, -30, 12, -16);
    ctx.quadraticCurveTo(7, -12, -7, -15);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(12, -17, 3.2, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-8, -14); ctx.lineTo(6, -15);
    ctx.stroke();
    // 眼睛
    ctx.fillStyle = '#5a3a2a';
    ctx.beginPath();
    ctx.arc(5, -11, 0.9, 0, TAU);
    ctx.fill();
    ctx.restore();

    // 缰绳
    ctx.strokeStyle = 'rgba(110,40,30,0.85)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(46, 0);
    ctx.quadraticCurveTo(90, -16, 150, -6);
    ctx.stroke();

    // 驯鹿
    const leadIndex = 3;
    for (let i = 0; i < 4; i++) {
      const dx = 150 + i * 54;
      const dy = -6 + Math.sin(t * 7 - i * 0.9) * 2.5;
      this.drawReindeer(ctx, dx, dy, i, t, i === leadIndex);
    }

    // 车头灯
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.5;
    ctx.drawImage(coloredGlow('#ffd27a'), 36, -4, 30, 30);
    ctx.restore();
    ctx.fillStyle = '#ffe7a8';
    ctx.beginPath();
    ctx.arc(42, 3, 2.6, 0, TAU);
    ctx.fill();

    ctx.restore();
  }

  drawReindeer(ctx, x, y, i, t, lead) {
    ctx.save();
    ctx.translate(x, y);
    const gallop = Math.sin(t * 7 - i * 0.9);
    // 身体
    ctx.fillStyle = '#8a5a3c';
    ctx.beginPath();
    ctx.ellipse(0, 0, 18, 9, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#c99a6f';
    ctx.beginPath();
    ctx.ellipse(1, 2.5, 14, 4.5, 0, 0, TAU);
    ctx.fill();
    // 腿
    ctx.strokeStyle = '#6d452c';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    const legs = [[-12, 6, -16 - gallop * 4, 20], [-7, 7, -5 + gallop * 4, 22], [8, 7, 12 - gallop * 3, 21], [13, 6, 17 + gallop * 3, 19]];
    for (const [lx, ly, ex, ey] of legs) {
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      ctx.quadraticCurveTo(lx, ly + 6, ex, ey);
      ctx.stroke();
    }
    // 脖子与头
    ctx.strokeStyle = '#8a5a3c';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(14, -2);
    ctx.quadraticCurveTo(22, -8, 25, -13);
    ctx.stroke();
    ctx.fillStyle = '#8a5a3c';
    ctx.beginPath();
    ctx.ellipse(27, -14, 6, 4, -0.3, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#5a3a24';
    ctx.beginPath();
    ctx.ellipse(32, -14, 3.4, 2.4, -0.15, 0, TAU);
    ctx.fill();
    // 鹿角
    ctx.strokeStyle = '#4f3522';
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(25, -17);
      ctx.quadraticCurveTo(25 + dir * 3, -24, 27 + dir * 6, -27);
      ctx.moveTo(26 + dir * 2, -22);
      ctx.lineTo(23 + dir * 7, -24);
      ctx.stroke();
    }
    // 红鼻头
    if (lead) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.8;
      ctx.drawImage(coloredGlow('#ff3b30'), 29, -18, 12, 12);
      ctx.restore();
      ctx.fillStyle = '#ff3b30';
      ctx.beginPath();
      ctx.arc(35, -13, 2.2, 0, TAU);
      ctx.fill();
    }
    // 铃铛
    ctx.fillStyle = '#f2c14e';
    ctx.beginPath();
    ctx.arc(14, 5, 1.6, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  itemSize(kind) {
    return kind === 'gift' ? { w: 24, h: 22 } : { w: 20, h: 20 };
  }

  drawItem(ctx, it, size, t) {
    if (it.kind !== 'gift') return;
    const { w, h } = size;
    const idx = Math.floor(it.phase * 7) % 4;
    const palettes = [
      ['#c8433d', '#f2cf7e', '#8f2622'],
      ['#2f7a4d', '#ffe3a8', '#174a2c'],
      ['#d9a441', '#b3352f', '#9c6d1e'],
      ['#3b6ea8', '#f4e6bf', '#22456a'],
    ];
    const [box, ribbon, boxDark] = palettes[idx];

    // 盒身
    const grd = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
    grd.addColorStop(0, box);
    grd.addColorStop(1, boxDark);
    ctx.fillStyle = grd;
    roundRect(ctx, -w / 2, -h / 2, w, h, 3);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // 缎带
    ctx.fillStyle = ribbon;
    ctx.fillRect(-2, -h / 2, 4, h);
    ctx.fillRect(-w / 2, -h / 2 + h * 0.32, w, 3);

    // 蝴蝶结
    ctx.strokeStyle = ribbon;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-4, -h / 2);
    ctx.quadraticCurveTo(-10, -h / 2 - 8, -2, -h / 2 - 6);
    ctx.moveTo(4, -h / 2);
    ctx.quadraticCurveTo(10, -h / 2 - 8, 2, -h / 2 - 6);
    ctx.stroke();

    // 顶部薄雪
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    roundRect(ctx, -w / 2 + 1, -h / 2 - 1, w - 2, 3, 1.5);
    ctx.fill();
  }
}
