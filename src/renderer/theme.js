// 主题基类：飘落小物、金色浮尘、天幕事件调度

import { rand, clamp, getSprite, TAU } from './util.js';

export class Theme {
  constructor(scene) {
    this.scene = scene;
    this.items = [];
    this.motes = [];
    this.t = 0;
    this.skyTimer = rand(30, 16);
    this.forceSky = false;
    this.enabled = true;
    // 拖动已落地的小物（礼物盒、红包、福字…）
    this.itemDrag = null;
    this.itemDown = false;
  }

  get w() { return this.scene.w; }
  get h() { return this.scene.h; }
  get insetTop() { return this.scene.insetTop; }
  get plowColors() { return null; }

  layout(w, h) {
    this.spawnMotes();
    this.items = [];
    this.skyTimer = rand(30, 16);
  }

  surfaceY(x) {
    return this.scene.surfaceY(x);
  }

  itemSize() { return { w: 20, h: 20 }; }

  spawnMotes() {
    const n = Math.round(clamp((this.w * this.h) / (1920 * 1080) * 16, 8, 24));
    this.motes = Array.from({ length: n }, () => ({
      x: rand(this.w),
      y: rand(this.h),
      r: rand(2.6, 1.1),
      vy: rand(10, 3),
      sway: rand(16, 4),
      phase: rand(TAU),
      speed: rand(0.9, 0.25),
      gold: Math.random() < 0.55,
    }));
  }

  updateMotes(dt, t) {
    for (const m of this.motes) {
      m.y -= m.vy * dt;
      m.x += Math.sin(t * m.speed + m.phase) * m.sway * dt;
      if (m.y < -20) { m.y = this.h + 20; m.x = rand(this.w); }
      if (m.x < -20) m.x = this.w + 20;
      else if (m.x > this.w + 20) m.x = -20;
    }
  }

  drawMotes(ctx, t, colorWarm = '#ffd9a0') {
    if (!this.enabled) return;
    const warm = getSprite('glow');
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const m of this.motes) {
      const tw = 0.5 + 0.5 * Math.sin(t * 1.3 + m.phase);
      const s = m.r * 6;
      ctx.globalAlpha = 0.06 + 0.13 * tw;
      ctx.drawImage(warm, m.x - s / 2, m.y - s / 2, s, s);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  // ---------- 飘落小物（礼物 / 红包 / 金币 / 福字…） ----------

  spawnItem(kind, x = rand(this.w), y = -40, opts = {}) {
    const { vy = rand(85, 48), vx = rand(14, -14) } = opts;
    this.items.push({
      kind, x, y, vx, vy,
      rot: rand(0.45, -0.45),
      spin: rand(0.7, -0.7),
      phase: rand(TAU),
      scale: rand(1.12, 0.86),
      landed: false,
      age: 0,
    });
  }

  itemHalf(kind) {
    return this.itemSize(kind).h / 2;
  }

  updateItems(dt, t) {
    for (const it of this.items) {
      if (it.dragging) continue;
      if (!it.landed) {
        it.vy = Math.min(it.vy + 55 * dt, 105);
        it.y += it.vy * dt;
        it.x += (it.vx + Math.sin(t * 1.4 + it.phase) * 12) * dt;
        it.rot += it.spin * dt;
        const half = this.itemHalf(it.kind) * it.scale;
        // 落到下方最近的窗口顶面 / Dock 上
        const hit = this.scene.snow.topBelow(it.x, it.y);
        const sy = hit ? hit.top - half + 4 : this.h + half * 2;
        if (hit && it.y >= sy) {
          it.y = sy;
          it.landed = true;
          it.age = 0;
          it.landedRot = it.rot * 0.35;
          it.surfaceId = hit.surface.id;
          hit.surface.add(it.x, 2);
          this.scene.snow.burst(it.x, sy + half - 2, 7, {
            spread: 26, up: 30, life: [0.35, 0.9], size: [1.2, 2.6], kind: 'spark',
          });
        }
      } else {
        it.age += dt;
        // 站稳的小物跟着承接面的积雪高度 / 位置走；承接面消失就重新落下
        if (it.surfaceId) {
          const surf = this.scene.snow.surfaces.find((s) => s.id === it.surfaceId);
          if (surf && surf.contains(it.x)) {
            const half = this.itemHalf(it.kind) * it.scale;
            it.y = surf.y - surf.heightAt(it.x) - half + 4;
          } else {
            it.surfaceId = null;
            it.landed = false;
            it.age = 0;
            it.vy = 12;
            it.vx = rand(14, -14);
          }
        }
      }
    }

    const landed = this.items.filter((i) => i.landed);
    if (landed.length > 10) {
      const oldest = landed[0];
      const idx = this.items.indexOf(oldest);
      if (idx >= 0) this.items.splice(idx, 1);
    }

    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      if (it.dragging) continue;
      if (it.x < -80 || it.x > this.w + 80) this.items.splice(i, 1);
      else if (!it.landed && it.y > this.h + 160) this.items.splice(i, 1);
      else if (it.landed && it.age > 70) this.items.splice(i, 1);
    }
  }

  drawItems(ctx, t) {
    if (!this.enabled) return;
    for (const it of this.items) {
      const size = this.itemSize(it.kind);
      ctx.save();
      ctx.translate(it.x, it.y);
      ctx.rotate(it.landed ? (it.landedRot || 0) : it.rot);
      ctx.scale(it.scale, it.scale);
      if (it.landed) ctx.globalAlpha = clamp(1 - Math.max(0, it.age - 60) / 10, 0, 1);
      this.drawItem(ctx, it, size, t);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  drawItem() {}

  // ---------- 拖动已落地的小物 ----------

  hitItem(x, y) {
    if (!this.enabled) return null;
    let best = null;
    let bestD = Infinity;
    for (const it of this.items) {
      if (!it.landed || it.dragging || it.claimed) continue;
      const size = this.itemSize(it.kind);
      const hw = (size.w / 2) * it.scale + 7;
      const hh = (size.h / 2) * it.scale + 7;
      const dx = Math.abs(x - it.x);
      const dy = Math.abs(y - it.y);
      if (dx <= hw && dy <= hh) {
        const d = dx + dy;
        if (d < bestD) {
          best = it;
          bestD = d;
        }
      }
    }
    return best;
  }

  pointerOver(x, y) {
    return !!this.hitItem(x, y);
  }

  pointerActive() {
    return !!this.itemDrag;
  }

  pointerMove(x, y, now, down) {
    const wasDown = this.itemDown;
    this.itemDown = !!down;
    if (this.itemDrag) {
      if (down) {
        const it = this.itemDrag.item;
        it.x = x - this.itemDrag.offX;
        it.y = y - this.itemDrag.offY;
        return true;
      }
      this.dropItem(x, y);
      return true;
    }
    if (down && !wasDown) {
      const it = this.hitItem(x, y);
      if (it) {
        it.dragging = true;
        it.landed = false;
        this.itemDrag = { item: it, offX: x - it.x, offY: y - it.y };
        return true;
      }
    }
    return false;
  }

  dropItem(x, y) {
    const it = this.itemDrag?.item;
    this.itemDrag = null;
    if (!it) return;
    it.dragging = false;
    const half = this.itemHalf(it.kind) * it.scale;
    let best = null;
    for (const s of this.scene.snow.surfaces) {
      if (!s.contains(it.x)) continue;
      const top = s.y - s.heightAt(it.x);
      const d = Math.abs(top - (it.y + half));
      if (!best || d < best.d) best = { s, top, d };
    }

    // 只有贴近承接面才吸附；否则像雪花一样慢慢飘下去
    if (best && Math.abs(best.top - (it.y + half)) < 32) {
      it.y = best.top - half + 4;
      it.surfaceId = best.s.id;
      best.s.add(it.x, 1.2);
      it.landed = true;
      it.age = 0;
      it.landedRot = it.rot * 0.35;
      return;
    }

    it.landed = false;
    it.surfaceId = null;
    it.age = 0;
    it.vy = Math.min(it.vy + 10, 40);
    it.vx = clamp(it.vx * 0.4, -30, 30);
  }

  cancelPointer() {
    if (!this.itemDrag) return;
    const it = this.itemDrag.item;
    this.dropItem(it.x, it.y);
  }

  // ---------- 钩子 ----------

  trigger(kind) {
    if (kind === 'plow') {
      this.scene.snow.startCleanup?.();
      return;
    }
    if (kind === 'sky') this.forceSky = true;
  }

  update(dt, t) {
    this.t = t;
    this.enabled = this.scene.settings.decorations;
    this.updateMotes(dt, t);
    this.updateItems(dt, t);
  }

  drawSkyBack() {}
  drawHanging() {}
  drawBackDecor() {}
  drawGroundDecor() {}
  drawSkyFront() {}
  drawWindowDecor() {}

  // 窗口被拖动 / 切换桌面：挂在窗口上的小物一起掉下来
  onSurfaceShake(surface, snowAmount) {
    for (const it of this.items) {
      if (!it.landed || it.surfaceId !== surface.id) continue;
      it.landed = false;
      it.claimed = false;
      it.age = 0;
      it.vy = rand(30, 5);
      it.vx = rand(45, -45);
      it.surfaceId = null;
      // 往下挪出承接面，避免下一帧又被同一块窗口接住
      it.y += this.itemHalf(it.kind) * it.scale + 6;
    }
  }

  // ---------- 小人物收礼物 ----------

  // 在同一块承接面上找一颗已落地、还没被别的小人认领的礼物或红包
  findGiftForPet(surface, x, range = 340) {
    if (!this.enabled || !surface) return null;
    let best = null;
    let bestD = Infinity;
    for (const it of this.items) {
      if ((it.kind !== 'gift' && it.kind !== 'envelope') || !it.landed || it.claimed || it.dragging) continue;
      if (it.surfaceId !== surface.id) continue;
      const d = Math.abs(it.x - x);
      if (d > range || d >= bestD) continue;
      best = it;
      bestD = d;
    }
    return best;
  }

  takeItem(it) {
    const i = this.items.indexOf(it);
    if (i >= 0) this.items.splice(i, 1);
    return it;
  }
}
