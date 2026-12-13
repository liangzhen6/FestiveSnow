// 雪花、窗口/Dock 积雪、雪面闪光与铲雪车（跨主题共用）

import { clamp, rand, getSprite, roundRect, TAU } from './util.js';

const INTENSITY = {
  light: { count: 170, speed: 0.82 },
  medium: { count: 310, speed: 1.0 },
  heavy: { count: 520, speed: 1.18 },
};

// 用前面的窗口矩形裁掉后面窗口顶边的雪条带
function clipSegments(segs, o, topY) {
  if (!o || !Number.isFinite(o.h)) return segs;
  const oy0 = o.y;
  const oy1 = o.y + o.h;
  if (!(oy0 <= topY + 2 && oy1 >= topY - 12)) return segs;
  const x0 = o.x;
  const x1 = o.x + o.w;
  const out = [];
  for (const [a, b] of segs) {
    if (x1 <= a || x0 >= b) { out.push([a, b]); continue; }
    if (x0 > a) out.push([a, Math.min(x0, b)]);
    if (x1 < b) out.push([Math.max(x1, a), b]);
  }
  return out;
}

// 一块可以承接积雪的水平面：窗口标题栏顶边，或 Dock / 任务栏顶面
class Surface {
  constructor(id, kind, x, y, w) {
    this.id = id;
    this.kind = kind;
    this.colW = 4;
    this.x = x;
    this.y = y;
    this.w = w;
    this.cols = 0;
    this.heights = new Float32Array(0);
    this.maxH = kind === 'dock' ? clamp(w * 0.012, 10, 20) : clamp(w * 0.006, 8, 14);
    this.setGeometry(x, y, w, true);
  }

  get x1() { return this.x + this.w; }

  setGeometry(x, y, w, fresh = false) {
    const oldX = this.x;
    const oldW = this.w;
    const oldColW = this.colW;
    const oldHeights = this.heights;

    this.x = x;
    this.y = y;
    this.w = Math.max(4, w);
    this.cols = Math.max(2, Math.ceil(this.w / this.colW));
    this.maxH = this.kind === 'dock' ? clamp(this.w * 0.012, 10, 20) : clamp(this.w * 0.006, 8, 14);

    if (fresh || !oldHeights.length) {
      this.heights = new Float32Array(this.cols);
      return;
    }

    if (Math.abs(w - oldW) < 1.5) {
      // 只是平移（宽度不变）：积雪跟着窗口一起走，保持局部分布
      return;
    }

    // 窗口移动 / 缩放时，把旧积雪按世界坐标重采样到新高度图
    const next = new Float32Array(this.cols);
    for (let i = 0; i < this.cols; i++) {
      const worldX = this.x + (i + 0.5) * this.colW;
      const oi = Math.round((worldX - oldX) / oldColW);
      if (oi >= 0 && oi < oldHeights.length) next[i] = Math.min(this.maxH, oldHeights[oi]);
    }
    this.heights = next;
  }

  contains(x) {
    return x >= this.x - 1 && x <= this.x1 + 1;
  }

  heightAt(x) {
    if (!this.cols) return 0;
    const t = clamp((x - this.x) / this.colW, 0, this.cols - 1);
    const i = Math.floor(t);
    const j = Math.min(this.cols - 1, i + 1);
    const f = t - i;
    return this.heights[i] * (1 - f) + this.heights[j] * f;
  }

  add(x, amount) {
    if (!this.cols) return;
    const j = Math.round(clamp((x - this.x) / this.colW, 1, this.cols - 2));
    const weights = [[-1, 0.18], [0, 0.5], [1, 0.32]];
    for (const [d, w] of weights) {
      const k = j + d;
      if (k >= 0 && k < this.cols) {
        this.heights[k] = Math.min(this.maxH, this.heights[k] + amount * w);
      }
    }
  }

  clear(x0, x1) {
    if (!this.cols) return;
    const a = Math.max(0, Math.floor((Math.min(x0, x1) - this.x) / this.colW));
    const b = Math.min(this.cols - 1, Math.ceil((Math.max(x0, x1) - this.x) / this.colW));
    const n = Math.max(1, b - a);
    for (let i = a; i <= b; i++) {
      const t = (i - a) / n;
      const k = Math.pow(Math.sin(Math.PI * t), 0.6);
      this.heights[i] *= 1 - 0.85 * k;
    }
  }

  average() {
    if (!this.cols) return 0;
    let sum = 0;
    for (let i = 0; i < this.cols; i++) sum += this.heights[i];
    return sum / this.cols;
  }
}

export class Snow {
  constructor(scene) {
    this.scene = scene;
    this.surfaces = [];
    this.dock = null;
    this.display = null;
    this.flakes = [];
    this.particles = [];
    this.plows = [];
    this.plowCooldown = 22;
    this.intensity = 'medium';
    this.speedScale = 1;
    this.countScale = 1;
    this.windValue = 0;

    // 滚雪球与雪人
    this.balls = [];
    this.active = null;
    this.drag = null;
    this.pointerDown = false;
    this.pointer = null;
  }

  setIntensity(name) {
    if (!INTENSITY[name]) name = 'medium';
    const changed = name !== this.intensity;
    this.intensity = name;
    this.speedScale = INTENSITY[name].speed;
    if (changed && this.scene.w) this.reconcileCount();
  }

  reset(w, h) {
    this.surfaces = [];
    this.dock = null;
    this.display = null;
    this.flakes = [];
    this.particles = [];
    this.plows = [];
    this.plowCooldown = 22;
    this.balls = [];
    this.active = null;
    this.drag = null;
    this.pointerDown = false;
    this.pointer = null;
    this.countScale = clamp((w * h) / (1920 * 1080), 0.55, 2.3);
    this.reconcileCount();
    // 初始把雪铺满整个屏幕高度
    for (const f of this.flakes) {
      f.y = rand(this.scene.h, -40);
    }
  }

  // ---------- 承接面 ----------

  applySurfaces(payload, index, trustIndex = false) {
    const displays = payload && Array.isArray(payload.displays) ? payload.displays : [];
    if (!displays.length) return;

    let d = null;
    if (trustIndex && Number.isInteger(index) && displays[index]) {
      // Windows：覆盖层和 surfaces 都按 available_monitors 的顺序生成，索引可信；
      // 不再用 CSS 尺寸二次匹配，避免 DPI 换算误差把副屏配成主屏。
      d = displays[index];
    } else {
      // macOS：CGDisplay 与 tao 的显示器顺序未必一致，仍按尺寸匹配。
      d = displays.find(
        (it) => Math.abs(it.width - this.scene.w) < 12 && Math.abs(it.height - this.scene.h) < 12,
      ) || (Number.isInteger(index) ? displays[index] : null) || displays[0];
    }
    if (!d) return;

    let windows = d.windows || [];
    let dock = d.dock || null;
    this.pointerScale = { x: 1, y: 1 };

    // Windows 上 tao 偶尔把 scale_factor 报成 1，而 WebView2 的实际
    // devicePixelRatio 是 1.37（窗口 1920×1080、CSS 视口 1402×789）。
    // 后端坐标是按 scale_factor 换算的，所以这里再用「CSS 视口 / 后端显示器尺寸」
    // 统一缩放一次；比例接近 1 时不会改变坐标。
    if (trustIndex && d.width > 40 && d.height > 40 && this.scene.w > 100 && this.scene.h > 100) {
      const sx = this.scene.w / d.width;
      const sy = this.scene.h / d.height;
      const map = (r) => ({
        ...r,
        x: r.x * sx,
        // 最大化窗口的 DWM 顶边可能是 -8，雪线会被画到屏幕外；夹到 0。
        y: Math.max(0, r.y * sy),
        w: r.w * sx,
        h: r.h * sy,
      });
      windows = windows.map(map);
      dock = dock ? map(dock) : null;
      d = {
        ...d,
        x: d.x * sx,
        y: d.y * sy,
        width: this.scene.w,
        height: this.scene.h,
        windows,
        dock,
      };
      this.pointerScale = { x: sx, y: sy };
    }

    this.display = d;
    this.unitScale = { ...this.pointerScale };
    return this.syncSurfaces(windows, dock);
  }

  setSurfaces(windows, dockRect) {
    return this.syncSurfaces(windows || [], dockRect || null);
  }

  syncSurfaces(windows, dockRect) {
    const old = new Map(this.surfaces.map((s) => [s.id, s]));
    const next = [];
    let moved = false;

    // 后端按「前 → 后」给出窗口顺序；用前面的窗口矩形裁剪后面窗口的雪条带，
    // 避免被完全遮住的标题栏还在前面窗口上画出一条悬空的雪线。
    const occluders = [];
    if (dockRect) occluders.push(dockRect);

    for (const r of windows) {
      let segs = [[r.x, r.x + r.w]];
      for (const o of occluders) segs = clipSegments(segs, o, r.y);

      if (r.pile !== false) {
        segs.forEach(([a, b], i) => {
          if (b - a < 50) return;
          const id = segs.length > 1 ? `${r.id}#${i}` : r.id;
          const prev = old.get(id);
          if (prev && prev.kind === 'window') {
            const dx = a - prev.x;
            const dy = r.y - prev.y;
            const dw = b - a - prev.w;
            if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5 || Math.abs(dw) > 0.5) moved = true;
            // 窗口被拖动 / 缩放：抖落上面的积雪、雪球与礼物
            if (Math.hypot(dx, dy) > 6) this.releaseSurface(prev);
            prev.setGeometry(a, r.y, b - a);
            // 小人物紧贴窗口一起移动
            if (Math.abs(dx) > 0.01) this.scene.pets?.onPlatformMoved?.(prev, dx);
            next.push(prev);
          } else {
            moved = true;
            next.push(new Surface(id, 'window', a, r.y, b - a));
          }
        });
      }

      occluders.push(r);
    }

    // 切换桌面 / 关闭窗口：旧雪面整体抖落
    for (const s of this.surfaces) {
      if (s.kind === 'window' && !next.includes(s)) {
        moved = true;
        this.releaseSurface(s);
      }
    }

    let dock = null;
    if (dockRect) {
      if (this.dock) {
        // Dock 会随图标放大而轻微变形，这里只平滑跟随，不抖雪
        const dx = dockRect.x - this.dock.x;
        const dw = dockRect.w - this.dock.w;
        if (Math.abs(dx) > 0.5 || Math.abs(dw) > 0.5) moved = true;
        this.dock.setGeometry(dockRect.x, dockRect.y, dockRect.w);
        if (Math.abs(dx) > 0.01) this.scene.pets?.onPlatformMoved?.(this.dock, dx);
        dock = this.dock;
      } else {
        moved = true;
        dock = new Surface('dock', 'dock', dockRect.x, dockRect.y, dockRect.w);
      }
      next.push(dock);
    } else if (this.dock) {
      moved = true;
      this.releaseSurface(this.dock);
    }
    this.surfaces = next;
    this.dock = dock;
    // 承接面消失（窗口关闭 / 切换桌面）时，收掉停在上面的铲雪车
    this.plows = this.plows.filter((pl) => next.includes(pl.surface));
    return moved;
  }

  // 把一块雪面上的积雪、雪球和落在上面的礼物抖下来
  releaseSurface(s) {
    if (!s || !s.cols) return;
    let total = 0;
    for (let i = 0; i < s.cols; i++) total += s.heights[i];
    if (total > 0.5) {
      let spawned = 0;
      for (let i = 0; i < s.cols && spawned < 34; i++) {
        const h = s.heights[i];
        if (h < 0.4) continue;
        const x = s.x + (i + 0.5) * s.colW;
        this.particles.push({
          x: x + rand(4, -4),
          y: s.y - h,
          vx: rand(85, -85),
          vy: rand(-30, -120),
          gravity: 420,
          life: rand(1.8, 0.9),
          maxLife: 1.8,
          size: rand(4, 2),
          kind: 'dot',
        });
        spawned++;
      }
    }
    s.heights.fill(0);
    this.plows = this.plows.filter((pl) => pl.surface !== s);

    // 雪球 / 雪人一起跌落
    const released = new Set();
    for (const b of this.balls) {
      if (b.surface !== s || released.has(b)) continue;
      let base = b;
      while (base.below) base = base.below;
      let cur = base;
      while (cur) {
        const nxt = cur.above;
        cur.falling = true;
        cur.below = null;
        cur.above = null;
        cur.vy = rand(-90, -20);
        cur.vx = rand(90, -90);
        cur.spin = rand(2.2, -2.2);
        released.add(cur);
        cur = nxt;
      }
    }

    this.scene.theme?.onSurfaceShake?.(s, total);
  }

  // ---------- 滚雪球（按 SnowTale 原版逻辑：滚动时把经过的积雪卷进球里） ----------

  mouseOver(s, x, y) {
    if (!s.contains(x)) return false;
    const h = s.heightAt(x);
    return y >= s.y - h - 14 && y <= s.y + 6;
  }

  surfaceUnderPointer(x, y) {
    // 悬停在雪球上也视为在它所在的雪面上，推球时指针抬高也不会断
    for (const b of this.balls) {
      if (b.falling || b.below || !b.surface) continue;
      if (Math.abs(x - b.x) < b.r + 8 && y >= b.surface.y - 2 * b.r - 8 && y <= b.surface.y + 6) {
        return b.surface;
      }
    }
    if (this.dock && this.mouseOver(this.dock, x, y)) return this.dock;
    for (const s of this.surfaces) {
      if (s.kind === 'window' && this.mouseOver(s, x, y)) return s;
    }
    return null;
  }

  ballAt(x, y) {
    let best = null;
    let bestD = Infinity;
    for (const b of this.balls) {
      if (b.falling) continue;
      const dx = x - b.x;
      const dy = y - b.y;
      const d = dx * dx + dy * dy;
      if (d <= (b.r + 2) * (b.r + 2) && d < bestD) {
        best = b;
        bestD = d;
      }
    }
    return best;
  }

  syncPointer(x, y, now) {
    this.pointer = { x, y, t: now };
  }

  // 指针移出本显示器或窗口失焦时，松开正在拖的雪球，避免卡在半空
  cancelPointer() {
    this.active = null;
    this.pointerDown = false;
    if (!this.drag) return;
    const d = this.drag;
    this.drag = null;
    d.ball.dragging = false;
    this.settleStack(d.ball, d);
  }

  pointerMove(x, y, now, down) {
    const wasDown = this.pointerDown;
    this.pointerDown = !!down;
    const prev = this.pointer;
    this.pointer = { x, y, t: now };

    // 按住：拖起雪球
    if (this.drag) {
      if (this.pointerDown) {
        this.updateDrag(x, y, now);
        return;
      }
      this.dropDrag(now);
      return;
    }
    if (this.pointerDown) {
      if (!wasDown) {
        const hit = this.ballAt(x, y);
        if (hit) this.beginDrag(hit, x, y, now);
      }
      return;
    }
    if (!prev) return;

    const dx = x - prev.x;
    if (Math.abs(dx) < 0.15) return;

    const surf = this.surfaceUnderPointer(x, y);
    if (!surf) {
      this.active = null;
      return;
    }

    let b = this.active;
    if (b && (b.surface !== surf || b.falling)) b = null;
    if (!b) {
      // 碰到已经停下的雪球就接着滚它
      b = this.balls.find(
        (it) => !it.falling && it.surface === surf && !it.above && Math.abs(it.x - x) < it.r + 10,
      ) || null;
    }
    if (!b) {
      if (surf.heightAt(x) <= 1.5) return;
      b = this.addBall(surf, x, 4);
    }
    this.active = b;

    // 滚出雪面边缘就掉下去
    if (x < surf.x - 1 || x > surf.x + surf.w + 1) {
      this.active = null;
      this.dropBall(b, dx > 0 ? 90 : -90, 10);
      return;
    }

    const newX = clamp(x, surf.x, surf.x + surf.w);
    this.rollBall(b, surf, newX);
    this.pushAhead(b, surf, dx > 0 ? 1 : -1);
  }

  // 球滚过哪里，就把那里的雪按比例卷走；球截面积按卷走的雪量增大
  rollBall(b, surf, newX) {
    const moved = newX - b.x;
    if (Math.abs(moved) < 0.01) return;
    if (b.r < 26) {
      let collected = 0;
      const from = Math.min(b.x, newX) - b.r * 0.8;
      const to = Math.max(b.x, newX) + b.r * 0.8;
      const frac = Math.min(0.6, (0.6 * Math.abs(moved)) / (1.6 * b.r));
      const c0 = Math.max(0, Math.floor((from - surf.x) / surf.colW));
      const c1 = Math.min(surf.cols - 1, Math.floor((to - surf.x) / surf.colW));
      for (let c = c0; c <= c1; c++) {
        const take = surf.heights[c] * frac;
        surf.heights[c] -= take;
        collected += take;
      }
      const area = Math.PI * b.r * b.r + collected * surf.colW * 0.8;
      b.r = Math.min(26, Math.sqrt(area / Math.PI));
    }
    b.x = clamp(newX, surf.x, surf.x + surf.w);
    b.y = surf.y - surf.heightAt(b.x) - b.r + 1.5;
    b.rot -= moved / Math.max(1, b.r);
  }

  // 滚动的球把前方的球推走（推着的球同样会卷雪、变大）
  pushAhead(b, surf, dir) {
    const ahead = this.balls
      .filter(
        (o) =>
          o !== b &&
          !o.falling &&
          !o.below &&
          !o.above &&
          !o.dragging &&
          o.surface === surf &&
          (o.x - b.x) * dir > 0,
      )
      .sort((p, q) => Math.abs(p.x - b.x) - Math.abs(q.x - b.x));
    let pusher = b;
    for (const o of ahead) {
      const need = pusher.x + dir * (pusher.r + o.r);
      if ((need - o.x) * dir <= 0) break;
      if (need < surf.x || need > surf.x + surf.w) {
        o.x = need;
        this.dropBall(o, dir * 120, 20);
      } else {
        this.rollBall(o, surf, need);
      }
      pusher = o;
    }
  }

  addBall(surface, x, r) {
    const b = {
      surface,
      x: clamp(x, surface.x, surface.x + surface.w),
      y: surface.y - surface.heightAt(x) - r + 1.5,
      r,
      below: null,
      above: null,
      falling: false,
      dragging: false,
      vy: 0,
      vx: 0,
      spin: 0,
      rot: 0,
      phase: rand(TAU),
      age: 0,
    };
    this.balls.push(b);
    if (this.balls.length > 30) {
      const base = this.balls.find((it) => !it.below && !it.falling && !it.dragging);
      if (base) {
        let cur = base;
        while (cur) {
          const nxt = cur.above;
          const idx = this.balls.indexOf(cur);
          if (idx >= 0) this.balls.splice(idx, 1);
          cur = nxt;
        }
      }
    }
    return b;
  }

  dropBall(b, vx, vy, clear = false) {
    let base = b;
    while (base.below) base = base.below;
    const stack = [];
    let cur = base;
    while (cur) { stack.push(cur); cur = cur.above; }
    for (const it of stack) {
      it.falling = true;
      it.surface = null;
      it.below = null;
      it.above = null;
      it.clear = clear;
      it.vy = clamp(vy + rand(-10, 10), -70, 30);
      it.vx = clamp(vx + rand(clear ? 36 : 16, clear ? -36 : -16), -160, 160);
      it.spin = rand(clear ? 3 : 1.6, clear ? -3 : -1.6);
      if (this.active === it) this.active = null;
    }
  }

  // ---------- 按住拖动，把三颗雪球摞成雪人 ----------

  beginDrag(b, x, y, now) {
    this.active = null;
    // 抓雪人的任何一颗球，都整摞一起拖走
    while (b.below) b = b.below;
    b.surface = null;
    b.dragging = true;
    this.drag = {
      ball: b,
      offX: x - b.x,
      offY: y - b.y,
      lastX: x,
      lastY: y,
      vx: 0,
      vy: 0,
      t: now,
    };
  }

  updateDrag(x, y, now) {
    const d = this.drag;
    if (!d) return;
    const dt = Math.max(0.001, now - d.t);
    const stepX = x - d.lastX;
    const stepY = y - d.lastY;
    d.vx = d.vx * 0.6 + (stepX / dt) * 0.4;
    d.vy = d.vy * 0.6 + (stepY / dt) * 0.4;
    d.lastX = x;
    d.lastY = y;
    d.t = now;
    const b = d.ball;
    b.x = x - d.offX;
    b.y = y - d.offY;
    b.rot -= stepX / Math.max(1, b.r);
  }

  stackTarget(b) {
    let best = null;
    let bestDx = Infinity;
    for (const c of this.balls) {
      if (c === b || c.falling || c.dragging || c.above) continue;
      let count = 0;
      let cur = c;
      while (cur) { count++; cur = cur.above; }
      if (count >= 3) continue;
      const dx = Math.abs(b.x - c.x);
      const dy = c.y - b.y;
      if (dx < c.r * 0.9 + b.r * 0.3 && dy > 0 && dy < c.r + b.r + 30) {
        if (dx < bestDx) { best = c; bestDx = dx; }
      }
    }
    return best;
  }

  dropDrag(now) {
    const d = this.drag;
    this.drag = null;
    if (!d) return;
    const b = d.ball;
    b.dragging = false;

    if (b.above) {
      // 整摞一起放回雪面
      this.settleStack(b, d);
      return;
    }

    const target = this.stackTarget(b);
    if (target) {
      b.below = target;
      target.above = b;
      b.surface = target.surface || target.below?.surface || null;
      b.x = target.x;
      b.y = target.y - target.r - b.r * 0.82;
      let count = 0;
      let cur = b;
      while (cur) { count++; cur = cur.below; }
      if (count === 3) {
        this.burst(b.x, b.y - b.r, 18, { spread: 52, up: 72, life: [0.5, 1.2], size: [1.4, 3.2], kind: 'spark' });
      }
      return;
    }

    this.settleStack(b, d);
  }

  settleStack(base, d) {
    const hit = this.topBelow(base.x, base.y);
    // 只有雪球已经贴近承接面时才吸附；悬在空中松手会慢慢飘落
    if (hit && hit.top - (base.y + base.r) < 30) {
      base.surface = hit.surface;
      base.y = hit.surface.y - hit.surface.heightAt(base.x) - base.r + 1.5;
      base.falling = false;
      base.vx = 0;
      base.vy = 0;
      return;
    }
    this.dropBall(
      base,
      clamp((d?.vx || 0) * 0.3, -110, 110),
      clamp((d?.vy || 0) * 0.35, -50, 20),
    );
  }

  demoSnowman() {
    const surf = this.dock || this.surfaces.find((s) => s.kind === 'window');
    if (!surf) return;
    const x = surf.x + surf.w * 0.42;
    const b1 = this.addBall(surf, x, 16);
    const b2 = this.addBall(surf, x, 12);
    const b3 = this.addBall(surf, x, 9);
    b2.below = b1; b1.above = b2;
    b3.below = b2; b2.above = b3;
    b2.surface = null; b3.surface = null;
    b2.y = b1.y - b1.r - b2.r * 0.82;
    b3.y = b2.y - b2.r - b3.r * 0.82;
    this.addBall(surf, x + 150, 9);
  }

  updateBalls(dt, t) {
    const h = this.scene.h;
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const b = this.balls[i];
      if (b.falling) {
        const prevBottom = b.y + b.r;
        // 松手后按糖葫芦的落体速度往下掉：重力 820、终端速度 400
        b.vy = Math.min(b.vy + 820 * dt, 400);
        b.vx *= 1 - Math.min(0.5, 1.1 * dt);
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.rot += b.spin * dt;
        b.spin *= 1 - Math.min(0.5, 0.5 * dt);

        // 下落时只会落在 Dock 上；被铲雪车撞落的雪球直接清走，不再落回雪面
        if (!b.clear && b.vy >= 0 && this.dock && this.dock.contains(b.x)) {
          const d = this.dock;
          const top = d.y - d.heightAt(b.x);
          if (prevBottom <= top + 0.5 && b.y + b.r >= top) {
            b.falling = false;
            b.dragging = false;
            b.surface = d;
            b.y = top - b.r + 1.5;
            b.vx = 0;
            b.vy = 0;
            b.spin = 0;
            continue;
          }
        }

        if (b.y - b.r > h + 60) this.balls.splice(i, 1);
        continue;
      }
      if (b.dragging) continue;
      if (b.below) {
        b.x = b.below.x;
        b.y = b.below.y - b.below.r - b.r * 0.82;
        b.surface = b.below.surface;
      } else if (b.surface) {
        b.y = b.surface.y - b.surface.heightAt(b.x) - b.r + 1.5;
      }
      b.age += dt;
    }
  }

  // 底部装饰（树、糖葫芦等）站立的高度：Dock 上就是 Dock 雪面，否则屏幕底边
  baseYAt(x) {
    if (this.dock && this.dock.contains(x)) {
      return this.dock.y - this.dock.heightAt(x);
    }
    return this.scene.h;
  }

  // 找出位于 (x, y) 下方、最近的一块雪面
  topBelow(x, y) {
    let best = null;
    for (const s of this.surfaces) {
      if (!s.contains(x)) continue;
      const top = s.y - s.heightAt(x);
      if (top >= y - 1 && (!best || top < best.top)) best = { surface: s, top };
    }
    return best;
  }

  // ---------- 雪花 ----------

  targetCount() {
    return Math.round(INTENSITY[this.intensity].count * this.countScale);
  }

  reconcileCount() {
    const target = this.targetCount();
    const h = this.scene.h;
    while (this.flakes.length > target) this.flakes.pop();
    while (this.flakes.length < target) this.flakes.push(this.makeFlake(rand(h, 0)));
  }

  makeFlake(y) {
    const depth = Math.pow(Math.random(), 0.75);
    const crystal = Math.random() < 0.16 + depth * 0.12;
    const speed = INTENSITY[this.intensity]?.speed ?? 1;
    return {
      x: rand(this.scene.w || 800),
      y,
      depth,
      // 只有一部分「靠前」的雪会落在窗口顶面，其余继续落到 Dock，
      // 避免大窗口把整屏的雪都截停在上沿
      front: Math.random() < 0.34,
      r: (0.9 + depth * 4.4) * rand(1.25, 0.75),
      vy: (14 + depth * 68) * speed * rand(1.12, 0.88),
      phase: rand(TAU),
      sway: (3 + depth * 9) * rand(1.3, 0.7),
      spin: crystal ? rand(0.9, -0.9) : 0,
      rot: rand(TAU),
      kind: crystal ? 'crystal' : 'dot',
      alpha: 0.32 + depth * 0.68,
    };
  }

  respawn(f) {
    f.y = -rand(220, 10);
    f.x = rand(this.scene.w);
  }

  temp() {
    if (!this.dock) return 0;
    return this.dock.average() / this.dock.maxH;
  }

  // 自动清扫：只给积雪够厚的面派车
  launchPlows() {
    if (this.plows.length) return;
    const targets = [];
    if (this.dock && this.dock.average() > this.dock.maxH * 0.55) {
      targets.push({ s: this.dock, scale: 1 });
    }
    for (const s of this.surfaces) {
      if (s.kind !== 'window' || s.w < 160) continue;
      if (s.average() > Math.max(2.6, s.maxH * 0.42)) targets.push({ s, scale: 0.65 });
    }
    if (!targets.length) return;
    this.spawnPlows(targets, false);
    this.plowCooldown = rand(80, 60);
  }

  // 面板「清扫积雪」：不看当前雪量，所有窗口顶面 + Dock 同时立刻出车
  startCleanup() {
    const targets = [];
    if (this.dock) targets.push({ s: this.dock, scale: 1 });
    for (const s of this.surfaces) {
      if (s.kind !== 'window' || s.w < 100) continue;
      targets.push({ s, scale: 0.65 });
    }
    if (!targets.length) return;
    this.plows = [];
    this.spawnPlows(targets, true);
    this.plowCooldown = rand(80, 60);
  }

  spawnPlows(targets, fromEdge) {
    for (const { s, scale } of targets) {
      const dir = Math.random() < 0.5 ? 1 : -1;
      const inset = (fromEdge ? 26 : 140) * scale;
      this.plows.push({
        surface: s,
        scale,
        dir,
        x: dir > 0 ? s.x - inset : s.x1 + inset,
        speed: ((s.w + 320) / 6.4) * scale,
        dist: 0,
        sprayAcc: 0,
        baseY: s.y + 2,
        minX: s.x - 150 * scale,
        maxX: s.x1 + 150 * scale,
      });
    }
  }

  // 兼容旧调用
  launchPlow() {
    this.launchPlows();
  }

  update(dt, t) {
    const { w, h } = this.scene;

    // 阵风
    const gust = Math.sin(t * 0.11) * 0.62 + Math.sin(t * 0.037 + 1.3) * 0.38;
    this.windValue = gust * 32 * this.speedScale;

    for (const f of this.flakes) {
      const prevY = f.y;
      const wind = this.windValue * (0.22 + f.depth * 0.95);
      const sway = Math.sin(t * 1.05 + f.phase) * f.sway;
      f.x += (wind + sway) * dt;
      f.y += f.vy * dt;
      if (f.spin) f.rot += f.spin * dt;

      if (f.x < -24) f.x = w + 24;
      else if (f.x > w + 24) f.x = -24;

      // 找这一帧最先碰到的雪面
      let hit = null;
      for (const s of this.surfaces) {
        if (s.kind === 'window' && !f.front) continue;
        if (!s.contains(f.x)) continue;
        const top = s.y - s.heightAt(f.x);
        if (top >= prevY - 0.5 && f.y >= top - f.r * 0.35) {
          if (!hit || top < hit.top) hit = { surface: s, top };
        }
      }

      if (hit) {
        hit.surface.add(f.x, (0.5 + f.r * 0.7) * (hit.surface.kind === 'dock' ? 3.6 : 2.6));
        if (Math.random() < 0.16) {
          this.burst(f.x, hit.top - 1, 2 + ((Math.random() * 3) | 0), {
            spread: 22, up: 26, life: [0.35, 0.9], size: [1.2, 2.6], kind: 'spark',
          });
        }
        this.respawn(f);
      } else if (f.y > h + 40) {
        this.respawn(f);
      }
    }

    // 颗粒（落地闪光 / 雪雾 / 铲雪飞雪）
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) { this.particles.splice(i, 1); continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += (p.gravity ?? 0) * dt;
      p.vx *= 1 - (p.drag ?? 0.6) * dt;
    }

    // 铲雪车：每块有积雪的面（Dock 与窗口顶）各扫各的
    if (this.plows.length) {
      for (let i = this.plows.length - 1; i >= 0; i--) {
        const pl = this.plows[i];
        const s = pl.surface;
        if (!s || !this.surfaces.includes(s)) {
          this.plows.splice(i, 1);
          continue;
        }
        const k = pl.scale;
        pl.baseY = s.y + 2;
        pl.x += pl.dir * pl.speed * dt;
        pl.dist += pl.speed * dt;

        const bladeX = pl.x + pl.dir * 34 * k;
        s.clear(bladeX, bladeX + pl.dir * 52 * k);

        // 铲雪车把这处雪面上的雪球 / 雪人铲下去
        for (const b of this.balls) {
          if (b.falling || b.below || b.surface !== s) continue;
          if (Math.abs(b.x - bladeX) > b.r + 30 * k) continue;
          this.burst(b.x, b.y + b.r * 0.4, 10, {
            spread: 40, up: 45, life: [0.4, 1.0], size: [1.4, 3], kind: 'dot',
            vxBias: pl.dir * 60, gravity: 300,
          });
          this.dropBall(b, pl.dir * 170, -40, true);
        }

        pl.sprayAcc += dt;
        while (pl.sprayAcc > 0.026) {
          pl.sprayAcc -= 0.026;
          this.burst(bladeX, pl.baseY, 1, {
            spread: 14, up: 6, vyBias: 55, life: [0.4, 1.0], size: [1.2, 3.2], kind: 'dot',
            vxBias: -pl.dir * 52, gravity: 620,
          });
        }

        if (pl.x < pl.minX - 60 * k || pl.x > pl.maxX + 60 * k) this.plows.splice(i, 1);
      }
    } else {
      this.plowCooldown -= dt;
      if (this.plowCooldown <= 0) this.launchPlows();
    }

    this.updateBalls(dt, t);
  }

  burst(x, y, n, opts = {}) {
    const {
      spread = 40, up = 40, life = [0.4, 1.2], size = [1.5, 3],
      kind = 'spark', vxBias = 0, vyBias = 0, gravity = 40,
    } = opts;
    for (let i = 0; i < n; i++) {
      const a = rand(TAU);
      const sp = rand(spread);
      this.particles.push({
        x, y,
        vx: Math.cos(a) * sp + vxBias,
        vy: Math.sin(a) * sp - rand(up) + vyBias,
        gravity,
        life: rand(life[1], life[0]),
        maxLife: life[1],
        size: rand(size[1], size[0]),
        kind,
      });
    }
  }

  // ---------- 绘制 ----------

  drawFlakes(ctx, t, band) {
    const dot = getSprite('dot');
    const dotShadow = getSprite('dotShadow');
    const crystal = getSprite('crystal');
    const crystalShadow = getSprite('crystalShadow');
    for (const f of this.flakes) {
      const inBand = band === 0 ? f.depth < 0.4 : band === 1 ? f.depth >= 0.4 && f.depth < 0.75 : f.depth >= 0.75;
      if (!inBand) continue;
      const tw = 0.86 + 0.14 * Math.sin(t * 1.9 + f.phase * 3);
      const crystalFlake = f.kind === 'crystal';
      const s = crystalFlake ? f.r * 3.6 : f.r * 3.1;

      // 浅色背景下的冷色投影
      ctx.globalAlpha = f.alpha * tw * (0.16 + f.depth * 0.14);
      ctx.drawImage(
        crystalFlake ? crystalShadow : dotShadow,
        f.x - s / 2 + 0.8, f.y - s / 2 + 1.4, s, s,
      );

      ctx.globalAlpha = f.alpha * tw;
      if (crystalFlake) {
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate(f.rot);
        ctx.drawImage(crystal, -s / 2, -s / 2, s, s);
        ctx.restore();
      } else {
        ctx.drawImage(dot, f.x - s / 2, f.y - s / 2, s, s);
      }
    }
    ctx.globalAlpha = 1;
  }

  drawParticles(ctx) {
    if (!this.particles.length) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const spark = getSprite('spark');
    const dot = getSprite('dot');
    for (const p of this.particles) {
      const a = clamp(p.life / p.maxLife, 0, 1);
      ctx.globalAlpha = a * 0.85;
      const s = p.size * 4;
      if (p.kind === 'spark') ctx.drawImage(spark, p.x - s / 2, p.y - s / 2, s, s);
      else ctx.drawImage(dot, p.x - s / 2, p.y - s / 2, s, s);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  drawSurfaces(ctx, t) {
    for (const s of this.surfaces) this.drawSurface(ctx, s, t);
    for (const pl of this.plows) this.drawPlow(ctx, pl);
  }

  drawBalls(ctx, t) {
    // 每摞雪球从底往上画
    for (const base of this.balls) {
      if (base.below || base.falling) continue;
      if (base.surface) {
        const sy = base.surface.y - base.surface.heightAt(base.x);
        ctx.fillStyle = 'rgba(30,45,65,0.16)';
        ctx.beginPath();
        ctx.ellipse(base.x, sy, base.r * 0.95, base.r * 0.3, 0, 0, TAU);
        ctx.fill();
      }
      const stack = [];
      let cur = base;
      while (cur) { stack.push(cur); cur = cur.above; }
      for (const b of stack) this.drawBall(ctx, b.x, b.y, b.r, b.rot);
      if (stack.length >= 3) this.drawSnowmanFace(ctx, stack, t);
    }

    for (const b of this.balls) {
      if (b.falling) this.drawBall(ctx, b.x, b.y, b.r, b.rot);
    }
  }

  drawBall(ctx, x, y, r, rot = 0) {
    ctx.save();
    ctx.translate(x, y);
    if (rot) ctx.rotate(rot);
    const g = ctx.createRadialGradient(-r * 0.35, -r * 0.42, r * 0.12, 0, 0, r);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.68, '#f3f8ff');
    g.addColorStop(1, '#c7d8ee');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(148,176,210,0.55)';
    ctx.lineWidth = Math.max(1, r * 0.07);
    ctx.stroke();

    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.arc(-r * 0.34, -r * 0.4, r * 0.22, 0, TAU);
    ctx.fill();

    ctx.fillStyle = 'rgba(168,193,222,0.32)';
    ctx.beginPath();
    ctx.arc(r * 0.32, r * 0.28, r * 0.11, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(r * 0.05, -r * 0.05, r * 0.06, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  drawSnowmanFace(ctx, stack, t) {
    const top = stack[2];
    const mid = stack[1];

    // 树枝手臂
    ctx.strokeStyle = '#6b4a2f';
    ctx.lineWidth = 1.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(mid.x - mid.r * 0.8, mid.y - 1);
    ctx.lineTo(mid.x - mid.r * 1.9, mid.y - mid.r * 0.7);
    ctx.lineTo(mid.x - mid.r * 2.3, mid.y - mid.r * 1.15);
    ctx.moveTo(mid.x + mid.r * 0.8, mid.y - 1);
    ctx.lineTo(mid.x + mid.r * 1.9, mid.y - mid.r * 0.8);
    ctx.lineTo(mid.x + mid.r * 2.3, mid.y - mid.r * 1.3);
    ctx.stroke();

    // 红围巾
    ctx.strokeStyle = '#cf2b25';
    ctx.lineWidth = top.r * 0.45;
    ctx.beginPath();
    ctx.moveTo(top.x - top.r * 0.95, top.y + top.r * 0.72);
    ctx.quadraticCurveTo(top.x, top.y + top.r * 1.02, top.x + top.r * 0.95, top.y + top.r * 0.72);
    ctx.stroke();
    ctx.fillStyle = '#b8231f';
    ctx.beginPath();
    ctx.moveTo(top.x + top.r * 0.55, top.y + top.r * 0.82);
    ctx.lineTo(top.x + top.r * 0.95, top.y + top.r * 1.5 + Math.sin(t * 3.1) * 2);
    ctx.lineTo(top.x + top.r * 0.35, top.y + top.r * 1.28);
    ctx.closePath();
    ctx.fill();

    // 眼睛与嘴巴
    ctx.fillStyle = '#26262e';
    const eyeY = top.y - top.r * 0.22;
    ctx.beginPath(); ctx.arc(top.x - top.r * 0.32, eyeY, Math.max(1, top.r * 0.11), 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(top.x + top.r * 0.32, eyeY, Math.max(1, top.r * 0.11), 0, TAU); ctx.fill();
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.arc(top.x + i * top.r * 0.18, top.y + top.r * 0.18 + Math.abs(i) * 0.8, Math.max(0.8, top.r * 0.055), 0, TAU);
      ctx.fill();
    }

    // 胡萝卜鼻子
    ctx.fillStyle = '#f08a24';
    ctx.beginPath();
    ctx.moveTo(top.x + top.r * 0.08, top.y - top.r * 0.02);
    ctx.lineTo(top.x + top.r * 1.15, top.y + top.r * 0.12);
    ctx.lineTo(top.x + top.r * 0.08, top.y + top.r * 0.24);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath();
    ctx.arc(top.x + top.r * 0.2, top.y - top.r * 0.28, top.r * 0.06, 0, TAU);
    ctx.fill();

    // 中段纽扣
    ctx.fillStyle = '#3a3a44';
    for (const dy of [-0.28, 0.05, 0.38]) {
      ctx.beginPath();
      ctx.arc(mid.x, mid.y + mid.r * dy, Math.max(1, mid.r * 0.08), 0, TAU);
      ctx.fill();
    }

    // 围巾上的金铃铛
    ctx.fillStyle = '#f2c94c';
    ctx.beginPath();
    ctx.arc(top.x + top.r * 0.62, top.y + top.r * 1.05, Math.max(1.2, top.r * 0.11), 0, TAU);
    ctx.fill();
  }

  drawSurface(ctx, s, t) {
    const { cols, colW, heights } = s;
    if (!cols) return;

    // 积雪被完全抖落后（切换桌面 / 拖动窗口），不再留一条细细的雪线
    let peak = 0;
    for (let i = 0; i < cols; i++) {
      if (heights[i] > peak) peak = heights[i];
    }
    if (peak < 0.35) return;

    const top = (i) => s.y - heights[i];
    const dock = s.kind === 'dock';

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(s.x - 2, s.y + 2);
    ctx.lineTo(s.x - 2, top(0) + 1.5);
    for (let i = 0; i < cols - 1; i++) {
      const x1 = s.x + (i + 0.5) * colW;
      const x2 = s.x + (i + 1.5) * colW;
      const y1 = top(i);
      const y2 = top(i + 1);
      ctx.quadraticCurveTo(x1, y1, (x1 + x2) / 2, (y1 + y2) / 2);
    }
    ctx.lineTo(s.x1 + 2, top(cols - 1) + 1.5);
    ctx.lineTo(s.x1 + 2, s.y + 2);
    ctx.closePath();

    const grd = ctx.createLinearGradient(0, s.y - s.maxH - 8, 0, s.y + 2);
    grd.addColorStop(0, dock ? 'rgba(255,255,255,0.97)' : 'rgba(255,255,255,0.95)');
    grd.addColorStop(0.6, 'rgba(246,250,255,0.94)');
    grd.addColorStop(1, 'rgba(224,236,250,0.9)');
    ctx.fillStyle = grd;
    ctx.fill();

    // 与窗口 / Dock 接触处的淡冷影，浅色界面上也能看清轮廓
    ctx.strokeStyle = dock ? 'rgba(150,180,215,0.5)' : 'rgba(160,188,222,0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(s.x, s.y + 0.8);
    ctx.lineTo(s.x1, s.y + 0.8);
    ctx.stroke();

    // 雪脊冷光
    ctx.strokeStyle = 'rgba(160,188,222,0.5)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(s.x, top(0));
    for (let i = 0; i < cols - 1; i++) {
      const x1 = s.x + (i + 0.5) * colW;
      const x2 = s.x + (i + 1.5) * colW;
      ctx.quadraticCurveTo(x1, top(i), (x1 + x2) / 2, (top(i) + top(i + 1)) / 2);
    }
    ctx.lineTo(s.x1, top(cols - 1));
    ctx.stroke();

    // 雪面细碎闪光
    ctx.globalCompositeOperation = 'lighter';
    const spark = getSprite('spark');
    const n = Math.max(4, Math.round(s.w / 150));
    for (let i = 0; i < n; i++) {
      const x = s.x + ((i * 977.3) % Math.max(1, s.w));
      const ph = t * 1.7 + i * 2.3 + s.x * 0.01;
      const tw = Math.max(0, Math.sin(ph));
      if (tw < 0.35) continue;
      const y = s.y - s.heightAt(x) + 1;
      const size = 3 + (i % 3) * 1.4;
      ctx.globalAlpha = 0.2 * tw;
      ctx.drawImage(spark, x - size / 2, y - size / 2, size, size);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  drawPlow(ctx, pl) {
    const colors = this.scene.theme?.plowColors || {
      body: '#e8b23a', bodyDark: '#c99222', trim: '#b3352f', glass: '#2f4b5e',
      wheel: '#2b2b33', blade: '#f2c15a', bladeEdge: '#fff2c9', beacon: '#ffb340',
      accent: null,
    };
    const baseY = pl.baseY;

    ctx.save();
    ctx.translate(pl.x, baseY);
    const ps = pl.scale || 1;
    ctx.scale(pl.dir * ps, ps);

    // 地面阴影
    ctx.fillStyle = 'rgba(30,42,60,0.18)';
    ctx.beginPath();
    ctx.ellipse(-6, 3, 82, 9, 0, 0, TAU);
    ctx.fill();

    // 前铲
    ctx.fillStyle = colors.blade;
    ctx.beginPath();
    ctx.moveTo(44, 2);
    ctx.quadraticCurveTo(56, -16, 62, -30);
    ctx.lineTo(76, -30);
    ctx.quadraticCurveTo(72, -12, 60, 2);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = colors.bladeEdge;
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // 铲面高光
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(54, -24); ctx.lineTo(62, -24);
    ctx.moveTo(52, -16); ctx.lineTo(60, -16);
    ctx.stroke();

    // 车轮
    for (const [wx, wy, wr] of [[-34, -7, 10], [26, -8, 8.5]]) {
      ctx.fillStyle = colors.wheel;
      ctx.beginPath(); ctx.arc(wx, wy, wr, 0, TAU); ctx.fill();
      ctx.fillStyle = colors.bodyDark;
      ctx.beginPath(); ctx.arc(wx, wy, wr * 0.45, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 1;
      const spin = (pl.dist / (wr * 2)) % 1;
      ctx.beginPath();
      ctx.moveTo(wx - Math.cos(spin * TAU + 1) * wr * 0.7, wy - Math.sin(spin * TAU + 1) * wr * 0.7);
      ctx.lineTo(wx + Math.cos(spin * TAU + 1) * wr * 0.7, wy + Math.sin(spin * TAU + 1) * wr * 0.7);
      ctx.stroke();
    }

    // 车斗
    const grd = ctx.createLinearGradient(0, -34, 0, -8);
    grd.addColorStop(0, colors.body);
    grd.addColorStop(1, colors.bodyDark);
    ctx.fillStyle = grd;
    roundRect(ctx, -54, -34, 70, 24, 4);
    ctx.fill();

    // 侧条纹
    ctx.fillStyle = colors.trim;
    ctx.fillRect(-54, -15, 70, 3.4);

    // 驾驶室
    ctx.fillStyle = grd;
    roundRect(ctx, 2, -54, 36, 44, 5);
    ctx.fill();

    // 车窗
    ctx.fillStyle = colors.glass;
    roundRect(ctx, 8, -48, 24, 17, 3);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    roundRect(ctx, 10, -46, 20, 6, 2);
    ctx.fill();

    // 车顶积雪
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    roundRect(ctx, 2, -56, 36, 5, 2.5);
    ctx.fill();

    // 黄闪灯
    ctx.fillStyle = colors.beacon;
    roundRect(ctx, 15, -62, 7, 6, 2);
    ctx.fill();
    const flick = 0.5 + 0.5 * Math.sin(performance.now() / 120);
    ctx.globalAlpha = 0.28 + 0.22 * flick;
    const glow = ctx.createRadialGradient(18.5, -60, 0, 18.5, -60, 26);
    glow.addColorStop(0, colors.beacon);
    glow.addColorStop(1, 'rgba(255,179,64,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(18.5, -60, 26, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 1;

    // 主题小挂饰
    if (colors.accent === 'wreath') {
      ctx.strokeStyle = '#2f7a4d';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(-18, -23, 5.5, 0, TAU); ctx.stroke();
      ctx.fillStyle = '#e0443c';
      ctx.beginPath(); ctx.arc(-18, -20.5, 1.5, 0, TAU); ctx.fill();
    } else if (colors.accent === 'lantern') {
      ctx.strokeStyle = '#f2c879';
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(-30, -34); ctx.lineTo(-30, -40); ctx.stroke();
      ctx.fillStyle = '#d92b2b';
      ctx.beginPath(); ctx.ellipse(-30, -45, 4.6, 5.6, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#f2c879';
      ctx.fillRect(-31.2, -51, 2.4, 1.6);
      ctx.fillRect(-31.2, -40, 2.4, 1.6);
    }

    ctx.restore();
  }
}
